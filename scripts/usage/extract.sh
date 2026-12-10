#!/usr/bin/env bash
# Extraction pseudonymisée des données d'usage (issue #28, docs/reports/analyse-usage.md).
#
# À lancer SUR LA VM avec les droits Docker, depuis une copie hors du clone de déploiement (pas de drift) :
#   sudo bash /tmp/usage/extract.sh /tmp/usage-$(date -u +%Y%m%dT%H%MZ)
# Puis rapatrier le dossier (gcloud compute scp --tunnel-through-iap) et lancer scripts/analyze_usage.py dessus.
#
# Garanties :
#   - lecture seule : chaque requête tourne avec default_transaction_read_only=on (PGOPTIONS) ;
#   - aucune donnée personnelle ne sort : ni nom, ni e-mail, ni texte de message (seulement sa longueur), ni IP ;
#     les identifiants sont remplacés par md5(sel || id) tronqué, avec un sel aléatoire tiré à chaque exécution
#     et jamais écrit : deux extractions ne sont pas reliables entre elles ;
#   - le classement « compte de test / humain » est calculé dans la base : le nom d'utilisateur ne sort pas.
#
# Variables : COMPOSE_DIR (défaut : dossier du projet Compose « chatisen » en cours), COMPOSE_FILES (les 3 fichiers de la prod),
#             PSQL (commande psql complète, pour un usage hors de la VM), SINCE_LOGS (défaut 30 jours),
#             PROMETHEUS_URL (défaut http://127.0.0.1:9090).
set -euo pipefail

out="${1:?usage: extract.sh <dossier de sortie>}"
here="$(cd "$(dirname "$0")" && pwd)"
# Dossier Compose de la prod : celui d'où tourne l'API (même découverte que infra/deploy/deploy.sh).
compose_dir="${COMPOSE_DIR:-$(docker ps --filter label=com.docker.compose.project=chatisen \
  --filter label=com.docker.compose.service=api --format '{{.Label "com.docker.compose.project.working_dir"}}' 2>/dev/null | head -n 1 || true)}"
[[ -n "$compose_dir" || -n "${PSQL:-}" ]] || { echo "projet Compose « chatisen » introuvable ; définir COMPOSE_DIR." >&2; exit 2; }
compose_files="${COMPOSE_FILES:--f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml}"
prometheus="${PROMETHEUS_URL:-http://127.0.0.1:9090}"
# Les chemins -f sont relatifs au dossier courant, pas à --project-directory : on se place dans le dossier Compose.
# shellcheck disable=SC2086
compose() { (cd "$compose_dir" && docker compose $compose_files "$@"); }
mkdir -p "$out"
chmod 700 "$out"

salt="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"

if [[ -z "${PSQL:-}" ]]; then
  # shellcheck disable=SC2206
  psql_cmd=(compose exec -T
            -e PGOPTIONS=-c\ default_transaction_read_only=on postgres-backup psql)
else
  # shellcheck disable=SC2206
  psql_cmd=($PSQL)
  export PGOPTIONS="-c default_transaction_read_only=on"
fi

# k() : pseudonyme stable pendant cette exécution seulement.
k() { printf "substr(md5('%s' || %s::text), 1, 12)" "$salt" "$1"; }

copy() {
  local name="$1" query
  query="$(tr '\n' ' ' <<<"$2")"  # \copy doit tenir sur une ligne
  "${psql_cmd[@]}" -X -q -v ON_ERROR_STOP=1 -c "\\copy ($query) TO STDOUT WITH (FORMAT csv, HEADER true)" > "$out/$name.csv"
  echo "$name.csv : $(($(wc -l < "$out/$name.csv") - 1)) lignes"
}

# Comptes automatisés connus : k6 (infra/loadtest : k6u_, k6r_), Playwright (apps/web/e2e : alice_, bob_, owner_),
# adresses réservées (RFC 2606). « manuel » = nom contenant test/demo/essai : heuristique, à citer comme limite.
kind="CASE
  WHEN u.username ~ '^(k6[a-z]?|infratest)_' THEN 'k6'
  WHEN u.username ~ '^(alice|bob|owner)_' THEN 'e2e'
  WHEN u.email ~* '@(example\\.(invalid|com|org|net)|test\\.local)\$' THEN 'test_autre'
  WHEN u.username ~* '(test|demo|essai)' THEN 'manuel'
  ELSE 'humain' END"

copy users "SELECT $(k u.id) AS user_key, $kind AS kind,
  CASE WHEN u.password_hash IS NULL THEN 'microsoft'
       WHEN EXISTS (SELECT 1 FROM user_identities i WHERE i.user_id = u.id) THEN 'les_deux'
       ELSE 'mot_de_passe' END AS auth,
  u.created_at AT TIME ZONE 'UTC' AS created_at
  FROM users u ORDER BY u.created_at"

copy sessions "SELECT $(k s.user_id) AS user_key, $(k s.family_id) AS family_key,
  s.created_at AT TIME ZONE 'UTC' AS created_at, s.expires_at AT TIME ZONE 'UTC' AS expires_at,
  s.revoked_at AT TIME ZONE 'UTC' AS revoked_at
  FROM sessions s ORDER BY s.created_at"

copy conversations "SELECT $(k c.id) AS conv_key, c.type, c.last_seq,
  (SELECT count(*) FROM conversation_members m WHERE m.conversation_id = c.id) AS members,
  c.created_at AT TIME ZONE 'UTC' AS created_at
  FROM conversations c ORDER BY c.created_at"

copy members "SELECT $(k m.conversation_id) AS conv_key, $(k m.user_id) AS user_key, m.role, m.last_read_seq,
  m.joined_at AT TIME ZONE 'UTC' AS joined_at
  FROM conversation_members m ORDER BY m.joined_at"

copy messages "SELECT $(k m.conversation_id) AS conv_key, $(k m.sender_id) AS sender_key, m.seq,
  char_length(m.body) AS body_chars, m.created_at AT TIME ZONE 'UTC' AS created_at
  FROM messages m ORDER BY m.created_at"

copy calls "SELECT $(k c.id) AS call_key, $(k c.conversation_id) AS conv_key, c.media, $(k c.initiator_id) AS initiator_key,
  c.started_at AT TIME ZONE 'UTC' AS started_at, c.ended_at AT TIME ZONE 'UTC' AS ended_at, c.end_reason,
  (SELECT count(*) FROM call_participants p WHERE p.call_id = c.id) AS participants
  FROM calls c ORDER BY c.started_at"

copy quality "SELECT $(k q.call_id) AS call_key, $(k q.user_id) AS user_key, q.ts AT TIME ZONE 'UTC' AS ts,
  q.rtt_ms, q.jitter_ms, q.packet_loss_pct, q.bitrate_kbps, q.candidate_type
  FROM call_quality_samples q ORDER BY q.ts"

# Journaux de l'API (pino) : seule une ligne par requête terminée sort (heure, méthode, route normalisée, statut,
# durée), plus le niveau et le message des avertissements. Ni IP, ni identifiant, ni chaîne de requête.
# shellcheck disable=SC2086
compose logs --no-color --no-log-prefix \
  --since "${SINCE_LOGS:-720h}" api 2>/dev/null | python3 -I "$here/filter_api_logs.py" > "$out/api_requests.csv" \
  || echo "journaux de l'API non extraits" >&2
echo "api_requests.csv : $(($(wc -l < "$out/api_requests.csv") - 1)) lignes"

# Prometheus (rétention 15 jours) : disponibilité de l'API par heure. Ni label d'instance ni adresse ne sortent.
end="$(date -u +%s)"; start=$((end - 15 * 86400))
if curl -fsS --max-time 30 -G "$prometheus/api/v1/query_range" \
     --data-urlencode 'query=avg_over_time(up{job="api"}[1h])' \
     --data-urlencode "start=$start" --data-urlencode "end=$end" --data-urlencode 'step=3600' \
     -o "$out/prometheus_up_api.json"; then
  echo "prometheus_up_api.json : ok"
else
  echo "Prometheus injoignable" >&2
fi

date -u +%Y-%m-%dT%H:%M:%SZ > "$out/extracted_at.txt"
echo "Extraction terminée dans $out (sel non conservé)."
