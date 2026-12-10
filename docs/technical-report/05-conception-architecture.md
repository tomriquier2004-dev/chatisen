# 5. Conception et documentation de l'architecture

> Statut : version rendue le 2026-12-10 (rédaction : Théo). La relecture croisée prévue le 7 décembre n'est pas consignée pour ce chapitre : sa relecture n'est pas attestée. Le document de référence reste [`docs/architecture.md`](../architecture.md) : ce chapitre en donne la synthèse, les choix structurants et leurs limites, et renvoie vers lui plutôt que de le recopier. État décrit : production du 2026-12-04 (version 0.12.0, déployée par la CI à 11:16 UTC) ; le code de la version 0.13.0 (page d'accueil, § 2) est en production depuis le 2026-12-10.

## En bref

- ChatISEN est un **monolithe modulaire** : une seule API (REST + Socket.IO) découpée en six modules, une base PostgreSQL (Cloud SQL) qui fait foi, Redis pour relier les instances.
- **Le serveur ne transporte jamais l'audio ni la vidéo** : il fait la signalisation ; le média passe en pair-à-pair, ou par coturn sur une VM à part.
- Les **contrats** (REST et événements temps réel) sont écrits une fois dans `packages/shared` ; OpenAPI et AsyncAPI en sont **générées**, et la CI bloque toute dérive.
- Limites assumées : une seule instance d'API en production, architecture hexagonale non faite, choix argumentés mais **pas mesurés**.

## Ce que ce chapitre établit

- La vue d'ensemble, les composants et les flux de données, dans l'état **réellement déployé** au 2026-12-04 et dans la cible.
- Le modèle de données et les contrats d'API et d'événements, avec la manière dont on garantit qu'ils restent à jour.
- Les diagrammes disponibles (contexte, composants, séquences, déploiement) et ce qu'il leur manque.

## 1. Principes de conception

Cinq choix structurent tout le reste. Chacun est rattaché à une exigence et à une décision écrite.

| Principe | Conséquence concrète | Exigences | Décision |
| --- | --- | --- | --- |
| **Le serveur ne transporte jamais l'audio ni la vidéo** | l'API ne fait que la signalisation ; le média circule en pair-à-pair (WebRTC, DTLS-SRTP), relayé par coturn seulement si le P2P échoue | FR-09, FR-10, NFR-02 | [ADR-0009](../adr/0009-webrtc-p2p-coturn.md), [ADR-0019](../adr/0019-coturn-vm-dediee.md) |
| **La base est la seule source de vérité** | ordre des messages par un `seq` attribué en base dans la transaction d'envoi ; rattrapage après coupure par `seq` ; appartenance relue en base à chaque événement | FR-05, FR-07, FR-17, FR-03 | [ADR-0008](../adr/0008-ordre-idempotence-messages.md) |
| **Idempotence côté client** | chaque message porte un `clientMsgId` ; un renvoi après coupure ne crée pas de doublon (contrainte d'unicité en base) | FR-17, FR-18 | ADR-0008 |
| **Le contrôle d'accès est fait par le serveur** | le client ne choisit jamais les rooms Socket.IO qu'il écoute ; le serveur les fait suivre l'appartenance en direct (ajout, retrait) | FR-03, FR-16, NFR-04 | [`architecture.md` § 5.3](../architecture.md#53-changement-dappartenance-pendant-quun-membre-est-connecté-fr-03-fr-16-nfr-04) |
| **Un seul déploiement, découpé en modules** | monolithe modulaire (une image `api`), modules par domaine avec des interfaces explicites, hexagonale visée à l'intérieur de chaque module | NFR-05, NFR-07 | [ADR-0023](../adr/0023-monolithe-modulaire-et-architecture-hexagonale.md) (consigne C7) |

**Pourquoi un monolithe modulaire et pas des micro-services** (résumé de l'ADR-0023) :

- **Cohérence** : l'envoi d'un message vérifie l'appartenance, incrémente `seq` et écrit en **une seule transaction** PostgreSQL. Des services séparés la remplaceraient par des échanges réseau et de la cohérence à terme.
- **Coût d'exploitation** : chaque service ajoute une image à construire et à scanner, un pipeline, des flux réseau à prouver et des sondes à superviser.
- **Séparation là où la charge diffère vraiment** : coturn (relais média) est un service distinct, sur sa propre VM.
- **Limite** : décision argumentée, **pas mesurée** ; aucune mesure ne compare un monolithe et des services sur ce projet.

## 2. Vue d'ensemble et composants

Le schéma de contexte et la table des composants sont dans [`architecture.md` § 1 et § 2](../architecture.md#1-vue-densemble). Le schéma de § 1 montre la **cible** (plusieurs instances d'API, Loki) ; l'état réellement en service au 2026-12-04 est le suivant.

```mermaid
flowchart LR
    U["Navigateur<br/>SPA Preact, Socket.IO, WebRTC"]
    subgraph GCP["Google Cloud, europe-west1"]
        LB["Load balancer réseau<br/>passthrough, TCP 80/443<br/>(IP chatisen-ip)"]
        subgraph VW["VM web chatisen-prod (sans IP publique)"]
            CAD["Caddy<br/>TLS, client statique"]
            API["API Fastify<br/>REST + Socket.IO<br/>(1 instance)"]
            RED[("Redis")]
            PRX["Cloud SQL Auth Proxy"]
            BKP["postgres-backup<br/>pg_dump + age, 6 h"]
            OBS["Prometheus, Grafana"]
        end
        SQL[("Cloud SQL PostgreSQL 16<br/>IP privée")]
        NAT["Cloud NAT<br/>sorties de la VM web"]
        subgraph VT["VM TURN (IP statique dédiée)"]
            TURN["coturn<br/>3478 UDP/TCP, relais UDP 49152-49252"]
        end
    end
    U -- "HTTPS / WSS 443" --> LB --> CAD
    CAD -- "/api, /socket.io" --> API
    CAD -- "/grafana/" --> OBS
    API <--> RED
    API --> PRX --> SQL
    BKP --> PRX
    OBS -- "scrape /metrics" --> API
    OBS -- "scrape 9641 (VPC)" --> TURN
    VW --> NAT
    U <-. "STUN / relais TURN" .-> TURN
    U <-. "média SRTP P2P" .-> U
```

Sources de cette vue : [chapitre 9](09-infrastructure-deploiement.md), [`infra/terraform/`](../../infra/terraform/) (load balancer depuis le 2026-12-03, `lb.tf`), [`bascule-cloudsql-2026-12-02.md`](../reports/bascule-cloudsql-2026-12-02.md), [`infra/observability/compose.yml`](../../infra/observability/compose.yml).

**Écarts entre la cible documentée et la production** :

| Élément de la cible | État au 2026-12-04 |
| --- | --- |
| Plusieurs instances d'API derrière Redis | **une seule** ; l'adapter Redis est testé sur deux instances (`live-rooms.test.ts`), le choix affinité ou WebSocket seul (ADR-0011) n'est pas tranché |
| Logs centralisés dans Loki | **pas de Loki** : aucun fichier de `infra/` ne le déploie ; les logs JSON de l'API restent dans `docker compose logs` (chapitre 12) |
| Copie des sauvegardes dans un bucket | **en service** depuis le 2026-12-10 (#42, [ADR-0027](../adr/0027-copie-des-sauvegardes-vers-cloud-storage.md)) ; restauration depuis le bucket non testée ; Cloud SQL a aussi ses propres sauvegardes quotidiennes |
| VM TURN allumée | elle est arrêtée chaque nuit et doit être allumée avant toute démonstration ; un appel relayé échoue si elle est éteinte |
| PostgreSQL du Compose | toujours démarré sur la VM, comme filet de retour arrière ; il ne reçoit plus d'écritures depuis la bascule du 2026-12-02 |

**Client web.** SPA Preact (`apps/web`). Depuis le 2026-12-10 (PR #341, version 0.13.0), l'espace connecté s'ouvre sur une **page d'accueil** (non-lus, conversations récentes, contacts en ligne, accès aux appels) au lieu d'ouvrir directement une conversation. Elle n'ajoute ni API ni dépendance : tout vient de la liste des conversations et de la présence déjà chargées (`features/home/summary.ts`, 8 tests unitaires, scénario `e2e/accueil.e2e.ts`). Il n'y a pas de routeur : l'accueil n'a pas d'URL propre.

Le diagramme de déploiement détaillé, avec les frontières de confiance et le tableau des flux F00 à F23 (port, protocole, chiffrement, preuve), est dans [`architecture.md` § 8.3](../architecture.md#83-flux-réseau-frontières-de-confiance-vues-j1-et-cible). Il sert aussi d'entrée au modèle STRIDE du [chapitre 10](10-evaluation-securite.md).

## 3. Découpage en modules

Six modules dans `apps/api/src/modules/` (`auth`, `users`, `conversations`, `messages`, `calls`, `turn`), une passerelle temps réel transverse (`realtime/`) et des plugins transverses (authentification, limitation de débit, accès aux données, erreurs, métriques). La table des modules, leurs tables et leurs interfaces est dans [`architecture.md` § 13.1](../architecture.md#131-décision-et-justification).

Règles posées par l'ADR-0023 : un module expose une interface publique (ses **ports**) et n'accède ni aux tables ni au code interne d'un autre. **État honnête** ([§ 13.2](../architecture.md#132-interfaces-entre-modules)) :

- **4 ports existent** dans le code : `SessionEvents`, `MembershipEvents`, `MicrosoftClient`, `RateLimiter`. Les deux premiers découplent les modules métier de Socket.IO : `auth` ferme les sockets d'une session révoquée et `conversations` met à jour les rooms sans connaître Socket.IO.
- **6 écarts** à la règle 2 sont relevés et listés (par exemple `calls` lit la table `conversations`, `conversations` lit la table `users`, `/metrics` lit `call_quality_samples`). Ce sont des défauts à corriger, pas des choix.
- **L'hexagonale n'est pas faite** : les services reçoivent directement le client Kysely, sans port de dépôt. La décomposition cible est dessinée module par module dans [§ 13.3](../architecture.md#133-décomposition-hexagonale-par-module).
- Rien n'**impose** le découpage : la règle ESLint `no-restricted-imports` entre modules, proposée par l'ADR-0023, n'est pas en place. Côté dépôt, en revanche, la frontière `apps/web` ↔ `apps/api` est respectée : les deux ne dépendent que de `packages/shared`.

## 4. Modèle de données

Trois migrations versionnées (`apps/api/src/db/migrations/0001` à `0003`) créent **neuf tables** : `users`, `sessions`, `user_identities` (identité, sessions, comptes Microsoft), `conversations`, `conversation_members`, `messages` (messagerie), `calls`, `call_participants`, `call_quality_samples` (appels et mesures de qualité).

Le diagramme de classes du domaine, le **MCD Merise** et le modèle relationnel sont dans [`architecture.md` § 4](../architecture.md#4-modèle-de-données). Ce qui compte pour la conception :

| Règle | Où elle est garantie | Test |
| --- | --- | --- |
| `(conversation, seq)` unique : un ordre total par conversation | contrainte en base, `seq` attribué dans la transaction d'envoi | `schema.test.ts`, `realtime.test.ts` (« attribue un seq croissant ») |
| `(conversation, client_msg_id)` unique : idempotence | contrainte en base | `schema.test.ts`, `realtime.test.ts` (« est idempotent sur clientMsgId ») |
| une seule conversation privée par paire d'utilisateurs | clé de paire unique | `schema.test.ts`, `conversations.test.ts` |
| un échantillon de qualité n'est accepté que d'un **participant** de l'appel | clé étrangère composite vers `call_participants` | `calls.test.ts` |
| un refresh token n'est stocké que sous forme d'empreinte | `sessions` ne contient pas le jeton | `auth.test.ts` (« ne stocke que l'empreinte ») |

Les migrations sont **idempotentes** (`schema.test.ts`) et ont été rejouées sur Cloud SQL lors de la bascule. Limite : aucune migration n'a encore été **annulée** en production ; le script de déploiement prévient seulement qu'un retour à une ancienne image peut échouer après une migration (`infra/deploy/deploy.sh`).

## 5. Contrats d'API et d'événements

**Une seule définition, partagée.** Les schémas des requêtes, des réponses, des erreurs et des événements sont écrits une fois en TypeBox dans `packages/shared` ([ADR-0005](../adr/0005-contrats-typebox.md)), et importés par le client comme par le serveur. Un contrat modifié casse la compilation des deux côtés : c'est voulu (NFR-05).

| Contrat | Contenu | Document | Garantie |
| --- | --- | --- | --- |
| REST `/api/v1` | auth (dont Microsoft), utilisateurs, conversations et membres, historique paginé, identifiants TURN, qualité d'appel, santé | [`docs/api/openapi/`](../api/openapi/) : une spécification **OpenAPI 3.0** par module et une complète | **générée du code** (routes réellement enregistrées) ; validée par `swagger-parser` ; Fastify valide chaque requête contre son schéma |
| Événements Socket.IO | messages, rattrapage, accusés de lecture, membres, appels et signalisation WebRTC, frappe et présence | [`docs/api/asyncapi/asyncapi.json`](../api/asyncapi/asyncapi.json), **AsyncAPI 3.0** | générée du catalogue `CLIENT_EVENTS` / `SERVER_EVENTS` de `packages/shared/src/realtime.ts`, lui-même vérifié **à la compilation** contre les interfaces typées du serveur et du client |
| Erreurs | format unique `{ error: { code, message, requestId } }`, codes en union TypeScript | [`architecture.md` § 5.1](../architecture.md#51-rest-apiv1) | `contracts.test.ts` refuse un code inconnu ou un champ en trop ; les 5xx sortent sans détail interne (`errors.test.ts`) |

**Rester à jour est contrôlé par la CI** : l'étape « Contrats d'API à jour » du workflow `CI` régénère OpenAPI et AsyncAPI et échoue si `docs/api/` diffère. Une route ou un événement modifié sans régénérer la spécification bloque la PR. Limites : ce contrôle prouve que la spécification décrit les schémas **déclarés**, pas que chaque réponse réelle les respecte ; l'AsyncAPI n'a pas été validée par le parseur officiel `@asyncapi/parser`.

## 6. Flux principaux et diagrammes

| Diagramme | Type | Où |
| --- | --- | --- |
| Contexte et composants | flowchart | [`architecture.md` § 1](../architecture.md#1-vue-densemble), § 2, et la vue de production ci-dessus |
| Classes du domaine, MCD, modèle relationnel | classes, Merise, ER | [§ 4.1 à 4.3](../architecture.md#4-modèle-de-données) |
| Authentification, rotation du refresh token, connexion Microsoft | séquence | [§ 6.1](../architecture.md#61-authentification-et-session) |
| Envoi d'un message entre deux instances (adapter Redis) | séquence | [§ 6.2](../architecture.md#62-envoi-dun-message) |
| Reprise après coupure (FR-17) | étapes | [§ 6.3](../architecture.md#63-reprise-après-coupure-réseau-fr-17) |
| **Appel voix / vidéo 1-1 : signalisation, ICE, TURN, `getStats`** | séquence | [§ 6.4](../architecture.md#64-appel-voix--vidéo-1-1) |
| Retrait et ajout d'un membre connecté | étapes ordonnées | [§ 5.3](../architecture.md#53-changement-dappartenance-pendant-quun-membre-est-connecté-fr-03-fr-16-nfr-04) |
| Décomposition hexagonale (actuelle et cible), un par module | flowchart | [§ 13.3](../architecture.md#133-décomposition-hexagonale-par-module) |
| Déploiement, frontières de confiance, flux réseau | flowchart + tableaux | [§ 8.3](../architecture.md#83-flux-réseau-frontières-de-confiance-vues-j1-et-cible), [`docs/diagrams/chatisen-architecture.drawio`](../diagrams/chatisen-architecture.drawio) |

Deux flux méritent d'être relevés, parce que c'est là que la conception a dû traiter un cas difficile :

**1. Retrait d'un membre connecté** (§ 5.3)

- **Risque** : sans traitement, un membre retiré resterait dans la room `conv:<id>` jusqu'à sa reconnexion et recevrait encore les messages (fuite d'accès).
- **Solution** : commit en base, **puis** sortie de la room relayée à toutes les instances par Redis, **puis** événement ; l'appartenance est en plus revérifiée à chaque événement entrant.
- **Cas dégradé** : si Redis perd l'ordre de sortie, l'accès est borné par l'expiration de l'access token (15 min).
- **Preuve** : `live-rooms.test.ts` (deux instances, client sur celle qui n'a pas traité la requête) et scénario e2e 4 ([chapitre 8](08-tests-automatises-validation.md)).

```mermaid
sequenceDiagram
    participant A as Admin (instance 1)
    participant DB as PostgreSQL
    participant R as Redis
    participant B as Membre retiré (instance 2)
    A->>DB: DELETE membre (commit)
    A->>R: sortir B de conv:id (toutes instances)
    R->>B: socket retirée de la room
    A-->>B: conversation:member-removed
    Note over B: plus aucun message de conv:id
```

**2. Appel 1-1** (§ 6.4)

- L'API délivre des **identifiants TURN éphémères** (HMAC du secret partagé avec coturn, durée de vie courte).
- Elle relaie l'offre, la réponse et les candidats ICE **uniquement entre les deux participants**.
- Le client mesure la qualité (`getStats`) toutes les 5 s et l'envoie par lots.
- **Preuve** : `realtime.test.ts` (« relaie SDP/ICE uniquement entre participants ») et scénarios e2e d'appel.
- **Démontré le 2026-12-10** : un appel audio et un appel vidéo en production entre un partage 4G et un autre réseau passent par le relais TURN, sans forçage (paire `relay` ↔ `relay`, [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md)). Ces appels ont révélé que coturn annonçait une adresse de relais d'exemple (même rapport) ; corrigé par la PR #328 : un appel du 2026-12-10 à 14 h 58 (heure de Paris) montre une paire `relay` des deux côtés qui porte l'IP publique de la VM TURN, et plus `203.0.113.10` : la configuration corrigée est active sur la VM TURN (relevé `webrtc-internals` de Théo, [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md) ; l'opération sur la VM elle-même n'est pas tracée dans le dépôt).

## 7. Limites et documents à corriger

- **Architecture argumentée, pas mesurée** : le choix du monolithe modulaire, la séparation de coturn et le découpage des modules reposent sur des arguments ; seules la tenue en charge d'une instance (chapitre 11) et la diffusion entre deux instances (tests d'intégration) sont mesurées.
- **Hexagonale non faite, 6 écarts aux règles de modules** (§ 3).
- **Points uniques de défaillance assumés** : une seule VM web (le load balancer ne donne pas de redondance avec un seul backend), une seule VM TURN, Cloud SQL zonal sans SLA, supervision sur la VM qu'elle surveille ([`architecture.md` § 8.3](../architecture.md#points-uniques-de-défaillance-état-au-2026-12-03)).
- **Conférences de groupe (FR-12)** : décision mesh ou SFU ouverte, aucun ADR ([§ 7](../architecture.md#7-conférences-multi-participants-fr-12-extension)). **Partage d'écran (FR-15)** décrit en § 6.4 mais non développé.
- **`architecture.md` en retard sur le code** : les § 5.2, 13.1 et 13.2 disaient que la frappe et la présence n'étaient pas implémentées ; ils ont été alignés le 2026-12-10 sur la PR #254 (`typing:set`, `typing:update`, `presence:query`, `presence:update`, `message:read-by`). En revanche, § 1 à 3 citent encore Loki et un dossier `infra/monitoring/` qui n'existent pas (le dossier réel est `infra/observability/`).
- **ADR encore « proposés »** : tous sauf 0001 à 0003 (soit 0004 à 0009, 0012, 0014 à 0025), dont l'ADR-0023 qui porte le découpage. Tant qu'ils ne sont pas relus, ces choix restent des propositions au sens d'[`AGENTS.md`](../../AGENTS.md).

## Preuves

[`docs/architecture.md`](../architecture.md) · [`docs/api/`](../api/) · [ADR-0023](../adr/0023-monolithe-modulaire-et-architecture-hexagonale.md) · `packages/shared/src/realtime.ts` · `apps/api/src/db/migrations/` · [chapitre 8](08-tests-automatises-validation.md) pour les tests cités
