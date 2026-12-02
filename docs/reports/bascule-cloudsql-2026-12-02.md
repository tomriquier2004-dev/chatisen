# Rapport : bascule de la base de production vers Cloud SQL (2 décembre 2026)

> Issues #179, #190 · NFR-03, NFR-04, NFR-07 · ADR : [`0017`](../adr/0017-base-de-donnees-cloud-sql.md), [`0021`](../adr/0021-secrets-identites-iam.md) · Mode d'emploi : [`infra/README.md`](../../infra/README.md) (« Basculer la base vers Cloud SQL »), [`infra/terraform/README.md`](../../infra/terraform/README.md) (« Cloud SQL »)

## Objectif

Sortir la base PostgreSQL de la VM applicative (consigne de l'encadrant, `docs/prof-qa.md`) : l'API de production doit utiliser l'instance Cloud SQL `chatisen-pg`, joignable seulement par IP privée et seulement par le Cloud SQL Auth Proxy, sans perte de données.

## Méthode

- Instance, réseau privé, rôle `roles/cloudsql.client` du compte `chatisen-vm` et scope `cloud-platform` de la VM créés par Terraform (#175, #189), appliqués depuis le poste de THEO.
- Tests de connexion depuis la VM (session SSH par IAP) avec des conteneurs `postgres:16` temporaires et le proxy `cloud-sql-proxy:2.28.0-alpine` (épinglé par digest).
- Bascule selon le runbook de `infra/README.md` : proxy seul, arrêt de l'API, copie `pg_dump | psql`, comparaison des comptes de lignes, redémarrage avec `compose.cloudsql.yml`.
- L'IP privée, l'identifiant du projet et le mot de passe ne sont pas consignés (dépôt public).

## Résultats

| Vérification | Résultat | Source |
| --- | --- | --- |
| Instance sans IP publique | ✅ une seule adresse, de type `PRIVATE` ; `ipv4Enabled: false` | `gcloud sql instances describe` |
| Connexion directe sans certificat client, `ssl_mode = TRUSTED_CLIENT_CERTIFICATE_REQUIRED` seul | ❌ **acceptée** (`select 1` → `1`) | `psql "sslmode=require"` depuis la VM |
| Même test après `connector_enforcement = REQUIRED` (#189) | ✅ refusée : `timeout expired` (`connect_timeout=10`) | idem |
| Connexion via le Cloud SQL Auth Proxy, identité du compte `chatisen-vm` | ✅ `1` (« Authorizing with Application Default Credentials ») | `psql` vers le proxy |
| Copie de la base locale vers Cloud SQL | ✅ sans erreur (`ON_ERROR_STOP=1`) | `pg_dump` vers `psql` |
| Comptes de lignes avant / après (`users`, `conversations`, `messages`) | ✅ 3 utilisateurs, 4 conversations, 6 messages des deux côtés | requête `count(*)` sur chaque base |
| API redémarrée sur Cloud SQL | ✅ `api` et `cloudsql-proxy` « Healthy » | `docker compose ps` |
| Fonctionnement vu par un utilisateur | ✅ connexion et historique des conversations présents | navigateur, déclaré par THEO |

## Interruption de service

- API arrêtée de **10:05 à 10:28** (heure de Paris), soit environ 23 minutes, alors que la bascule elle-même ne demande qu'environ une minute.
- Causes : (1) `CLOUDSQL_PASSWORD` du `.env` contenait une autre valeur que le mot de passe de l'utilisateur Cloud SQL (16 caractères au lieu de 32) ; la copie a échoué (`password authentication failed`) **après** l'arrêt de l'API ; (2) la session SSH s'est reconnectée et les raccourcis `$P` / `$C` ont été perdus, si bien que la commande de retour arrière a d'abord échoué (`no configuration file provided`).
- Aucune donnée perdue : rien n'avait été écrit dans Cloud SQL, la base locale était intacte et l'API a été relancée dessus avant de recommencer.
- Corrections apportées au runbook : tester la connexion au proxy avec le mot de passe du `.env` **avant** d'arrêter l'API ; commandes écrites en entier, sans raccourci ; `sudo` pour lire le `.env` (fichier `600` d'un autre utilisateur).

## Limites

- Volume très faible (3 utilisateurs, 6 messages) : la durée de copie mesurée ne dit rien d'une base réelle.
- Le test « connexion directe refusée » se termine par un délai dépassé, pas par un refus explicite ; il est comparé au même test avant le correctif, qui répondait immédiatement.
- Le PostgreSQL local reste démarré pour le retour arrière ; il ne reçoit plus les écritures. Un retour arrière perdrait les écritures faites depuis la bascule.
- Cloud SQL est désormais la base de production : l'arrêter (`activation_policy = NEVER`) coupe le site. Le coût continu (`db-f1-micro`, disque 10 Go, sauvegardes) n'est pas encore relevé sur la facturation.
