# 9. Travail d'infrastructure et de déploiement

> Statut : version rendue le 2026-12-10 (rédaction : Sha). La relecture croisée prévue le 7 décembre n'est pas consignée pour ce chapitre : sa relecture n'est pas attestée. Dernière mise à jour du contenu : relais TURN, exception Trivy, ADR. Les points non faits sont au § 9.

## Ce que ce chapitre établit

- Comment le déploiement est rendu **reproductible** et où il ne l'est pas encore.
- Le pipeline CI/CD, l'hébergement, le registre, les secrets, le retour arrière.
- Les difficultés rencontrées, avec ce qu'elles ont changé.

Chaque affirmation renvoie à une décision (ADR), à un rapport de mesure ou à un fichier du dépôt. Ce qui n'a pas été prouvé est dit.

## 1. Hébergement et environnements

| Élément | Choix | Justification |
| --- | --- | --- |
| Hébergeur | Google Cloud, région `europe-west1` | Crédit d'essai de 269 € jusqu'au 22/02/2027 ; le prof avait évoqué un hébergement gratuit chez Oracle Cloud ; l'inscription Oracle est restée bloquée, ce qui menaçait le jalon J1 ; l'équipe a retenu Google Cloud (VM x86_64, pas d'images ARM à construire). Contrepartie : crédit limité, pas de gratuité permanente ([ADR-0012](../adr/0012-deploiement-et-hebergement.md)). |
| Orchestration | Docker Compose, pas Kubernetes | Quatre personnes, trois semaines : k3s ajoutait une couche à justifier et à prouver sans bénéfice pour le besoin (k3s est suspendu, [`planning.md`](../planning.md)). |
| VM web | `chatisen-prod`, `e2-standard-2` (2 vCPU, 8 Go), Debian 12 | Caddy, API, Redis, supervision et le client statique. |
| VM TURN | `chatisen-turn`, `e2-medium` (`e2-small` jusqu'au 03/12/2026), IP statique dédiée | Consigne du prof : séparer le relais TURN, qui consomme beaucoup de bande passante, du point d'entrée du site ([ADR-0019](../adr/0019-coturn-vm-dediee.md)). |
| Base de données | Cloud SQL `chatisen-pg` (PostgreSQL 16, `db-f1-micro`, IP privée) | Consigne du prof : la base ne reste pas sur la VM ([ADR-0017](../adr/0017-base-de-donnees-cloud-sql.md)). L'API s'y connecte par le Cloud SQL Auth Proxy ; le PostgreSQL du Compose reste démarré comme filet de sécurité. |
| Environnements | Développement local (Compose) et **un seul** environnement distant, la production | Pas de préproduction : décision de coût et de temps, qui a une conséquence (voir § 7). |

**Coût maîtrisé** : les deux VM s'arrêtent chaque nuit à minuit (calendrier d'instance), une alerte de budget prévient à 25, 50, 75 et 90 % de 135 €. Éteinte, une VM ne coûte que son disque et son IP ; Cloud SQL reste facturé tant qu'il est allumé. Les tarifs n'ont pas été relevés en détail dans ce chapitre.

## 2. Topologie et réseau

Le détail des flux est dans [`architecture.md` § 8.3](../architecture.md#83-flux-réseau-frontières-de-confiance-vues-j1-et-cible). L'essentiel :

- **Un seul nom d'hôte** (`dc-ops.isen.fedyna.fr`), routé par chemin : `/api` et `/socket.io` vers l'API, le reste vers le client statique. Caddy obtient lui-même le certificat Let's Encrypt (ADR-0016).
- **Pare-feu VPC par étiquette réseau** : `chatisen-web` (80, 443) sur la VM web ; `chatisen-turn` (3478 TCP et UDP, UDP 49152-49252) sur la VM TURN ; SSH **uniquement par IAP** (`35.235.240.0/20`). La règle qui ouvrait le port 22 à tout Internet a été supprimée le 26/11/2026.
- **Seul Caddy publie les ports web 80/443.** PostgreSQL, Redis, l'API et les métriques de coturn restent privés (Loki n'est pas déployé). Seul Grafana est accessible depuis Internet (`/grafana/`, authentification native) ; Prometheus n'a aucune route publique (404 vérifié le 2026-12-03). Les ports hôte 3000 et 9090 restent liés à `127.0.0.1`. La datasource Grafana appelle Prometheus en interne via `http://prometheus:9090` (ADR-0024).

**Preuves** (balayages depuis l'intérieur de GCP, parce que le réseau de l'auteur répondait « refusé » même vers des adresses étrangères au projet) : seuls 80 et 443 répondent sur la VM web, seul 3478 sur la VM TURN ; l'UDP 49200 atteint la VM TURN et le 49300 non. Voir [`tests-securite-infra-2026-12-02.md`](../reports/tests-securite-infra-2026-12-02.md) et [`ssh-iap-et-rollback-2026-11-26.md`](../reports/ssh-iap-et-rollback-2026-11-26.md).

## 3. Infrastructure as code : Terraform

**Décision** : [ADR-0018](../adr/0018-terraform-et-load-balancer-gcp.md). Les ressources avaient d'abord été créées à la main (le 23/11) ; elles ont été **reprises** par Terraform avec des blocs `import`, sans être recréées, puis complétées : Cloud SQL, règles de pare-feu, IAP, compte de service, et la VM TURN.

**Comment ça se passe** (dossier [`infra/terraform/`](../../infra/terraform/)) :

1. Le code décrit l'état voulu ; `terraform plan` affiche la différence avec la réalité, sans rien modifier.
2. On ne lance `apply` que si le plan **ne détruit rien** (règle du [README](../../infra/terraform/README.md)) : recréer l'IP casserait le DNS de l'école, d'où `prevent_destroy` sur elle et sur la VM web.
3. L'**état** (le lien entre le code et les ressources réelles) est dans un **bucket Cloud Storage** partagé, jamais dans le dépôt public. Chacun s'authentifie avec ses propres identifiants Google ; aucune clé de compte de service n'est stockée.
4. Chaque changement passe par une PR relue ; `infra/` et `.github/workflows/` sont protégés par `CODEOWNERS`.

**Exemple concret, la VM TURN** (PR #186) : un fichier, `turn.tf`, crée une IP statique, un compte de service **sans aucun rôle** (coturn n'appelle aucune API Google), la VM (avec un script de démarrage qui installe Docker seulement s'il est absent), et deux sorties qui donnent les adresses. Deux règles de pare-feu existantes sont modifiées sur place. Le plan annonçait **3 ajouts, 2 modifications, 0 suppression** ; il a été appliqué après lecture.

**Ce que Terraform ne fait pas** : il crée les machines, pas ce qui tourne dessus. Le déploiement de coturn, la copie du secret et le branchement de l'API sont des étapes manuelles documentées.

## 4. Pipeline CI/CD

Workflows dans [`.github/workflows/`](../../.github/workflows/) :

| Étape | Rôle | Fichier |
| --- | --- | --- |
| PR hygiene | titre au format Conventional Commits, issue liée, exigence référencée | `ci.yml` |
| Semgrep (SAST) | analyse statique de sécurité | `ci.yml` |
| Lint, typecheck, tests | ESLint, TypeScript, tests unitaires et d'intégration | `ci.yml` |
| E2E | parcours réels dans deux navigateurs (Playwright) sur une pile complète | `e2e.yml` |
| Infra | shellcheck, format et validité Terraform, fichiers Compose, Caddyfile, règles Prometheus et leurs tests (sans accès au cloud) | `infra.yml` |
| Déploiement | mise en production d'un commit de `main`, lancée à la main et approuvée | `deploy.yml` |
| Images | construction des images **une fois**, scan Trivy bloquant, publication seulement sur `main` | `images.yml` |
| Restauration | test de bout en bout de la sauvegarde et de sa restauration | `backup-restore.yml` |
| Release | versions et journal des changements automatiques (release-please) | `release-please.yml` |

**Règles de travail** : jamais de push direct sur `main` ; une approbation d'un autre domaine est requise ; les actions GitHub sont **épinglées par SHA** ; Dependabot attend 7 jours avant de proposer une version. Le périmètre du ruleset est décrit en code dans [`infra/github/`](../../infra/github/) ; son application dépend du propriétaire du dépôt.

**Le scan Trivy bloquant** (CRITICAL et HIGH avec correctif, `--ignore-unfixed`) a beaucoup travaillé. Il a fait échouer les images à plusieurs reprises : paquets de npm embarqués inutilement dans l'image de l'API (retirés), binaire `gosu` de l'image de sauvegarde (retiré), failles Debian et Alpine publiées après la construction de l'image de base (corrigées par `apt-get upgrade` et `apk upgrade`, PR #178), `engine.io` et `ws` (mises à jour). Une seule exception existe, **datée et justifiée** : une faille de `golang.org/x/net` dans le binaire de Caddy 2.11.9, dont le correctif n'est dans aucune version publiée ; elle a été prolongée jusqu'au 2026-12-17 après la revue du 2026-12-10, aucune version corrigée de Caddy n'étant publiée ([`.trivyignore`](../../.trivyignore), issues #181 et #325). Choix délibéré : **corriger plutôt qu'ajouter des exceptions**.

## 5. Registre et images

- **GHCR**, images `api`, `web` et `postgres-backup`, taguées par **SHA de commit** ; l'image publiée est celle qui a été scannée ([ADR-0022](../adr/0022-registre-ghcr-et-deploiement-manuel-j1.md)).
- Les images sont **publiques** : elles ne contiennent donc aucun secret (ceux-ci viennent du `.env` de la VM). C'est vérifié par gitleaks sur tout l'historique du dépôt (aucun secret trouvé).
- **Durcissement** : l'API s'exécute en utilisateur `node`, sans npm, en lecture seule, sans capacité Linux et avec `no-new-privileges` ; images de base épinglées par condensat.

## 6. Secrets

| Secret | Où il vit | Remarque |
| --- | --- | --- |
| `JWT_SECRET`, secret TURN, secret client Microsoft, mots de passe | `.env` de la VM web, en `600` | secrets d'exécution assumés ([ADR-0021](../adr/0021-secrets-identites-iam.md), « proposé ») |
| Mot de passe de la base | `.env` de la VM ; connexion par l'Auth Proxy et le compte de service de la VM | pas de clé de compte de service |
| Secret TURN côté coturn | fichier `.turn_shared_secret` en `640 root:65534` sur la VM TURN | copié de la VM web **sans jamais être affiché** |
| Secrets GitHub | uniquement utilisés par la CI, jamais sur la VM | l'état Terraform et les plans ne sont jamais dans le dépôt |

**Limite** : les secrets d'exécution restent des fichiers sur une VM ; il n'y a ni Secret Manager ni rotation automatique (choix de simplicité, ADR-0021).

## 7. Déploiement et retour arrière

**Le déploiement est lancé depuis GitHub Actions, avec approbation** ([ADR-0025](../adr/0025-deploiement-lance-par-la-ci.md), `deploy.yml`). Essayé les 3 et 4/12/2026 : déploiements réussis, refus sur drift, retour à la version précédente (environ 17 s), retour automatique après un échec de santé simulé (38 s). Procédure manuelle de secours (ADR-0022) : sur la VM web, mettre le dépôt sur le commit voulu (`git checkout <sha>`), régler `IMAGE_TAG` sur `sha-<12 caractères>` de **ce même commit**, puis `docker compose pull` et `up -d` avec les trois fichiers (`compose.prod.yml`, `compose.observability.yml`, `compose.cloudsql.yml`). La configuration (`Caddyfile`, Compose) vient du dépôt, pas de l'image : changer seulement le tag ne ramène pas la configuration.

**Retour arrière essayé** le 26/11/2026 : retour d'une version à la précédente en **19 secondes** (API « healthy », réponse 200 depuis Internet), puis retour à la version courante ([`ssh-iap-et-rollback-2026-11-26.md`](../reports/ssh-iap-et-rollback-2026-11-26.md)). **Limite** : les deux versions utilisaient les mêmes images ; l'essai prouve le mécanisme et le retour de configuration, pas le retour d'une image à une autre.

## 8. Difficultés rencontrées

| Problème | Cause | Ce qu'on a fait |
| --- | --- | --- |
| Scan Trivy rouge sur toutes les PR d'images | failles corrigeables dans les images de base et des dépendances | corrections plutôt qu'exceptions ; une seule exception datée (§ 4) |
| coturn ne démarrait pas | cinq défauts de la configuration d'origine, visibles seulement au déploiement réel : secret en `chmod 600` illisible par l'utilisateur « nobody » du conteneur, `/run/coturn` appartenant à root, healthcheck avec `wget` absent de l'image, exporteur sans Content-Type refusé par Prometheus 3, script non exécutable | correctifs (PR #203), procédure du README corrigée |
| Un plan Terraform dans une PR | `git add -A` a embarqué `tfplan`, qui contient l'état de l'infrastructure (identifiant du projet, IP) | relevé en relecture par Tom ; PR refaite sans le fichier, `tfplan` ignoré par Git. Le fichier reste lisible dans l'historique de la PR fermée ; aucun secret n'y était. |
| `terraform plan` complet en échec | l'utilisateur Cloud SQL exige une variable de mot de passe | variable d'environnement fournie, ou `-target` sur les ressources voulues |
| Configuration de la VM et images désalignées | images mises à jour sans le dépôt de la VM | alignement sur le même commit ; règle ajoutée au runbook |
| Scans de ports faussés | le réseau de l'auteur renvoie « refusé » pour des adresses sans lien avec le projet | balayages refaits depuis l'intérieur de GCP |
| VM TURN éteinte | arrêtée à minuit ou à la main, les appels avec relais échouent | à allumer avant toute démonstration ; documenté dans le runbook |
| VM TURN figée le 03/12 (SSH en échec, redémarrage forcé) | 207 processus `docker-proxy`, un par port publié, près de 1,1 Go sur 2 Go sans swap ; cause probable, élément déclencheur non identifié | `userland-proxy` désactivé, puis VM passée en `e2-medium` ([`infra/coturn/README.md`](../../infra/coturn/README.md), mesures au chapitre 11) |

## 9. Limites et reste à faire

- **Retour arrière automatique essayé avec un échec simulé seulement** (ADR-0025) : pas d'image réellement défectueuse ni de migration entre les versions.
- **Pas de préproduction** : un changement de configuration (par exemple la CSP du point d'entrée) n'est testé qu'en local avant la production.
- **Load balancer web en service depuis le 2026-12-03** ([ADR-0018](../adr/0018-terraform-et-load-balancer-gcp.md), `infra/terraform/lb.tf`) : l'IP publique est portée par un load balancer réseau passthrough, la VM web sort par Cloud NAT. Bascule mesurée à environ 38 s de coupure HTTPS (8 requêtes sur 78 en échec, une par seconde). Limites : une seule VM derrière le load balancer (pas de redondance), sonde TCP qui ne teste pas l'API ; TURN reste hors du load balancer, sur sa propre IP.
- **Alertes sans destinataire** : la détection est testée, les notifications ne sont pas configurées ([chapitre 12](12-monitoring-evaluation-operationnelle.md)).
- **Sauvegarde hors de l'hôte** : en service depuis le 2026-12-10 (#42, [ADR-0027](../adr/0027-copie-des-sauvegardes-vers-cloud-storage.md), [rapport](../reports/copie-sauvegardes-gcs-2026-12-10.md)) : 17 sauvegardes envoyées au premier passage. **Aucune restauration depuis le bucket n'a été faite.**
- **Écart au circuit habituel** : ce bucket a été créé le 2026-12-10 par un `terraform apply` ciblé (`-target`) depuis le poste de Théo, **hors CI et avant la fusion** de la PR 355 qui le décrit. L'état Terraform est à jour (un plan ciblé affiche « No changes »). La CI ne lance aucun `apply` : elle ne déploie que l'application.
- **Exercice de restauration** : partiel, une personne et un essai (2026-12-03, #46) ; ni arrêt de l'API ni restauration dans Cloud SQL.
- **Secrets** : aucune procédure de rotation écrite ni essayée (#12) ; changer `JWT_SECRET` déconnecterait tout le monde (ADR-0021).
- **Reproductibilité** : le provisionnement n'a pas été rejoué depuis zéro (les ressources existantes ont été importées) ; le réglage `userland-proxy` de la VM TURN, le `.env` et la stack de supervision restent manuels ; pas de modèle de pipeline réutilisable (#12).
- **Isolation réseau** : un seul réseau Docker, Caddy peut donc joindre PostgreSQL et Redis (#153).
- **ADR** : deux ADR d'infrastructure sont « acceptés » (0024 et 0025) ; les autres (0012, 0015 à 0019, 0021, 0022, 0026, 0027) sont « proposé ». Les ADR-0015, 0017 et 0019 ont été relus par l'infra le 2026-12-10 avec des réserves écrites dans chacun (revue de l'exception Trivy, sauvegarde hors hôte, restauration, coût, accord de l'encadrant).
- **Relais TURN** : un appel réel relayé entre deux réseaux a été observé le 2026-12-10 (paire `relay` des deux côtés, sans forcer le relais ; issue #117, PR #329). La même mesure a révélé que coturn annonçait l'adresse d'exemple `203.0.113.10` comme adresse de relais, à cause d'une ligne restée dans `turnserver.conf` : corrigée dans le dépôt (PR #328, fusionnée le 2026-12-10). Ensuite, un appel du 2026-12-10 à 14 h 58 (heure de Paris) montre une paire `relay` des deux côtés qui porte l'IP publique de la VM TURN, et plus `203.0.113.10` : la configuration corrigée est active sur la VM TURN (relevé `webrtc-internals` de Théo, [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md) ; l'opération sur la VM elle-même n'est pas tracée dans le dépôt).
- **Instance Cloud SQL toujours allumée** : sa politique d'activation est `ALWAYS`, elle est donc facturée la nuit, contrairement aux deux VM (ADR-0017).

## Preuves

[`deploiement-j1-2026-11-26.md`](../reports/deploiement-j1-2026-11-26.md) · [`ssh-iap-et-rollback-2026-11-26.md`](../reports/ssh-iap-et-rollback-2026-11-26.md) · [`inventaire-gcp-2026-11-26.md`](../reports/inventaire-gcp-2026-11-26.md) · [`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md) · [`tests-securite-infra-2026-12-02.md`](../reports/tests-securite-infra-2026-12-02.md) · [`infra/README.md`](../../infra/README.md)
