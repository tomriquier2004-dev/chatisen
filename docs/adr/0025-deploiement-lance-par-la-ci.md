# ADR-0025 : Déploiement lancé par la CI, avec approbation, par OIDC et IAP

- **Statut** : accepté (2026-12-04, après les essais ci-dessous)
- **Date** : 2026-12-03
- **Auteur (domaine)** : Sha (infra)
- **Relecteur (autre domaine)** : Tom (Flex)
- **Exigences concernées** : NFR-04, NFR-07
- **Issue** : #218 (lié à #12) ; tranche le flux F09 de [`architecture.md`](../architecture.md)

## Contexte

- Le déploiement est manuel ([ADR-0022](0022-registre-ghcr-et-deploiement-manuel-j1.md)) : `git checkout`, `IMAGE_TAG`, `pull`, `up -d`. La VM a déjà pris du retard sur `main` (drift), et chaque membre peut y modifier un fichier sans trace.
- Le SSH passe seulement par IAP. Le dépôt est public : ses journaux d'Actions aussi.
- L'environnement GitHub `prod` existe, limité à `main`, avec approbation obligatoire (Tom ou Sha).

## Options considérées

1. **Script lancé à la main sur la VM** : retour arrière automatique, mais il faut toujours penser à le lancer et rien ne trace qui l'a fait.
2. **Workflow GitHub avec approbation, OIDC vers GCP et SSH par IAP** : tracé, approuvé, sans secret de longue durée ; demande des ressources IAM.
3. **La VM tire les nouveautés** (minuterie, Watchtower) : aucun accès entrant à ouvrir, mais pas d'approbation, et Watchtower ne met à jour que les images (la configuration dérive).
4. **Clé JSON de compte de service dans un secret GitHub** : plus simple, mais un secret permanent à protéger et à renouveler ; écarté ([ADR-0021](0021-secrets-identites-iam.md)).

## Décision

**Option 2.**

- Workflow [`deploy.yml`](../../.github/workflows/deploy.yml), lancé à la main (`workflow_dispatch`), jamais automatiquement à la fusion : la VM est éteinte par défaut et une démonstration ne doit pas être interrompue.
- Identité : fédération OIDC limitée à ce dépôt, à `main` et à l'environnement `prod` ([`deploy.tf`](../../infra/terraform/deploy.tf)).
- Le script [`infra/deploy/deploy.sh`](../../infra/deploy/deploy.sh) refuse de déployer si un fichier suivi a été modifié sur la VM ou si son commit n'est pas dans `main`, télécharge les images avant tout changement, bascule commit et `IMAGE_TAG` ensemble, attend les contrôles de santé et revient en arrière en cas d'échec.
- Règle d'équipe : sur la VM, seul `.env` se modifie à la main.

## Conséquences

- **Le compte de déploiement est administrateur de la VM** (`osAdminLogin`, nécessaire pour Docker) : qui peut fusionner dans `main` et approuver `prod` contrôle la VM, donc ses secrets. La relecture obligatoire et l'approbation sont les garde-fous. L'approbateur peut aussi être le lanceur, et les administrateurs du dépôt peuvent contourner la règle.
- **Retour arrière limité par les migrations** : après une nouvelle migration, l'ancienne API peut refuser de démarrer (Kysely vérifie les migrations déjà appliquées). Le script prévient ; la restauration de la base n'est pas automatique.
- **Drift détecté seulement au déploiement** : pas de contrôle périodique (la VM est souvent éteinte).
- **Non couverts** : VM TURN, `infra/observability`, contenu du `.env`, `terraform apply`.
- **Brève coupure** à chaque déploiement : les conteneurs sont recréés, les connexions Socket.IO se rétablissent.

## Vérifications avant « accepté »

- [x] `terraform apply` de `deploy.tf` et secrets de l'environnement `prod` renseignés (2026-12-03).
- [x] Un déploiement réussi depuis Actions, avec approbation (2026-12-03 : `12693e6`, [exécution](https://github.com/tomriquier2004-dev/chatisen/actions/runs/47134264429) ; puis `82cc5cd`, [exécution](https://github.com/tomriquier2004-dev/chatisen/actions/runs/47138045578)). Les fichiers modifiés à la main sur la VM, identiques à `main`, ont été restaurés avant.
- [x] Un retour arrière essayé sur la VM (2026-12-04). **Version précédente par le workflow** : `82cc5cd` → `12693e6` en environ 17 s, santé 200 ([exécution](https://github.com/tomriquier2004-dev/chatisen/actions/runs/47310288352)). **Échec provoqué** : `deploy.sh` lancé par SSH avec un faux `curl` faisant échouer le premier contrôle de santé (`82cc5cd` → `00804ec`) ; retour automatique à `82cc5cd` en 38 s au total, code de sortie 1, commit et `IMAGE_TAG` rétablis, santé 200.
- [x] Un refus sur drift constaté (2026-12-04) : après l'ajout d'une ligne à un fichier suivi sur la VM, le workflow a échoué avec le code 3 sans rien changer ([exécution](https://github.com/tomriquier2004-dev/chatisen/actions/runs/47306050504), première tentative). Fichier restauré, la seconde tentative a déployé `00804ec`.

**Limites de ces essais** : l'échec était simulé (pas d'image réellement défectueuse) et lancé hors du workflow ; aucune migration entre les versions essayées ; le code de sortie 4 (retour arrière en échec) et les refus OIDC (autre branche, autre dépôt) ne sont pas essayés.
