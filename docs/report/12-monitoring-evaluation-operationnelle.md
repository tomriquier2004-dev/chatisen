# 12. Monitoring et évaluation opérationnelle

> Statut : 🔴 à écrire

## Ce que ce chapitre doit établir

- Dashboards, logs, alerting (preuves de monitoring)
- Détection et investigation de pannes
- Analyse des données d'usage et de qualité ; PoC IA évalué avec une métrique (résultats mesurés, pas supposés)

## Contenu

_À rédiger._

## Runbook : sauvegarde et restauration de PostgreSQL

> Issue #9 · NFR-03, NFR-04, NFR-07 · Code : [`infra/backup/`](../../infra/backup/) · Topologie : [architecture § 8.1](../architecture.md#81-topologie-docker-compose)

### Principe

| Élément | Choix |
| --- | --- |
| Outil | `pg_dump --format=custom` (sauvegarde logique, restaurable avec `pg_restore`) |
| Chiffrement | [age](https://age-encryption.org), **asymétrique** : le serveur ne détient que la clé publique (`BACKUP_AGE_RECIPIENT`). Un attaquant qui prend le serveur ne peut pas lire les sauvegardes. |
| Planification | Service Compose `postgres-backup` : une sauvegarde au démarrage, puis toutes les 6 h (`BACKUP_INTERVAL_SECONDS`) |
| Stockage | Volume `pg-backups`, **distinct** du volume de la base `pg-data` ; fichier `chatisen-<horodatage UTC>.dump.age` + `.sha256` |
| Rétention | 7 jours (`BACKUP_RETENTION_DAYS`), purge uniquement après une sauvegarde réussie |
| Objectifs | **RPO** (perte de données max) = 6 h · **RTO** technique mesuré : 2,4 s pour 500 000 messages (déchiffrement + `pg_restore`, [rapport](../reports/backup-restore-test.md)) ; le RTO réel inclut les étapes humaines ci-dessous |
| Supervision | Healthcheck Docker : `unhealthy` si aucune sauvegarde réussie depuis 2 intervalles ; logs JSON (`backup_succeeded`, `backup_failed`) |
| Preuve | Workflow [`backup-restore.yml`](../../.github/workflows/backup-restore.yml) : sauvegarde chiffrée, restauration dans une base vierge et comparaison des données, à chaque PR qui touche `infra/backup/` et chaque lundi |

### Mise en place (une fois)

1. Sur un **poste de l'équipe** (pas le serveur), générer la paire de clés : `age-keygen -o chatisen-backup.key`. La commande affiche la clé publique (`age1…`).
2. Ranger la clé privée `chatisen-backup.key` **hors du serveur, en deux exemplaires** (gestionnaire de mots de passe de l'équipe + copie hors ligne). Perdre la clé privée = perdre toutes les sauvegardes.
3. Sur le serveur, mettre la clé publique dans `.env` : `BACKUP_AGE_RECIPIENT=age1…`. Elle n'est pas secrète.
4. `docker compose up -d postgres-backup`, puis vérifier : `docker compose logs postgres-backup` doit montrer `backup_succeeded`, et `docker compose ps` l'état `healthy` après le premier intervalle de healthcheck.

### Vérifier les sauvegardes

```bash
docker compose exec postgres-backup ls -lh /backups
docker compose exec postgres-backup sh -c 'cd /backups && sha256sum --check *.sha256'
docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q postgres-backup)"
```

### Restaurer (incident : base perdue ou corrompue)

1. **Prévenir** l'équipe et noter l'heure de début (mesure du RTO réel).
2. **Arrêter les écritures** : `docker compose stop api`. Le client affiche déjà une erreur explicite quand la base est indisponible (architecture § 10.2).
3. **Choisir la sauvegarde** : en général la plus récente, `docker compose exec postgres-backup ls -1t /backups`. Si la corruption est ancienne, prendre la dernière sauvegarde antérieure à l'incident.
4. **Copier la clé privée sur le serveur, temporairement** (par exemple dans `/run/user/$UID/age-identity`, en mémoire) avec les droits `0400`.
5. **Recréer une base vide** si le volume est perdu : `docker compose up -d postgres` (crée `chatisen` vide), attendre `healthy`.
6. **Restaurer** :
   ```bash
   docker compose run --rm -T \
     -v /run/user/$UID/age-identity:/run/secrets/age-identity:ro \
     -e RESTORE_CONFIRM=chatisen \
     --entrypoint restore.sh postgres-backup \
     /backups/chatisen-AAAAMMJJTHHMMSSZ.dump.age /run/secrets/age-identity
   ```
   **`--clean` remplace le contenu de la base cible.** Le script refuse donc de tourner si `RESTORE_CONFIRM` ne vaut pas exactement le nom de la base cible (`PGDATABASE`, ici `chatisen`) : écrire ce nom est la confirmation explicite, après avoir vérifié `PGHOST` / `PGDATABASE`. Le script vérifie ensuite l'empreinte SHA-256, déchiffre, puis lance `pg_restore --clean --if-exists --exit-on-error`. La sortie donne `duration_ms`.
7. **Supprimer la clé privée du serveur** dès la fin de la restauration.
8. **Vérifier** : `docker compose exec postgres psql -U chatisen -c 'SELECT count(*) FROM messages'`, puis `GET /api/v1/health/ready`.
9. **Rouvrir** : `docker compose start api`. Les clients se reconnectent et rattrapent par `seq` (§ 6.3) ; les messages postérieurs à la sauvegarde sont perdus (RPO). Les messages restés en file d'attente locale côté client sont renvoyés avec leur `clientMsgId`.
10. **Post-mortem** : heure de l'incident, sauvegarde utilisée, données perdues, RTO réel, cause.

### Restaurer sur un poste (exercice, sans toucher la production)

1. Sur la VM, sortir la sauvegarde et son `.sha256` du volume : `sudo docker cp chatisen-postgres-backup-1:/backups/<fichier> /tmp/rt/`, puis les rendre lisibles (`sudo chmod 644 /tmp/rt/*`).
2. Les copier sur le poste avec `gcloud compute scp --tunnel-through-iap`. À la première connexion depuis un poste, valider la clé d'hôte (`y`).
3. Démarrer une base `postgres:16-bookworm` jetable et y lancer `restore.sh` depuis l'image `postgres-backup`, avec la clé privée montée en lecture seule.
4. Comparer les compteurs, puis **supprimer** la base et les copies de la sauvegarde (poste et VM) : elle contient des données d'utilisateurs.

Durée mesurée et limites : [exercice du 2026-12-03](../reports/exercice-restauration-2026-12-03.md).

### Tester la restauration sans toucher la production

```bash
bash infra/backup/restore-test.sh                       # 500 000 messages par défaut
RESTORE_TEST_ROWS=2000000 bash infra/backup/restore-test.sh
```

Le script crée une base jetable, la peuple, la sauvegarde avec une clé age jetable, restaure dans une seconde base vierge, compare le nombre de lignes de chaque table et une empreinte MD5 du contenu des messages, puis affiche les durées. Il tourne sous Linux, macOS ou WSL avec Docker (les durées côté hôte utilisent `date +%s%N`, ou perl quand `date` ne le permet pas, comme sur macOS). Résultats et limites : [`docs/reports/backup-restore-test.md`](../reports/backup-restore-test.md).

### Limites actuelles

- **Pas encore de copie hors de l'hôte.** Le volume `pg-backups` est distinct de celui de la base, mais sur la même machine : la perte du disque ou de la VM fait tout perdre. L'hébergement est Google Cloud ([ADR-0012](../adr/0012-deploiement-et-hebergement.md)) ; la copie distante vers un bucket Cloud Storage (consigne C5 de [`prof-qa.md`](../prof-qa.md)) reste à mettre en place (#42).
- **Pas de restauration à un instant précis** (PITR / archivage WAL) : la granularité est l'intervalle de sauvegarde. Suffisant pour le périmètre du projet ; à reconsidérer si le RPO de 6 h devient inacceptable.
- **Test sur données synthétiques** : le schéma de `seed.sql` imite le § 4 de l'architecture, en attendant les vraies migrations de `apps/api`.
- **Alerte Prometheus à ajouter** quand la stack de monitoring existera (âge de la dernière sauvegarde, échecs).

## SLI, SLO et alertes de budget d'erreur (ADR-0026)

> Proposition du 2026-12-04, **à valider par l'équipe**, issue du cours SRE du professeur (SLI/SLO/SLA et MWMBR). Décision, mesures et limites : [ADR-0026](../adr/0026-slo-et-alertes-mwmbr.md). Rien n'est encore mesuré en production : les métriques (#259) et les règles doivent d'abord être déployées.

**Ce que l'on mesure (SLI)**, en proportion d'événements bons, à l'API, sur 30 jours glissants :

| SLI | Événement bon | SLO proposé |
| --- | --- | --- |
| `rest_availability` | requête HTTP sans erreur 5xx | 99,5 % (216 min de budget) |
| `rest_latency` | requête HTTP en moins de 500 ms | 99 % |
| `message_availability` | `message:send` acquitté sans erreur interne | 99,5 % |
| `message_latency` | `message:send` acquitté en moins de 500 ms | 99 % |

Pas de moyenne : une latence se juge par une part de requêtes sous un seuil (percentile). Pas de SLA : il n'y a pas de client ni de pénalité. Les refus attendus (4xx, limite de débit) ne consomment pas le budget.

**Quand on alerte (MWMBR).** Une alerte exige une fenêtre longue (la tendance) **et** une fenêtre courte (le problème est en cours) :

| Niveau | Fenêtres | Taux de consommation | Budget consommé | Gravité |
| --- | --- | --- | --- | --- |
| `Fast` | 1 h et 5 min | 14,4 | 2 % | page |
| `Medium` | 6 h et 30 min | 6 | 5 % | page |
| `Slow` | 3 j et 6 h | 1 | 10 % | ticket |

12 alertes (4 SLI × 3 niveaux), générées et testées (`infra/observability/slo/generate.py`, `promtool test rules`, 9 scénarios dont « une minute de panne ne déclenche rien » et « l'alerte s'éteint à la fin de l'incident »). **Limite** : il n'y a ni Alertmanager ni destinataire : une alerte passe en `firing` dans Prometheus mais personne n'est prévenu.

## Runbook : budget d'erreur consommé (SLO)

> Écrit à partir de la configuration et des tests ; **non déroulé en incident réel**. Les commandes `docker compose` se lancent sur la VM web (`gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap`), dans `infra/compose` ; `gh` et `curl` depuis votre poste.

**Déclencheur.** Une alerte `*BurnFast` ou `*BurnMedium` (page), ou `*BurnSlow` (ticket), avec les étiquettes `sli` et `slo`. Prometheus s'ouvre par tunnel SSH sur `127.0.0.1:9090` (il n'est pas publié).

**1. Vérifier (état sain contre état dégradé).**

| Vérification | Sain | Dégradé |
| --- | --- | --- |
| `curl -s https://dc-ops.isen.fedyna.fr/api/v1/health/ready` | `{"status":"ready","checks":{"postgres":"up","redis":"up"}}` | code 503, ou `down` sur postgres ou redis |
| Prometheus : `slo:rest_availability:error_ratio_rate5m` | proche de 0 | au-dessus de 0,072 (seuil `Fast`) |
| `topk(5, sum by (route) (rate(chatisen_http_requests_total{status_class="5xx"}[15m])))` | aucune série | une ou deux routes dominent : c'est là qu'il faut chercher |
| `histogram_quantile(0.99, sum by (le) (rate(chatisen_http_request_duration_seconds_bucket{route!~"/metrics\|/api/v1/health/.*\|unmatched"}[15m])))` | moins de 0,3 s (mesuré : 230 ms au pire en profil réaliste) | plus de 0,5 s |
| `sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml ps` | tous `healthy` | un service `unhealthy` ou redémarré |
| `gh run list --workflow deploy.yml --limit 3` (depuis votre poste) | pas de déploiement juste avant l'alerte | un déploiement réussi quelques minutes avant |

**2. Atténuer, du moins risqué au plus risqué.**

1. **Un déploiement précède l'incident** : relancer le workflow `Deploy` avec `sha` = le commit précédent (retour arrière, ADR-0025 ; **mécanisme jamais essayé**).
2. **Un seul service est défaillant** (voir `ps`) : `sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml restart <service>` pour ce service seulement. Redémarrer Redis remet à zéro les compteurs de limite de débit.
3. **Latence qui monte avec un processeur bas** : suspecter le pool de 10 connexions PostgreSQL (hypothèse du test de charge, non confirmée). Pas de correctif à chaud : réduire la charge ; changer le pool demande un déploiement.

**À ne jamais faire** : `docker compose down -v` (efface les volumes, donc les sauvegardes locales), tout redémarrer d'un coup (le rush de reconnexions des clients aggrave la panne, c'est le *thundering herd* du cours), modifier le `.env` sans le noter, corriger à la main un fichier suivi par Git sur la VM (le déploiement par la CI refuserait ensuite : dérive).

**3. Escalader.** Accuser réception sous 5 minutes (cible du cours, **aucun outil ne la mesure ici**). Sans atténuation au bout de 15 minutes : appeler la personne du domaine, Infra (Sha) pour la VM, le réseau et Cloud SQL, Messagerie (Théo) pour le code de l'API, Appels (Mathys) pour coturn.

**4. Après.** Compte rendu sans recherche de coupable dans `docs/reports/` : chronologie, cause, ce qui a mesuré l'incident (MTTD, MTTM, MTTR), correctif durable.

