# Rapport : alerte coturn et sauvegardes (2 décembre 2026)

> Issues #123, #42, #46 · NFR-03, NFR-06, NFR-07 · Livrable 7 (Operations) · [`infra/observability/alerts.yml`](../../infra/observability/alerts.yml)

## 1. Test de l'alerte `CoturnUnavailable`

**Règle** : `up{job="coturn"} == 0` pendant 1 minute, sévérité critique.
**Méthode** : arrêt du conteneur coturn sur la VM TURN (`docker stop`), puis lecture de l'état de la règle et de la cible dans l'API de Prometheus (sur la VM web) à intervalles réguliers, puis redémarrage. Fait hors appel réel.

| Instant (UTC) | Événement | État de la règle | Cible `coturn` |
| --- | --- | --- | --- |
| 09:58:14 | arrêt de coturn | — | — |
| 09:59:09 (+55 s) | lecture | `pending` | down |
| 10:00:26 (+2 min 12) | lecture | **`firing`** | down |
| 10:01:46 | redémarrage de coturn | — | — |
| 10:02:47 (+1 min) | lecture | **`inactive`** | up |

**Résultat** : ✅ l'alerte passe de `pending` à `firing` après la durée prévue et revient à `inactive` en moins d'une minute après le redémarrage. **Limite** : aucun destinataire d'alerte (Alertmanager, message) n'est configuré : le test prouve la détection, pas la notification. Délai de détection mesuré : entre 1 et 2 minutes. L'alerte `CallNegotiationFailureRateHigh` n'a pas été testée.

## 2. Sauvegardes (état au 2026-12-02 10:03 UTC)

- **Fichiers** (conteneur `postgres-backup`) : un `.dump.age` et son `.sha256` par exécution ; **dix archives** de 1 à 28 Ko, la dernière à 09:30 UTC, `last_success` à jour. Intervalle 6 h (`BACKUP_INTERVAL_SECONDS=21600`), rétention 7 jours.
- **Trous** : aucune sauvegarde entre le 26/11 21:30 et le 02/12 08:11, car le minuteur ne tourne que VM allumée (arrêt à minuit). Le RPO réel dépend donc de l'allumage de la VM.
- **Chiffrement** : les fichiers sont chiffrés avec la clé **publique** age ; la clé privée n'est pas sur la VM. **Le déchiffrement n'a pas été testé ici** (clé privée sur le poste de Sha).
- **Restauration automatisée** : le workflow `Backup restore test` est vert sur les exécutions du 2026-12-02 (08:18, 08:16 et 07:42 UTC).
- **À vérifier** : depuis le basculement sur Cloud SQL (Theo), la sauvegarde `pg_dump` doit cibler Cloud SQL et non l'ancien conteneur PostgreSQL ; non relevé ici.
- **Non fait** : l'exercice de restauration réel par une personne (RTO humain, #46) et la copie hors de l'hôte (#42).
