# Architecture de ChatISEN

> **Statut** : 🟠 document vivant — version initiale (phase 0, 2026-11-23).
> **Exigences couvertes** : toutes (voir la [table de traçabilité](#11-traçabilité-exigences--composants)).
>
> Ce document décrit l'architecture **cible**. Seuls deux choix sont actés par l'équipe : **Preact + Vite** côté client et **TypeScript + Fastify** côté serveur. Tout le reste est une **proposition** : chaque choix marqué _proposé_ doit faire l'objet d'un ADR dans [`docs/adr/`](adr/) avant d'être considéré comme acquis (cf. [ADR-0001](adr/0001-record-architecture-decisions.md)).

---

## Lecture rapide : correspondance avec le document demandé par l'encadrant

| Demande de l'encadrant | Où dans ce document | État |
| --- | --- | --- |
| Diagramme de classes du domaine | [§ 4.1](#41-diagramme-de-classes-du-domaine) | rédigé à partir du code |
| Schéma d'architecture générale | [§ 1](#1-vue-densemble) et [§ 2](#2-composants) | rédigé |
| Découpage en micro-services ou monolithe modulaire, défini et justifié | [§ 13.1](#131-décision-et-justification), [ADR-0023](adr/0023-monolithe-modulaire-et-architecture-hexagonale.md) | rédigé, ADR « proposé », à relire par le back |
| Pour chaque module : interfaces d'exploitation (OpenAPI 3.0) | [§ 13.4](#134-interfaces-openapi-30-par-module), [`docs/api/openapi/`](api/openapi/) | une spécification par module et une complète, **générées du code** et validées ; événements Socket.IO en AsyncAPI 3.0 ([`docs/api/asyncapi/`](api/asyncapi/), [§ 5.2](#52-événements-socketio)) ; la CI échoue si l'une d'elles n'est plus à jour |
| Pour chaque module : décomposition hexagonale | [§ 13.3](#133-décomposition-hexagonale-par-module) | état actuel et cible, un diagramme par module |
| Pour chaque module : interfaces avec les autres modules | [§ 13.2](#132-interfaces-entre-modules) | rédigé, avec les écarts constatés |
| Diagramme de déploiement | [§ 8.3](#83-flux-réseau-frontières-de-confiance-vues-j1-et-cible) | rédigé (vues J1 et cible) |
| MCD des bases de données | [§ 4.2](#42-modèle-conceptuel-de-données-mcd) ; modèle physique en [§ 4.3](#43-modèle-relationnel-tables-postgresql) | rédigé en formalisme Merise ; à valider avec l'encadrant |

---

## 1. Vue d'ensemble

ChatISEN est une application web composée d'un **client navigateur** (SPA Preact), d'une **API Fastify** qui sert à la fois le REST et le temps réel (Socket.IO), d'une **base PostgreSQL** pour les données durables, de **Redis** pour l'état partagé entre instances, et d'un serveur **coturn** (STUN/TURN) pour que les flux voix/vidéo WebRTC traversent les NAT.

Principe structurant : **le serveur ne transporte jamais l'audio ni la vidéo.** Il gère l'identité, les messages et la *signalisation* ; les médias circulent en pair-à-pair entre navigateurs (WebRTC), relayés par TURN uniquement quand le P2P direct est impossible.

```mermaid
flowchart LR
    subgraph Client["Navigateur"]
        WEB["SPA Preact + Vite<br/>client Socket.IO<br/>WebRTC"]
    end

    subgraph Edge["Point d'entrée"]
        RP["Reverse proxy<br/>(TLS, fichiers statiques)"]
    end

    subgraph Backend["Back-end"]
        API1["API Fastify 1<br/>REST + Socket.IO"]
        API2["API Fastify N<br/>REST + Socket.IO"]
    end

    subgraph Data["Données"]
        PG[("PostgreSQL<br/>users, conversations,<br/>messages")]
        RD[("Redis<br/>adapter Socket.IO,<br/>présence, rate limit")]
    end

    TURN["coturn<br/>STUN / TURN"]

    subgraph Obs["Observabilité"]
        PROM["Prometheus"]
        LOKI["Loki (non déployé)"]
        GRAF["Grafana"]
    end

    WEB -- "HTTPS / WSS" --> RP
    RP -- "/api, /socket.io" --> API1
    RP -- "/api, /socket.io" --> API2
    API1 & API2 --> PG
    API1 & API2 <--> RD
    WEB <-. "média SRTP (P2P)" .-> WEB
    WEB <-. "STUN / relais TURN (UDP/TCP/TLS)" .-> TURN
    API1 & API2 -- "métriques /metrics" --> PROM
    TURN -- "métriques" --> PROM
    API1 & API2 -- "logs JSON" --> LOKI
    PROM & LOKI --> GRAF
```

---

## 2. Composants

| Composant | Technologie | Responsabilité | Statut du choix |
| --- | --- | --- | --- |
| Client | **Preact + TypeScript + Vite** | UI, état client, client Socket.IO, WebRTC (`getUserMedia`, `RTCPeerConnection`, `getDisplayMedia`, `getStats`) | ✅ acté — ADR à écrire |
| API | **Node 22 + TypeScript + Fastify** | REST (auth, users, conversations, historique), validation des schémas, contrôle d'accès, émission de métriques | ✅ acté — ADR à écrire |
| Temps réel | **Socket.IO**, attaché au serveur HTTP de Fastify (`fastify.server`) | Livraison des messages, présence, accusés de réception, **signalisation WebRTC** | _proposé_ |
| Contrats partagés | `packages/shared` + **TypeBox** | Schémas REST et événements Socket.IO, partagés client/serveur ; TypeBox est natif dans Fastify (JSON Schema + types TS) | _proposé_ (alternative : Zod) |
| Base de données | **PostgreSQL 16** | Données durables, intégrité référentielle, historique | _proposé_ |
| Accès BDD | Drizzle ORM ou Kysely | Requêtes typées, migrations versionnées | _proposé_ |
| État partagé | **Redis 7** | Adapter Socket.IO (diffusion entre instances), présence, compteurs de rate limiting | _proposé_ |
| Traversée NAT | **coturn** | STUN (découverte d'IP publique) + TURN (relais de secours) ; identifiants éphémères | _proposé_ |
| Point d'entrée | **Caddy** (ou Nginx) | Terminaison TLS, service du build statique du client, reverse proxy vers l'API | _proposé_ |
| Métriques | **Prometheus** + `prom-client` | Collecte des métriques API, coturn, Postgres, Redis, conteneurs | _proposé_ |
| Logs | **pino** (natif Fastify) → **Loki** | Logs JSON structurés, corrélés par `requestId` | _proposé, **Loki non déployé** : les logs restent dans `docker compose logs`_ |
| Visualisation / alerting | **Grafana** | Dashboards, alertes | _proposé_ |
| Packaging | **Docker** (multi-stage) + **Compose** | Environnement reproductible dev et déploiement | _proposé_ |

---

## 3. Structure du dépôt

```
apps/
  web/                 SPA Preact + Vite
    src/features/      auth/, chat/, call/  (un dossier par fonctionnalité)
    src/lib/           client API, client Socket.IO, wrapper WebRTC
  api/                 Fastify + Socket.IO
    src/modules/       auth/, users/, conversations/, messages/, calls/, turn/
    src/realtime/      handlers Socket.IO, middleware d'auth du handshake
    src/plugins/       db, redis, metrics, rate-limit, security headers
    migrations/
packages/
  shared/              schémas TypeBox + types : DTO REST, événements Socket.IO, codes d'erreur
infra/
  compose/             docker-compose.yml (+ override dev)
  caddy/               Caddyfile
  coturn/              turnserver.conf
  monitoring/          prometheus.yml, règles d'alerte, dashboards Grafana (JSON), config Loki
docs/
```

Règle : **`apps/web` et `apps/api` ne dépendent jamais l'un de l'autre**, uniquement de `packages/shared`. Un changement de contrat casse la compilation des deux côtés — c'est voulu (NFR-05).

---

## 4. Modèle de données

### 4.1 Diagramme de classes du domaine

Le domaine de ChatISEN tient en trois groupes : l'**identité** (utilisateurs, sessions, identités externes), la **messagerie** (conversations, membres, messages) et les **appels** (appels, participants, mesures de qualité). Le diagramme est établi à partir des types de `apps/api/src/db/schema.ts` et des règles des services ; les opérations sont les comportements portés aujourd'hui par les services de chaque module (§ 13). Les versions de présentation de tous les diagrammes de ce document (classes, MCD, hexagonal par module, architecture) sont dans [`docs/diagrams/chatisen-architecture.drawio`](diagrams/chatisen-architecture.drawio) (une page par diagramme, à ouvrir avec draw.io).

Les trois groupes sont dessinés séparément pour rester lisibles. `User` est répété comme référence dans chaque groupe.

**Identité**

```mermaid
classDiagram
    direction LR
    class User {
        +UUID id
        +String username
        +String email
        +String passwordHash
        +String displayName
        +Date createdAt
        +authenticate(password) bool
    }
    class Session {
        +UUID id
        +String refreshTokenHash
        +UUID familyId
        +Date expiresAt
        +Date revokedAt
        +rotate() Session
        +revoke()
    }
    class UserIdentity {
        +String provider
        +String subject
        +Date createdAt
    }
    class TurnCredentials {
        <<value object>>
        +String username
        +String credential
        +List urls
        +int ttlSeconds
    }
    User "1" --> "0..*" Session : possède
    User "1" --> "0..*" UserIdentity : est lié à
    User ..> TurnCredentials : obtient
```

**Messagerie**

```mermaid
classDiagram
    direction LR
    class Conversation {
        +UUID id
        +ConversationType type
        +String title
        +String privateKey
        +int lastSeq
        +Date createdAt
        +addMember(actor, user, role)
        +changeRole(actor, user, role)
        +removeMember(actor, user)
        +nextSeq() int
    }
    class ConversationMember {
        +MemberRole role
        +int lastReadSeq
        +Date joinedAt
        +markRead(seq)
    }
    class Message {
        +UUID id
        +int seq
        +UUID clientMsgId
        +String body
        +Date createdAt
    }
    class User
    class ConversationType {
        <<enumeration>>
        private
        group
    }
    class MemberRole {
        <<enumeration>>
        owner
        admin
        member
    }
    Conversation "1" *-- "1..50" ConversationMember : contient
    Conversation "1" *-- "0..*" Message : contient
    User "1" --> "0..*" ConversationMember : participe
    User "1" --> "0..*" Message : envoie
    Conversation ..> ConversationType
    ConversationMember ..> MemberRole
```

**Appels**

```mermaid
classDiagram
    direction LR
    class Call {
        +UUID id
        +CallMedia media
        +Date startedAt
        +Date endedAt
        +CallEndReason endReason
        +accept(user)
        +reject(user)
        +hangup(user)
        +expireIfRinging()
    }
    class CallParticipant {
        +Date joinedAt
        +Date leftAt
    }
    class CallQualitySample {
        +Date ts
        +float rttMs
        +float jitterMs
        +float packetLossPct
        +int bitrateKbps
        +IceCandidateType candidateType
    }
    class Conversation
    class User
    class CallMedia {
        <<enumeration>>
        audio
        video
    }
    class CallEndReason {
        <<enumeration>>
        hangup
        rejected
        timeout
        busy
        removed
        disconnected
        failed
    }
    class IceCandidateType {
        <<enumeration>>
        host
        srflx
        relay
    }
    Conversation "1" --> "0..*" Call : héberge
    User "1" --> "0..*" Call : initie
    Call "1" *-- "1..2" CallParticipant : réunit
    User "1" --> "0..*" CallParticipant : participe
    CallParticipant "1" *-- "0..*" CallQualitySample : produit
    Call ..> CallMedia
    Call ..> CallEndReason
    CallQualitySample ..> IceCandidateType
```

Règles que le diagramme ne dessine pas :

- **Conversation privée** : exactement deux membres, tous deux `member`, unicité de la paire garantie par `private_key` (paire d'identifiants triée). **Groupe** : de 1 à 50 membres (`MAX_GROUP_MEMBERS`), un `owner` au minimum ; seul le propriétaire nomme un `admin` ou change un rôle ; un `admin` ne retire que des `member` ; si le dernier propriétaire part, le membre le plus ancien (admins d'abord) le devient.
- **Message** : corps de 1 à 4 000 caractères ; `seq` croissant par conversation, `(conversation_id, client_msg_id)` unique (idempotence, [ADR-0008](adr/0008-ordre-idempotence-messages.md)) ; `last_read_seq` ne recule jamais.
- **Appel** : réservé aux **conversations privées** (1-1) ; un appelé déjà en appel donne la fin `busy` ; une sonnerie sans réponse donne `timeout`. Seul un participant actif envoie des mesures, et l'utilisateur est déduit du jeton, jamais du corps de la requête.
- **Compte Microsoft** : `passwordHash` vaut `NULL` et l'identité est retrouvée par `(provider, subject)` = `("microsoft", "tid:oid")` ([ADR-0020](adr/0020-connexion-microsoft-entra-id.md)).
- **TurnCredentials** n'est pas stocké : valeur calculée par `/turn/credentials` (`username` = `expiration:userId`, `credential` = HMAC-SHA1 du secret partagé).

### 4.2 Modèle conceptuel de données (MCD)

Formalisme **Merise** : les rectangles sont des entités (l'identifiant est précédé de `#`), les ovales des associations, et chaque patte porte la cardinalité **(min, max)** de l'entité dans l'association. L'association « EST MEMBRE » est porteuse de propriétés (rôle, dernier numéro lu, date d'entrée), comme « PARTICIPE » (arrivée et départ d'un appel). Les identifiants techniques sont des UUID.

```mermaid
flowchart LR
    U["UTILISATEUR<br/>#id<br/>nom d'utilisateur (unique)<br/>adresse e-mail (unique)<br/>mot de passe haché (facultatif)<br/>nom affiché<br/>date de création"]
    SES["SESSION<br/>#id<br/>jeton de refresh haché<br/>famille de jetons<br/>expiration, révocation"]
    IDE["IDENTITÉ EXTERNE<br/>#fournisseur, #sujet<br/>date de création"]
    C["CONVERSATION<br/>#id<br/>type (privée, groupe)<br/>titre (groupe)<br/>clé de paire (privée)<br/>dernier numéro d'ordre<br/>date de création"]
    M["MESSAGE<br/>#id<br/>numéro d'ordre (par conversation)<br/>identifiant client (idempotence)<br/>corps, date de création"]
    A["APPEL<br/>#id<br/>média (audio, vidéo)<br/>début, fin, motif de fin"]
    Q["ÉCHANTILLON DE QUALITÉ<br/>#id<br/>horodatage, RTT, gigue<br/>perte, débit<br/>type de candidat ICE"]

    R1(["POSSÈDE"])
    R2(["S'AUTHENTIFIE PAR"])
    R3(["EST MEMBRE<br/>rôle, dernier n° lu, date d'entrée"])
    R4(["CONTIENT"])
    R5(["ÉCRIT"])
    R6(["HÉBERGE"])
    R7(["INITIE"])
    R8(["PARTICIPE<br/>arrivée, départ"])
    R9(["MESURE"])
    R10(["CONCERNE"])

    U ---|"0,n"| R1 ---|"1,1"| SES
    U ---|"0,n"| R2 ---|"1,1"| IDE
    U ---|"0,n"| R3 ---|"1,50 (privée : 2)"| C
    C ---|"0,n"| R4 ---|"1,1"| M
    U ---|"0,n"| R5 ---|"1,1"| M
    C ---|"0,n"| R6 ---|"1,1"| A
    U ---|"0,n"| R7 ---|"1,1"| A
    U ---|"0,n"| R8 ---|"1,2"| A
    U ---|"0,n"| R9 ---|"1,1"| Q
    A ---|"0,n"| R10 ---|"1,1"| Q
```

Contraintes que le MCD ne porte pas (appliquées par le code ou la base) : un échantillon n'est accepté que d'un utilisateur qui **participe** à l'appel concerné (clé étrangère composite vers PARTICIPE) ; une conversation privée a exactement deux membres ; `(numéro d'ordre, conversation)` et `(identifiant client, conversation)` sont uniques. Le **MLD/MPD** qui en découle est donné ci-dessous.

### 4.3 Modèle relationnel (tables PostgreSQL)

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "possède"
    USERS ||--o{ USER_IDENTITIES : "est lié à"
    USERS ||--o{ CONVERSATION_MEMBERS : "est membre"
    CONVERSATIONS ||--o{ CONVERSATION_MEMBERS : "contient"
    CONVERSATIONS ||--o{ MESSAGES : "contient"
    USERS ||--o{ MESSAGES : "envoie"
    CONVERSATIONS ||--o{ CALLS : "héberge"
    USERS ||--o{ CALLS : "initie"
    CALLS ||--o{ CALL_PARTICIPANTS : "réunit"
    USERS ||--o{ CALL_PARTICIPANTS : "participe"
    CALL_PARTICIPANTS ||--o{ CALL_QUALITY_SAMPLES : "produit"

    USERS {
        uuid id PK
        citext username UK
        citext email UK
        text password_hash "Argon2id, NULL si compte Microsoft (ADR-0020)"
        text display_name
        timestamptz created_at
    }
    USER_IDENTITIES {
        text provider PK "microsoft"
        text subject PK "tid:oid"
        uuid user_id FK
        timestamptz created_at
    }
    SESSIONS {
        uuid id PK
        uuid user_id FK
        text refresh_token_hash
        uuid family_id "détection de réutilisation"
        timestamptz expires_at
        timestamptz revoked_at
    }
    CONVERSATIONS {
        uuid id PK
        text type "private | group"
        text title "null si private"
        text private_key UK "paire d'identifiants triée, conversations privées"
        bigint last_seq
        timestamptz created_at
    }
    CONVERSATION_MEMBERS {
        uuid conversation_id PK, FK
        uuid user_id PK, FK
        text role "owner | admin | member"
        bigint last_read_seq
        timestamptz joined_at
    }
    MESSAGES {
        uuid id PK
        uuid conversation_id FK
        uuid sender_id FK
        bigint seq "ordre dans la conversation"
        uuid client_msg_id "idempotence"
        text body
        timestamptz created_at
    }
    CALLS {
        uuid id PK
        uuid conversation_id FK
        text media "audio | video"
        uuid initiator_id FK
        timestamptz started_at
        timestamptz ended_at
        text end_reason
    }
    CALL_PARTICIPANTS {
        uuid call_id PK, FK
        uuid user_id PK, FK
        timestamptz joined_at
        timestamptz left_at
    }
    CALL_QUALITY_SAMPLES {
        bigserial id PK
        uuid call_id FK
        uuid user_id FK
        timestamptz ts
        real rtt_ms
        real jitter_ms
        real packet_loss_pct
        int bitrate_kbps
        text candidate_type "host | srflx | relay"
    }
```

Points de conception :

- **Ordre des messages** : `seq` est un compteur **par conversation**, attribué dans la même transaction que l'insertion (`UPDATE conversations SET last_seq = last_seq + 1 … RETURNING`). Contrainte `UNIQUE (conversation_id, seq)`. L'ordre affiché est celui du serveur, jamais l'horloge du client.
- **Idempotence** : contrainte `UNIQUE (conversation_id, client_msg_id)`. Un client qui renvoie un message après une coupure obtient le message déjà stocké, pas un doublon (FR-17, FR-18).
- **Conversation privée** : une conversation `private` a exactement deux membres ; l'unicité de la paire est garantie applicativement (ou par une colonne `private_key` = paire d'ids triée, `UNIQUE`).
- **Lu / non lu** : `last_read_seq` par membre suffit à calculer les non-lus sans table supplémentaire.
- **`CALL_PARTICIPANTS`** identifie les participants réels d'un appel ; être membre de la conversation ne suffit pas à envoyer des mesures pour cet appel. Une ligne est conservée après le départ (`left_at`) pour garder l'historique des échantillons.
- **`CALL_QUALITY_SAMPLES`** est lié à la paire (`call_id`, `user_id`) de `CALL_PARTICIPANTS` par une clé étrangère composite. L'API déduit `user_id` du JWT, n'accepte pas d'identité dans le corps, valide l'horodatage ISO-8601 envoyé avec chaque échantillon (fenêtre de 10 minutes, tolérance future de 30 secondes), borne les valeurs et limite les lots à 60 échantillons / 30 requêtes par minute / utilisateur. Cette table alimente le travail Data / IA (latence, jitter, perte, débit et type de candidat ICE). Si le volume devient gênant, ces échantillons peuvent être déplacés vers un stockage séparé ; à mesurer avant d'optimiser.
- Index principal : `messages (conversation_id, seq DESC)` — c'est la requête d'historique paginé.

---

## 5. Contrats d'interface

Tous les schémas sont définis **une seule fois** dans `packages/shared` et importés des deux côtés. La spécification **OpenAPI 3.0** de chaque module est générée à partir de ces schémas et des routes réellement enregistrées ([§ 13.4](#134-interfaces-openapi-30-par-module), [`docs/api/openapi/`](api/openapi/)). Fastify valide chaque requête et chaque réponse contre son schéma ; les handlers Socket.IO valident chaque payload entrant.

### 5.1 REST (`/api/v1`)

| Méthode | Route | Rôle | Exigences |
| --- | --- | --- | --- |
| POST | `/auth/register` | Inscription | FR-01, FR-02 |
| POST | `/auth/login` | Connexion → access token + cookie refresh | FR-01, FR-04 |
| POST | `/auth/refresh` | Rotation du refresh token | FR-04 |
| POST | `/auth/logout` | Révocation de la session | FR-04 |
| GET | `/auth/providers` | Fournisseurs de connexion activés (`microsoft: true/false`) | FR-01 |
| GET | `/auth/microsoft/start` | Redirection vers Microsoft (PKCE, `state`, `nonce` en cookie signé) | FR-01 (ADR-0020) |
| GET | `/auth/microsoft/callback` | Retour de Microsoft → session ChatISEN, redirection vers `/` ou `/?authError=` | FR-01, FR-04 (ADR-0020) |
| GET | `/users/me` | Profil de l'utilisateur courant (la modification du profil, `PATCH /users/me`, n'est pas implémentée) | FR-02 |
| GET | `/users?query=` | Recherche d'utilisateurs | FR-02 |
| GET | `/conversations` | Conversations de l'utilisateur + non-lus | FR-06 |
| POST | `/conversations` | Créer une conversation privée ou de groupe | FR-06, FR-16 |
| GET | `/conversations/:id` | Détail d'une conversation | FR-06 |
| POST | `/conversations/:id/members` | Ajouter un membre (propriétaire ou admin) | FR-03, FR-16 |
| PATCH | `/conversations/:id/members/:userId` | Changer le rôle d'un membre (propriétaire) | FR-16 |
| DELETE | `/conversations/:id/members/:userId` | Retirer un membre ou quitter | FR-03, FR-16 |
| GET | `/conversations/:id/messages?before=<seq>&limit=` | Historique paginé | FR-08 |
| GET | `/turn/credentials` | Identifiants TURN éphémères | FR-09, FR-10 |
| POST | `/calls/:id/quality` | Envoi groupé d'échantillons `getStats` par un participant actif (1 à 60 échantillons, 30 lots/minute/utilisateur) | FR-13, NFR-04 |
| GET | `/health/live` · `/health/ready` | Sondes de santé (ready = PG + Redis joignables) | NFR-03, NFR-06 |
| GET | `/metrics` | Exposition Prometheus (réseau interne uniquement) | NFR-06 |

Format d'erreur unique (FR-18) : `{ "error": { "code": "CONVERSATION_FORBIDDEN", "message": "…", "requestId": "…" } }`. Les codes sont une union TypeScript dans `packages/shared`, donc le client peut afficher un message précis pour chacun.

Correspondance entre statut HTTP et code (`apps/api/src/app.ts`, issue #60) : les erreurs métier portent leur propre code (`USERNAME_TAKEN`, `CONVERSATION_FORBIDDEN`…). Les autres erreurs prennent le code de leur statut, avec un message générique qui ne laisse passer aucun détail interne (message d'un parseur, d'un plugin) :

| Statut | Code |
| --- | --- |
| 400 (validation de schéma) | `VALIDATION_FAILED`, avec le champ fautif |
| 401 | `UNAUTHENTICATED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 429 | `RATE_LIMITED` |
| autre 4xx | `VALIDATION_FAILED` |
| 5xx | `INTERNAL_ERROR` (détail uniquement dans les logs) |

### 5.2 Événements Socket.IO

Convention : `domaine:action`. Les événements client → serveur utilisent l'**ack** Socket.IO pour renvoyer `{ ok: true, data }` ou `{ ok: false, error }` (même format d'erreur que le REST, FR-18).

Le contrat est le **catalogue** `CLIENT_EVENTS` / `SERVER_EVENTS` de [`packages/shared/src/realtime.ts`](../packages/shared/src/realtime.ts) : un schéma TypeBox pour chaque payload et chaque ack, vérifié **à la compilation** contre `ClientToServerEvents` et `ServerToClientEvents`, les interfaces qui typent le serveur Socket.IO et le client. Un événement ajouté sans entrée au catalogue, ou un schéma qui ne correspond plus à la signature, fait échouer `pnpm typecheck`. La spécification **AsyncAPI 3.0** [`docs/api/asyncapi/asyncapi.json`](api/asyncapi/asyncapi.json) en est générée (`pnpm --filter @chatisen/api asyncapi`), et la CI échoue si elle n'est pas à jour (§ 13.4). Le tableau ci-dessous en est le résumé.

| Sens | Événement | Payload (résumé) → ack | Rôle |
| --- | --- | --- | --- |
| C → S | `message:send` | `{ conversationId, clientMsgId, body }` → `Message` | Envoi, idempotent par `clientMsgId` (FR-05, FR-07) |
| S → C | `message:new` | `Message` | Diffusion aux membres (FR-05) |
| C → S | `conversation:sync` | `{ conversationId, afterSeq }` → `Message[]` (200 au plus) | Rattrapage après coupure (FR-17) |
| C → S | `message:read` | `{ conversationId, seq }` → `{ lastReadSeq }` | Accusé de lecture (FR-06) |
| S → C | `message:read-by` | `{ conversationId, userId, lastReadSeq }` | Un membre a lu jusqu'à `lastReadSeq` : accusé « Vu », diffusé à la room `conv:*` (FR-06) |
| C → S | `typing:set` | `{ conversationId, typing }` → `{ relayed }` | Début ou fin de frappe, relayé aux autres membres ; appartenance revérifiée, 30 signaux par 10 s et par utilisateur (FR-05) |
| S → C | `typing:update` | `{ conversationId, userId, typing }` | Un autre membre écrit ou a cessé ; sans nouvelle sous 6 s, le client efface l'indicateur (FR-05) |
| C → S | `presence:query` | `{ userIds }` (200 au plus) → `{ online }` | Qui est en ligne parmi ces utilisateurs, limité à ceux qui partagent une conversation avec le demandeur (FR-02) |
| S → C | `presence:update` | `{ userId, online }` | Un contact se connecte (première socket) ou se déconnecte (dernière), toutes instances confondues ; diffusé aux rooms `conv:*` de l'utilisateur (FR-02) |
| S → C | `conversation:member-added` | `{ conversationId, userId, role, by }` | Un membre a été ajouté ; reçu aussi par le membre ajouté (FR-16, § 5.3) |
| S → C | `conversation:member-removed` | `{ conversationId, userId, by, reason }` | Un membre a été retiré ou a quitté ; reçu aussi par le membre retiré (FR-03, FR-16, § 5.3) |
| S → C | `conversation:member-updated` | `{ conversationId, userId, role, by }` | Le rôle d'un membre a changé (FR-16) |
| C → S | `call:invite` | `{ conversationId, media }` → `{ callId }` | Démarrer un appel (FR-09, FR-10) |
| S → C | `call:incoming` | `{ callId, conversationId, from, media }` | Sonnerie |
| C → S | `call:accept` / `call:reject` | `{ callId }` → `{ callId }` | Réponse à l'appel |
| S → C | `call:accepted` | `{ callId, userId }` | L'appelé a accepté |
| C → S | `call:hangup` | `{ callId, reason?, negotiationFailed? }` → `{ callId }` | Raccrocher, ou signaler l'échec de la négociation |
| C ↔ S | `call:media-state` | `{ callId, to, cameraEnabled }` → `{ relayed }` ; reçu `{ callId, from, cameraEnabled }` | État de la caméra relayé au pair |
| C ↔ S | `rtc:offer` / `rtc:answer` | `{ callId, to, sdp }` → `{ relayed }` ; reçu `{ callId, from, sdp }` | Signalisation SDP |
| C ↔ S | `rtc:ice-candidate` | `{ callId, to, candidate }` → `{ relayed }` ; reçu `{ callId, from, candidate }` | Candidats ICE |
| S → C | `call:ended` | `{ callId, reason }` | Fin d'appel |

**Présence, frappe et « Vu »** sont implémentés depuis la PR #254 (catalogue, gestionnaires dans [`apps/api/src/realtime/index.ts`](../apps/api/src/realtime/index.ts), tests dans `realtime.test.ts`) et en production depuis la version 0.12.0. Ils remplacent `typing:start` / `typing:stop` et `presence:update { userId, status }` d'une version antérieure de ce tableau. La présence n'est pas stockée : le serveur compte les sockets de la room `user:<userId>` avec `fetchSockets()`, qui passe par l'adapter Redis, donc toutes instances confondues. Limite connue (menace T23, point B du chapitre 10 du rapport) : tout membre d'une conversation commune voit la présence, la frappe et le « Vu », sans option pour les masquer.

Rooms Socket.IO : `user:<userId>` (toutes les connexions d'un utilisateur, pour les notifications et la sonnerie) et `conv:<conversationId>` (diffusion des messages). Le serveur fait rejoindre les rooms `conv:*` **lui-même**, d'après la base, au handshake : le client ne choisit jamais les rooms qu'il écoute (FR-03). Quand l'appartenance change pendant qu'un membre est connecté, le serveur met ses rooms à jour en direct (§ 5.3).

### 5.3 Changement d'appartenance pendant qu'un membre est connecté (FR-03, FR-16, NFR-04)

Le handshake ne suffit pas : un membre retiré d'un groupe resterait dans la room `conv:<id>` jusqu'à sa reconnexion et continuerait à recevoir `message:new`. C'est une **fuite d'accès** à une conversation privée. Règle : **l'appartenance en base est la seule source de vérité, et les rooms la suivent en direct**, sans attendre une reconnexion.

**Déclencheurs.** Toute écriture dans `conversation_members` : `POST /conversations/:id/members` (ajout), `DELETE /conversations/:id/members/:userId` (retrait par un owner/admin, ou départ volontaire quand `userId` est soi-même), création d'une conversation, suppression d'une conversation. Un changement de rôle ne touche pas aux rooms.

**Retrait d'un membre** — dans cet ordre :

1. Transaction : `DELETE FROM conversation_members …`, puis **commit**.
2. Après le commit, l'instance qui a traité la requête appelle `io.in("user:<userId>").socketsLeave("conv:<conversationId>")`. Avec l'adapter Redis, l'opération est **relayée à toutes les instances** : toutes les sockets de l'utilisateur quittent la room, quelle que soit l'instance où elles sont connectées. À partir de là, il ne reçoit plus de `message:new` pour cette conversation.
3. Émission de `conversation:member-removed` à `user:<userId>` (le client retire la conversation de sa liste et ferme la vue si elle est ouverte), puis à `conv:<conversationId>` (les membres restants mettent à jour la liste des membres).
4. Si le membre retiré est dans un appel de cette conversation, le serveur le sort de l'appel (`call:ended { reason: "removed" }`, à implémenter avec la signalisation d'appel) : la signalisation lui est refusée, même si le média P2P déjà établi ne peut être coupé que par ses pairs, qui reçoivent aussi l'événement et ferment la connexion.

**Ajout d'un membre** — même schéma, sens inverse : commit, puis `io.in("user:<userId>").socketsJoin("conv:<conversationId>")` (relayé par Redis), puis `conversation:member-added` à `user:<userId>` et à `conv:<conversationId>`. Le client ajouté affiche la conversation et charge l'historique par REST (`GET /conversations/:id/messages`) ; **aucune reconnexion n'est nécessaire**.

**Autorisation à chaque événement entrant** (défense en profondeur). Être dans une room ne donne aucun droit. Chaque événement client → serveur qui porte un `conversationId` (`message:send`, `conversation:sync`, `message:read`, `typing:set`, `call:invite`) revérifie l'appartenance en base au moment de l'émission, et renvoie `CONVERSATION_FORBIDDEN` dans l'ack sinon. Un membre retiré ne peut donc ni écrire, ni rattraper l'historique par `conversation:sync`, même si une socket était restée dans la room par erreur. Si un cache d'appartenance est ajouté pour la performance, il est invalidé dans la même étape 2 que les rooms.

**Courses et cas limites.**

- **Message envoyé pendant le retrait** : un message dont la transaction est validée avant celle du retrait peut encore être livré au membre retiré ; ceux validés après ne le sont pas. La frontière est le commit du retrait, c'est le comportement attendu.
- **Reconnexion pendant le retrait** : le handshake relit l'appartenance en base. Une socket qui se connecte après le commit ne rejoint pas la room ; une socket qui se connecte juste avant est couverte par l'étape 2.
- **Message Redis perdu** : l'adapter Redis repose sur le pub/sub, sans garantie de livraison. Si une instance manque le `socketsLeave` (coupure Redis), une socket peut rester dans la room. Garde-fous : l'autorisation à chaque événement entrant (ci-dessus), et la déconnexion à l'expiration de l'access token (15 min, § 6.1) qui force un nouveau handshake depuis la base. La fenêtre d'exposition est donc **bornée à 15 minutes** dans ce cas de panne ; elle est à signaler dans le rapport sécurité.
- **Déconnexion forcée** : quand ce n'est plus une conversation mais le compte ou la session qui perd ses droits (logout, révocation d'une famille de refresh tokens, compte désactivé), le serveur ferme les sockets concernées avec `disconnectSockets(true)`, relayé lui aussi à toutes les instances. Chaque socket rejoint au handshake une room `session:<sessionId>` : un logout ne ferme que les sockets de cette session, une révocation de famille ferme celles de toute la famille, et les autres appareils de l'utilisateur restent connectés.
- **Suppression d'une conversation** : `io.in("conv:<conversationId>").socketsLeave("conv:<conversationId>")` après le commit, puis `conversation:member-removed { reason: "deleted" }` à chaque ancien membre.

**Implémentation et tests** : `apps/api/src/realtime/events.ts` (issue #57, suite de #7), testé par `apps/api/src/realtime/live-rooms.test.ts`. Deux instances d'API derrière un même Redis, deux clients connectés sur deux instances différentes :

- retrait : B est retiré par A via REST ; B reçoit `conversation:member-removed` ; un message envoyé ensuite par A **n'arrive pas** chez B ; `message:send` et `conversation:sync` de B sont refusés ;
- ajout : C est ajouté pendant qu'il est connecté ; il reçoit `conversation:member-added` puis le message suivant envoyé dans la conversation, **sans reconnexion** ;
- les deux cas sont joués avec le client concerné sur l'instance qui **n'a pas** traité la requête REST, pour prouver le relais par l'adapter Redis.

---

## 6. Flux principaux

### 6.1 Authentification et session

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as API Fastify
    participant DB as PostgreSQL

    C->>A: POST /auth/login {username, password}
    A->>DB: lecture user (password_hash)
    A->>A: vérification Argon2id
    A->>DB: INSERT session (hash du refresh token, family_id)
    A-->>C: 200 {accessToken (JWT, 15 min)}<br/>Set-Cookie: refresh (httpOnly, Secure, SameSite=Strict, Path=/api/v1/auth)
    Note over C: access token gardé en mémoire uniquement<br/>(jamais dans localStorage)

    C->>A: Socket.IO handshake auth: {token}
    A->>A: vérifie le JWT, charge les conversations,<br/>joint les rooms user et conv

    Note over C,A: À l'expiration de l'access token
    C->>A: POST /auth/refresh (cookie)
    A->>DB: session valide ? → rotation : ancien révoqué, nouveau émis
    A-->>C: nouvel accessToken + nouveau cookie
```

- **Rotation avec détection de réutilisation** : si un refresh token déjà révoqué est présenté, toute la famille de sessions (`family_id`) est révoquée — signe de vol de token.
- **Connexion Microsoft** ([ADR-0020](adr/0020-connexion-microsoft-entra-id.md)) : flux Authorization Code + PKCE côté API ; le jeton ID est validé par l'API, puis la session est **la même** que ci-dessus (cookie de refresh posé au retour, le client appelle `/auth/refresh`). Compte retrouvé par `tid:oid`, lié par adresse seulement si Microsoft la garantit (`xms_edov`).
- **Socket.IO et expiration** : le JWT est vérifié au handshake ; le serveur programme une déconnexion à l'expiration (`exp`). Le client rafraîchit puis se reconnecte avec le nouveau token, ce qui réutilise le mécanisme de reconnexion (§ 6.3).

### 6.2 Envoi d'un message

```mermaid
sequenceDiagram
    autonumber
    participant S as Expéditeur
    participant A as API (instance X)
    participant DB as PostgreSQL
    participant R as Redis
    participant B as API (instance Y)
    participant D as Destinataire

    S->>A: message:send {conversationId, clientMsgId, body}
    A->>A: validation du schéma + membre de la conversation ?
    A->>DB: transaction : incrément last_seq, INSERT message
    A-->>S: ack {id, seq, createdAt}
    A->>R: diffusion room de la conversation (adapter Redis)
    R->>B: relais
    B-->>D: message:new
```

L'expéditeur affiche le message **immédiatement** en état « envoi… », puis le confirme à la réception de l'ack. Sans ack après un délai, il renvoie avec le **même `clientMsgId`** : grâce à l'idempotence, aucun doublon n'est créé.

### 6.3 Reprise après coupure réseau (FR-17)

1. Socket.IO détecte la coupure et se reconnecte automatiquement (backoff exponentiel).
2. Le client conserve, pour chaque conversation ouverte, le dernier `seq` reçu.
3. À la reconnexion, il émet `conversation:sync { afterSeq }` et reçoit les messages manqués, dans l'ordre.
4. Les messages restés en « envoi… » sont renvoyés avec leur `clientMsgId` d'origine.

La fonction *connection state recovery* de Socket.IO peut accélérer les coupures très courtes, mais **la base reste la source de vérité** : le rattrapage par `seq` fonctionne même si le client retombe sur une autre instance.

### 6.4 Appel voix / vidéo 1-1

```mermaid
sequenceDiagram
    autonumber
    participant A as Appelant
    participant S as API (signalisation)
    participant B as Appelé
    participant T as coturn

    A->>S: GET /turn/credentials
    S-->>A: {urls, username, credential, ttl}
    A->>S: call:invite {conversationId, media}
    S-->>B: call:incoming {callId, from, media}
    B->>S: call:accept {callId}
    B->>S: GET /turn/credentials
    S-->>A: call:accepted
    A->>A: getUserMedia + RTCPeerConnection(iceServers)
    A->>S: rtc:offer {sdp}
    S-->>B: rtc:offer
    B->>S: rtc:answer {sdp}
    S-->>A: rtc:answer
    A->>S: rtc:ice-candidate (en continu)
    S-->>B: rtc:ice-candidate
    B->>S: rtc:ice-candidate
    S-->>A: rtc:ice-candidate
    A-->>T: STUN : découverte IP publique
    A-->>B: média SRTP direct (P2P)
    B-->>A: média SRTP direct (P2P)
    Note over A,B: Si le P2P échoue (NAT symétrique, UDP filtré) :<br/>média relayé par TURN
    loop toutes les 5 s
        A->>A: pc.getStats() → rtt, jitter, perte, type de candidat
    end
    A->>S: POST /calls/:id/quality (lot d'échantillons)
```

- **Identifiants TURN éphémères** : coturn en mode `use-auth-secret` ; l'API génère `username = <expiration>:<userId>` et `credential = HMAC-SHA1(secret, username)`, avec une durée de vie courte. Aucun mot de passe TURN statique n'est exposé au client.
- coturn écoute en **UDP 3478 et TCP 3478**, avec une plage de relais UDP **49152-49252** ([ADR-0016](adr/0016-point-d-entree-caddy-et-ports-turn.md) § 5). Il n'y a **pas de TURN sur TLS 443** : Caddy occupe ce port, et le TLS sur 5349 n'est pas retenu pour la première version (le média WebRTC reste chiffré par DTLS-SRTP, mais les messages TURN eux-mêmes ne le sont pas). Un réseau qui ne laisse passer que le 443 bloquera donc les appels relayés : c'est le risque R4, à mesurer depuis le réseau de la salle de démo.
- **Micro / caméra** (FR-11) : activation / désactivation via `track.enabled`, sans renégociation. **Partage d'écran** (FR-15) : `getDisplayMedia()` puis `RTCRtpSender.replaceTrack()` sur la piste vidéo, sans renégociation non plus.

---

## 7. Conférences multi-participants (FR-12, extension)

Décision **ouverte** — ADR à écrire avant toute implémentation.

| Option | Principe | Pour | Contre |
| --- | --- | --- | --- |
| **Mesh** | Chaque participant ouvre une connexion vers chacun des autres | Aucune infra média, réutilise la signalisation 1-1 | n × (n − 1) flux : bande passante montante et CPU explosent au-delà de 3-4 participants |
| **SFU** (mediasoup, LiveKit, Janus) | Chaque participant envoie un flux au serveur, qui le redistribue | Passe à l'échelle, permet le simulcast | Nouveau composant critique, beaucoup plus de complexité, coût serveur |

Proposition : **mesh limité à 3-4 participants**, avec une limite **mesurée** (CPU, débit, qualité via `getStats` à 2, 3, 4 participants) et documentée. Le rapport explique ce qu'un SFU résoudrait et à partir de quel seuil il deviendrait nécessaire.

---

## 8. Déploiement

### 8.1 Topologie (Docker Compose)

```mermaid
flowchart TB
    subgraph Host["Hôte (VM)"]
        subgraph Public["Ports publics"]
            CADDY["caddy<br/>:443 / :80"]
            COTURN["coturn<br/>3478 UDP/TCP<br/>+ plage relais UDP 49152-49252"]
        end
        subgraph Internal["Réseau interne Docker"]
            API["api (N instances)<br/>:3000"]
            PG[("postgres<br/>volume pg-data")]
            BKP["postgres-backup<br/>pg_dump chiffré (age), toutes les 6 h"]
            VBK[("volume pg-backups")]
            RD[("redis")]
            PROM["prometheus"]
            LOKI["loki (non déployé)"]
            GRAF["grafana"]
            EXP["exporters<br/>postgres, redis, cAdvisor"]
        end
    end
    CADDY --> API
    ADM["Admin"] -. "tunnel SSH, 127.0.0.1:3000" .-> GRAF
    API --> PG
    API --> RD
    BKP -- "pg_dump" --> PG
    BKP -- "fichiers .dump.age" --> VBK
    VBK -- "copie chiffrée (HTTPS)" --> OFF["bucket Cloud Storage"]
    PROM --> API
    PROM --> EXP
    PROM --> COTURN
    GRAF --> PROM
    GRAF --> LOKI
```

- **Un seul `docker compose up`** démarre l'environnement complet ; les mêmes images servent en dev et en déploiement (NFR-07).
- coturn tourne de préférence en `network_mode: host` : le NAT de Docker sur une large plage UDP dégrade les performances et complique la configuration.
- **Postgres et Redis ne sont jamais exposés publiquement.** `/metrics` n'est accessible que depuis le réseau interne. Seule l'interface Grafana est publiée par Caddy, en HTTPS sous `/grafana/`, avec son authentification native ; Prometheus n'a aucune route publique ([ADR-0024](adr/0024-acces-public-grafana-prometheus.md)). Leurs ports hôte restent liés à `127.0.0.1`, et la datasource Grafana utilise `http://prometheus:9090` sur le réseau Docker privé. Loki reste privé. La vue cible du § 8.3 déplace PostgreSQL vers Cloud SQL pour PostgreSQL ([ADR-0017](adr/0017-base-de-donnees-cloud-sql.md), proposé), sans IP publique : la base reste joignable seulement depuis le VPC, ce qui garde cette règle.
- **Sauvegardes** ([`infra/backup/`](../infra/backup/), issue #9) : le service `postgres-backup` fait un `pg_dump` toutes les 6 h, chiffré avec la **clé publique** age de l'équipe (la clé privée n'est jamais sur le serveur), dans le volume `pg-backups`, distinct de `pg-data`. Rétention 7 jours. RPO = 6 h. La restauration est testée automatiquement chaque semaine et à chaque changement de `infra/backup/` ; procédure et RTO mesuré dans le [runbook](technical-report/12-monitoring-evaluation-operationnelle.md#runbook--sauvegarde-et-restauration-de-postgresql). La copie hors de l'hôte, vers un bucket Cloud Storage ([ADR-0027](adr/0027-copie-des-sauvegardes-vers-cloud-storage.md)), est en service depuis le 2026-12-10 (#42) ; la restauration depuis le bucket n'est pas testée.
- **Plusieurs instances d'API** : l'adapter Redis gère la diffusion entre instances. Socket.IO exige des **sticky sessions** si le transport *long-polling* est utilisé ; deux options, à trancher par ADR : affinité dans le reverse proxy, ou transport `websocket` seul (plus simple, perd le repli HTTP).
- **Hébergement** (état au 2026-12-03) : Google Cloud. VM web derrière un load balancer réseau passthrough, sortie par Cloud NAT ; VM TURN dédiée avec sa propre IP statique ; base sur Cloud SQL ([ADR-0017](adr/0017-base-de-donnees-cloud-sql.md), [ADR-0018](adr/0018-terraform-et-load-balancer-gcp.md), [ADR-0019](adr/0019-coturn-vm-dediee.md), statut « proposé »). La vue J1 (une seule VM, [ADR-0012](adr/0012-deploiement-et-hebergement.md)) est dépassée. Point d'entrée Caddy sur un seul nom d'hôte ([ADR-0016](adr/0016-point-d-entree-caddy-et-ports-turn.md)). Kubernetes (k3s) est suspendu par le planning ; flux, ports et chiffrements en § 8.3.

### 8.2 Chaîne CI/CD

```
PR  : hygiène PR → lint → typecheck → tests (Vitest) → Semgrep (SAST)        [en place : hygiène + Semgrep]
main: … → build images Docker → Trivy (scan d'image) → push registry → déploiement
```

Les images sont taguées avec le SHA du commit ; **un rollback = redéployer le tag précédent**.

### 8.3 Flux réseau, frontières de confiance, vues J1 et cible

Version du 25 novembre 2026, après la review de Tom. Cette section sert à **transcrire l'architecture en code** : chaque flux a un numéro `Fxx`, une preuve et, en fin de section, le fichier ou la ressource qui le met en œuvre. Deux vues :

- **J1** (27 novembre) : une seule VM, tout dans le Compose, ce qu'on peut déployer sûrement.
- **État au 2026-12-03** : le load balancer réseau passthrough devant la VM web et Cloud NAT sont **en service depuis le 2026-12-03** (`infra/terraform/lb.tf`, ADR-0018 ; coupure de bascule mesurée à environ 38 s) ; TURN reste hors du load balancer, sur sa propre IP.
- **État au 2026-12-02** : **Cloud SQL est en service** (ADR-0017), la **VM TURN dédiée existe** avec sa **propre IP statique** (créée par Terraform, coturn déployé dessus) et non l'IP d'un load balancer, qui **n'est pas créé** ; Cloud NAT et l'IAP restent ceux de la cible décrite ci-dessous, sauf le SSH par IAP, en place. Voir [`tests-turn-2026-12-02.md`](reports/tests-turn-2026-12-02.md).
- **Cible** : load balancer réseau passthrough qui porte l'IP du trafic web (**retenu par l'équipe**, consigne du prof ; TURN garde sa propre IP), VM TURN séparée (consigne du prof, ADR-0016 à amender), base sur Cloud SQL pour PostgreSQL (**décidée**, ADR-0017), copie des sauvegardes dans un bucket Cloud Storage. Rien n'est à faire avant J1.

`<IP>` désigne l'IP statique `chatisen-ip` (attachée à la VM en J1, portée par le load balancer en cible). Elle n'est pas écrite dans le dépôt, qui est public. Les schémas draw.io et leurs exports PNG la contiennent : ils ne sont pas versionnés tant qu'elle n'y est pas remplacée par `<IP>`. Les versions de présentation des deux vues, **sans l'IP** et lisibles à l'écran, sont dans [`docs/diagrams/chatisen-architecture.drawio`](diagrams/chatisen-architecture.drawio) (pages « Infrastructure J1 » et « Infrastructure cible »).

État : **existant** (en place ou dans le code) · **proposé** (décidé ou en cours, pas déployé) · **à trancher** · **faiblesse** (en place, à corriger) · **à confirmer** (contradiction entre une décision de l'équipe et le dépôt, voir plus bas) · **manquant**.

#### Vue J1 : une VM, tout dans le Compose

```mermaid
flowchart LR
    subgraph NET["Internet (non fiable)"]
        U["Navigateur"]
        ADM["Admin (gcloud)"]
        DNS["DNS du prof"]
        ACME["Let's Encrypt ou ZeroSSL<br/>émetteur non prouvé"]
    end
    subgraph GH["GitHub (CI)"]
        CI["GitHub Actions<br/>tests, Semgrep, build, Trivy"]
        REG["Registre d'images<br/>à choisir (#12)"]
    end
    subgraph GCP["Google Cloud, projet chatisen (ADR-0012)"]
        IP["IP statique chatisen-ip"]
        FW["Pare-feu VPC<br/>chatisen-web : 80, 443<br/>chatisen-turn : 3478, 49152-49252<br/>default-allow-ssh : 22 ouvert à Internet (faiblesse)"]
        subgraph VM["VM chatisen-prod : seule VM, arrêt à minuit"]
            SSHD["sshd :22<br/>OS Login"]
            COT["coturn<br/>3478 udp/tcp, relais 49152-49252"]
            MON["Prometheus, Grafana (Loki non déployé)<br/>ports hôte loopback ; Grafana via Caddy"]
            subgraph DK["Réseau Docker interne : seul Caddy est publié"]
                CAD["Caddy 80, 443<br/>client statique /srv/web"]
                API["API Fastify :3000<br/>non publié"]
                RED[("Redis :6379")]
                PG[("PostgreSQL :5432<br/>à confirmer")]
                BKP["Sauvegardes<br/>pg_dump + age, 6 h"]
            end
        end
    end
    OFF["Copie hors de l'hôte<br/>bucket Cloud Storage (#42)"]
    U -- "F00 résolution" --> DNS
    U -- "F01 HTTPS + WSS 443, F02 HTTP 80" --> IP
    U -- "F04 TURN 3478, F05 relais UDP" --> IP
    ACME -- "F03 HTTP-01 80" --> IP
    ADM -- "F07 SSH 22" --> IP
    IP --> FW
    FW --> CAD
    FW --> COT
    FW --> SSHD
    CAD -- "F11 HTTP en clair" --> API
    API -- "F12 en clair" --> RED
    API -- "F13 en clair" --> PG
    BKP -- "F14 pg_dump" --> PG
    BKP -. "F21 à créer" .-> OFF
    U -- "F15 HTTPS /grafana" --> CAD
    CI -- "F19 push" --> REG
    VM -- "F20 pull" --> REG
    CI -. "F09 via IAP (ADR-0025)" .-> SSHD
    API -. "F17 secret HMAC partagé, aucun flux" .- COT
```

#### Vue cible : load balancer, VM TURN, Cloud SQL

En service au 3 décembre 2026 : load balancer web, Cloud NAT, VM TURN et Cloud SQL. La copie des sauvegardes dans un bucket (#42) est en service depuis le 2026-12-10. Reste cible : seconde instance d'API (ADR-0011).

```mermaid
flowchart LR
    subgraph NET["Internet (non fiable)"]
        U["Navigateur"]
        ADM["Admin (gcloud)"]
        DNS["DNS du prof"]
        ACME["Let's Encrypt ou ZeroSSL"]
        HC["Sondes de santé Google"]
    end
    subgraph GH["GitHub (CI)"]
        CI["GitHub Actions<br/>build, Trivy, digest (#43)"]
        REG["Registre d'images<br/>à choisir (#12)"]
    end
    subgraph GCP["Google Cloud, projet chatisen"]
        IP["IP statique chatisen-ip"]
        IPT["IP statique chatisen-turn-ip"]
        LB["Load balancer réseau (en service)<br/>passthrough TCP<br/>web 80, 443 seulement"]
        IAP["IAP 35.235.240.0/20<br/>SSH et déploiement"]
        NAT["Cloud NAT<br/>sortie des VM (F18)"]
        FW["Pare-feu VPC<br/>chatisen-web, chatisen-turn, chatisen-ssh-iap<br/>default-allow-ssh supprimée"]
        subgraph VW["VM web"]
            SSHD["sshd :22<br/>OS Login"]
            MON["Prometheus, Grafana (Loki non déployé)<br/>ports hôte loopback ; Grafana via Caddy"]
            subgraph DK["Réseau Docker interne : seul Caddy est publié"]
                CAD["Caddy 80, 443<br/>client statique"]
                API["API Fastify x2<br/>ADR-0011 ouvert"]
                RED[("Redis")]
                BKP["Sauvegardes<br/>pg_dump + age"]
            end
        end
        subgraph VT["VM TURN : consigne du prof, ADR-0016 à amender"]
            COT["coturn<br/>external-ip = IP statique de la VM TURN"]
        end
        subgraph CSQL["Cloud SQL, europe-west1 (ADR-0017)"]
            PGS[("PostgreSQL 16<br/>IP privée seulement, TLS exigé")]
        end
        OFF["Bucket Cloud Storage<br/>copie des sauvegardes (#42)"]
    end
    U -- "F00 résolution" --> DNS
    U -- "F01 HTTPS + WSS 443, F02 HTTP 80" --> IP
    U -- "F04 TURN 3478, F05 relais UDP" --> IPT
    ACME -- "F03 HTTP-01 80" --> IP
    ADM -- "F08 SSH via IAP" --> IAP
    CI -. "F09 via IAP (ADR-0025)" .-> IAP
    IAP --> SSHD
    IP --> LB
    LB --> FW
    FW -- "web 80, 443" --> CAD
    IPT --> FW
    FW -- "TURN, hors load balancer" --> COT
    HC -- "F10 sondes" --> VW
    CAD -- "F11 HTTP en clair" --> API
    API -- "F12 en clair" --> RED
    API -- "F13 PostgreSQL, TLS, IP privée du VPC" --> PGS
    BKP -- "F14 pg_dump, TLS" --> PGS
    BKP -. "F21 copie chiffrée age, API Google" .-> OFF
    MON -- "F16 métriques 9641" --> COT
    U -- "F15 HTTPS /grafana" --> CAD
    API -. "F17 secret HMAC partagé, aucun flux" .- COT
    VW -- "F18 sortie" --> NAT
    VT -- "F18 sortie" --> NAT
    CI -- "F19 push" --> REG
    VW -- "F20 pull" --> REG
```

#### Base, TURN et point d'entrée : décisions du 25 novembre

| Sujet | Pour (décision de THEO / consigne du prof) | Contre ou risque (review de Tom) | Dans les vues |
| --- | --- | --- | --- |
| **Base sur Cloud SQL pour PostgreSQL** ([ADR-0017](adr/0017-base-de-donnees-cloud-sql.md), **décidée** par THEO, remplace la piste Supabase) | Consigne du prof : pas de base sur la VM ; reste dans GCP, IP privée dans le VPC (pas d'aller-retour Internet, pas d'exposition publique) ; sauvegardes automatiques et copie dans un bucket (traite #42) ; PostgreSQL standard, Kysely et les migrations ne changent pas | **Payant** (environ 5 $ jusqu'au 11 décembre en `db-f1-micro`, tarifs de région non confirmée, à vérifier) ; pas de SLA en cœur partagé ; accès privé aux services à configurer ; changer l'hébergement de la base à deux jours de J1 est risqué | J1 : PostgreSQL dans le Compose tant que l'instance n'est pas validée. Cible : Cloud SQL |
| **VM TURN séparée** (consigne du prof) | Le prof : séparer le flux vers coturn du flux vers Caddy, coturn consomme beaucoup et peut geler Caddy ; meilleure scalabilité (la bande passante TURN est le coût qui monte) | L'ADR-0016 met coturn sur la même VM et la même IP ; une VM de plus à créer, durcir et arrêter chaque nuit avant J2 | J1 : coturn sur la VM. Cible : VM TURN |

Ces consignes du prof sont consignées dans [`prof-qa.md`](prof-qa.md) (25 novembre 2026). **Point d'entrée** : selon le prof, une VM d'entrée avec sa propre IP externe statique ne sert à rien ; l'IP statique du trafic web est portée par le load balancer réseau passthrough (TCP, ADR-0018) ; TURN a sa propre IP. Caddy est gardé, car ce load balancer ne termine pas le TLS. Reste à faire : amender l'ADR-0016 pour la VM TURN (la base est sur Cloud SQL, ADR-0017).

**Load balancer retenu, et ce qu'il coûte.** Tarifs en USD relevés le 25 novembre 2026 sur [cloud.google.com/vpc/network-pricing](https://cloud.google.com/vpc/network-pricing) ; le crédit de l'équipe est en euros. Le tableau des règles de transfert régionales est précédé d'une liste de régions qui inclut Belgium (`europe-west1`) : d'après la page, ces tarifs s'y appliquent (relecture dans un navigateur le 25 novembre 2026). La page ne propose ni abonnement mensuel ni forfait au gigaoctet : le tarif horaire de la règle et le tarif par Gio **s'additionnent**, et c'est la durée d'existence du load balancer qui fait le coût. Durée prise : 16 jours, soit 384 h, jusqu'au 11 décembre.

| Poste | Tarif lu | Sur 16 jours, au plus |
| --- | --- | --- |
| Règle de transfert du load balancer (les 5 premières ; une suffit en général) | 0,025 $/h, soit 0,60 $/jour | environ 9,6 $ |
| Données traitées par le load balancer (régional) | 0,008 $/Gio en entrée et autant en sortie | négligeable au volume de nos tests |
| IP statique associée à une règle de transfert | sans frais | 0 |
| IP externe sur une VM standard | 0,005 $/h par IP | environ 1,9 $ par VM |
| Cloud NAT | 0,0014 $/h par VM (jusqu'à 32) + 0,005 $/h par IP de la passerelle + 0,045 $/Gio traité | environ 3 $ pour 2 VM, plus les données |

- **Base** : Cloud SQL s'ajoute à ces totaux, environ 5 $ sur la même durée en `db-f1-micro` ([ADR-0017](adr/0017-base-de-donnees-cloud-sql.md), tarifs de région non confirmée, à vérifier) ; l'arrêt nocturne de la VM ne l'arrête pas.
- **Totaux de la vue cible** : load balancer et IP externes sur les deux VM, environ 13 $ ; load balancer et Cloud NAT, environ 13 $ ; sans load balancer, une IP externe par VM, environ 4 $. Ces montants sont faibles devant le crédit de 269 € : le coût ne doit pas décider.
- **Ils courent aussi VM éteintes** : la règle de transfert est facturée tant qu'elle existe, comme l'IP de la passerelle NAT. La règle « éteinte, la VM ne coûte que son disque et son IP » de [`infra/README.md`](../infra/README.md) ne vaudra plus une fois le load balancer créé.
- **Quel type** : le tarif de la règle de transfert est le même pour les load balancers réseau (passthrough et proxy) et d'application externes ; le choix est donc technique. Seul le load balancer réseau **passthrough externe** transmet à la fois le TCP (web) et l'UDP (TURN) sur une même IP ; un load balancer d'application ne traite que le HTTP(S) et un load balancer réseau proxy que le TCP (connaissance générale de GCP, pas lue sur la page de tarifs : à confirmer dans la documentation). Les load balancers internes sont à écarter : le load balancer d'application interne facture au minimum trois instances de proxy à 0,025 $/h chacune, même sans trafic.
- **TURN hors load balancer (tranché le 2026-12-03)** : les paquets relayés par coturn vers l'autre pair doivent porter son adresse publique, ce qu'un load balancer passthrough avec Cloud NAT ne garantit pas. L'hypothèse n'a pas été mesurée : l'équipe a donné à la VM TURN sa propre IP statique ([ADR-0018](adr/0018-terraform-et-load-balancer-gcp.md)).
- **Choix pour F18** : Cloud NAT, retenu sur le schéma de la vue cible validé le 2026-11-26. Cela écarte la recommandation précédente (IP externes sur les VM : coût comparable, une pièce de moins, pas de question d'adresse source pour coturn). Le risque ci-dessus reste donc à lever par un appel relayé ; s'il échoue, **repli : IP externe sur la VM TURN seule**. Les règles de pare-feu continuent de limiter les entrées.

#### Frontières de confiance

| Zone | Contient | Ce qui la traverse |
| --- | --- | --- |
| Internet (non fiable) | navigateurs, admin, DNS du prof, autorité ACME | F00-F08, F10 |
| GitHub (confiance CI) | CI, registre d'images, secrets des GitHub Environments | F09, F19, F20 |
| GCP, projet `chatisen` | IP (VM en J1, load balancer en cible), pare-feu VPC, VM, IAP, Cloud NAT ; en cible Cloud SQL (IP privée seulement) et bucket Cloud Storage | toutes les entrées passent par le pare-feu VPC ; F13, F14 et F21 restent dans GCP |
| Réseau Docker de la VM | Caddy, API, Redis, PostgreSQL (J1), sauvegardes, supervision | F11-F14 en clair : seul Caddy publie des ports |

Ces flux servent tels quels au modèle de menaces STRIDE (#27, chapitre 10 du rapport).

#### Flux entrants depuis Internet

| N° | Vue | Source | Destination | Port | Protocole | Chiffrement | État | Preuve | ADR / source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F00 | les deux | Navigateur | DNS du prof (`dc-ops.isen.fedyna.fr` → `<IP>`) | 53/udp et 53/tcp | DNS | **aucun** (DNS classique) | existant | `nslookup dc-ops.isen.fedyna.fr 8.8.8.8` → `<IP>` | ADR-0012 |
| F01 | les deux | Navigateur | IP → Caddy (J1 : VM ; cible : load balancer → VM web) | 443/tcp | HTTPS + WSS `/socket.io` | TLS, terminé par Caddy | proposé | `curl -I https://dc-ops.isen.fedyna.fr` ; `testssl.sh dc-ops.isen.fedyna.fr` | ADR-0016, `infra/caddy/Caddyfile` |
| F02 | les deux | Navigateur | IP → Caddy | 80/tcp | HTTP | aucun (redirection vers 443) | proposé | `curl -I http://dc-ops.isen.fedyna.fr` → 308 | ADR-0016 |
| F03 | les deux | Let's Encrypt ou ZeroSSL | IP → Caddy | 80/tcp | HTTP-01 | aucun (défi public) | proposé, émetteur non prouvé (#113) | `openssl s_client -connect dc-ops.isen.fedyna.fr:443` (champ `issuer`) | ADR-0016 |
| F04 | les deux | Navigateur | IP → coturn (J1 : même VM ; cible : VM TURN) | 3478/udp et 3478/tcp | STUN / TURN | **aucun** (pas de TLS sur coturn) | proposé | `turnutils_uclient` ; page « Trickle ICE » | ADR-0016 § 5 |
| F05 | les deux | Navigateur ou pair | IP → coturn, relais | 49152-49252/udp | média WebRTC relayé | DTLS-SRTP (de bout en bout) | proposé | `chrome://webrtc-internals` : candidat `relay`, `dtlsState: connected` | ADR-0016 |
| F06 | J1 | Internet | IP | 5349/tcp | TURN sur TLS | — | à fermer (ouvert sans service) | `Test-NetConnection <IP> -Port 5349` : aujourd'hui refus (ouvert sans service) ; après fermeture par le pare-feu : délai dépassé | ADR-0016 § 5 |
| F07 | J1 | Admin | VM | 22/tcp | SSH (OS Login) | SSH | **faiblesse** : `default-allow-ssh` ouvert à `0.0.0.0/0` | `gcloud compute firewall-rules list` | `infra/README.md` |
| F08 | cible (possible dès J1) | Admin | IAP `35.235.240.0/20` → VM | 22/tcp | SSH via tunnel IAP | SSH dans HTTPS | proposé (remplace F07) | `gcloud compute ssh chatisen-prod --tunnel-through-iap` | `infra/README.md` |
| F09 | cible | GitHub Actions (identité `chatisen-deployer`, OIDC) | IAP → VM | 22/tcp via IAP | SSH dans HTTPS | SSH / TLS | en service depuis le 2026-12-03 | job de déploiement vert, drift et retour arrière essayés (ADR-0025) | ADR-0025, #12 |
| F10 | cible | Sondes de santé GCP `35.191.0.0/16`, `209.85.152.0/22`, `209.85.204.0/22` | VM web | port de santé à choisir | TCP ou HTTP | aucun | proposé, plages à vérifier | backends « HEALTHY » (`gcloud compute backend-services get-health`) | — |

#### Flux internes, déploiement et sortants

| N° | Vue | Source | Destination | Port | Protocole | Chiffrement | État | Preuve | ADR / source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F11 | les deux | Caddy | API (`api:3000`) | 3000/tcp | HTTP, réseau Docker | **aucun** | proposé | `Test-NetConnection <IP> -Port 3000` : bloqué depuis Internet | ADR-0016, `infra/caddy/Caddyfile` |
| F12 | les deux | API | Redis | 6379/tcp | RESP, réseau Docker | **aucun** | existant (code), déploiement proposé | port non publié (`docker compose ps`) | ADR-0006, `apps/api/src/config.ts` |
| F13 | J1 | API | PostgreSQL (Compose) | 5432/tcp | PostgreSQL, réseau Docker | **aucun** | **à confirmer** (voir plus haut) | port non publié (`docker compose ps`) | ADR-0006 |
| F13 | cible | API | Cloud SQL pour PostgreSQL, IP privée | 5432/tcp | PostgreSQL, dans le VPC | TLS exigé par l'instance | proposé | `select ssl from pg_stat_ssl where pid = pg_backend_pid();` → `true` ; 5432 injoignable depuis Internet | [ADR-0017](adr/0017-base-de-donnees-cloud-sql.md) |
| F14 | les deux | postgres-backup | PostgreSQL (J1 : local ; cible : Cloud SQL, IP privée) | 5432/tcp | `pg_dump` | fichier chiffré age (+ TLS en cible) | existant (script) ; en cible, s'ajoute aux sauvegardes automatiques de Cloud SQL | `infra/backup/restore-test.sh` ; en cible, restauration d'une sauvegarde automatique sur une instance de test | #9, #31, `infra/backup/`, [ADR-0017](adr/0017-base-de-donnees-cloud-sql.md) |
| F15 | les deux | Navigateur | Caddy → Grafana `/grafana/` | 443/tcp | HTTPS | TLS Caddy + authentification native Grafana | vérifié : redirection vers `/grafana/login` | `curl -I https://dc-ops.isen.fedyna.fr/grafana/` → 302 | ADR-0024, `infra/caddy/Caddyfile` |
| F22 | les deux | Navigateur | Caddy `/prometheus` (aucun relais) | 443/tcp | HTTPS | TLS | route fermée | vérifié le 2026-12-03 : 404 | `curl` sur `https://dc-ops.isen.fedyna.fr/prometheus/` | ADR-0024, `infra/caddy/Caddyfile` |
| F23 | les deux | Grafana | Prometheus `prometheus:9090` | 9090/tcp | HTTP, réseau Docker privé | réseau interne ; pas de passage par Internet/Caddy | vérifié | depuis Grafana : `wget -qO- http://prometheus:9090/-/healthy` → `Prometheus Server is Healthy.` | datasource provisioning, ADR-0024 |
| F16 | cible | Prometheus (VM web) | coturn (VM TURN), métriques | 9641/tcp | HTTP, VPC interne | aucun | proposé | cible « UP » dans Prometheus | `default-allow-internal` |
| F17 | les deux | API | coturn | — | aucun flux : secret HMAC partagé | — | proposé | identifiants refusés après expiration | architecture § 6.4 |
| F18 | cible | VM web et VM TURN | Internet (registre, ACME) | 443/tcp sortant | HTTPS | TLS | **Cloud NAT** (schéma cible validé le 2026-11-26) ; hypothèse coturn derrière Cloud NAT à mesurer, repli : IP externe sur la VM TURN, voir « Load balancer retenu » | `curl https://…` depuis la VM | — |
| F19 | les deux | CI (GitHub Actions) | Registre d'images | 443/tcp | HTTPS (push d'images API et client) | TLS | à trancher : registre non choisi | image taguée par SHA dans le registre | ADR-0012, #12, `ci.yml` (commentaire « push registry ») |
| F20 | les deux | VM | Registre d'images | 443/tcp | HTTPS (pull) | TLS | à trancher | `docker compose pull` réussi ; images par digest (#43) | #12, #43 |
| F21 | en service depuis le 2026-12-10 | postgres-backup (recommandé) ou export Cloud SQL | bucket Cloud Storage du projet | 443/tcp | HTTPS (API Google) | TLS + fichier chiffré age (si `postgres-backup`) | envoi vérifié le 2026-12-10 | restauration depuis le bucket (non testée) | #42, [ADR-0017](adr/0017-base-de-donnees-cloud-sql.md) |

Le client statique ne crée pas de flux réseau : il est construit par la CI (image ou artefact, à trancher dans #12) et servi par Caddy depuis `/srv/web`. Les secrets de production viennent des GitHub Environments et d'un `.env` hors dépôt sur la VM (`chmod 600`, ADR-0012 § 6). En cible, l'[ADR-0021](adr/0021-secrets-identites-iam.md) (proposé) remplace ce qu'il peut par des identités IAM (Cloud SQL, bucket des sauvegardes, CI par Workload Identity Federation) ; restent `JWT_SECRET`, `TURN_SHARED_SECRET` et `MICROSOFT_CLIENT_SECRET`, fournis à la VM par Terraform.

#### Fermé (à prouver)

| N° | Source | Destination | Port | État | Preuve |
| --- | --- | --- | --- | --- | --- |
| X1 | Internet | VM | 3389/tcp (RDP) | fermé (règle supprimée le 25/11) | `Test-NetConnection <IP> -Port 3389` : délai dépassé |
| X2 | Internet | PostgreSQL, Redis, API, ports hôte Grafana et Prometheus | 5432, 6379, 3000, 9090/tcp | fermé en accès direct ; interface web de Grafana uniquement via Caddy/443 | même commande, délai dépassé |
| X3 | Internet | Caddy | 443/udp (HTTP/3) | fermé | aucune règle UDP 443 dans le pare-feu ; pas d'en-tête `Alt-Svc` (`protocols h1 h2` dans le Caddyfile) |

Un port fermé par le pare-feu ne répond pas (délai dépassé) ; un port ouvert sans service refuse tout de suite (`infra/README.md`). La preuve se fait depuis un réseau qui laisse sortir les ports non web, **avec un contrôle** : tester d'abord un port ouvert non web (le 22 tant qu'il est autorisé). Si le contrôle dépasse le délai, le réseau de test est inadapté (voir [`ports-tls-2026-11-25.md`](reports/ports-tls-2026-11-25.md) et l'issue #112).

#### Points uniques de défaillance (état au 2026-12-03)

Analyse à partir de la topologie : ces pannes n'ont pas toutes été provoquées et mesurées.

| Élément | Effet d'une panne | Réponse retenue |
| --- | --- | --- |
| Une seule VM web (Caddy, API, Redis, supervision) | site et messagerie indisponibles ; le load balancer n'apporte pas de redondance avec une seule VM | assumé : NFR-02 et NFR-03 sont traitées par la mesure d'une instance |
| VM TURN unique | les appels qui ont besoin du relais échouent ; le reste fonctionne | redémarrage ; assumé |
| Cloud SQL zonal, cœur partagé | base indisponible, sans SLA | sauvegardes automatiques quotidiennes de Cloud SQL, 7 conservées (`infra/terraform/sql.tf`, restauration de celles-ci non testée) ; copie des dumps dans un bucket depuis le 2026-12-10 (#42, restauration depuis elle non testée) |
| Arrêt automatique des VM à minuit | ni service, ni sauvegardes depuis la VM, ni métriques la nuit | à suspendre pendant les mesures et répétitions |
| Supervision sur la VM web | tombe avec ce qu'elle surveille | évolution : la sortir de la VM |

#### Points uniques de défaillance (J1)

| Élément | Effet d'une panne | Réponse retenue |
| --- | --- | --- |
| Une seule VM | tout est indisponible | assumé : NFR-02 et NFR-03 sont traitées par la mesure d'une instance, pas par la redondance (ADR-0012) |
| Redis seul, sans persistance | sessions temps réel et rate limit perdus, rien de durable (ADR-0006) | redémarrage ; Redis managé en évolution |
| PostgreSQL sur la VM | perte de la VM = perte des données depuis la dernière copie | copie hors hôte dans un bucket depuis le 2026-12-10 (#42), restauration depuis elle non testée ; en cible, Cloud SQL (ADR-0017), zonal et sans SLA en cœur partagé : assumé |
| Arrêt automatique à minuit (`arret-nuit-minuit`) | ni service, ni sauvegardes, ni métriques la nuit | à suspendre pendant les mesures et répétitions (ADR-0012) |
| Supervision sur la même VM | tombe avec ce qu'elle surveille | évolution : la sortir de la VM |

#### Traçabilité et documents périmés

- **ADR-0012 § 5 est périmé** : il liste les sous-domaines `api`, `turn` et `grafana`, abandonnés au profit d'un seul nom d'hôte et du routage par chemin. L'accès public à l'interface Grafana (Prometheus restant privé) est décidé ultérieurement par l'ADR-0024 ; il remplace l'accès Grafana par tunnel SSH décrit initialement à l'ADR-0016 § 4.
- ADR-0011 (plusieurs instances : affinité ou WebSocket seul) est **ouvert** (`architecture.md`, tableau des ADR) et n'a pas de fichier.
- La cible amende ADR-0006 (base), ADR-0012 (hôte unique, IP attachée à la VM) et ADR-0016 (coturn sur la même IP). L'ADR-0016 est sur `main` (statut « proposé ») ; l'[ADR-0017](adr/0017-base-de-donnees-cloud-sql.md) (base sur Cloud SQL) est rédigé, statut « proposé ». L'[ADR-0018](adr/0018-terraform-et-load-balancer-gcp.md) (load balancer et Terraform) est rédigé, statut « proposé ». L'ADR-0012 et l'ADR-0018 mentionnent encore Supabase : à aligner par leurs auteurs.

#### Scalabilité future (limites et évolutions, sans implémenter avant le 11 décembre)

1. **Plusieurs instances d'API** : elles sont sans état et l'adapter Redis est testé sur deux instances. Trancher l'ADR-0011 ; deux conteneurs sur la même VM suffisent pour une démonstration, mesurée avec k6 (#24).
2. **Base** : le compteur `last_seq` sérialise les envois d'une même conversation. Avec Cloud SQL et plusieurs API, la taille des pools multipliée par le nombre d'instances doit rester sous `max_connections` de l'instance, faible en `db-f1-micro` (à relever, ADR-0017). Plus tard, un réplica de lecture pour l'historique.
3. **Redis** : managé ou répliqué, et adapter Socket.IO à base de streams (récupération d'état après coupure).
4. **TURN** : VM dédiée (cible), puis plusieurs serveurs avec le même secret HMAC ; un SFU pour les conférences (suspendu).
5. **Observabilité hors de la VM applicative** ; le générateur de charge tourne déjà hors de l'hôte testé (ADR-0012).
6. **Client statique sur un CDN ou un bucket**, Caddy ne gardant que l'API et les WebSocket.
7. **Terraform retenu** pour décrire les ressources GCP (VM, pare-feu, IP, load balancer, IAP, calendrier d'arrêt), créées à la main aujourd'hui (NFR-07). Points à régler dans un ADR : où vit l'état Terraform (il contient des données sensibles et n'est jamais commité : `.gitignore` exclut déjà `*.tfstate`), import des ressources existantes (`terraform import`) ou recréation, et exécution depuis un poste puis depuis la CI sans clé de compte de service durable.
8. **Au-delà d'un hôte** : groupe d'instances managé ou k3s derrière un load balancer Google, qui reprendrait le TLS et la protection DDoS.

#### Transcription en code

Les ressources GCP sont décrites en **Terraform**, dans `infra/terraform/` (à créer ; un ADR doit consigner ce choix). Les noms de types de ressources ci-dessous sont indicatifs et à confirmer à l'écriture.

| Ligne(s) | Fichier ou ressource |
| --- | --- |
| F01-F06 | règles de pare-feu VPC `chatisen-web`, `chatisen-turn` (`google_compute_firewall`) ; en cible, règle de transfert et services de backend du load balancer |
| F07-F08 | règle `chatisen-ssh-iap` (`google_compute_firewall`, source `35.235.240.0/20`), suppression de `default-allow-ssh` |
| F10 | règle de pare-feu des sondes de santé, vérification de santé et service de backend du load balancer (cible) |
| F11-F13 (J1) | `infra/compose/` : seul Caddy publie des ports |
| F04-F06, F16 | `infra/coturn/turnserver.conf` (ports, `external-ip`, plage de relais, métriques) |
| F13-F14, F21 | `DATABASE_URL`, `infra/backup/compose.yml` ; en cible, instance Cloud SQL (IP privée, accès privé aux services) et bucket Cloud Storage (#42, en service depuis le 2026-12-10) |
| F09, F19-F20 | `.github/workflows/deploy.yml` (#12), images par digest (#43) |

---

## 9. Sécurité (vue architecture)

Le modèle de menaces détaillé (STRIDE) et les exigences `SEC-xx` sont dans le [chapitre 10 du rapport](technical-report/10-evaluation-securite.md). Cette section ne liste que les choix structurels.

| Menace | Protection prévue | Limite assumée |
| --- | --- | --- |
| Interception réseau | TLS partout (Caddy) ; WSS ; média chiffré **DTLS-SRTP** (imposé par WebRTC) | Le relais TURN voit les métadonnées (IP, volume), pas le contenu |
| Vol de mot de passe | Argon2id ; rate limiting sur `/auth/*` (`@fastify/rate-limit`, compteurs dans Redis) ; règles de composition à l'inscription (12 caractères, 4 classes) | Pas de MFA dans le périmètre Core ; pas de liste de mots de passe compromis ; les comptes créés avant les règles gardent leur mot de passe |
| Usurpation par connexion externe | Connexion Microsoft : PKCE, `state` en cookie signé, `nonce`, validation complète du jeton ID ; identité `tid:oid` ; pas de liaison sur une adresse non vérifiée (ADR-0020) | Dépendance à Microsoft pour les comptes sans mot de passe ; secret client à renouveler avant expiration |
| Vol de session | Access token court en mémoire ; refresh token en cookie `httpOnly` avec rotation et détection de réutilisation | Un XSS peut encore utiliser le token tant que la page est ouverte |
| Accès à une conversation d'autrui (IDOR) | Vérification d'appartenance **côté serveur** sur chaque route et chaque événement ; rooms choisies par le serveur et mises à jour en direct quand un membre est ajouté ou retiré (§ 5.3) | Si Redis perd un `socketsLeave`, un membre retiré peut encore recevoir des messages jusqu'à l'expiration de son access token (15 min max) |
| Injection / payload malformé | Validation par schéma (TypeBox) sur tout le REST et tous les événements ; requêtes paramétrées | — |
| XSS | Échappement par défaut de Preact (aucun `dangerouslySetInnerHTML`) ; CSP stricte servie par Caddy | — |
| Abus TURN (relais ouvert) | Identifiants éphémères HMAC ; `denied-peer-ip` sur les plages privées | — |
| Données au repos | Volume Postgres sur l'hôte ; sauvegardes chiffrées par age avec une clé publique, clé privée hors du serveur (§ 8.1) | Sauvegardes sur le même hôte tant qu'aucune copie distante n'existe. **Pas de chiffrement de bout en bout des messages** : le serveur peut lire l'historique. Choix assumé (la recherche et l'historique côté serveur en dépendent), à énoncer dans le rapport |
| Fuite d'un secret ou d'une clé de déploiement | Aucun secret dans le dépôt ; en cible, identités IAM à rôles étroits au lieu de mots de passe et de clés de compte de service, CI par Workload Identity Federation ([ADR-0021](adr/0021-secrets-identites-iam.md)) | Trois secrets d'exécution restent sur la VM (`JWT_SECRET`, `TURN_SHARED_SECRET`, `MICROSOFT_CLIENT_SECRET`) et dans l'état Terraform ; un rôle IAM trop large annule le bénéfice |
| Chaîne d'approvisionnement | Semgrep, Dependabot (avec délai de 7 jours), règles pnpm, actions épinglées par SHA, Trivy | — |

---

## 10. Observabilité, disponibilité et scalabilité

### 10.1 Signaux collectés

| Source | Métriques clés | Usage |
| --- | --- | --- |
| API (`prom-client`) | latence HTTP par route (histogramme), taux d'erreurs, connexions Socket.IO actives, messages/s, **latence d'ack `message:send`**, durée des requêtes SQL | SLO messagerie, tests de charge |
| Clients (`getStats`) | RTT, jitter, perte de paquets, débit, type de candidat ICE | Qualité de communication, Data / IA |
| coturn (exporter Prometheus intégré) | allocations actives, octets relayés | Part des appels relayés, coût TURN |
| Postgres / Redis / conteneurs | connexions, latence, CPU, mémoire | Goulots d'étranglement |
| Logs (pino ; Loki non déployé) | JSON avec `requestId`, `userId`, `socketId` | Investigation d'incident |

Alertes de départ (à calibrer après les premiers tests de charge) : taux d'erreurs 5xx, p95 de la latence d'ack au-dessus du seuil, `/health/ready` en échec, perte de paquets moyenne élevée sur les appels en cours.

### 10.2 Comportement en cas de panne (NFR-03)

| Composant indisponible | Effet | Atténuation |
| --- | --- | --- |
| Une instance d'API | Ses clients sont déconnectés | Reconnexion automatique vers une autre instance + rattrapage par `seq` |
| Redis | Plus de diffusion inter-instances ni de présence | Avec une seule instance, la messagerie continue ; l'état se reconstruit au redémarrage (Redis ne contient rien de durable) |
| PostgreSQL | Plus d'envoi ni d'historique | `/health/ready` passe en échec ; le client affiche une erreur explicite et garde les messages en file d'attente locale. Données perdues ou corrompues : restauration de la dernière sauvegarde selon le runbook (perte max 6 h) |
| coturn | Les appels entre clients derrière un NAT strict échouent ; le P2P direct fonctionne encore | Alerte dédiée ; message d'erreur explicite côté client |
| Signalisation pendant un appel | **L'appel en cours continue** (le média est P2P) ; seule une renégociation est impossible | — |

Ces scénarios servent de base aux **tests de fiabilité** (arrêt volontaire de conteneurs, dégradation réseau via `tc netem`).

### 10.3 Scalabilité (NFR-02)

- L'API est **sans état** : sessions en base, diffusion via Redis → elle se duplique horizontalement.
- Goulots prévisibles, **à vérifier par la mesure** : écritures par conversation (le compteur `last_seq` sérialise les envois dans une même conversation), nombre de connexions Socket.IO par instance, bande passante TURN.

---

## 11. Traçabilité exigences → composants

| Exigence | Composant(s) | Section |
| --- | --- | --- |
| FR-01 à FR-04 | API `auth`, table `sessions`, cookie refresh ; contrôle d'accès aux rooms (FR-03) | § 5.3, § 6.1, § 9 |
| FR-05 à FR-08 | Socket.IO, table `messages`, historique paginé | § 5, § 6.2 |
| FR-09 à FR-11 | Signalisation Socket.IO, WebRTC, coturn | § 6.4 |
| FR-12 | Mesh ou SFU (ouvert) | § 7 |
| FR-13 | `getStats`, `call_quality_samples` | § 4, § 6.4 |
| FR-14 | Hors architecture initiale (extension non retenue à ce stade) | — |
| FR-15 | `getDisplayMedia` + `replaceTrack` | § 6.4 |
| FR-16 | `conversation_members.role`, join / leave dynamiques des rooms | § 4, § 5.1, § 5.3 |
| FR-17 | Reconnexion Socket.IO + `conversation:sync` + idempotence | § 6.3 |
| FR-18 | Format d'erreur unique, contraintes d'unicité | § 4, § 5.1 |
| NFR-01, NFR-02 | API sans état, adapter Redis, métriques | § 10 |
| NFR-03 | Sondes de santé, scénarios de panne, sauvegarde et restauration testée | § 8.1, § 10.2 |
| NFR-04 | TLS, Argon2id, JWT + rotation, contrôle d'appartenance | § 9 |
| NFR-05 | Monorepo TypeScript, `packages/shared`, schémas uniques | § 3, § 5 |
| NFR-06 | Prometheus, Grafana (Loki non déployé) | § 10.1 |
| NFR-07 | Docker Compose, CI/CD, images taguées par SHA | § 8 |

---

## 12. Décisions à formaliser (ADR)

| # | Décision | Statut |
| --- | --- | --- |
| [ADR-0002](adr/0002-client-preact-vite.md) | Client : Preact + Vite plutôt que React / Svelte (avec mesures de bundle) | accepté |
| [ADR-0003](adr/0003-serveur-fastify.md) | Serveur : Node + TypeScript + Fastify plutôt qu'Express / NestJS | accepté |
| [ADR-0004](adr/0004-socketio-temps-reel.md) | Temps réel : Socket.IO plutôt que WebSocket brut / SSE | proposé, rédigé |
| [ADR-0005](adr/0005-contrats-typebox.md) | Contrats partagés : TypeBox plutôt que Zod | proposé, rédigé |
| [ADR-0006](adr/0006-donnees-postgresql-redis-kysely.md) | Données : PostgreSQL + Redis, accès Kysely, migrations au démarrage | accepté |
| [ADR-0007](adr/0007-sessions-jwt-refresh-rotatif.md) | Sessions : JWT court + refresh token rotatif en cookie | proposé, rédigé |
| [ADR-0008](adr/0008-ordre-idempotence-messages.md) | Ordre et idempotence des messages (`seq` + `client_msg_id`) | proposé, rédigé |
| [ADR-0009](adr/0009-webrtc-p2p-coturn.md) | Média : WebRTC P2P + coturn, identifiants éphémères | proposé, rédigé |
| ADR-0010 | Conférences : mesh vs SFU | ouvert |
| ADR-0011 | Multi-instance : sticky sessions vs WebSocket seul | ouvert |
| [ADR-0012](adr/0012-deploiement-et-hebergement.md) | Déploiement : Compose vs Kubernetes ; hébergement (Google Cloud) | proposé, rédigé |
| ADR-0013 | Observabilité : Prometheus + Loki + Grafana | non rédigé ; Loki non déployé |
| [ADR-0014](adr/0014-release-please.md) | Versionnement et releases avec release-please | proposé, rédigé |
| [ADR-0015](adr/0015-seuils-de-blocage-du-pipeline-de-securite.md) | Seuils de blocage du pipeline de sécurité et politique d'exceptions | proposé, rédigé |
| [ADR-0016](adr/0016-point-d-entree-caddy-et-ports-turn.md) | Point d'entrée Caddy, un seul nom d'hôte, ports de coturn | proposé, rédigé |
| [ADR-0017](adr/0017-base-de-donnees-cloud-sql.md) | Base de données sur Cloud SQL pour PostgreSQL (hors de la VM) | proposé, rédigé |
| [ADR-0018](adr/0018-terraform-et-load-balancer-gcp.md) | Infrastructure as code (Terraform) et load balancer GCP | proposé, rédigé |
| [ADR-0019](adr/0019-coturn-vm-dediee.md) | Isolation de coturn sur une VM dédiée (vue cible) | proposé, à valider |
| [ADR-0020](adr/0020-connexion-microsoft-entra-id.md) | Connexion avec un compte Microsoft (Entra ID, OIDC) | proposé, rédigé |
| [ADR-0021](adr/0021-secrets-identites-iam.md) | Secrets : identités IAM plutôt que Secret Manager (vue cible) | proposé, rédigé |
| [ADR-0022](adr/0022-registre-ghcr-et-deploiement-manuel-j1.md) | Registre GHCR, images taguées par SHA, scan Trivy et déploiement manuel en J1 | proposé, rédigé |
| [ADR-0023](adr/0023-monolithe-modulaire-et-architecture-hexagonale.md) | Monolithe modulaire, puis architecture hexagonale par module | proposé, rédigé |
| [ADR-0024](adr/0024-acces-public-grafana-prometheus.md) | Accès public à Grafana, Prometheus privé | accepté |
| [ADR-0025](adr/0025-deploiement-lance-par-la-ci.md) | Déploiement lancé par la CI avec approbation (OIDC, IAP) | accepté |
| [ADR-0026](adr/0026-slo-et-alertes-mwmbr.md) | SLI, SLO, budget d'erreur et alertes à taux de consommation multi-fenêtres (MWMBR) | proposé, rédigé |
| [ADR-0027](adr/0027-copie-des-sauvegardes-vers-cloud-storage.md) | Copie des sauvegardes vers un bucket Cloud Storage | proposé, rédigé (copie en service, restauration non testée) |

---

## 13. Découpage en modules (monolithe modulaire)

### 13.1 Décision et justification

L'application est un **monolithe modulaire** : un seul déploiement (le conteneur `api`), découpé en modules par domaine, puis, après le cours de l'encadrant, une architecture **hexagonale** à l'intérieur de chaque module. Les micro-services sont écartés pour ce projet. La décision complète, les options comparées et ses limites sont dans l'[ADR-0023](adr/0023-monolithe-modulaire-et-architecture-hexagonale.md) (statut : proposé).

| Critère | Monolithe modulaire (retenu) | Micro-services |
| --- | --- | --- |
| Envoi d'un message (`seq`, appartenance, écriture) | une transaction PostgreSQL | échanges réseau et cohérence à terme |
| Rooms Socket.IO liées à l'appartenance | un état, relayé par Redis ([§ 5.3](#53-changement-dappartenance-pendant-quun-membre-est-connecté-fr-03-fr-16-nfr-04)) | état à partager ou à répéter |
| Pipeline, image, scan Trivy, déploiement | un seul | un par service |
| Flux réseau à justifier et à prouver | ceux de la [§ 8.3](#83-flux-réseau-frontières-de-confiance-vues-j1-et-cible) | autant de flux internes en plus |
| Retour arrière | une image, un commit ([ADR-0022](adr/0022-registre-ghcr-et-deploiement-manuel-j1.md)) | versions à faire correspondre |
| Évolution vers des services | possible par les ports entre modules | déjà fait, mais coût payé dès maintenant |

**Les modules** (dossier `apps/api/src/modules/`, sauf mention) :

| Module | Responsabilité | Tables | Interface REST (OpenAPI) | Temps réel (Socket.IO) |
| --- | --- | --- | --- | --- |
| `auth` | inscription, connexion, sessions (JWT court, refresh rotatif), connexion Microsoft | `users`, `sessions`, `user_identities` | [`auth.json`](api/openapi/auth.json) | déconnexion forcée des sockets (événement `SessionEvents`) |
| `users` | profil, recherche d'utilisateurs | `users` (lecture) | [`users.json`](api/openapi/users.json) | aucun (la présence, `presence:query` et `presence:update`, est gérée par la passerelle `realtime/`) |
| `conversations` | conversations privées et de groupe, membres, rôles, non-lus | `conversations`, `conversation_members` | [`conversations.json`](api/openapi/conversations.json) | `conversation:member-*`, rooms `conv:*` |
| `messages` | historique paginé, envoi, ordre, idempotence, accusés de lecture | `messages` | [`messages.json`](api/openapi/messages.json) | `message:send`, `message:new`, `conversation:sync`, `message:read`, `message:read-by` |
| `calls` | cycle de vie des appels 1-1, signalisation WebRTC, mesures de qualité | `calls`, `call_participants`, `call_quality_samples` | [`calls.json`](api/openapi/calls.json) | `call:*`, `rtc:*` (dans `realtime/calls.ts`) |
| `turn` | identifiants TURN éphémères | aucune | [`turn.json`](api/openapi/turn.json) | aucun |
| _transverse_ | passerelle Socket.IO (`realtime/`), authentification des requêtes, limitation de débit, accès aux données (`db/`), erreurs au format unique, métriques | — | [`plateforme.json`](api/openapi/plateforme.json) (sondes de santé) | `realtime/` |

### 13.2 Interfaces entre modules

Colonne « État » : **port** = interface TypeScript explicite dans le code ; **fonction** = fonction exportée utilisée directement par un autre module (à transformer en port) ; **écart** = un module lit ou importe l'intérieur d'un autre, ce que la règle 2 de l'ADR-0023 interdit.

| Appelant | Appelé | Interface utilisée | Rôle | État |
| --- | --- | --- | --- | --- |
| `auth` | temps réel | `SessionEvents.sessionsRevoked(sessionIds)` | fermer les sockets d'une session révoquée | **port** (implémenté par `RealtimeEvents`) |
| `conversations` | temps réel | `MembershipEvents.memberAdded / memberRoleChanged / memberRemoved` | faire rejoindre ou quitter les rooms en direct | **port** (implémenté par `RealtimeEvents`) |
| `auth` | Microsoft Entra ID | `MicrosoftClient` (`authorizationUrl`, `exchangeCode`) | connexion OIDC | **port** (adaptateur `EntraIdClient`) |
| tous les modules protégés | `auth` | `TokenService.verifyAccessToken` via `plugins/authenticate` | authentifier la requête | **fonction** (par le plugin transverse) |
| tous | transverse | `RateLimiter.hit(key, limit, windowMs)` | limitation de débit | **port** (adaptateurs mémoire, Redis, repli) |
| `messages` | `conversations` | `requireMember(db, conversationId, userId)` → rôle | autoriser l'accès à une conversation | **fonction** |
| `messages` | `conversations` | `toIso(value)` | format de date | **écart** (utilitaire à déplacer dans le transverse) |
| `calls` (signalisation) | `conversations` | `requireMember(...)` | autoriser un appel | **fonction** |
| `calls` (signalisation) | `conversations` | lecture directe de la table `conversations` (type privé) | vérifier qu'un appel est 1-1 | **écart** (à exposer par un port) |
| `conversations` | `users` | lecture directe de la table `users` (profils des membres, recherche) | construire les vues, rechercher | **écart** (port `UserDirectory` à créer) |
| `users` | `auth` | `toMe` importé de `auth/routes` | construire le profil | **écart** (mapper à déplacer) |
| temps réel | `messages` | `storeMessage`, `messagesAfter`, `markRead` | gestionnaires `message:send`, `conversation:sync`, `message:read` | **fonction** |
| `/metrics` (transverse) | `calls` | lecture directe de `call_quality_samples` | métriques de qualité des appels | **écart** |
| tous | `db/` | client Kysely transmis aux services | accès à PostgreSQL | **écart** vis-à-vis de l'hexagonale (pas de port de dépôt) |

**Ports cibles** (à créer après le cours, un par frontière) : `ConversationAccess` (appartenance et type de conversation, fourni par `conversations` à `messages` et `calls`), `UserDirectory` (profils et recherche, fourni par `users`), `MessagePublisher` (diffusion temps réel d'un message), un dépôt par module (`UserRepository`, `ConversationRepository`, `MessageRepository`, `CallRepository`) et `Clock`. Ces ports remplaceraient les écarts et les fonctions utilisées directement ci-dessus.

Contrats d'événements, communs aux modules : [§ 5.2](#52-événements-socketio), alignée sur le code depuis l'issue des contrats d'API (catalogue vérifié à la compilation, AsyncAPI générée). La présence (`presence:query`, `presence:update`) et la frappe (`typing:set`, `typing:update`) sont implémentées dans la passerelle `realtime/` (#254), sans module à elles.

### 13.3 Décomposition hexagonale par module

**Lecture des diagrammes.** À gauche, les **adaptateurs entrants** (routes Fastify, gestionnaires Socket.IO) ; au centre, la **couche applicative** (services) et le **domaine** (règles) ; à droite, les **ports sortants** et leurs **adaptateurs**. Trait plein : existe dans le code. Pointillé : cible à extraire. Le domaine ne doit dépendre d'aucun adaptateur.

#### Module `auth`

```mermaid
flowchart LR
    subgraph IN["Adaptateurs entrants"]
        R1["Routes REST /auth/*<br/>routes.ts"]
        R2["Redirections Microsoft<br/>microsoft-routes.ts"]
    end
    subgraph APP["Module auth"]
        S["Services : inscription, connexion,<br/>rotation du refresh, déconnexion,<br/>connexion Microsoft"]
        D["Domaine : unicité du compte,<br/>rotation par famille de jetons,<br/>détection de réutilisation,<br/>durées de vie"]
    end
    subgraph OUT["Ports sortants"]
        P1(["MicrosoftClient"])
        P2(["SessionEvents"])
        P3(["RateLimiter"])
        P4(["TokenService, hachage Argon2id"])
        P5(["Dépôt utilisateurs et sessions"])
    end
    A1["EntraIdClient<br/>(OIDC, PKCE)"]
    A2["RealtimeEvents<br/>(Socket.IO)"]
    A3["Mémoire, Redis,<br/>repli"]
    A4["jose (JWT HS256),<br/>@node-rs/argon2"]
    A5["Kysely, PostgreSQL"]
    R1 --> S
    R2 --> S
    S --> D
    S --> P1 --> A1
    S --> P2 --> A2
    S --> P3 --> A3
    S --> P4 --> A4
    S -.-> P5 -.-> A5
```

#### Module `users`

```mermaid
flowchart LR
    subgraph IN["Adaptateurs entrants"]
        R1["GET /users/me<br/>users/routes.ts"]
        R2["GET /users?query=<br/>(dans conversations/routes.ts)"]
    end
    subgraph APP["Module users"]
        S["Services : lire et modifier son profil,<br/>rechercher des utilisateurs"]
        D["Domaine : profil public,<br/>nom d'utilisateur et e-mail uniques"]
    end
    P1(["UserDirectory<br/>(port fourni aux autres modules)"])
    P2(["UserRepository"])
    A["Kysely, PostgreSQL"]
    R1 --> S
    R2 -.-> S
    S --> D
    S -.-> P1
    S -.-> P2 -.-> A
```

La recherche d'utilisateurs est aujourd'hui dans `conversations` : à déplacer dans `users` (écart de la § 13.2).

#### Module `conversations`

```mermaid
flowchart LR
    subgraph IN["Adaptateurs entrants"]
        R1["Routes REST /conversations*<br/>conversations/routes.ts"]
        R2["Handshake Socket.IO<br/>(rooms rejointes d'après la base)"]
    end
    subgraph APP["Module conversations"]
        S["Services : ouvrir une conversation privée,<br/>créer un groupe, ajouter, retirer,<br/>changer un rôle, vues et non-lus"]
        D["Domaine : rôles owner, admin, member,<br/>succession du propriétaire,<br/>50 membres au plus,<br/>unicité de la paire privée"]
    end
    subgraph OUT["Ports sortants"]
        P1(["MembershipEvents"])
        P2(["ConversationAccess<br/>(fourni à messages et calls)"])
        P3(["UserDirectory"])
        P4(["ConversationRepository"])
    end
    A1["RealtimeEvents<br/>(rooms Socket.IO + Redis)"]
    A2["module users"]
    A3["Kysely, PostgreSQL<br/>(transactions)"]
    R1 --> S
    R2 --> S
    S --> D
    S --> P1 --> A1
    S -.-> P2
    S -.-> P3 -.-> A2
    S -.-> P4 -.-> A3
```

#### Module `messages`

```mermaid
flowchart LR
    subgraph IN["Adaptateurs entrants"]
        R1["GET /conversations/:id/messages<br/>messages/routes.ts"]
        R2["Socket.IO : message:send,<br/>conversation:sync, message:read<br/>realtime/index.ts"]
    end
    subgraph APP["Module messages"]
        S["Services : stocker un message,<br/>historique, rattrapage, accusé de lecture"]
        D["Domaine : numéro d'ordre par conversation,<br/>idempotence (client_msg_id),<br/>corps de 1 à 4 000 caractères,<br/>lecture qui ne recule jamais"]
    end
    subgraph OUT["Ports sortants"]
        P1(["ConversationAccess<br/>(requireMember)"])
        P2(["RateLimiter"])
        P3(["MessagePublisher"])
        P4(["MessageRepository"])
    end
    A1["module conversations"]
    A2["Mémoire, Redis"]
    A3["Socket.IO<br/>(room conv:id, adapter Redis)"]
    A4["Kysely, PostgreSQL<br/>(une transaction)"]
    R1 --> S
    R2 --> S
    S --> D
    S --> P1 --> A1
    S --> P2 --> A2
    S -.-> P3 -.-> A3
    S -.-> P4 -.-> A4
```

Aujourd'hui, la limitation de débit, l'autorisation et la diffusion sont écrites dans le gestionnaire Socket.IO (`realtime/index.ts`) et non dans un service applicatif : c'est la première chose à extraire.

#### Module `calls`

```mermaid
flowchart LR
    subgraph IN["Adaptateurs entrants"]
        R1["POST /calls/:id/quality<br/>calls/routes.ts"]
        R2["Socket.IO : call:invite, accept, reject,<br/>hangup, media-state, rtc:*<br/>realtime/calls.ts"]
    end
    subgraph APP["Module calls"]
        S["Services : inviter, accepter, refuser,<br/>raccrocher, relayer SDP et ICE,<br/>enregistrer les mesures"]
        D["Domaine : appel 1-1 en conversation privée,<br/>états sonnerie, actif, terminé,<br/>occupé et délai de sonnerie,<br/>participants actifs seulement,<br/>bornes des mesures"]
    end
    subgraph OUT["Ports sortants"]
        P1(["ConversationAccess"])
        P2(["CallRepository"])
        P3(["CallNotifier"])
        P4(["RateLimiter"])
        P5(["CallMetrics"])
    end
    A1["module conversations"]
    A2["Kysely, PostgreSQL"]
    A3["Socket.IO<br/>(room user:id)"]
    A4["Mémoire, Redis"]
    A5["call-metrics.ts<br/>(Prometheus)"]
    R1 --> S
    R2 --> S
    S --> D
    S -.-> P1 -.-> A1
    S -.-> P2 -.-> A2
    S -.-> P3 -.-> A3
    S --> P4 --> A4
    S --> P5 --> A5
```

La signalisation vit aujourd'hui dans `realtime/calls.ts` (classe `CallSignaling`), hors du dossier `modules/calls/` qui ne contient que la route des mesures : à rapprocher lors de l'extraction.

#### Module `turn`

```mermaid
flowchart LR
    R1["GET /turn/credentials<br/>turn/routes.ts"]
    subgraph APP["Module turn"]
        S["Service : émettre des identifiants"]
        D["Domaine : username = expiration:userId,<br/>credential = HMAC-SHA1(secret partagé),<br/>durée de vie bornée"]
    end
    R1 --> S
    S --> D
    S --> P1(["RateLimiter"]) --> A1["Mémoire, Redis"]
    S -.-> P2(["Configuration TURN<br/>(secret, URL, durée)"]) -.-> A2["Variables d'environnement"]
    A3["coturn<br/>use-auth-secret"] -. "même secret partagé" .- A2
```

Ce module n'a pas de base de données : il est le plus proche d'un service autonome et ne dépend d'aucun autre module.

### 13.4 Interfaces OpenAPI 3.0 par module

Les spécifications sont dans [`docs/api/openapi/`](api/openapi/) : une par module (`auth`, `users`, `conversations`, `messages`, `calls`, `turn`, `plateforme`) et une complète (`openapi.json`). Elles sont **générées par le code** et non écrites à la main, pour ne pas diverger des routes :

```bash
pnpm --filter @chatisen/api openapi
```

- **Comment** : le script `apps/api/src/openapi/generate.ts` démarre l'application sans base de données, relève chaque route par le hook `onRoute` de Fastify, convertit les schémas TypeBox (déjà du JSON Schema) en OpenAPI 3.0 et écrit un fichier par module. Aucune dépendance n'est ajoutée.
- **Ce qu'elles décrivent** : chemins, méthodes, paramètres, corps de requête, réponses, schémas, authentification par jeton (`bearerAuth`), exigences (`x-requirements`) et le format d'erreur unique (`4XX`/`5XX`).
- **Vérifié** : les huit fichiers passent la validation de `swagger-parser` (OpenAPI 3.0.3).
- **À jour, contrôlé en CI** : l'étape « Contrats d'API à jour » du workflow `CI` régénère les spécifications OpenAPI et AsyncAPI et échoue si `docs/api/` diffère du résultat. Une route ou un schéma modifié sans régénérer la spécification bloque donc la PR. Ce contrôle prouve que la spécification décrit les schémas déclarés ; il ne prouve pas que chaque réponse réelle les respecte (Fastify sérialise les réponses avec leur schéma, ce qui retire les champs non déclarés, mais ne rejette pas une valeur d'un mauvais type), ce qui reste à tester.
- **Événements Socket.IO** : spécification AsyncAPI 3.0 générée à part (`pnpm --filter @chatisen/api asyncapi`, script `apps/api/src/openapi/asyncapi.ts`), voir [§ 5.2](#52-événements-socketio). Toutes ses références internes se résolvent ; elle n'a **pas** été validée par le parseur officiel `@asyncapi/parser` (à faire, sans l'ajouter aux dépendances sans accord).
- **Hors périmètre** : `/metrics` (réseau interne) et les redirections de la connexion Microsoft, dont le détail des réponses n'est pas typé par un schéma.
- **Limites** : les réponses `204`, `302` et `303` sont déclarées à la main dans le script ; une route ajoutée sans entrée dans la table `DOC` du script fait échouer la génération, ce qui oblige à la documenter.
