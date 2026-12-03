#!/usr/bin/env bash
# Déploie un commit de main sur la VM web, avec retour arrière automatique (ADR-0025).
# Lancé en root par le workflow Deploy : sudo bash -s -- <SHA complet> < deploy.sh
# Les journaux d'Actions sont publics : ne jamais afficher le .env, une IP ni les journaux des conteneurs.
set -euo pipefail

TARGET="${1:?usage : deploy.sh <SHA complet du commit>}"
[[ "$TARGET" =~ ^[0-9a-f]{40}$ ]] || { echo "SHA complet (40 caractères) attendu." >&2; exit 2; }

log() { echo "[deploy] $*"; }
die() { echo "[deploy] ERREUR : $1" >&2; exit "${2:-1}"; }

# Le clone de déploiement est celui d'où tourne le projet Compose : aucun chemin écrit en dur.
if [[ -z "${DEPLOY_DIR:-}" ]]; then
  running="$(docker ps --filter label=com.docker.compose.project=chatisen --filter label=com.docker.compose.service=api \
    --format '{{.Label "com.docker.compose.project.working_dir"}}' | head -n 1)"
  [[ -n "$running" ]] || die "projet Compose « chatisen » introuvable : faire le premier déploiement à la main."
  DEPLOY_DIR="$running"
fi
cd "$DEPLOY_DIR"
[[ -f .env ]] || die ".env absent de $DEPLOY_DIR"
REPO="$(cd ../.. && pwd)"
OWNER="$(stat -c %U "$REPO")"

# git et le .env restent au propriétaire du clone, pour ne pas y laisser de fichiers à root.
as_owner() { sudo -u "$OWNER" "$@"; }
git_() { as_owner git -C "$REPO" "$@"; }
env_value() { grep -E "^$1=" .env | tail -n 1 | cut -d= -f2-; }
compose() { docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml "$@"; }

# Un seul déploiement à la fois, y compris face à une intervention manuelle qui prend le même verrou.
exec 9>/run/lock/chatisen-deploy.lock
flock -n 9 || die "un autre déploiement est en cours."

# 1. Drift : une modification manuelle d'un fichier suivi bloque le déploiement au lieu d'être écrasée.
drift="$(git_ status --porcelain --untracked-files=no)"
[[ -z "$drift" ]] || die "drift : fichiers suivis modifiés sur la VM (à reporter dans Git ou à annuler) :
$drift" 3

PREVIOUS="$(git_ rev-parse HEAD)"
PREVIOUS_TAG="$(env_value IMAGE_TAG)"
TARGET_TAG="sha-${TARGET:0:12}"
[[ -n "$PREVIOUS_TAG" ]] || die "IMAGE_TAG absent du .env"
if [[ "$PREVIOUS_TAG" != "sha-${PREVIOUS:0:12}" ]]; then
  log "attention, drift : IMAGE_TAG=$PREVIOUS_TAG ne correspond pas au commit ${PREVIOUS:0:12} du clone."
fi
log "actuel : ${PREVIOUS:0:12} ($PREVIOUS_TAG) -> cible : ${TARGET:0:12}"

# Un commit fait sur la VM (propre pour git status) serait abandonné par le checkout : le refuser aussi.
git_ fetch --quiet origin main || die "impossible de récupérer main."
git_ merge-base --is-ancestor "$PREVIOUS" FETCH_HEAD   || die "drift : le commit ${PREVIOUS:0:12} de la VM n'est pas dans main (à reporter par une PR)." 3

# 2. Tout récupérer avant de toucher à la production.
git_ fetch --quiet origin "$TARGET" || die "commit introuvable sur origin."
for f in compose.prod.yml compose.observability.yml compose.cloudsql.yml; do
  git_ cat-file -e "$TARGET:infra/compose/$f" || die "$f absent du commit cible : déploiement manuel requis."
done
IMAGE_TAG="$TARGET_TAG" compose pull --quiet || die "images $TARGET_TAG introuvables : rien n'a été changé."

if ! git_ diff --quiet "$PREVIOUS" "$TARGET" -- apps/api/src/db/migrations; then
  log "attention : les migrations diffèrent ; le retour à l'ancienne image peut échouer après leur application."
fi

# Bascule le clone et l'IMAGE_TAG ensemble, puis attend que les services soient sains.
apply() {
  git_ checkout --quiet --detach "$1" || return 1
  as_owner sed -i "s|^IMAGE_TAG=.*|IMAGE_TAG=$2|" .env || return 1
  compose up -d || return 1
  # Attendre caddy et ses dépendances (api, base, redis, proxy). Pas postgres-backup : son premier contrôle
  # de santé n'a lieu qu'après 5 minutes, l'attendre provoquerait un faux retour arrière.
  compose up -d --wait --wait-timeout "${WAIT_TIMEOUT:-180}" caddy || return 1
  local site
  site="$(env_value SITE_ADDRESS)"
  [[ "$site" == :* ]] || curl --fail --silent --show-error --output /dev/null --retry 5 --retry-delay 3 \
    --retry-all-errors "https://$site/api/v1/health/ready"
}

if apply "$TARGET" "$TARGET_TAG"; then
  log "OK : $TARGET_TAG en service."
  if ! git_ diff --quiet "$PREVIOUS" "$TARGET" -- infra/observability infra/coturn; then
    log "à faire à la main : infra/observability ou infra/coturn ont changé (non couverts par ce script)."
  fi
  exit 0
fi

compose ps --all --format 'table {{.Service}}\t{{.State}}\t{{.Health}}' || true
log "échec : retour à ${PREVIOUS:0:12} ($PREVIOUS_TAG)."
if apply "$PREVIOUS" "$PREVIOUS_TAG"; then
  die "déploiement de $TARGET_TAG annulé, version précédente rétablie."
fi
die "ÉCHEC DU RETOUR ARRIÈRE : intervenir sur la VM (infra/README.md)." 4
