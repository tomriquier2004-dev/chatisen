# Infrastructure ChatISEN

Mode d'emploi de l'hôte de déploiement et du contenu de `infra/`. Décisions : [ADR-0012](../docs/adr/0012-deploiement-et-hebergement.md) (hébergement) et [ADR-0016](../docs/adr/0016-point-d-entree-caddy-et-ports-turn.md) (point d'entrée, ports).

## L'hôte

| Élément | Valeur |
| --- | --- |
| Fournisseur | Google Cloud, Compute Engine (essai gratuit : crédit de 269 € jusqu'au 22 février 2027) |
| VM | `chatisen-prod`, zone `europe-west1-b`, `e2-standard-2` (2 vCPU, 8 Go), Debian 12, amd64 |
| IP publique | adresse statique réservée `chatisen-ip` (région `europe-west1`) |
| Nom de domaine | `dc-ops.isen.fedyna.fr` (un seul nom, pas de sous-domaine) |
| Étiquette réseau | `chatisen` (les règles de pare-feu applicatives ciblent cette étiquette) |
| VM TURN | `chatisen-turn`, même zone, `e2-medium` (`e2-small` jusqu'au 03/12/2026), Debian 12, 20 Go, IP statique dédiée `chatisen-turn-ip`, étiquette `chatisen-turn` ; créée par Terraform le 2026-12-02 (`infra/terraform/turn.tf`), coturn dessus (voir « Coturn sur une VM dédiée ») |
| Base de données | Cloud SQL `chatisen-pg` (PostgreSQL 16, `db-f1-micro`, IP privée), utilisée par l'API depuis le basculement de Theo (voir « Basculer la base vers Cloud SQL ») ; le PostgreSQL du Compose reste démarré comme filet de sécurité |

**La VM est éteinte par défaut.** On l'allume pour travailler et on l'éteint ensuite : un calendrier d'instance l'arrête aussi chaque nuit à 00h00 (Paris), **les deux VM** (web et TURN). Éteinte, une VM ne coûte que son disque et son IP. Cloud SQL, lui, reste facturé tant qu'il est allumé. Le load balancer web (`infra/terraform/lb.tf`) est facturé VM éteintes ou non, tant que sa règle de transfert existe ; pour l'arrêter hors séance : `terraform apply -var="web_load_balancer=false"` (l'IP revient sur la VM, voir [`terraform/README.md`](terraform/README.md#load-balancer-lbtf)) (voir [`architecture.md`](../docs/architecture.md) § 8.3 et l'[ADR-0018](../docs/adr/0018-terraform-et-load-balancer-gcp.md)). **Éteinte, la VM TURN fait échouer les appels qui ont besoin du relais** : l'allumer avant un test d'appel ou une démonstration.

## Obtenir l'accès (une seule fois)

Sha ou Tom (administrateurs IAM du projet) ajoutent ton compte Google dans IAM avec deux rôles : « Administrateur d'instances Compute (v1) » (démarrer, arrêter) et « Connexion au système d'exploitation Compute » (SSH par OS Login). Ces rôles ne donnent accès ni à la facturation ni à l'administration IAM. Communique à Sha l'adresse du compte Google à utiliser **en privé** : elle ne s'écrit pas dans le dépôt.

## Se connecter

1. Installer le SDK : `winget install Google.CloudSDK` (Windows), puis rouvrir le terminal.
2. `gcloud auth login` avec le compte Google qui a reçu l'accès au projet.
3. `gcloud config set project <ID_PROJET>`. L'identifiant du projet se demande à Sha, il n'est pas dans le dépôt.

Ne jamais créer ni commiter de clé JSON de compte de service, de mot de passe ou de jeton.

**Depuis un autre appareil** (second PC, poste d'un binôme) : mêmes trois étapes, avec le même compte Google. Aucune clé à copier : `gcloud compute ssh` crée et enregistre lui-même une clé pour cet appareil via OS Login. Ne jamais déplacer une clé privée d'un appareil à l'autre. Le nom d'utilisateur Linux sur la VM est dérivé du compte Google (par exemple `prenom_nom_gmail_com`), il est affiché à la première connexion.

**Sans installer `gcloud`** : dans la console Google Cloud, Compute Engine puis Instances, le bouton « SSH » de la ligne `chatisen-prod` ouvre un terminal dans le navigateur. Il demande les mêmes rôles et sert aussi quand le réseau local bloque le port 22.

## Commandes courantes

Voir l'état :

```powershell
gcloud compute instances list --format="table(name,zone.basename(),status)"
```

Allumer, puis se connecter (la connexion SSH passe par OS Login, sans clé à gérer) :

```powershell
gcloud compute instances start chatisen-prod --zone=europe-west1-b
```

```powershell
gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap
```

Éteindre en fin de session :

```powershell
gcloud compute instances stop chatisen-prod --zone=europe-west1-b
```

Lire l'IP publique :

```powershell
gcloud compute addresses describe chatisen-ip --region=europe-west1 --format="value(address)"
```

**Règle d'équipe** : celui qui allume éteint. L'astreinte de la semaine vérifie chaque soir que la VM est éteinte. Dans les commandes PowerShell, mettre entre guillemets tout argument qui contient une virgule.

Sur la VM, les commandes Docker de ce document s'écrivent avec `sudo` (`sudo docker ...`).

## Crédit, coûts et arrêt automatique

- **Lire le crédit restant** : console Google Cloud, Facturation, vue d'ensemble : la carte « Welcome credit » affiche le crédit restant et les jours restants. Une alerte de budget prévient par e-mail aux seuils de 25, 50, 75 et 90 % de 135 € ; elle ne coupe rien.
- **Ne jamais cliquer sur « Mettre à niveau »** : le compte reste en essai gratuit, rien n'est facturé tant qu'on ne passe pas à un compte payant (indication de la console).
- **Éteinte, la VM coûte encore** son disque et son IP statique, sur le crédit. L'arrêt économise le calcul seulement. Le load balancer web, lui, est facturé tant que sa règle de transfert existe (0,025 $ par heure d'après la page de tarifs de GCP, à confirmer dans le calculateur).
- **Arrêt automatique de 00h00** : il a été configuré par Sha et reste à vérifier le premier soir (ADR-0012). Pour une séance qui dépasse minuit (mesures, répétition de démo), suspendre le calendrier d'instance dans la console avant la séance (Compute Engine, calendriers d'instance : l'intitulé exact est à vérifier), puis le réactiver. Après un arrêt automatique, rallumer la VM à la main.
- Une VM éteinte ne fait ni sauvegarde, ni collecte de métriques, ni déploiement : l'allumer avant toute séance de mesure ou de déploiement.
- La VM TURN (`e2-medium`) et Cloud SQL (`db-f1-micro`) consomment aussi le crédit ; leurs tarifs n'ont pas été relevés dans ce document (à lire dans la console).

## Ports

La source de vérité est le pare-feu GCP ; en cas d'écart, corriger ce tableau.

```powershell
gcloud compute firewall-rules list --format="table(name,direction,sourceRanges.list(),allowed[].map().firewall_rule().list(),targetTags.list())"
```

| Port | Protocole | Règle GCP | Usage | État |
| --- | --- | --- | --- | --- |
| 80, 443 | TCP | `chatisen-web` | Caddy : HTTP (redirection, validation du certificat), HTTPS et interface `/grafana/` | ouvert à Internet |
| 3478 | UDP et TCP | `chatisen-turn` (étiquette de la **VM TURN**) | coturn | ouvert ; coturn écoute depuis le 2026-12-02 (STUN prouvé depuis Internet) |
| 5349 | TCP | _retiré de `chatisen-turn` par Terraform_ | coturn en TLS | fermé (ADR-0016) |
| 49152-49252 | UDP | `chatisen-turn` (VM TURN) | relais média de coturn | ouvert ; UDP 49200 reçu sur la VM TURN, 49300 non ([rapport](../docs/reports/tests-turn-2026-12-02.md)) |
| 22 | TCP | `chatisen-ssh-iap` | SSH (OS Login, clé) par IAP | restreint à `35.235.240.0/20` ; `default-allow-ssh` supprimée le 2026-11-26 ([rapport](../docs/reports/ssh-iap-et-rollback-2026-11-26.md)) |
| ICMP | | `default-allow-icmp` | ping | ouvert |
| tout | TCP/UDP | `default-allow-internal` | réseau interne `10.128.0.0/9` | interne seulement |
| 3389 | TCP | _supprimée le 25/11/2026_ | RDP | fermé |
| 9641 | TCP | aucune règle dédiée : couvert par `default-allow-internal` | Prometheus (VM web) → coturn `/metrics` (IP privée de la VM TURN) | VPC privé ; fermé depuis Internet (vérifié) ; une règle `chatisen-turn-metrics` limitée à la VM web reste à créer |

Jamais publiés directement sur une IP/port public : PostgreSQL (5432), Redis (6379), l'API (3000), Grafana (3000), Prometheus (9090) et les métriques coturn (9641) ; Loki n'est pas déployé. Les ports hôte Grafana et Prometheus restent liés à `127.0.0.1`. Seule l'interface Grafana est accessible via Caddy en HTTPS sur `/grafana/` (authentification native Grafana). Prometheus n'a aucune route publique et reste accessible localement sur la VM ou par tunnel SSH, conformément à l'[ADR-0024](../docs/adr/0024-acces-public-grafana-prometheus.md). Aucun port GCP supplémentaire n'est ouvert.

## Restreindre le SSH avec IAP (fait le 2026-11-26)

Avant le 2026-11-26, `default-allow-ssh` laissait le port 22 ouvert à tout Internet ; elle est supprimée et **toutes les connexions SSH passent par IAP** (`--tunnel-through-iap`). Procédure, à rejouer pour un nouveau membre ou un nouveau projet. Avec IAP (Identity-Aware Proxy), le SSH passe par un tunnel de Google authentifié par le compte Google : le port 22 n'est alors ouvert qu'aux adresses de Google (`35.235.240.0/20`). Les runners GitHub ont des adresses variables, impossibles à lister : IAP règle aussi ce point pour le futur déploiement.

Respecter cet ordre, sinon on se verrouille dehors. Les étapes 1 à 4 s'ajoutent sans rien casser ; seule la 5 ferme l'accès actuel.

1. et 2. Activer l'API IAP et autoriser les adresses de Google sur le port 22 : fait par Terraform ([`terraform/network.tf`](terraform/network.tf), ressources `google_project_service.iap` et `google_compute_firewall.ssh_iap`), plus à la main.

3. Sha ou Tom donnent à chaque membre le rôle « Utilisateur de tunnel sécurisé par IAP » (`roles/iap.tunnelResourceAccessor`), un compte à la fois :

```powershell
gcloud projects add-iam-policy-binding <ID_PROJET> --member="user:<COMPTE_GOOGLE>" --role="roles/iap.tunnelResourceAccessor"
```

Le tunnel ne suffit pas : la VM tourne avec le compte de service `chatisen-vm`, et OS Login refuse alors la clé (« Server refused our key ») tant que le membre n'a pas aussi « Utilisateur du compte de service » sur ce compte, en plus de « Connexion au système d'exploitation Compute » (constaté le 26/11/2026) :

```powershell
gcloud iam service-accounts add-iam-policy-binding chatisen-vm@<ID_PROJET>.iam.gserviceaccount.com --member="user:<COMPTE_GOOGLE>" --role="roles/iam.serviceAccountUser"
gcloud projects add-iam-policy-binding <ID_PROJET> --member="user:<COMPTE_GOOGLE>" --role="roles/compute.osLogin"
```

4. **Chacun** teste la connexion par le tunnel :

```powershell
gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap
```

5. Fait le 26/11/2026 : `default-allow-ssh` est supprimée. Ne pas la recréer, ni à la main ni dans Terraform.

Fermeture prouvée le 26/11/2026 ([rapport](../docs/reports/ssh-iap-et-rollback-2026-11-26.md)) : depuis un réseau qui laisse sortir le port 22 (`github.com:22` ouvert), nmap voit le port 22 de la VM `filtered` (le pare-feu ne répond pas) ; les `closed` vus sur d'autres ports venaient du réseau de test (voir le rapport). Les commandes `gcloud compute ssh` de ce document passent par `--tunnel-through-iap`. Reste à vérifier : le bouton « SSH » de la console, qui devrait fonctionner car il se connecte depuis des adresses de Google.

## Tester les ports et le TLS du point d'entrée (sans application)

Prépare cette séance : la VM allumée coûte quelques centimes de l'heure, on éteint dès que les preuves sont prises.

1. Allumer la VM et s'y connecter (commandes ci-dessus).
2. Sur la VM, récupérer les fichiers (tant que la branche n'est pas fusionnée, ajouter `-b <branche>`) :

```bash
git clone --depth 1 https://github.com/tomriquier2004-dev/chatisen && cd chatisen/infra/compose
```

3. **Valider la configuration** avant de démarrer. Cette étape n'a pas encore été exécutée par l'auteur du fichier : si elle échoue, corriger `infra/caddy/Caddyfile.ports-test` :

```bash
sudo docker run --rm -e SITE_ADDRESS=:80 -v "$PWD/../caddy/Caddyfile.ports-test:/etc/caddy/Caddyfile:ro" caddy:2.11.9-alpine caddy validate --config /etc/caddy/Caddyfile
```

4. Démarrer :

```bash
sudo docker compose -f compose.ports-test.yml up -d
```

5. **Depuis un réseau extérieur à la VM** (ton PC, idéalement aussi le téléphone en 4G), avec `<IP>` l'IP publique :

```powershell
Test-NetConnection <IP> -Port 80
```

```powershell
curl.exe -i http://<IP>/api/v1/health/live
```

```powershell
curl.exe -k -i https://<IP>
```

6. **Prouver la fermeture** : les ports non listés comme ouverts doivent échouer. Un port bloqué par le pare-feu ne répond pas (délai dépassé) ; un port autorisé mais sans service refuse tout de suite la connexion. Cette différence est la preuve que le pare-feu fait son travail.

```powershell
Test-NetConnection <IP> -Port 3389
```

Faire de même pour 5432, 6379, 3000 et 9090. Garder les sorties pour le rapport (`docs/reports/`), sans secret.

7. **Avec le nom de domaine**, seulement quand `nslookup dc-ops.isen.fedyna.fr` renvoie l'IP de la VM (Let's Encrypt limite les validations échouées) :

```bash
sudo SITE_ADDRESS=dc-ops.isen.fedyna.fr docker compose -f compose.ports-test.yml up -d --force-recreate
```

```powershell
curl.exe -i https://dc-ops.isen.fedyna.fr/api/v1/health/live
```

8. **Nettoyer et éteindre** :

```bash
sudo docker compose -f compose.ports-test.yml down
```

Le test des ports UDP du relais TURN (49152-49252) se fera avec coturn déployé, par Mathys.

## Déployer le squelette (J1)

> **État de la production au 2026-12-02** : depuis le basculement sur Cloud SQL, toutes les commandes `docker compose` de la VM web utilisent **les trois fichiers** `-f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml` ; sans le troisième, l'API repart sur le PostgreSQL local. Le `.env` contient aussi les variables `CLOUDSQL_*` et `MICROSOFT_*`. Le dépôt de la VM doit être sur **le même commit** que les images (`IMAGE_TAG`). Les commandes ci-dessous décrivent le squelette J1 seul (`compose.prod.yml`) ; pour la production actuelle, y ajouter les deux autres fichiers.

Périmètre validé avec Tom : la CI **construit et publie les images** dans GHCR (workflow `images.yml`), et la VM est déployée **à la main** avec `docker compose`. Depuis le 2026-12-03, un déploiement lancé par la CI est écrit (section suivante), pas encore activé. Décision : [ADR-0022](../docs/adr/0022-registre-ghcr-et-deploiement-manuel-j1.md).

**Testé** : en local, en HTTP (`SITE_ADDRESS=:80`), avec les images construites par `compose.build.yml` : les quatre services passent à « healthy », la page et `/api/v1/health/ready` répondent par Caddy, l'inscription et la connexion réussissent, `/metrics` n'est pas servi, et seul Caddy publie des ports. **Pas encore testé sur la VM** : le certificat HTTPS, le téléchargement des images depuis GHCR et les sauvegardes chiffrées.

**Prérequis** : VM allumée, `nslookup dc-ops.isen.fedyna.fr` renvoie l'IP de la VM (sinon Caddy n'obtient pas de certificat et Let's Encrypt limite les essais ratés), les images sont **publiques** dans GHCR (réglage « Package visibility » à faire une fois par le propriétaire du dépôt), le dépôt est cloné sur la VM.

1. Préparer les variables, hors dépôt, en lecture seule pour son propriétaire :

```bash
cd chatisen/infra/compose && cp .env.example .env && chmod 600 .env
```

Renseigner dans `.env` : `POSTGRES_PASSWORD` (`openssl rand -hex 24`, sans caractère spécial), `JWT_SECRET` (`openssl rand -base64 48`), `TURN_SHARED_SECRET` (`openssl rand -hex 32` ; **le même** que celui de coturn, à remplacer quand coturn est déployé, #117) et `TURN_URLS` (déjà renseignée dans `.env.example`), `BACKUP_AGE_RECIPIENT` (clé **publique** age ; la clé privée n'est jamais sur la VM) et `IMAGE_TAG` (`sha-<12 premiers caractères du commit>` déployé, relevé dans l'onglet Packages ou dans le journal du workflow `Images`). Facultatif : la connexion Microsoft (ADR-0020) n'est active que si `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` et `MICROSOFT_REDIRECT_URI` sont présentes ensemble dans `.env` (à décommenter depuis `.env.example`, jamais laissées vides) ; vérification : `curl -s https://dc-ops.isen.fedyna.fr/api/v1/auth/providers` doit répondre `"microsoft":true`.

2. Télécharger les images, puis démarrer :

```bash
sudo docker compose -f compose.prod.yml pull
```

```bash
sudo docker compose -f compose.prod.yml up -d
```

3. Vérifier : tous les services doivent être « healthy », puis tester depuis l'extérieur.

```bash
sudo docker compose -f compose.prod.yml ps
```

```powershell
curl.exe -i https://dc-ops.isen.fedyna.fr/api/v1/health/ready
```

Ouvrir ensuite `https://dc-ops.isen.fedyna.fr` : le cadenas doit être présent (le client exige un contexte sécurisé, issue #12), créer un compte et envoyer un message.

4. **Mettre à jour** : `git checkout <sha>` du commit dont on déploie les images (le `Caddyfile` et `compose.prod.yml` viennent du clone, pas de l'image), régler `IMAGE_TAG` sur `sha-<12 premiers caractères de ce commit>`, puis `pull` et `up -d`. **Retour arrière** : refaire les deux avec l'ancien commit ; changer seulement `IMAGE_TAG` ne ramène pas la configuration. Journaux : `sudo docker compose -f compose.prod.yml logs -f api caddy`.

5. **Secours si GHCR est indisponible** : construire sur la VM avec l'override de build (`IMAGE_TAG` reste obligatoire pour le Compose : n'importe quelle valeur, par exemple `local`).

```bash
sudo IMAGE_TAG=local docker compose -f compose.prod.yml -f compose.build.yml up -d --build
```

## Déployer depuis GitHub Actions

Décision : [ADR-0025](../docs/adr/0025-deploiement-lance-par-la-ci.md). **En service**, essayé les 3 et 4/12/2026 (déploiement, refus sur drift, retour arrière) ; les deux étapes de préparation ci-dessous sont faites (`deploy.tf` appliqué, les trois secrets existent dans l'environnement `prod`).

Activation (une seule fois) :

1. Un administrateur IAM applique [`terraform/deploy.tf`](terraform/deploy.tf) (voir `terraform/README.md` pour `TF_VAR_db_password`), puis lit `terraform output deploy_wif_provider` et `terraform output deploy_service_account`.
2. Le propriétaire du dépôt crée trois secrets dans l'environnement `prod` (Settings, Environments) : `GCP_PROJECT_ID`, `GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`.

Déployer : allumer la VM, attendre que le workflow `Images` du commit soit vert, puis Actions, `Deploy`, « Run workflow » sur `main` (champ `sha` vide = dernier commit), et approuver. En ligne de commande : `gh workflow run deploy.yml --ref main`. Retour arrière volontaire : relancer avec l'ancien SHA.

Le script [`deploy/deploy.sh`](deploy/deploy.sh) s'arrête si un fichier suivi par Git a été modifié sur la VM, ou si son commit n'est pas dans `main` (drift) : reporter la modification dans une PR, ou l'annuler. Il ne déploie ni la VM TURN, ni la supervision, ni le `.env`.

## Basculer la base vers Cloud SQL

Décision : [ADR-0017](../docs/adr/0017-base-de-donnees-cloud-sql.md). L'instance est créée par Terraform (`infra/terraform/sql.tf`) ; l'override [`compose/compose.cloudsql.yml`](compose/compose.cloudsql.yml) ajoute le **Cloud SQL Auth Proxy** et y branche l'API et les sauvegardes. **Fait sur la VM le 2026-12-02** ([rapport](../docs/reports/bascule-cloudsql-2026-12-02.md)) : depuis, toute commande `docker compose` de la VM doit inclure `-f compose.cloudsql.yml`, sinon l'API repart sur l'ancienne base locale.

**Prérequis** : `terraform apply` de `sql.tf` et `iam.tf` fait (instance `RUNNABLE`, `ssl_mode` `TRUSTED_CLIENT_CERTIFICATE_REQUIRED`, rôle `roles/cloudsql.client` sur `chatisen-vm`, scope `cloud-platform` sur la VM) ; dans `.env` : `CLOUDSQL_INSTANCE` (`gcloud sql instances describe chatisen-pg --format="value(connectionName)"`) et `CLOUDSQL_PASSWORD` (la valeur de `TF_VAR_db_password`). La bascule coupe l'API quelques minutes : la faire hors démonstration.

Toutes les commandes se lancent sur la VM, dans le dossier `infra/compose` du clone de déploiement (`sudo docker compose ls` donne son chemin). Raccourcis : `P="-f compose.prod.yml"`, `C="-f compose.prod.yml -f compose.cloudsql.yml"` ; ils sont perdus si la session SSH se reconnecte : les redéfinir, ou écrire les commandes en entier. Le `.env` est en `600` : le lire avec `sudo`. Si la VM tourne aussi avec la supervision (`sudo docker compose ls` montre `compose.observability.yml`), ajouter `-f compose.observability.yml` à `P` et à `C`, sinon l'API sort du réseau de Prometheus.

1. Démarrer le proxy seul, vérifier qu'il est « healthy », puis **tester le mot de passe du `.env` avant de couper l'API** (attendu : `1`) :

```bash
sudo docker compose $C up -d cloudsql-proxy && sudo docker compose $C ps cloudsql-proxy
sudo docker run --rm --network chatisen_default -e PGPASSWORD="$(sudo grep ^CLOUDSQL_PASSWORD= .env | cut -d= -f2-)" \
  postgres:16 psql "host=cloudsql-proxy user=chatisen dbname=chatisen" -c "select 1;"
```

2. Arrêter l'API (plus aucune écriture), puis copier la base locale vers Cloud SQL :

```bash
sudo docker compose $P stop api
sudo docker compose $P exec -T postgres pg_dump -U chatisen -d chatisen --no-owner --no-privileges \
  | sudo docker run --rm -i --network chatisen_default -e PGPASSWORD="$(sudo grep ^CLOUDSQL_PASSWORD= .env | cut -d= -f2-)" \
      postgres:16 psql "host=cloudsql-proxy user=chatisen dbname=chatisen" -v ON_ERROR_STOP=1 -q
```

3. Comparer les deux bases : les nombres doivent être identiques.

```bash
Q="select (select count(*) from users) u, (select count(*) from conversations) c, (select count(*) from messages) m;"
sudo docker compose $P exec -T postgres psql -U chatisen -d chatisen -c "$Q"
sudo docker run --rm --network chatisen_default -e PGPASSWORD="$(sudo grep ^CLOUDSQL_PASSWORD= .env | cut -d= -f2-)" \
  postgres:16 psql "host=cloudsql-proxy user=chatisen dbname=chatisen" -c "$Q"
```

4. Redémarrer l'API sur Cloud SQL, puis vérifier `healthy`, `/api/v1/health/ready`, la connexion et l'historique d'une conversation :

```bash
sudo docker compose $C up -d && sudo docker compose $C ps
```

5. Prouver que la connexion directe est refusée et que l'instance n'a pas d'IP publique (preuves pour le rapport) : voir `infra/terraform/README.md`, section Cloud SQL, et `gcloud sql instances describe chatisen-pg --format="value(ipAddresses)"` (une seule adresse, de type `PRIVATE`).

**Retour arrière** : `sudo docker compose $P up -d`. L'API revient au PostgreSQL local, qui est resté démarré ; les écritures faites entre-temps dans Cloud SQL ne sont pas recopiées. Le conteneur `postgres` local ne sera retiré de `compose.prod.yml` qu'après une période sans retour arrière, par une PR dédiée.

## Copie des sauvegardes vers Cloud Storage

Décision : [ADR-0027](../docs/adr/0027-copie-des-sauvegardes-vers-cloud-storage.md) (issue #42). **En service depuis le 2026-12-10** (étapes 1 à 4 faites, [rapport](../docs/reports/copie-sauvegardes-gcs-2026-12-10.md)) ; la restauration depuis le bucket (étape 5) **n'est pas testée**. Tant que `BACKUP_GCS_BUCKET` est vide, rien ne change (journal `backup_offsite_disabled`).

Procédure d'activation (déjà déroulée, à refaire sur un nouveau projet ou une nouvelle VM) :

1. **Créer le bucket et le droit d'écriture** (fait le 2026-12-10 ; à refaire seulement sur un nouveau projet), depuis `infra/terraform` sur un `main` à jour (`terraform init` comme dans [`terraform/README.md`](terraform/README.md), `TF_VAR_db_password` défini avec n'importe quelle valeur) :

   ```powershell
   terraform plan "-target=google_storage_bucket.backups" "-target=google_storage_bucket_iam_member.vm_backup_writer" "-out=backup.tfplan"
   ```

   Attendu : `2 to add, 0 to change, 0 to destroy`. Puis :

   ```powershell
   terraform apply "backup.tfplan"
   ```

   Ne pas commiter `backup.tfplan`. Droits nécessaires : `roles/storage.admin` sur le projet.
2. **Déployer** le commit fusionné (workflow `Deploy`), VM allumée, une fois le workflow `Images` vert : c'est lui qui apporte la nouvelle image et le nouveau Compose.
3. **Sur la VM** (session SSH par IAP), dans `infra/compose`, ajouter le nom du bucket au `.env` (valeur : `terraform output -raw backup_bucket`), puis recréer le seul service de sauvegarde :

   ```bash
   echo 'BACKUP_GCS_BUCKET=<nom du bucket>' | sudo tee -a .env >/dev/null
   sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml up -d --no-deps postgres-backup
   ```

4. **Vérifier** : le démarrage lance une sauvegarde, et les sauvegardes locales encore gardées partent avec elle.

   ```bash
   sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml logs --tail=30 postgres-backup
   ```

   Attendu : `backup_succeeded` puis des `backup_offsite_succeeded`, aucun `backup_offsite_failed`. Depuis un poste autorisé : `gcloud storage ls -l gs://<nom du bucket>/postgres/`.
5. **Prouver la restauration depuis le bucket** ([runbook](../docs/technical-report/12-monitoring-evaluation-operationnelle.md#restaurer-depuis-le-bucket-vm-perdue)), consigner le résultat dans `docs/reports/`, puis mettre à jour les documents qui notent encore #42 comme non fait.

**Désactiver** : vider `BACKUP_GCS_BUCKET` dans `.env` et recréer le service. Le bucket et ses objets restent.

## Accéder aux interfaces de supervision

Grafana est publiée par Caddy sur le nom d'hôte existant, sans nouveau sous-domaine ni ouverture de port GCP :

- Grafana : https://dc-ops.isen.fedyna.fr/grafana/ — authentification native Grafana ; les inscriptions sont désactivées.
- Prometheus : aucune URL publique. Accès depuis la VM via `http://127.0.0.1:9090` ou par tunnel SSH.

Les ports hôte restent liés à `127.0.0.1` (Grafana 3000, Prometheus 9090). La datasource provisionnée de Grafana utilise `http://prometheus:9090` sur le réseau Docker privé ; elle ne repasse pas par Internet ni par Caddy.

**Accès de secours par tunnel SSH** (si Caddy est indisponible) :

```powershell
gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap -- -L 3000:localhost:3000 -L 9090:localhost:9090
```

Puis ouvrir `http://localhost:3000` et `http://localhost:9090`.

## Dépannage

| Symptôme | Cause probable | Que faire |
| --- | --- | --- |
| `gcloud` demande de se reconnecter | session expirée | `gcloud auth login` |
| Erreur 403 ou « permission denied » au SSH ou au démarrage | rôles IAM manquants | demander à Sha ou Tom de vérifier les deux rôles de ton compte (section « Obtenir l'accès ») |
| « resource not found » | mauvais projet actif | `gcloud config get-value project`, puis `gcloud config set project <ID_PROJET>` |
| La connexion SSH n'aboutit pas (délai dépassé) | VM éteinte (`TERMINATED`), ou réseau local qui bloque le port 22 | vérifier l'état de la VM, la démarrer si besoin ; sinon utiliser le bouton « SSH » de la console |
| `permission denied` sur `docker` | commande lancée sans `sudo` | préfixer par `sudo` |
| Le nom `dc-ops.isen.fedyna.fr` ne répond pas encore à l'IP de la VM | le TTL de l'ancien enregistrement est de 15 min | attendre, puis vérifier avec `nslookup dc-ops.isen.fedyna.fr 8.8.8.8` ; ne pas démarrer Caddy avec le nom tant que la réponse n'est pas l'IP de la VM |
| Caddy n'obtient pas de certificat | DNS pas encore à jour, port 80 injoignable, ou VM éteinte | lire les journaux : `sudo docker compose -f compose.ports-test.yml logs caddy` ; corriger la cause avant de relancer (Let's Encrypt limite les validations échouées) |
| Argument PowerShell coupé à la virgule | PowerShell découpe les virgules non protégées | mettre l'argument entre guillemets |

## Contenu de `infra/`

| Dossier | Contenu |
| --- | --- |
| `backup/` | Sauvegardes PostgreSQL chiffrées (age), copie vers Cloud Storage et tests |
| `caddy/` | `Caddyfile` (production) et `Caddyfile.ports-test` (test sans application) |
| `compose/` | `compose.prod.yml` (production), `compose.cloudsql.yml` (API sur Cloud SQL), `compose.observability.yml` (API sur le réseau de supervision), `compose.build.yml` (construction locale ou de secours), `compose.dev.yml` (données de développement) et `compose.ports-test.yml` (test du point d'entrée) |
| `github/` | Rulesets du dépôt décrits en code |
| `deploy/` | Script de déploiement avec retour arrière et détection de drift (ADR-0025) |
| `coturn/` | Configuration et Compose du relais TURN dédié |
| `observability/` | Prometheus, Grafana, dashboard et règles d'alerte |
| `terraform/` | Ressources GCP décrites en code (ADR-0018) : VM web et ressources reprises, Cloud SQL, VM TURN (`turn.tf`), pare-feu ; état dans un bucket Cloud Storage |
| `loadtest/` | Scripts k6 du test de charge et du profil d'usage réaliste ([rapport](../docs/reports/charge-k6-2026-12-02.md)) |

Restent à finaliser : les notifications d'alerte (la détection est testée, aucun destinataire n'est configuré).

## Coturn sur une VM dédiée

Le relais média est isolé de la VM Caddy/API conformément à la proposition [ADR-0019](../docs/adr/0019-coturn-vm-dediee.md). Le fournisseur, le coût et l'autorisation de créer cette VM restent à confirmer par l'encadrant et Sha ; ne pas créer de ressource cloud avant leur validation.

La configuration reproductible, le fichier de paramètres et les étapes de test sont dans [`infra/coturn/`](coturn/README.md). Elle épingle `coturn/coturn:4.6.2`, utilise le secret TURN REST hors dépôt, UDP/TCP 3478 et UDP 49152-49252. En J1 (une VM), Prometheus joint coturn par l'alias Docker `coturn:9641` ; le port publié sur l'hôte reste lié à `127.0.0.1`. Dans la vue cible (VM TURN séparée), `TURN_METRICS_BIND_IP` doit être l'IP privée de la VM TURN : le port `9641/tcp` est joignable depuis la VM web uniquement, via le VPC. Il ne doit jamais être publié sur une IP publique.

## Prometheus et Grafana

La stack de supervision est versionnée dans [`infra/observability/`](observability/compose.yml). Elle comprend Prometheus, Grafana provisionné, le tableau de bord `ChatISEN — appels et TURN` et les alertes `ApiUnavailable`, `CoturnUnavailable` et `CallNegotiationFailureRateHigh`.

Préparer le réseau Docker privé et la stack. Le réseau est partagé par Caddy, Grafana, Prometheus et l'API ; seule l'interface Grafana est publiée par Caddy. Prometheus reste privé :

```bash
sudo docker network create chatisen-observability
cd infra/observability
cp .env.example .env
cp targets/coturn.yml.example targets/coturn.yml  # J1: coturn:9641 ; J2: remplacer par <IP_PRIVEE_VM_TURN>:9641
openssl rand -base64 36  # mot de passe Grafana
chmod 600 .env
# Renseigner GRAFANA_ADMIN_PASSWORD dans infra/observability/.env
sudo docker compose --env-file .env -f compose.yml up -d
```

Relier l'API **et Caddy** au réseau `chatisen-observability` avec l'override `infra/compose/compose.observability.yml` (en production, conserver aussi les overrides Cloud SQL et les variables de déploiement) ; `API_HOST=0.0.0.0` est déjà réglé dans `compose.prod.yml`. Prometheus scrute `api:3000/metrics`. Aucun identifiant Basic Auth Prometheus n'est nécessaire : son interface n'est pas publiée par Caddy. En J1, coturn rejoint le même réseau Docker et la cible est `coturn:9641`. Pour la VM TURN séparée, Prometheus ne peut pas résoudre l'alias Docker distant : configure `targets/coturn.yml` avec `<IP_PRIVEE_VM_TURN>:9641`, et définis `TURN_METRICS_BIND_IP` à cette même IP dans `infra/coturn/.env`. Autorise TCP 9641 depuis la seule VM web dans le pare-feu VPC ; jamais depuis Internet.

Accès opérateur : Grafana via https://dc-ops.isen.fedyna.fr/grafana/ ; Prometheus via `http://127.0.0.1:9090` sur la VM ou par le tunnel SSH ci-dessus.

### Test de l'alerte coturn

Après déploiement et validation de la cible `coturn` dans Prometheus, arrêter temporairement le conteneur TURN pendant plus d'une minute dans une fenêtre de test :

```bash
sudo docker stop chatisen-coturn
# Vérifier l'état firing de CoturnUnavailable dans Prometheus / Grafana.
sudo docker start chatisen-coturn
```

Le test doit être réalisé en dehors d'un appel réel. Consigner la date, le temps de détection et le retour à l'état normal dans `docs/reports/`. Fait le 2026-12-02 sur la VM TURN dédiée : [`tests-supervision-sauvegardes-2026-12-02.md`](../docs/reports/tests-supervision-sauvegardes-2026-12-02.md). Aucun destinataire d'alerte n'est encore configuré.


### Runbook court : coturn indisponible

1. Vérifier l'alerte `CoturnUnavailable` et l'état de la cible dans Prometheus (`Status → Targets`).
2. Sur la VM TURN, vérifier le conteneur et les journaux :
   ```bash
   sudo docker inspect --format '{{.State.Health.Status}}' chatisen-coturn
   sudo docker compose --project-directory infra/coturn --env-file infra/coturn/.env -f infra/coturn/compose.yml logs --tail=200 coturn
   sudo ss -lunpt | grep -E ':(3478|491[5-9][0-9]|492[0-5][0-9]|49252)\b'
   ```
3. Vérifier l'IP publique statique, les règles firewall UDP/TCP 3478 et UDP 49152-49252, puis l'adresse privée configurée dans `TURN_INTERNAL_IP`.
4. Si le processus est bloqué, recréer le service :
   ```bash
   sudo docker compose --project-directory infra/coturn --env-file infra/coturn/.env -f infra/coturn/compose.yml up -d --force-recreate coturn
   curl --fail http://<IP_PRIVEE_VM_TURN>:9641/metrics
   ```
5. Valider un nouvel appel depuis deux réseaux distincts et vérifier `candidateType=relay` dans `getStats()`. Ne pas basculer TURN sur 443 : ce port reste réservé à Caddy.

Les appels P2P déjà établis peuvent continuer pendant une panne TURN ; les nouveaux appels derrière des NAT restrictifs risquent d'échouer. Si la VM ou son IP est perdue, restaurer l'IP statique avant de modifier `TURN_URLS` côté API.


### Runbook court : API indisponible

1. Dans Prometheus, ouvrir `Status → Targets` et vérifier la cible `api`. Une cible `DOWN` indique que Prometheus ne joint plus `api:3000/metrics` ; cela peut venir de l'API ou du réseau Docker de supervision.
2. Sur la VM applicative, vérifier l'état des services et les journaux :
   ```bash
   sudo docker compose --project-directory infra/compose --env-file infra/compose/.env -f infra/compose/compose.prod.yml -f infra/compose/compose.observability.yml -f infra/compose/compose.cloudsql.yml ps
   sudo docker compose --project-directory infra/compose --env-file infra/compose/.env -f infra/compose/compose.prod.yml -f infra/compose/compose.observability.yml -f infra/compose/compose.cloudsql.yml logs --tail=200 api
   ```
3. Vérifier les dépendances (Cloud SQL Auth Proxy, Redis ; depuis le 2026-12-02 la base est Cloud SQL et toute commande Compose de production inclut `compose.cloudsql.yml`, sinon l'API repart sur l'ancien PostgreSQL local), puis la sonde de disponibilité dans les journaux / l'état du conteneur. Ne pas redémarrer PostgreSQL ni supprimer de volume pour traiter une simple panne API.
4. Si l'API est bloquée et que les dépendances sont saines, recréer uniquement le service API :
   ```bash
   sudo docker compose --project-directory infra/compose --env-file infra/compose/.env -f infra/compose/compose.prod.yml -f infra/compose/compose.observability.yml -f infra/compose/compose.cloudsql.yml up -d --no-deps --force-recreate api
   ```
5. Vérifier que le conteneur redevient `healthy`, que la cible `api` repasse `UP` dans Prometheus et que `ApiUnavailable` disparaît. Si l'alerte persiste, vérifier que l'API est bien raccordée au réseau externe `chatisen-observability`.

Ce redémarrage peut interrompre les connexions Socket.IO en cours ; les clients doivent se reconnecter. Les compteurs process-local de l'API repartent de zéro après redémarrage, tandis que les mesures de qualité persistées dans PostgreSQL restent disponibles.
