# 1. Analyse et spécification des exigences

> Statut : version rendue le 2026-12-10 (rédaction : Tom). La relecture croisée prévue le 7 décembre n'est pas consignée pour ce chapitre : sa relecture n'est pas attestée. Les points non vérifiés sont au § 7.

## Ce que ce chapitre établit

- Les exigences fonctionnelles numérotées, et **leur état réel** dans le code au 10 décembre, preuve à l'appui.
- Le périmètre retenu (Core et deux extensions choisies), ce qui est suspendu, et pourquoi.
- Les décisions de l'encadrant qui ont changé la spécification en cours de route.
- L'organisation de l'équipe : rôles, décisions, revues.
- Comment une exigence se retrouve dans une issue, une PR, un test et ce rapport.

Chaque affirmation renvoie à un document, à un fichier ou à un test du dépôt. Ce qui n'est pas prouvé est dit (§ 7).

## 1. Le sujet et sa source

ChatISEN est un projet de la matière DevOps 2026-2027 (ISEN) : une messagerie avec appels voix et vidéo, développée et exploitée par une équipe de quatre. Le projet est noté sur la **justification et la mesure** des choix d'ingénierie, avec un poids particulier sur l'infrastructure, la CI/CD et l'exploitation (`AGENTS.md`). Une application qui fonctionne sans décision justifiée, sans mesure ni limite énoncée vaut peu.

Les exigences viennent du briefing *ChatISEN – Project Briefing*. Le texte du briefing n'est pas copié dans le dépôt : [`docs/requirements/requirements.md`](../requirements/requirements.md) en est la transcription, avec des identifiants stables (`FR-xx`, `NFR-xx`) repris par les issues, les PR, les tests et ce rapport. Le briefing demande dix livrables (suivis dans [`docs/DELIVERABLES.md`](../DELIVERABLES.md)), six axes d'investigation et treize étapes de rapport (les treize chapitres de ce dossier).

## 2. Exigences fonctionnelles

18 exigences, dont 13 obligatoires (`Core`) et 5 d'extension (`Adv`), réparties en quatre groupes : utilisateurs (FR-01 à 04), messagerie (FR-05 à 08), voix et vidéo (FR-09 à 13), collaboration et fiabilité (FR-14 à 18).

### État au 10 décembre 2026

Colonne « Décision » : ce que l'équipe a retenu (§ 3). Colonne « État » : ce que le dépôt montre.

| ID | Exigence | Portée | Décision | État dans le code | Preuve |
| --- | --- | --- | --- | --- | --- |
| FR-01 | Authentification sécurisée | Core | retenu | **Fait.** Inscription et connexion par mot de passe (haché avec Argon2id). Connexion Microsoft ajoutée en option ([ADR-0020](../adr/0020-connexion-microsoft-entra-id.md), proposé) : voir § 7 | `apps/api/src/modules/auth/` et ses tests ; E2E scénario 1 ([`e2e-messagerie.md`](../reports/e2e-messagerie.md)) |
| FR-02 | Comptes et profils identifiables | Core | retenu | **Fait.** Profil (`/users/me`), recherche d'utilisateurs, noms uniques | `apps/api/src/modules/users/` et ses tests |
| FR-03 | Accès contrôlé aux conversations | Core | retenu | **Fait.** Seuls les membres lisent et écrivent ; un membre retiré perd l'accès en direct | E2E scénario 4 ; tests d'intégration du temps réel |
| FR-04 | Gestion de session sécurisée | Core | retenu | **Fait.** Jeton d'accès de 15 minutes, jeton de rafraîchissement rotatif en cookie `httpOnly`, déconnexion ([ADR-0007](../adr/0007-sessions-jwt-refresh-rotatif.md)) | tests d'authentification (rotation, rejeu) ; E2E scénario 1. **Limite** : le jeton d'accès reste valable après la déconnexion (T24, chapitre 10, non testé) |
| FR-05 | Messages en temps réel | Core | retenu | **Fait.** Événement `message:send` avec acquittement, diffusion Socket.IO | E2E scénario 2 ; mesures de charge ([chapitre 11](11-evaluation-optimisation-performances.md)) |
| FR-06 | Conversations privées et de groupe | Core | retenu | **Fait.** Une seule conversation privée par paire (contrainte en base) | `0001_initial_schema.ts` ; tests des conversations |
| FR-07 | Message lié à son expéditeur et à sa conversation | Core | retenu | **Fait.** Numéro d'ordre `seq` attribué par le serveur par conversation ([ADR-0008](../adr/0008-ordre-idempotence-messages.md)) | contrainte `UNIQUE (conversation_id, seq)` ; tests |
| FR-08 | Historique accessible | Core | retenu | **Fait.** Lecture paginée et resynchronisation par `seq` (`conversation:sync`) | E2E scénarios 3 et 5 |
| FR-09 | Appels voix 1-1 | Core | retenu | **Fait.** Signalisation, client WebRTC, appel vocal et vidéo entre deux navigateurs (image distante reçue) en local et en CI. **Passage par le relais TURN en production : démontré le 2026-12-10** (PR #329, [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md)) | tests d'intégration de la signalisation, 3 scénarios E2E « appels » ([chapitre 8](08-tests-automatises-validation.md) § 4) ; [`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md) ; [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md) |
| FR-10 | Appels vidéo 1-1 | Core | retenu | Idem FR-09 | idem |
| FR-11 | Contrôle du micro et de la caméra | Core | retenu | **Fait.** Couper et rétablir le micro (local) et la caméra (l'état est transmis à l'autre participant par `call:media-state`) | `apps/web/src/features/calls/` et ses tests ; E2E « appel vidéo » (caméra coupée visible des deux côtés). **Micro : non vérifié côté pair** |
| FR-12 | Conférences de groupe | Adv | **suspendu** | **Non implémenté.** Les appels sont 1-1 | — |
| FR-13 | Retour sur la qualité de la communication | Adv | **retenu** | **Partiel.** Collecte `getStats()` côté client et stockage des échantillons (`call_quality_samples`) ; l'analyse est un PoC. Testé ; **collecte non vérifiée en production**, et la campagne `tc netem` n'a pas été exécutée (§ 7) | `apps/web/src/features/calls/quality.ts`, [`call-quality-netem.md`](../reports/call-quality-netem.md) |
| FR-14 | Partage de fichiers | Adv | **suspendu** | **Non implémenté** (aucun envoi de fichier dans l'API ni dans le client) | — |
| FR-15 | Partage d'écran | Adv | **suspendu** | **Non implémenté** (aucun appel à `getDisplayMedia`) | — |
| FR-16 | Gestion des groupes (membres, rôles) | Core | retenu | **Fait.** Ajout, retrait et changement de rôle, avec événements en direct | E2E scénario 4 ; tests des conversations |
| FR-17 | Reprise après coupure réseau | Adv | **retenu (minimum)** | **Fait.** Reconnexion du socket, resynchronisation par `seq`, renvoi sans doublon grâce à `client_msg_id` | E2E scénarios 3 et 5, `--repeat-each=3` : 12 sur 12 |
| FR-18 | Erreurs signifiantes, intégrité des données | Core | retenu | **Fait.** Format d'erreur unique (`code`, message), contraintes d'unicité en base, idempotence des envois | `apps/api/src/errors.ts` et ses tests ; `0001_initial_schema.ts` |

**Bilan** : les 13 exigences `Core` sont retenues et le code les couvre ; l'incertitude porte sur FR-09 et FR-10 (passage par le relais TURN en production démontré le 2026-12-10, mais sur un seul couple de réseaux), sur le micro de FR-11 (non vérifié côté pair) et sur FR-13 (collecte non vérifiée en production). Des 5 extensions, 2 sont retenues (FR-13 partielle, FR-17 faite au minimum) et 3 sont suspendues et **absentes du code** (FR-12, FR-14, FR-15). L'état ci-dessus a été relevé dans le dépôt le 10 décembre ; il ne remplace pas `docs/DELIVERABLES.md`, qui reste la référence des preuves.

## 3. Périmètre retenu, et pourquoi

### Ce que l'encadrant a dit

[`docs/prof-qa.md`](../prof-qa.md) consigne les réponses de l'encadrant :

- **Soutenance le 11 décembre 2026** (question 1).
- **Extensions : « core uniquement et on verra par la suite »** (question 5).
- **Les six axes d'investigation sont obligatoires**, « tout au long du développement » (question 6).
- Notes **individuelles et collective** (question 3) ; rapport **en français** (question 7).
- Grille de notation, durée de la démonstration et réseau de la salle : **non définis** (questions 2 et 8).

### Ce que l'équipe en a tiré

Le planning ([`docs/planning.md`](../planning.md)) fige le périmètre ainsi :

1. **Core d'abord** : authentification, messagerie privée et de groupe, temps réel et historique, appels voix et vidéo 1-1, déploiement et supervision de base.
2. **Deux ajouts retenus parce qu'ils servent les axes obligatoires**, à faible coût : les indicateurs de qualité d'appel (FR-13) alimentent l'analyse de qualité et le PoC d'intelligence artificielle ; la reprise de connexion minimale (FR-17) alimente les tests de fiabilité.
3. **Suspendus** : conférences (FR-12), partage de fichiers (FR-14), partage d'écran (FR-15), k3s, espace d'administration. La règle : ne les rouvrir qu'après le jalon du 4 décembre et seulement si le Core était complet. **Ce n'est pas arrivé** : le gel du périmètre du 4 décembre a tenu.
4. **Ordre de sacrifice** en cas de retard, écrit à l'avance : on ne sacrifie jamais le Core, le déploiement reproductible avec supervision, ni chaque axe à une profondeur minimale **mesurée** ; on sacrifie d'abord les finitions d'interface, puis la profondeur des ADR.

**Pourquoi.** Le projet est noté sur le DevOps, et il restait environ 18 jours à partir du 23 novembre. Trois extensions de plus (conférences, fichiers, écran) auraient consommé le temps des mesures, des tests et de la sécurité, qui sont ce que le barème valorise. L'effet est visible : le rapport peut s'appuyer sur un test de charge, un modèle de menaces, un pipeline testé et des alertes testées, plutôt que sur des fonctions supplémentaires non mesurées.

### Ce que cela coûte

- Aucune conférence de groupe, aucun partage de fichier ni d'écran : ces exigences ne sont pas remplies, et le rapport ne les présente pas comme telles.
- Le périmètre fonctionnel est étroit ; l'effort est mis sur la qualité de ce qui existe.

## 4. Exigences non fonctionnelles et de sécurité

Sept exigences non fonctionnelles (NFR-01 à NFR-07) : performance, scalabilité, disponibilité, sécurité et vie privée, maintenabilité, observabilité, déploiement reproductible. Elles sont rendues **mesurables** (seuils, méthodes de mesure, résultats) au [chapitre 2](02-contraintes-fonctionnelles-non-fonctionnelles.md), puis évaluées aux chapitres 10 (sécurité), 11 (performance) et 12 (exploitation). La scalabilité (NFR-02) a été classée non prioritaire par l'encadrant (consigne C7).

Les exigences de sécurité `SEC-01` à `SEC-13` sont **proposées** dans le [chapitre 10](10-evaluation-securite.md), issues du modèle de menaces STRIDE ; elles ne sont pas encore adoptées (relecture par les quatre membres en cours).

## 5. Les décisions de l'encadrant qui ont changé la spécification

Sept consignes (C1 à C7) ont été données en cours de projet ; leur effet sur l'architecture est détaillé au [chapitre 2](02-contraintes-fonctionnelles-non-fonctionnelles.md) et dans [`prof-qa.md`](../prof-qa.md). Celles qui touchent la **spécification** :

| Consigne | Effet sur les exigences |
| --- | --- |
| **C4** : l'authentification passe par Microsoft (compte ISEN) | FR-01 et FR-02 : ajout d'une connexion Microsoft Entra ID (OpenID Connect avec PKCE), en plus du mot de passe ([ADR-0020](../adr/0020-connexion-microsoft-entra-id.md)). Limite au § 7 |
| **C7** : monolithe modulaire, interfaces définies (OpenAPI, REST standardisé), scalabilité non prioritaire | NFR-02 reléguée ; NFR-05 renforcée par la spécification des interfaces ([`docs/api/`](../api), [ADR-0023](../adr/0023-monolithe-modulaire-et-architecture-hexagonale.md)) |
| **C1, C2, C3, C5, C6** : base hors de la VM, flux TURN séparé de Caddy, IP portée par le load balancer, stockage dans GCP, secrets de la CI | Aucune exigence fonctionnelle ; ce sont des contraintes d'architecture et de déploiement (NFR-03, NFR-04, NFR-07) |

## 6. Organisation de l'équipe

### Rôles ([`docs/team.md`](../team.md))

Principe : **« you build it, you run it »**. Le projet est noté sur le DevOps, donc l'infrastructure, la CI/CD et l'exploitation ne sont pas réservées à une personne : chacun livre sa tranche de bout en bout (code, tests, jobs de CI, déploiement, tableau de bord, alertes, runbook).

| Rôle | Personne | Responsabilité |
| --- | --- | --- |
| **Infra** (lead plateforme) | Sha | Hébergement, IaC, registre, secrets, supervision, modèles de pipeline, tests de charge, déploiement |
| **Dev Messagerie** | Théo | Authentification, utilisateurs, conversations, messages temps réel, historique, reprise de connexion, front et back |
| **Dev Appels** | Mathys | Signalisation WebRTC, écrans d'appel, micro et caméra, qualité d'appel, coturn |
| **Flex** (chef de projet) | Tom | Pilotage, releases, sécurité du pipeline, plan d'urgence, assemblage de la spécification, démonstration, joker ; **binôme de secours CI et déploiement** |

### Comment les décisions se prennent

- Le domaine concerné décide dans son domaine. Un désaccord entre deux domaines est arbitré par le chef de projet ; s'il est partie prenante, les deux autres tranchent à la majorité.
- Toute décision d'architecture passe par un **ADR** ([ADR-0001](../adr/0001-record-architecture-decisions.md)) écrit par un domaine et **relu par un autre** (champ « Relecteur » du modèle).
- Seuls Preact avec Vite et TypeScript avec Fastify étaient actés dès la phase 0 ; tout le reste est une proposition tant qu'un ADR ne l'a pas adoptée.

### Comment le travail est contrôlé

- Pas de push direct sur `main` : branche, pull request, **une approbation d'un autre membre**, propriétaires de code (CODEOWNERS) pour `.github/workflows/` et `infra/`, trois contrôles obligatoires (« PR hygiene », « Semgrep (SAST) », « Lint, typecheck, tests »). Le détail est dans le [chapitre 9](09-infrastructure-deploiement.md) et [`CONTRIBUTING.md`](../../CONTRIBUTING.md).
- Titres de PR au format Conventional Commits, chaque PR cite une exigence ; les versions sont produites par release-please ([ADR-0014](../adr/0014-release-please.md)).
- Rituels : point écrit quotidien, point hebdomadaire, **astreinte tournante**, relecture croisée obligatoire.
- Pas de point unique de défaillance : au moins deux personnes savent déployer et débloquer la CI (Sha, et Tom en binôme).

### Les risques de l'organisation

Le [registre des risques](../risks.md) en nomme plusieurs : goulot sur la messagerie (R1), axes bâclés (R2), un seul membre qui sait déployer (R3), surcharge de certains rôles (R6, R7), contributions individuelles peu visibles (R11). La mitigation de R11 est précise : issues et PR nominatives, un axe au moins par personne, commits sous son propre compte. **Le registre ne dit pas encore si ces risques se sont réalisés** ; le bilan est au chapitre 13.

## 7. Limites et points non vérifiés

À énoncer tels quels à l'oral.

1. **Passage par le relais TURN en production : démontré sur un seul couple de réseaux.** Le 2026-12-10, des appels audio et vidéo de production entre un partage 4G et le wifi de l'école ont transité par le relais (paire `relay` des deux côtés, sans forcer le relais ; PR #329, issue #117, [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md)). Limites : un seul couple de réseaux, deux appels par type, pas de mesure sous charge. Les données d'usage du [chapitre 12](12-monitoring-evaluation-operationnelle.md) relèvent en outre 22 % d'échecs de négociation d'appel en production (séances de l'équipe).
2. **FR-13 : aucun résultat de mesure de qualité.** Le rapport [`call-quality-netem.md`](../reports/call-quality-netem.md) décrit un protocole, sans chiffre : la campagne `tc netem` n'a pas été exécutée. La collecte est testée, pas vérifiée en production ([chapitre 8](08-tests-automatises-validation.md) § 4).
3. **Connexion Microsoft : inutilisable en pratique.** Les comptes ISEN exigent un consentement d'administrateur qui n'a pas été obtenu ; le mot de passe local reste le seul chemin qui fonctionne. L'[ADR-0020](../adr/0020-connexion-microsoft-entra-id.md) est encore « proposé ».
4. **Pas de validation par des utilisateurs réels.** Les exigences viennent du briefing ; il n'y a eu ni personas, ni entretiens, ni test d'utilisabilité. Les exigences sont donc **techniques**, pas issues d'un besoin utilisateur mesuré.
5. **Section « Hors périmètre / à confirmer » de `requirements.md` vide.** Le périmètre figé est écrit dans `planning.md`, qui se présente comme « proposition à valider par l'équipe » ; le gel du 4 décembre a été appliqué dans les faits, mais le document de référence des exigences n'a pas été mis à jour. À corriger.
6. **Grille de notation et durée de la démonstration non définies** (questions 2 et 8) : le périmètre n'a pas pu être ajusté à un barème.
7. **L'état des exigences a été relevé par lecture du dépôt**, pas en rejouant un test d'acceptation pour chaque `FR-xx`. La correspondance exigence par exigence avec les tests existe, **écrite à la main**, au [§ 4 du chapitre 8](08-tests-automatises-validation.md) ; elle n'est ni générée ni vérifiée par un outil.

## 8. Traçabilité

Chaque exigence est reliée à ses preuves ainsi :

```
FR-xx / NFR-xx / SEC-xx  →  issue (jalon = livrable)  →  PR (« Closes #n » + exigence)  →  test ou rapport  →  chapitre
```

Les dix jalons GitHub correspondent aux dix livrables ; le corps de PR doit citer au moins une exigence (contrôle « PR hygiene », obligatoire). Les ADR listent les exigences qu'ils servent dans leur en-tête (par exemple l'ADR-0007 : FR-01, FR-04, FR-17, NFR-04), et les rapports de mesure rappellent en général l'issue, les exigences et le livrable concernés dans leur première ligne.

Ce qui manque : une correspondance **générée ou vérifiée automatiquement**. Le tableau exigence par exigence vers les tests est tenu à la main (§ 4 du chapitre 8) ; le tableau du § 2 de ce chapitre en reprend l'état à la date du 10 décembre.
