#!/usr/bin/env bash
# Sain si la dernière sauvegarde réussie date de moins de deux intervalles, et, quand la copie hors de l'hôte est
# activée (BACKUP_GCS_BUCKET, issue #42), si le dernier envoi complet au bucket aussi.
set -euo pipefail

interval="${BACKUP_INTERVAL_SECONDS:-21600}"
marker="${BACKUP_DIR:-/backups}/last_success"

[[ -f "$marker" ]] || exit 1
age_s=$(($(date -u +%s) - $(<"$marker")))
((age_s < 2 * interval))

if [[ -n "${BACKUP_GCS_BUCKET:-}" ]]; then
  offsite="${BACKUP_DIR:-/backups}/last_offsite_success"
  [[ -f "$offsite" ]] || exit 1
  ((($(date -u +%s) - $(<"$offsite")) < 2 * interval))
fi
