# Terraform : ressources GCP de ChatISEN

Décision : [ADR-0018](../../docs/adr/0018-terraform-et-load-balancer-gcp.md) (statut « proposé »). Cette première version **reprend sans les modifier** les ressources créées à la main le 23 novembre 2026 ([ADR-0012](../../docs/adr/0012-deploiement-et-hebergement.md)) : VM `chatisen-prod`, IP `chatisen-ip`, règles `chatisen-web` et `chatisen-turn`, calendrier `arret-nuit-minuit`. Elle décrit aussi les règles `default-*` du réseau, le compte de service `chatisen-vm`, la règle `chatisen-ssh-iap` et l'API IAP (`network.tf`, `iam.tf`). Elle crée l'instance Cloud SQL ([ADR-0017](../../docs/adr/0017-base-de-donnees-cloud-sql.md), `sql.tf`). La VM TURN (`turn.tf`) et le load balancer web (`lb.tf`) ont suivi.

**État (26/11/2026)** : `terraform plan` contre le projet affiche « 5 to import, 0 to add, 0 to change, 0 to destroy » ; `compute.tf` décrit les ressources existantes.

**VM TURN (02/12/2026)** : `turn.tf` décrit la VM dédiée à coturn (`chatisen-turn`, `e2-small`, IP statique `chatisen-turn-ip`, étiquette `chatisen-turn`), ajoutée au code avant sa création. La règle `chatisen-turn` ne vise plus la VM web, et l'accès SSH par IAP couvre les deux étiquettes. `terraform output turn_external_ip` et `turn_internal_ip` donnent les adresses à reporter dans `infra/coturn/.env` (jamais dans le dépôt).

**VM TURN (03/12/2026)** : passée d'`e2-small` à `e2-medium` après un blocage par manque de mémoire (#247, #251). Modification en place, avec arrêt de la VM (`allow_stopping_for_update`). La marge sous charge n'est pas mesurée.

## Règles

- Aucun identifiant de projet, IP, état ni secret dans le dépôt (il est public). Ils passent par `terraform.tfvars` (ignoré par Git) ou `-backend-config`.
- **Ne jamais commiter un plan** (`tfplan`, `*.tfplan`) : il embarque l'état complet (identifiant du projet, adresses IP). Ils sont ignorés par Git depuis le 2026-12-02, après qu'un plan a été ajouté par erreur à une PR (relevé en relecture). Pas de `git add -A` dans ce dossier.
- **Le `plan` complet demande `TF_VAR_db_password`** (utilisateur Cloud SQL, attribut en écriture seule) : mettre n'importe quelle valeur dans la variable d'environnement, elle n'écrase pas le vrai mot de passe tant que `db_password_version` ne change pas. Sinon, limiter le plan et l'`apply` aux ressources voulues avec `-target`, comme pour la VM TURN.
- Authentification par le compte Google de la personne qui lance Terraform : `gcloud auth application-default login`. Jamais de clé JSON de compte de service.
- Une fois une ressource reprise par Terraform, on ne la modifie plus dans la console : le changement passe par une PR, sinon le code et GCP divergent.
- Ne jamais lancer `apply` si `plan` annonce `destroy` ou `must be replaced` sur la VM ou l'IP : remplacer l'IP casse le DNS de l'école.

## Rôles GCP nécessaires

| Pour | Rôle |
| --- | --- |
| Lire les ressources, `import`, `plan` | `roles/compute.viewer` |
| Créer et utiliser le bucket d'état | `roles/storage.admin` (ou `roles/storage.objectAdmin` sur le seul bucket, s'il est créé par un administrateur) |
| Projet de quota des identifiants, activation des APIs | `roles/serviceusage.serviceUsageAdmin` |
| Créer et modifier les règles de pare-feu | `roles/compute.securityAdmin` |
| Lire le compte de service de la VM (import) | `roles/iam.serviceAccountViewer` |
| Créer Cloud SQL et son accès privé (`sql.tf`) | `roles/cloudsql.admin`, `roles/compute.networkAdmin`, `roles/servicenetworking.networksAdmin` |
| Créer le bucket des sauvegardes et son droit d'écriture (`storage.tf`) | `roles/storage.admin` |
| Donner un rôle au compte de la VM (`iam.tf`) | `roles/resourcemanager.projectIamAdmin` |
| Créer le load balancer et Cloud NAT (`lb.tf`) | `roles/compute.loadBalancerAdmin`, `roles/compute.networkAdmin` (routeur et NAT), `roles/compute.securityAdmin` (règle des sondes) |
| Se connecter par le tunnel IAP | `roles/iap.tunnelResourceAccessor`, `roles/compute.osLogin`, et `roles/iam.serviceAccountUser` sur le compte `chatisen-vm` |

Ils sont accordés par un administrateur IAM du projet (console : IAM et administration, IAM, Accorder l'accès).

## Première utilisation (PowerShell)

1. Outils : `winget install Hashicorp.Terraform` et `winget install Google.CloudSDK`, puis rouvrir le terminal.
2. Identifiants : `gcloud auth login`, `gcloud config set project <ID_PROJET>`, `gcloud auth application-default login`, `gcloud auth application-default set-quota-project <ID_PROJET>`.
3. Bucket d'état, une seule fois pour l'équipe :
   ```powershell
   gcloud storage buckets create gs://<ID_PROJET>-tfstate --location=europe-west1 --uniform-bucket-level-access --public-access-prevention
   gcloud storage buckets update gs://<ID_PROJET>-tfstate --versioning
   ```
4. Variables : copier `terraform.tfvars.example` en `terraform.tfvars` et renseigner `project_id`.
5. Initialiser, depuis `infra/terraform` :
   ```powershell
   terraform init -backend-config="bucket=<ID_PROJET>-tfstate"
   terraform providers lock -platform=windows_amd64 -platform=linux_amd64
   ```
   Le fichier `.terraform.lock.hcl` produit **se commite** (il fige les empreintes du fournisseur).
6. `compute.tf` existe déjà. Pour reprendre une **nouvelle** ressource créée à la main : ajouter son bloc `import`, puis `terraform plan -generate-config-out=generated.tf`.
7. Relire `generated.tf`, puis déplacer son contenu dans le bon fichier et supprimer `generated.tf` :
   - remplacer l'identifiant du projet par `var.project_id`, la zone et la région par `var.zone` et `var.region` ;
   - **retirer l'adresse IP** écrite en clair (attribut `address` de `google_compute_address.web`, `nat_ip` de la VM) : référencer `google_compute_address.web.address` dans la VM, ne rien écrire pour l'IP elle-même ;
   - retirer les attributs calculés que Terraform signale en erreur ;
   - ajouter `lifecycle { prevent_destroy = true }` à la VM et à l'IP.
8. Rejouer `terraform plan` jusqu'à lire **`0 to add, 0 to change, 0 to destroy`** (hors imports), puis `No changes` après l'`apply`. C'est la preuve attendue (ADR-0018, « Ressources existantes importées, `terraform plan` sans changement »).
9. `terraform apply` : avec des imports seuls, il n'écrit que l'état dans le bucket, rien sur GCP.
10. Relire `git diff` : ni IP, ni identifiant de projet, ni `.tfstate`, ni `terraform.tfvars`.

## Cloud SQL (`sql.tf`)

- Instance `chatisen-pg`, PostgreSQL 16, `db-f1-micro`, zonale en `europe-west1-b`, **IP privée seulement** (accès privé aux services sur le réseau `default`), TLS avec certificat client obligatoire (`TRUSTED_CLIENT_CERTIFICATE_REQUIRED`), sauvegarde quotidienne à 02:00 UTC gardée 7 jours, `deletion_protection`.
- Mot de passe de l'utilisateur `chatisen` : jamais dans un fichier. Il passe par la variable d'environnement `TF_VAR_db_password` ; c'est un attribut *write-only*, absent du plan et de l'état. Terraform l'exige à chaque `plan` et `apply` (sinon : « all of password_wo,password_wo_version must be specified »). Il n'est envoyé à GCP qu'à la création et quand `db_password_version` change : ensuite, une valeur quelconque suffit pour un `plan`. Pour le changer : nouvelle valeur et `db_password_version` + 1.
  ```powershell
  $env:TF_VAR_db_password = -join ((48..57 + 97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
  ```
  Le même mot de passe va ensuite dans le `.env` de la VM (`DATABASE_URL`), pas ailleurs.
- Coût : l'instance est facturée tant qu'elle tourne, même sans trafic. Pour l'arrêter : `terraform apply -var="sql_activation_policy=NEVER"` ; pour la relancer, `ALWAYS`. Le stockage reste facturé à l'arrêt. **Depuis le 2026-12-02, c'est la base de production : l'arrêter coupe le site.**
- Connexion : uniquement par le [Cloud SQL Auth Proxy](https://cloud.google.com/sql/docs/postgres/sql-proxy), qui s'authentifie avec le compte de service `chatisen-vm` (rôle `roles/cloudsql.client`, `iam.tf`) et chiffre la liaison avec un certificat client éphémère. Une connexion directe, même en TLS, est refusée grâce à `connector_enforcement = REQUIRED`. Mesuré le 2026-12-02 : avec `TRUSTED_CLIENT_CERTIFICATE_REQUIRED` seul, un `psql` direct sans certificat client depuis la VM était accepté (`select 1` → `1`) ; ne pas retirer ce réglage. Après application (2026-12-02) : test 1 → `timeout expired` (connect_timeout=10) ; test 2 via le proxy → `1`.
- Vérifier depuis la VM (tunnel IAP) :
  ```bash
  # 1. Connexion directe sans certificat client : doit être refusée.
  sudo docker run --rm -it postgres:16 psql "host=<IP_PRIVEE> user=chatisen dbname=chatisen sslmode=require connect_timeout=10" -c "select 1;"
  # 2. Par le proxy : doit répondre 1.
  sudo docker run -d --rm --name sql-proxy --network host gcr.io/cloud-sql-connectors/cloud-sql-proxy:2.28.0-alpine@sha256:1fd2b7e39c188b925734232d2014479d00fd832fbe337d471d0c01d960b8de81 --private-ip <ID_PROJET>:europe-west1:chatisen-pg
  sudo docker run --rm -it --network host postgres:16 psql "host=127.0.0.1 user=chatisen dbname=chatisen sslmode=disable" -c "select 1;"
  sudo docker stop sql-proxy
  ```
  `<IP_PRIVEE>` : `terraform output sql_private_ip`. `sslmode=disable` ne concerne que le trajet local vers le proxy ; le proxy chiffre la liaison vers Cloud SQL.

## Bucket des sauvegardes (`storage.tf`)

Bucket `<ID_PROJET>-chatisen-backups` et rôle `roles/storage.objectCreator` du compte `chatisen-vm` sur ce seul bucket ([ADR-0027](../../docs/adr/0027-copie-des-sauvegardes-vers-cloud-storage.md), issue #42). Appliqué le 2026-12-10 (apply ciblé, 2 ressources créées) ; la copie n'est pas encore activée sur la VM. Procédure : [`infra/README.md`](../README.md#copie-des-sauvegardes-vers-cloud-storage).

## Load balancer (`lb.tf`)

Load balancer réseau passthrough externe régional devant la VM web ([ADR-0018](../../docs/adr/0018-terraform-et-load-balancer-gcp.md), consigne C3 de [`prof-qa.md`](../../docs/prof-qa.md)) : règle de transfert `chatisen-web-lb` (TCP 80 et 443) qui porte l'IP `chatisen-ip`, backend service `chatisen-web-backend`, groupe d'instances `chatisen-web-ig`, sonde TCP 443 `chatisen-web-hc`. La VM web perd son IP publique et sort par Cloud NAT (`chatisen-router`, `chatisen-nat`). TURN n'est pas concerné.

- **Le DNS ne change pas** : c'est la même IP réservée, déplacée de la VM vers la règle de transfert.
- **Coût** (tarifs lus le 2026-12-03 sur les pages de tarifs de [Cloud Load Balancing](https://cloud.google.com/vpc/network-pricing#cloud-load-balancing) et de [Cloud NAT](https://cloud.google.com/nat/pricing)) :
  - règle de transfert : environ 0,025 $ par heure, VM éteinte ou non (ADR-0018), plus 0,008 $ par Gio traité ;
  - Cloud NAT : passerelle 0,0014 $ par heure et par VM qui l'utilise (la seule VM web), IP de la passerelle 0,005 $ par heure, et 0,045 $ par Gio traité dans les deux sens (images Docker surtout) ;
  - ordre de grandeur pour 8 jours (192 h) : 4,80 $ (règle) + 0,27 $ (passerelle) + 0,96 $ (IP du NAT), soit environ 6 $ hors volume ; un tirage complet des images (de l'ordre du Gio) ajoute moins de 0,10 $. À relever dans le rapport de facturation.
  - Pour arrêter la règle hors séance : même procédure que le retour arrière.
- **Valeur par défaut `web_load_balancer = true`** depuis la bascule du 2026-12-03 (coupure mesurée : environ 38 s). Avant, elle valait `false` pour qu'un `apply` complet, par exemple celui de `deploy.tf`, ne bascule rien. Appliquer `deploy.tf` ou toute autre ressource avec des `-target` reste prudent.
- **Calendrier** : jamais pendant une répétition (9 et 10 décembre) ni la veille de la soutenance (10 décembre).
- **Limite de la sonde** : TCP 443, elle vérifie que Caddy accepte la connexion, pas que l'API répond (alerte Prometheus `ApiUnavailable`).

### Bascule (coupure HTTPS de quelques minutes, hors répétition de démo)

Toujours avec `$env:TF_VAR_db_password` défini (voir Cloud SQL) et la VM web allumée.

1. **Sans coupure** : créer le NAT et le backend, la VM garde son IP.
   ```powershell
   terraform apply -target="google_compute_router_nat.nat" -target="google_compute_region_backend_service.web" -target="google_compute_firewall.lb_health_check"
   ```
   Le plan doit n'annoncer que des créations (`to add`), aucun `change` sur la VM.
2. Dans un second terminal, mesurer la coupure (une requête par seconde, horodatée) :
   ```powershell
   while ($true) { $c = try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 https://dc-ops.isen.fedyna.fr/api/v1/health/ready).StatusCode } catch { "KO" }; "$(Get-Date -Format HH:mm:ss) $c"; Start-Sleep 1 }
   ```
3. **Bascule**, limitée à la VM et à la règle de transfert (les ressources de `deploy.tf` ne sont pas touchées) :
   ```powershell
   terraform plan -var="web_load_balancer=true" -target="google_compute_instance.web" -target="google_compute_forwarding_rule.web"
   ```
   Le plan doit afficher `google_compute_instance.web` **updated in-place** (retrait de `access_config`) et `google_compute_forwarding_rule.web[0]` **created**, et rien d'autre. Ne jamais appliquer un `must be replaced`. Puis la même commande avec `apply`.
4. Vérifier :
   - `gcloud compute backend-services get-health chatisen-web-backend --region=europe-west1` : `HEALTHY` ;
   - le site et la connexion Microsoft dans le navigateur ;
   - depuis la VM (tunnel IAP) : `curl -sI https://ghcr.io` répond (sortie par le NAT) ;
   - depuis la VM : `curl -fsS https://dc-ops.isen.fedyna.fr/api/v1/health/ready` répond. C'est la vérification de `infra/deploy/deploy.sh` (ADR-0025) ; la VM joint alors l'IP du load balancer qu'elle sert elle-même ;
   - Prometheus : `up{job="api"} == 1`.
5. Noter la durée de la coupure (premier et dernier `KO` de l'étape 2) dans l'ADR-0018 et le chapitre 9 du rapport.
6. Dans la PR : passer le défaut de `web_load_balancer` à `true`, puis vérifier que `terraform plan -target="google_compute_instance.web" -target="google_compute_forwarding_rule.web"` affiche `No changes`.

### Retour arrière (même durée de coupure)

```powershell
terraform apply -var="web_load_balancer=false" -target="google_compute_forwarding_rule.web"
terraform apply -var="web_load_balancer=false" -target="google_compute_instance.web"
```

La première commande supprime la règle de transfert et libère l'IP ; la seconde la rattache à la VM. Si le défaut est déjà à `true` dans le code, une PR doit le repasser à `false` (sinon le prochain `apply` complet rebascule). Le NAT et le backend restent (non facturés sans règle de transfert, hors NAT des VM sans IP publique).

## Vérifications

```powershell
terraform fmt -check -recursive
terraform validate
terraform plan
```
