#!/usr/bin/env bash
# Copie hors de l'hôte (issue #42, ADR-0027) : envoie dans le bucket Cloud Storage chaque sauvegarde chiffrée
# du dossier local qui n'y est pas encore, avec sa somme SHA-256. Une sauvegarde manquée (bucket injoignable,
# VM éteinte) est donc rattrapée au passage suivant, tant que la rétention locale la garde.
# Identité : le compte de service de la VM, par le serveur de métadonnées. Aucune clé dans l'image ni sur le disque.
# Le fichier envoyé est déjà chiffré par age : le bucket ne voit ni la base en clair, ni clé privée, ni mot de passe.
# Ne modifie ni ne supprime jamais une sauvegarde locale. Code de sortie 1 si au moins un envoi a échoué.
# Variables : BACKUP_GCS_BUCKET (requis), BACKUP_GCS_PREFIX (postgres), BACKUP_DIR (/backups), PGDATABASE.
# GCE_METADATA_HOST et GCS_API_URL ne servent qu'au test (offsite-test.sh).
set -uo pipefail

: "${BACKUP_GCS_BUCKET:?nom du bucket requis (BACKUP_GCS_BUCKET)}" "${PGDATABASE:?PGDATABASE requis}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
prefix="${BACKUP_GCS_PREFIX:-postgres}"
metadata="${GCE_METADATA_HOST:-169.254.169.254}"
api="${GCS_API_URL:-https://storage.googleapis.com}"

log_failure() { # $1 fichier, $2 raison
  printf '{"event":"backup_offsite_failed","file":"%s","reason":"%s"}\n' "$1" "$2" >&2
}

pending=()
for path in "$BACKUP_DIR/${PGDATABASE}"-*.dump.age; do
  [[ -f "$path" && ! -f "${path}.offsite" ]] && pending+=("$path")
done
((${#pending[@]})) || exit 0

# Jeton OAuth du compte de service de la VM (valable environ une heure), jamais écrit sur le disque ni en argument.
token="$(curl -fsS --max-time 10 --retry 3 -H 'Metadata-Flavor: Google' \
  "http://${metadata}/computeMetadata/v1/instance/service-accounts/default/token" \
  | sed -n 's/.*"access_token" *: *"\([^"]*\)".*/\1/p')"
if [[ -z "$token" ]]; then
  log_failure "${pending[0]##*/}" "no access token from the metadata server"
  exit 1
fi

# Envoi en une requête. ifGenerationMatch=0 : n'écrase jamais un objet existant (le rôle objectCreator ne le
# permettrait pas non plus). 412 = déjà présent, par exemple si un envoi précédent a réussi sans poser le marqueur.
upload() { # $1 chemin local, $2 nom de l'objet ; affiche le code HTTP
  curl -sS --max-time 300 --retry 3 -o /dev/null -w '%{http_code}' \
    -H @<(printf 'Authorization: Bearer %s\n' "$token") \
    -H 'Content-Type: application/octet-stream' \
    --data-binary @"$1" \
    "${api}/upload/storage/v1/b/${BACKUP_GCS_BUCKET}/o?uploadType=media&ifGenerationMatch=0&name=${prefix}%2F$2"
}

failed=0
for path in "${pending[@]}"; do
  name="${path##*/}"
  start_ms=$(($(date +%s%N) / 1000000))
  ok=1
  # La somme d'abord, la sauvegarde ensuite : un .dump.age présent dans le bucket a toujours sa somme à côté.
  for part in "${path}.sha256" "$path"; do
    # Marqueur par fichier : une reprise ne renvoie pas ce qui est déjà arrivé (le compte ne peut pas écraser).
    [[ -f "$part" && ! -f "${part}.offsite" ]] || continue
    code="$(upload "$part" "${part##*/}" 2>/dev/null)"
    if [[ "$code" != 200 && "$code" != 412 ]]; then
      log_failure "${part##*/}" "http ${code:-000}"
      ok=0
      break
    fi
    : >"${part}.offsite"
  done
  if ((ok)); then
    printf '{"event":"backup_offsite_succeeded","file":"%s","bucket_object":"%s/%s","bytes":%s,"duration_ms":%s}\n' \
      "$name" "$prefix" "$name" "$(stat -c %s "$path")" "$(($(date +%s%N) / 1000000 - start_ms))"
  else
    failed=1
  fi
done

if ((failed)); then
  exit 1
fi
date -u +%s >"${BACKUP_DIR}/last_offsite_success"
