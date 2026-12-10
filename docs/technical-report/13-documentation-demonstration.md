# 13. Documentation technique et démonstration finale

> Statut : version rendue le 2026-12-10 (rédaction : Tom). La relecture croisée prévue le 7 décembre n'est pas consignée pour ce chapitre : sa relecture n'est pas attestée. **Le scénario de démonstration n'a pas été répété et aucune vidéo de secours n'existe** (§ 6) : il est écrit pour être joué, pas encore éprouvé.

## Ce que ce chapitre établit

- Où se trouve chaque document technique, à qui il sert, et **ce qui est à jour ou périmé** (§ 1).
- Comment installer, lancer et exploiter le système (§ 2).
- Le **scénario de démonstration** : déroulé, rôles, ce que chaque étape prouve (§ 3 à 5).
- Le **plan B** pour chaque panne probable, et ce qui n'existe pas encore (§ 6).
- Les limites de la documentation et de la démonstration (§ 7).

Chaque affirmation renvoie à un fichier du dépôt ou à un rapport de `docs/reports/`. Ce qui n'a pas été essayé est dit.

## 1. Carte de la documentation

| Pour qui | Document | Contenu | État |
| --- | --- | --- | --- |
| Découvrir le projet | [`README.md`](../../README.md) | présentation, liens, lancement local | ⚠️ **périmé** : la section « État » dit « squelette en cours (J0) » et décrit l'API comme « sans Socket.IO » ; ce n'est plus vrai |
| Contribuer | [`CONTRIBUTING.md`](../../CONTRIBUTING.md) | workflow Git, Conventional Commits, releases, traçabilité, définition de « fini » | ✅ cohérent avec les contrôles de la CI |
| Règles pour les agents d'IA | [`AGENTS.md`](../../AGENTS.md) | source unique des règles de travail | ✅ |
| Comprendre l'architecture | [`docs/architecture.md`](../architecture.md), [`docs/diagrams/`](../diagrams/), [chapitre 5](05-conception-architecture.md) | composants, flux, traçabilité des exigences | ✅ ; quelques passages décrivent la vue « cible » plutôt que l'état réel |
| Connaître les décisions | [`docs/adr/`](../adr/) | 24 ADR et le modèle ; 6 acceptés, 18 proposés | ⚠️ [chapitre 4](04-comparaison-des-solutions.md) § 4 |
| Utiliser les interfaces | [`docs/api/openapi/`](../api/openapi), [`docs/api/asyncapi/asyncapi.json`](../api/asyncapi/asyncapi.json) | contrats REST (par module) et événements Socket.IO, générés par les scripts `openapi` et `asyncapi` de `apps/api` | ✅ générés depuis les schémas TypeBox, donc alignés sur le code par construction |
| Exploiter | [`infra/README.md`](../../infra/README.md) (420 lignes), [runbooks du chapitre 12](12-monitoring-evaluation-operationnelle.md) | accès, ports, déploiement, bascule Cloud SQL, supervision, 7 runbooks | ⚠️ commandes écrites en PowerShell ; une partie reflète l'état du premier jalon (§ 7) |
| Vérifier une affirmation | [`docs/reports/`](../reports/) |       19 rapports et comptes rendus de mesure ou d'essai, avec méthode et limites | ✅ |
| Suivre l'avancement | [`docs/DELIVERABLES.md`](../DELIVERABLES.md), [`docs/risks.md`](../risks.md), [`docs/planning.md`](../planning.md) | livrables, risques, jalons | ✅ mis à jour le 10 décembre ; le planning se présente encore comme « proposition » |
| Connaître l'équipe et les consignes | [`docs/team.md`](../team.md), [`docs/prof-qa.md`](../prof-qa.md) | rôles, questions et consignes de l'encadrant | ✅ |

## 2. Installer, lancer, exploiter

### En local (développeur)

Prérequis : Node 22 ou plus, pnpm (version fixée dans `package.json`), Docker. Les scripts de la racine existent tous dans `package.json` :

```bash
pnpm install
pnpm db:up     # PostgreSQL 16 et Redis 7 en conteneurs (infra/compose/compose.dev.yml)
pnpm dev       # API (127.0.0.1:3000) et client (127.0.0.1:5173), migrations appliquées au démarrage
pnpm test      # tests de l'API sur la même base (une base jetable par fichier)
pnpm lint
pnpm typecheck
pnpm build
```

Ce que la CI fait ensuite (« Lint, typecheck, tests », E2E Playwright, images, `infra.yml`) est décrit au [chapitre 9](09-infrastructure-deploiement.md) et au [chapitre 8](08-tests-automatises-validation.md).

### En production (exploitant)

| Tâche | Où | Exercé ? |
| --- | --- | --- |
| Allumer, éteindre, se connecter aux VM (OS Login, SSH par IAP) | [`infra/README.md`](../../infra/README.md) § « Commandes courantes » | oui (règle d'équipe : celui qui allume éteint) |
| Déployer et revenir en arrière | workflow `deploy.yml` ; [runbook du chapitre 12](12-monitoring-evaluation-operationnelle.md) | oui (déploiement, refus sur dérive, retour arrière) |
| Restaurer la base | runbook de sauvegarde et de restauration | partiellement (sur un poste) |
| Accéder à Grafana | `https://dc-ops.isen.fedyna.fr/grafana/` ; Prometheus par tunnel SSH seulement | oui |
| Réagir à une panne (API, coturn, Cloud SQL, budget d'erreur) | runbooks du chapitre 12 | détection de coturn seulement ; les autres **jamais exercés** |
| Préparer une démonstration | [runbook « avant une démonstration »](12-monitoring-evaluation-operationnelle.md) | **non exercé** |

## 3. La démonstration : objectif et contraintes

**Objectif.** Montrer, sur la production réelle, le **Core** (messagerie et appels 1-1), puis ce qui le rend exploitable : déploiement, supervision, sécurité du pipeline, mesures. La soutenance est notée sur la justification et la mesure : chaque étape se termine par **le document qui la prouve**.

**Contraintes connues.**

| Contrainte | Valeur | Source |
| --- | --- | --- |
| Date | vendredi **11 décembre 2026** | [`prof-qa.md`](../prof-qa.md) question 1 |
| **Durée de la démonstration** | **non définie** | question 8 sans réponse |
| Réseau de la salle (UDP, TURN) | **inconnu** | question 8, risque R4 |
| Connexion Microsoft avec un compte ISEN | **ne pas la montrer** : consentement administrateur manquant | [chapitre 10](10-evaluation-securite.md), limite C4 |
| Ne rien basculer ni déployer les 9 et 10 décembre, ni pendant la démonstration | règle de l'équipe | [runbook du chapitre 12](12-monitoring-evaluation-operationnelle.md) |
| Les VM sont éteintes chaque nuit à minuit | à allumer, TURN comprise | [chapitre 9](09-infrastructure-deploiement.md) |
| Comptes de démonstration | **hors dépôt** (dépôt public) | `AGENTS.md` |

La durée étant inconnue, le scénario est écrit en **blocs indépendants** (§ 4) : un bloc de base d'environ 12 minutes, et des blocs à supprimer ou à ajouter selon le temps accordé. **Les durées sont des estimations, aucune n'a été chronométrée.**

## 4. Scénario

### Avant (la veille, puis une heure avant)

À dérouler selon le [runbook du chapitre 12](12-monitoring-evaluation-operationnelle.md), qui n'a jamais été exercé :

1. Allumer les deux VM (TURN comprise), vérifier Cloud SQL `RUNNABLE`.
2. Vérifier `health/ready` à 200, Grafana accessible, cibles `api` et `coturn` à `UP`, aucune alerte active, `chatisen-web-backend` `HEALTHY`.
3. Faire **un appel d'essai entre deux réseaux** (wifi et partage de connexion 4G) et relever le type de candidat ; **depuis le réseau de la salle** si on peut y accéder.
4. Avoir sous la main : le SHA en production, la dernière sauvegarde datée, les comptes (hors dépôt), les captures de la preuve du relais, le rapport [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md).
5. Ouvrir à l'avance les onglets : site, Grafana, page des exécutions de `deploy.yml`, dépôt (PR, CI), [chapitre 10](10-evaluation-securite.md).

### Déroulé

La répartition des rôles est une **proposition**, à valider par l'équipe.

| # | Bloc | Qui | Durée (estimée) | Ce qu'on fait | Ce que ça prouve | Preuve à citer |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | **Cadre** | Tom | 1 min | le projet, les quatre rôles, le périmètre (Core uniquement, FR-12, FR-14 et FR-15 suspendues) | le périmètre est un choix | [chapitre 1](01-analyse-specification-exigences.md) § 3 |
| 1 | **Messagerie** | Théo | 3 min | deux navigateurs, deux comptes ; connexion par mot de passe ; conversation privée, message reçu **en direct** ; groupe | FR-01, FR-05, FR-06, FR-16 | [`e2e-messagerie.md`](../reports/e2e-messagerie.md) |
| 2 | **Reprise après coupure** | Théo | 2 min | couper le réseau chez un des deux (outils de développement, « hors ligne »), écrire 3 messages de l'autre côté, rétablir : les messages arrivent **dans l'ordre, sans doublon** | FR-17 ; le numéro `seq` par conversation | e2e 3 (12 sur 12) ; [ADR-0008](../adr/0008-ordre-idempotence-messages.md) |
| 3 | **Appel vocal puis vidéo** | Mathys | 3 min | appel entre **deux réseaux différents** ; couper la caméra ; raccrocher | FR-09, FR-10, FR-11 | [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md) (appels réels relayés, RTT de 62 à 79 ms) |
| 4 | **Preuve du relais** | Mathys | 1 min | `chrome://webrtc-internals` : paire de candidats `relay` | le relais TURN est réellement utilisé ; au passage, T25 (adresses visibles) | idem ; [chapitre 10](10-evaluation-securite.md) T25 |
| 5 | **Supervision** | Sha | 2 min | Grafana, tableau de bord « appels et TURN » ; état des cibles | NFR-06 | [chapitre 12](12-monitoring-evaluation-operationnelle.md) |
| 6 | **Chemin d'une modification** | Tom | 2 min | une PR récente : titre, contrôles obligatoires (PR hygiene, Semgrep, tests), Trivy sur les images, approbation d'un autre membre, release-please, workflow `Deploy` avec approbation **(montrer l'historique, ne rien lancer)** | NFR-07, sécurité du pipeline | [ADR-0015](../adr/0015-seuils-de-blocage-du-pipeline-de-securite.md), [ADR-0025](../adr/0025-deploiement-lance-par-la-ci.md), [chapitre 9](09-infrastructure-deploiement.md) |
| 7 | **Mesures et limites** | Tom et Sha | 2 min | résultats de charge (p99 de 162 ms à 100 clients ; rupture entre 300 et 450 requêtes/s), SLO proposés, STRIDE (28 menaces), ce qui n'est **pas** démontré | NFR-01, NFR-04, NFR-06 | chapitres [2](02-contraintes-fonctionnelles-non-fonctionnelles.md), [10](10-evaluation-securite.md), [11](11-evaluation-optimisation-performances.md) |

**Bloc de base : 1 + 2 + 3 + 4 + 6 + 7 ≈ 12 minutes**, la supervision (5) en plus si le temps le permet. Pour un temps très court : blocs 1, 3 et 7. Pour un temps long : ajouter en direct la **restauration de sauvegarde sur un poste** (runbook du chapitre 12, exercice du 3 décembre : 3 min 49 s) mais **pas** l'arrêt de coturn pour montrer l'alerte (essayée le 2 décembre, `firing` en 2 min 12) : cela couperait les appels de la démonstration elle-même.

### Ce qu'il ne faut pas faire en direct

- **Ne pas déployer, ne pas basculer, ne pas lancer de scan actif (OWASP ZAP).** Le scan vise la production et exige l'accord de toute l'équipe, hors démonstration (chapitre 10, point F).
- **Ne pas montrer la connexion Microsoft avec un compte ISEN.**
- **Ne pas afficher d'adresse IP, de compte ni de secret** : écrans partagés, onglets préparés, comptes de démonstration jetables.
- **Ne pas promettre** ce qui n'est pas dans le Core (conférences, fichiers, partage d'écran).

## 5. Ce que la démonstration prouve, et ce qu'elle ne prouve pas

| Bloc | Preuve **disponible** | Ce qui **n'est pas** prouvé |
| --- | --- | --- |
| Messagerie, reprise | E2E à deux navigateurs, 12 sur 12 en trois passages | Chromium seulement ; coupures franches, pas de dégradation partielle (`tc netem`) ; démonstration non répétée |
| Appels | deux appels audio et deux vidéo relayés par TURN entre 4G et wifi de l'école (10 décembre) | **un seul couple de réseaux**, deux appels par type, pas de mesure de qualité ; **le réseau de la salle est inconnu** ; la collecte `getStats()` en production n'a pas été vérifiée en base |
| Supervision | tableau de bord et alerte coturn essayés | personne n'est notifié ; aucun incident réel détecté par une alerte |
| Pipeline | historique réel des PR, des scans et des déploiements | les refus OIDC (autre branche, autre dépôt) n'ont pas été essayés |
| Mesures | rapports de `docs/reports/` avec limites | les SLO sont proposés, **non mesurés** sur 30 jours |

**Point d'attention connu sur les appels.** Le rapport du 10 décembre relève que les candidats `relay` portaient une adresse de documentation (`203.0.113.10`) à cause d'une ligne d'exemple dans la configuration de coturn. Le correctif est fusionné (#328) et un appel du 2026-12-10 à 14 h 58 (heure de Paris) montre une paire `relay` des deux côtés qui porte l'IP publique de la VM TURN, et plus `203.0.113.10` : la configuration corrigée est active sur la VM TURN (relevé `webrtc-internals` de Théo, [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md) ; l'opération sur la VM elle-même n'est pas tracée dans le dépôt). Avant la démonstration, revérifier l'adresse des candidats `relay` dans `webrtc-internals` reste utile. Par ailleurs, l'analyse d'usage ([chapitre 12](12-monitoring-evaluation-operationnelle.md)) relevait 22 % d'échecs de négociation d'appel sur les 23 appels passés avant le 2 décembre, aucun depuis.

## 6. Plan B

| Si… | Symptôme | Action | Preuve de repli |
| --- | --- | --- | --- |
| **Le site est injoignable** | `health/ready` hors 200, backend `UNHEALTHY` | runbook « API indisponible » ; si c'est un déploiement récent, **retour au SHA précédent** (workflow `Deploy`) — **seulement avec l'accord de l'équipe, pas en direct** | historique des déploiements, rapport de retour arrière (19 s) |
| **L'appel ne s'établit pas** | pas de connexion après environ 15 s | raccrocher, **réessayer une fois** ; basculer un des deux sur le **partage de connexion 4G** | [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md) et captures de `webrtc-internals` |
| **La VM TURN est éteinte** | appels entre réseaux strictes en échec | l'allumer ; vérifier la cible `coturn` | runbook « coturn indisponible » |
| **Le réseau de la salle bloque l'UDP** | aucun candidat `relay` utilisable | partage de connexion 4G d'au moins un des deux appelants (le relais fonctionne sur 4G, mesuré) | idem |
| **Pas d'internet dans la salle** | site injoignable | **démonstration locale** : `pnpm db:up` puis `pnpm dev`, deux navigateurs sur `127.0.0.1:5173` ; messagerie, reprise et appels en pair-à-pair local (le relais TURN n'y est **pas** exercé) | scénarios E2E d'appel, en local et en CI |
| **Grafana ne répond pas** | page blanche | tunnel SSH (`-L 3000:localhost:3000`, [`infra/README.md`](../../infra/README.md)) ou captures | tableau `calls.json` dans le dépôt |
| **Tout échoue** | — | présenter les **preuves écrites** : rapports de `docs/reports/`, historique des PR et de la CI, chapitres 10 à 12 | le dépôt |

**Ce qui n'existe pas.** Le [planning](../planning.md) prévoyait un **enregistrement vidéo de secours** ; **aucun n'est consigné dans le dépôt au 10 décembre**. Il doit être enregistré pendant la première répétition réussie, **sur la production**, avec des comptes jetables et sans adresse visible. Tant qu'il n'existe pas, le plan B ne repose que sur la démonstration locale et sur les rapports. Les captures de `webrtc-internals` sont jointes à l'issue #117, pas au dépôt (elles contiennent des adresses IP) : **elles doivent être sur le poste de la personne qui présente**.

## 7. Répétitions et limites

### Journal des répétitions

Aucune répétition n'est consignée à la date du 10 décembre (`docs/DELIVERABLES.md`, livrable 10 : 🔴). Chaque passage doit être noté ici, avec ce qui a échoué :

| Date | Participants | Réseaux | Blocs joués | Durée mesurée | Échecs et actions |
| --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — |

### Limites de la documentation

1. **Le `README.md` est périmé** (§ 1) ; il est la première chose que lit un nouveau venu.
2. **`infra/README.md` mélange les époques** : 420 lignes, dont des étapes du premier jalon (déploiement du squelette, bascule vers Cloud SQL) qui décrivent un état dépassé. Le [chapitre 12](12-monitoring-evaluation-operationnelle.md) signale déjà que la section de restauration d'incident date d'avant Cloud SQL.
3. **Commandes en PowerShell** : pas d'essai documenté sous macOS ou Linux.
4. **Aucun essai sur une machine vierge** n'est consigné : la procédure de lancement local fonctionne pour ceux qui l'ont écrite et en CI, ce qui n'est pas la même preuve.
5. **Les runbooks n'ont pas été suivis par quelqu'un qui ne les a pas écrits**, sauf la restauration, et un seul a été exercé de bout en bout.
6. **La plupart des ADR sont « proposés »** : la documentation des décisions n'est pas une documentation de décisions adoptées.

### Limites de la démonstration

1. **Non répétée, non chronométrée**, sans vidéo de secours.
2. **Durée et réseau de la salle inconnus** : le scénario est conçu pour s'adapter, pas pour avoir été validé dans les conditions réelles.
3. **Production partagée** : la démonstration tourne sur les VM de l'équipe, éteintes la nuit, avec une seule instance de chaque composant ; une panne pendant la démonstration n'a pas de redondance.
4. **Le correctif coturn (#328) est constaté actif par un seul appel** (2026-12-10, 14 h 58) ; l'opération sur la VM TURN n'est pas tracée dans le dépôt.
5. **Personne ne sera prévenu d'une alerte** pendant la démonstration : l'équipe doit regarder Grafana elle-même.
