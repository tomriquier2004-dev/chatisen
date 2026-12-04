# Contribution de Mathys — Rapport technique ChatISEN

> **Périmètre :** chapitres 3, 6 et 7 (partie appels, avec Theo) + PoC IA et qualité d'appel (#25).
>
> **Base de rédaction :** répartition de la PR 233 (capture Notion fournie) et fichiers du dépôt `tomriquier2004-dev/chatisen`.
>
> **État des preuves :** ce document décrit l'implémentation visible dans le dépôt et les essais déjà consignés. La campagne `tc netem` du PoC n'a pas été exécutée dans le rapport source consulté : aucun résultat expérimental ni score IA n'est donc inventé. Les optimisations #24/#26 doivent également être complétées avec les mesures avant/après réellement obtenues.

---

# 3. Recherche technique et architecturale

## 3.1. Besoin de communication temps réel

ChatISEN doit permettre l'échange de messages et l'établissement d'appels audio/vidéo entre deux utilisateurs. Ces usages nécessitent un canal bidirectionnel à faible latence, mais ils n'ont pas les mêmes besoins de transport :

- les événements applicatifs (invitation, acceptation, offre SDP, réponse SDP et candidats ICE) passent par le serveur ;
- les flux audio/vidéo sont transportés par WebRTC entre les navigateurs, directement lorsque le réseau le permet ;
- un relais TURN est utilisé lorsque la connexion directe ne peut pas être établie.

Cette séparation évite de faire transiter systématiquement les médias par l'API applicative.

### Schéma 3.1 — Séparation signalisation / médias

```mermaid
flowchart LR
    A["Navigateur A"] <-->|"Signalisation : Socket.IO"| API["API Fastify"]
    API <-->|"Signalisation : Socket.IO"| B["Navigateur B"]
    A <-->|"Média WebRTC : DTLS-SRTP"| B
    A -.->|"Média si relais nécessaire"| TURN["coturn"]
    TURN -.-> B
```

Socket.IO transporte les messages de négociation, pas les flux audio/vidéo. Le média utilise le transport WebRTC.

## 3.2. Choix d'un canal bidirectionnel

Trois approches ont été considérées dans l'ADR-0004 :

| Solution | Avantages | Limites pour le projet |
|---|---|---|
| WebSocket natif | Protocole léger, contrôle fin du transport | Il faut développer et maintenir les conventions d'événements, les ACK, la reconnexion et la diffusion multi-instance |
| SSE + HTTP | Adapté à un flux serveur vers client | Les échanges client vers serveur nécessitent des requêtes HTTP séparées ; moins adapté à la signalisation bidirectionnelle |
| Socket.IO | Événements bidirectionnels, ACK, reconnexion et adaptateurs multi-instance | Dépendance supplémentaire et protocole applicatif à maintenir |

Socket.IO a été retenu comme canal temps réel commun. Il est attaché au serveur HTTP Fastify sur `/socket.io`. Le choix entre WebSocket seul et long-polling avec affinité de session reste identifié comme un sujet distinct dans l'ADR-0011.

L'ACK confirme le traitement de l'événement par le serveur ; il ne prouve ni la réception durable par le destinataire, ni la lecture du message. La reconnexion doit donc s'appuyer sur la logique applicative et la persistance, et non sur Socket.IO seul.

## 3.3. Établissement d'une connexion WebRTC

WebRTC permet aux navigateurs de négocier une connexion média sans faire du serveur applicatif un relais audio/vidéo systématique. La négociation s'appuie sur SDP (description de session) et ICE (recherche d'un chemin réseau utilisable).

Le déroulement retenu pour les appels 1-1 est le suivant :

1. l'appelant crée une invitation ;
2. le serveur vérifie l'appartenance à la conversation privée et notifie le destinataire ;
3. après acceptation, les clients échangent l'offre et la réponse SDP par Socket.IO ;
4. les candidats ICE sont échangés par le même canal ;
5. les navigateurs tentent d'établir un chemin direct ;
6. si nécessaire, le trafic média passe par le relais TURN.

### Schéma 3.2 — Séquence simplifiée d'un appel

```mermaid
sequenceDiagram
    participant A as Navigateur A
    participant S as API / Socket.IO
    participant B as Navigateur B
    participant T as coturn

    A->>S: call:invite
    S->>S: Vérification des droits et création de l'appel
    S-->>B: call:incoming
    B->>S: call:accept
    S-->>A: call:accepted
    A->>S: rtc:offer (SDP)
    S-->>B: rtc:offer
    B->>S: rtc:answer (SDP)
    S-->>A: rtc:answer
    A->>S: rtc:ice-candidate
    S-->>B: rtc:ice-candidate
    B->>S: rtc:ice-candidate
    S-->>A: rtc:ice-candidate
    opt Chemin relayé nécessaire
        A<-->T: Allocation et transport TURN
        B<-->T: Allocation et transport TURN
    end
    A<-->B: Média WebRTC chiffré
```

Le serveur contrôle les participants autorisés à chaque relais de signalisation. Il ne se contente pas de faire confiance à l'identifiant de destinataire fourni par le client.

## 3.4. Traversée NAT : STUN et TURN

Les clients peuvent être derrière des routeurs NAT ou des pare-feu qui empêchent une connexion directe. ICE collecte et teste plusieurs types de candidats :

| Type | Signification | Interprétation |
|---|---|---|
| `host` | Adresse locale de l'interface | Chemin local, généralement non utilisable à travers Internet |
| `srflx` | Adresse réflexive découverte via STUN | Adresse publique observée depuis l'extérieur |
| `relay` | Adresse allouée par un serveur TURN | Le média passe par un relais |

STUN aide le navigateur à découvrir son adresse vue depuis l'extérieur. TURN fournit un relais lorsque les chemins directs ne fonctionnent pas. Le choix du candidat effectivement sélectionné doit être observé pour prouver qu'un appel utilise réellement le relais.

### Schéma 3.3 — Choix du chemin média

```mermaid
flowchart TD
    START["Négociation ICE"] --> DIRECT{"Chemin direct utilisable ?"}
    DIRECT -->|"Oui"| P2P["Média direct entre navigateurs"]
    DIRECT -->|"Non"| RELAY["Allocation auprès de coturn"]
    RELAY --> OK{"Allocation et connectivité réussies ?"}
    OK -->|"Oui"| TURN["Média relayé via TURN"]
    OK -->|"Non"| FAIL["Échec de connexion média"]
```

Le relais TURN ne déchiffre pas le contenu audio/vidéo : le média WebRTC est protégé par DTLS-SRTP. Le relais voit toutefois les métadonnées nécessaires à l'acheminement, notamment les adresses, ports, volumes et temporalités du trafic.

## 3.5. Architecture de relais : P2P, TURN ou SFU

Trois options ont été étudiées dans l'ADR-0009 :

- **P2P sans TURN :** peu d'infrastructure, mais certains réseaux empêchent la connexion ;
- **P2P avec TURN de secours :** connexion directe lorsque possible, relais lorsque nécessaire ; compromis retenu pour les appels 1-1 ;
- **SFU ou relais systématique :** adapté à une évolution vers des conférences, mais complexifie l'exploitation et ajoute des coûts non justifiés par le périmètre actuel.

Pour `n` participants, un maillage complet nécessite `n(n-1)/2` connexions pair-à-pair. Chaque participant doit envoyer son média aux `n-1` autres. Cette croissance rend le mesh peu adapté aux conférences de groupe. Les conférences (FR-12) ne font pas partie du périmètre d'appel 1-1 retenu ; une évolution vers un SFU nécessiterait un ADR distinct.

## 3.6. Qualité de communication et observabilité

La qualité d'un appel dépend notamment de la latence, de la gigue, des pertes de paquets et du débit disponible. Le navigateur expose des statistiques via `RTCPeerConnection.getStats()`.

ChatISEN extrait les mesures suivantes :

| Mesure | Source | Utilité |
|---|---|---|
| RTT (ms) | `candidate-pair.currentRoundTripTime` | Estimer le délai aller-retour |
| Jitter (ms) | `inbound-rtp.jitter` | Mesurer la variation du délai d'arrivée |
| Packet loss (%) | `inbound-rtp.packetsLost` et `packetsReceived` | Quantifier les pertes observées |
| Bitrate (kbit/s) | Variation de `outbound-rtp.bytesSent` dans le temps | Estimer le débit sortant |
| Type ICE | Candidat local du pair sélectionné | Distinguer les chemins `host`, `srflx` et `relay` |

Les statistiques doivent être interprétées avec prudence : les champs disponibles varient selon le navigateur, le codec et le type de flux. Le type ICE indique le chemin sélectionné, mais ne suffit pas à expliquer la cause d'une dégradation.

## 3.7. Contraintes de sécurité et d'exploitation

Les choix techniques doivent également limiter les abus et les conséquences d'une panne :

- les événements d'appel sont authentifiés par le JWT du socket ;
- les payloads sont validés avec les contrats TypeBox partagés ;
- les actions d'appel et les événements de signalisation sont soumis à une limitation de débit ;
- les identifiants TURN sont temporaires et générés côté API ;
- le secret partagé TURN n'est jamais envoyé au navigateur ;
- coturn est hébergé sur une VM distincte de l'API ;
- les quotas, limites de débit et plages d'adresses interdites réduisent les risques d'abus du relais.

La VM TURN est une dépendance pour les appels qui nécessitent un relais. Si elle est indisponible, les chemins directs peuvent continuer à fonctionner, mais les appels nécessitant TURN échouent. Le port 5349/TLS n'est pas activé dans la configuration retenue ; les médias restent néanmoins protégés par DTLS-SRTP.

## 3.8. Synthèse des décisions

| Problème | Réponse retenue | Référence |
|---|---|---|
| Canal bidirectionnel | Socket.IO | ADR-0004 |
| Média audio/vidéo | WebRTC P2P | ADR-0009 |
| Réseaux restrictifs | STUN + TURN de secours | ADR-0009 |
| Port et point d'entrée | Caddy pour le web ; ports TURN dédiés | ADR-0016 |
| Isolation du relais | VM coturn dédiée | ADR-0019 |
| Mesure de qualité | `getStats()` et stockage des échantillons | `docs/reports/call-quality-netem.md` |

---

# 6. Sélection et justification des technologies

Ce chapitre présente les technologies réellement utilisées et les raisons de leur sélection. Les décisions détaillées sont conservées dans les ADR afin d'éviter de les recopier intégralement.

## 6.1. Client : Preact, TypeScript et Vite

**Choix :** Preact 11, TypeScript et Vite.

Le client est une SPA servie sous forme de fichiers statiques. Preact fournit une API de composants et de hooks proche de React avec un runtime plus léger.

Une comparaison réalisée le 23 novembre 2026 sur deux petites applications Vite identiques donne :

| Variante | JavaScript minifié | Gzip |
|---|---:|---:|
| Preact 11.2.0 | 14,6 kB | 6,3 kB |
| React 19.3.1 + react-dom | 220,1 kB | 68,9 kB |

Le runtime React mesuré est environ onze fois plus volumineux une fois compressé. Le client ChatISEN complet mesuré dans l'ADR-0002 pesait 147 kB, soit 43 kB gzip.

**Limites :** la comparaison porte sur une application jouet et ne mesure ni le temps d'exécution ni le Time to Interactive. L'écosystème Preact est plus petit que celui de React.

Référence : [ADR-0002](../adr/0002-client-preact-vite.md).

## 6.2. Serveur : Node.js, TypeScript et Fastify

**Choix :** Node 22, TypeScript strict et Fastify 5.

Fastify fournit la validation et la sérialisation des routes, des logs JSON et un système de plugins. Son serveur HTTP permet également d'attacher Socket.IO au même processus.

Ce choix évite de multiplier les services pour le REST et le temps réel et permet de partager les types TypeScript avec le client.

**Limites :** Fastify est moins répandu qu'Express ; les middlewares Express ne sont pas directement interchangeables et doivent être remplacés par des plugins compatibles.

Référence : [ADR-0003](../adr/0003-serveur-fastify.md).

## 6.3. Contrats partagés : TypeBox

**Choix :** TypeBox dans `packages/shared`.

Un même schéma fournit :
- le type TypeScript ;
- la validation des entrées côté API ;
- la validation des données côté client.

Fastify utilise directement les JSON Schema produits par TypeBox. Cela réduit le risque de divergence entre les contrats client et serveur.

**Limites :** TypeBox est moins connu que Zod. La validation côté client nécessite également de prendre en compte les différences de prise en charge de certains formats ; le projet utilise des motifs explicites pour les UUID et adresses concernés.

Référence : [ADR-0005](../adr/0005-contrats-typebox.md).

## 6.4. Persistance et état partagé : PostgreSQL, Redis et Kysely

**Choix :**
- PostgreSQL 16 pour les données durables ;
- Redis 7 pour l'état partagé et éphémère ;
- Kysely avec `pg` pour les requêtes SQL typées.

PostgreSQL répond au modèle relationnel et aux besoins de transactions et de contraintes d'intégrité. Redis sert notamment à la diffusion Socket.IO entre instances et aux compteurs de limitation de débit. Kysely conserve une écriture SQL lisible tout en typant les requêtes.

**Limites :** PostgreSQL et Redis sont deux services à exploiter. Les types de schéma Kysely sont maintenus manuellement en cohérence avec les migrations. Sans Redis, le fonctionnement est limité à une seule instance d'API.

Références : [ADR-0006](../adr/0006-donnees-postgresql-redis-kysely.md), [ADR-0017](../adr/0017-base-de-donnees-cloud-sql.md).

## 6.5. Temps réel : Socket.IO

**Choix :** Socket.IO attaché au serveur HTTP Fastify.

Socket.IO est utilisé pour les événements de messagerie et la signalisation des appels. Il fournit les ACK, la reconnexion et un adaptateur Redis pour la diffusion multi-instance.

Les événements d'appel utilisent des noms distincts (`call:*` et `rtc:*`). Les médias ne passent pas par Socket.IO.

**Limites :** la reconnexion ne garantit pas la récupération de tous les événements manqués ; la persistance et la synchronisation applicative restent nécessaires. Le choix final du transport et de l'affinité de session est documenté séparément.

Référence : [ADR-0004](../adr/0004-socketio-temps-reel.md).

## 6.6. Média : WebRTC P2P

**Choix :** WebRTC en pair-à-pair pour les appels audio/vidéo 1-1.

WebRTC fournit la négociation média et le chiffrement DTLS-SRTP. Les navigateurs échangent leurs descriptions de session et candidats ICE via Socket.IO. Le média circule directement lorsque la connectivité le permet.

**Pourquoi ne pas utiliser un SFU dès maintenant ?** Le périmètre actuel vise les appels 1-1. Un SFU ajouterait un serveur média spécialisé, de la bande passante, de la supervision et de la complexité d'exploitation. Il serait à réévaluer pour les conférences multi-participants.

**Limites :** la qualité dépend du réseau des deux participants. La connexion directe n'est pas garantie sur tous les NAT et pare-feu. Les conférences et le partage d'écran ne sont pas inclus dans le périmètre actuel.

Référence : [ADR-0009](../adr/0009-webrtc-p2p-coturn.md).

## 6.7. Relais média : coturn

**Choix :** coturn 4.6.2, sur une VM dédiée avec IP publique statique.

coturn fournit le service TURN lorsque les candidats directs ne permettent pas d'établir la connexion. La séparation sur une VM distincte isole le trafic média du serveur applicatif et permet de gérer séparément les ports et les règles réseau.

Configuration relevée dans le dépôt :
- UDP/TCP 3478 pour le service TURN ;
- UDP 49152–49252 pour les ports relais ;
- identifiants temporaires via `use-auth-secret` ;
- quotas et limites de bande passante ;
- interdiction des pairs privés, loopback et multicast ;
- métriques coturn sur le port TCP 9641, destinées à la supervision interne.

Le port 5349/TLS n'est pas activé dans le jalon documenté. Le média WebRTC reste chiffré par DTLS-SRTP.

**Limites :** coturn consomme de la bande passante et représente une dépendance de disponibilité pour les appels relayés. Les tests consignés montrent une perte de 19 % à 9,6 Mbit/s par client ; le rapport ne permet pas de distinguer si elle vient du plafond de coturn ou de la liaison montante du poste de test.

Références : [ADR-0016](../adr/0016-point-d-entree-caddy-et-ports-turn.md), [ADR-0019](../adr/0019-coturn-vm-dediee.md), [rapport de tests TURN](../reports/tests-turn-2026-12-02.md).

## 6.8. Collecte et analyse de la qualité

**Choix :**
- `RTCPeerConnection.getStats()` dans le navigateur ;
- API REST pour envoyer les échantillons ;
- PostgreSQL pour conserver les données ;
- script Python `scripts/analyze_call_quality.py` pour l'analyse hors ligne.

Le client collecte RTT, jitter, pertes, débit et type de candidat ICE. Les échantillons sont envoyés par lots à `POST /calls/:id/quality`. Le serveur vérifie que l'utilisateur est participant à l'appel et valide les champs reçus.

Le script Python compare deux détecteurs :
1. seuils fixes ;
2. seuils appliqués à des métriques lissées par EWMA.

Les seuils du PoC sont des paramètres initiaux, pas des objectifs de qualité garantis.

**Limites :** la collecte dépend des statistiques exposées par le navigateur. Les seuils doivent être recalibrés sur des données expérimentales. À la date du rapport de protocole consulté, la campagne réelle et le jeu de données labellisé n'étaient pas disponibles.

Référence : [`call-quality-netem.md`](../reports/call-quality-netem.md).

## 6.9. Synthèse des technologies

| Besoin | Technologie | Raison principale | Limite principale |
|---|---|---|---|
| Interface web | Preact + Vite | Bundle léger pour une SPA | Écosystème plus réduit |
| API | Node + Fastify | Validation, logs et plugins | Écosystème moins vaste qu'Express |
| Contrats | TypeBox | Schémas et types partagés | Formats à configurer explicitement |
| Données durables | PostgreSQL | Transactions et contraintes relationnelles | Service à sauvegarder et exploiter |
| État partagé | Redis | Adaptateur Socket.IO et compteurs | Dépendance supplémentaire |
| Temps réel | Socket.IO | ACK, reconnexion, multi-instance | Ne garantit pas la livraison durable |
| Média | WebRTC P2P | Média direct et chiffré | Connectivité dépendante du réseau |
| Relais | coturn | Connectivité sur réseaux restrictifs | Bande passante et disponibilité à gérer |
| Analyse qualité | Python | Traitement hors ligne et comparaison de détecteurs | Dépend de données représentatives |

---

# 7. Implémentation et intégration — partie appels (Mathys, avec Theo)

> Ce chapitre décrit la tranche « appels » : signalisation WebRTC, interface d'appel, micro/caméra, coturn et collecte des métriques. Les contrats et l'infrastructure générale sont partagés avec les autres domaines.

## 7.1. Organisation du code

Les appels sont répartis entre le client, l'API et le paquet partagé :

| Emplacement | Responsabilité |
|---|---|
| `apps/web/src/features/calls/` | État d'appel, client WebRTC, collecte qualité et interface |
| `apps/api/src/realtime/calls.ts` | Invitations, acceptation, fin d'appel et relais SDP/ICE |
| `apps/api/src/modules/turn/routes.ts` | Génération des identifiants TURN temporaires |
| `apps/api/src/modules/calls/routes.ts` | Réception des échantillons de qualité |
| `apps/api/src/realtime/call-metrics.ts` | Métriques opérationnelles des appels |
| `packages/shared/src/calls.ts` | Contrats TypeBox et types d'événements partagés |
| `infra/coturn/` | Configuration et déploiement coturn |
| `infra/terraform/turn.tf` | Ressources de la VM TURN |
| `infra/observability/dashboards/calls.json` | Tableau de bord des appels |
| `scripts/analyze_call_quality.py` | Analyse hors ligne du jeu de données |

### Schéma 7.1 — Architecture logicielle de la fonctionnalité

```mermaid
flowchart TB
    subgraph WEB["Navigateur — apps/web"]
        UI["CallOverlay.tsx"]
        CLIENT["callClient.ts"]
        QUALITY["quality.ts / getStats()"]
        UI --> CLIENT
        CLIENT --> QUALITY
    end
    subgraph API["Serveur — apps/api"]
        SIGNAL["realtime/calls.ts"]
        TURNAPI["GET /turn/credentials"]
        QUALITYAPI["POST /calls/:id/quality"]
        DB[("PostgreSQL")]
        SIGNAL --> DB
        TURNAPI --> DB
        QUALITYAPI --> DB
    end
    SHARED["packages/shared — contrats TypeBox"]
    COTURN["VM dédiée — coturn"]
    WEB <-->|"Socket.IO / REST"| API
    CLIENT <-->|"WebRTC / ICE"| COTURN
    WEB <-->|"WebRTC direct si possible"| WEB
    SHARED -.-> WEB
    SHARED -.-> API
    QUALITYAPI --> DB
```

## 7.2. Cycle de vie d'un appel

Le client gère les états d'appel dans `callState.ts` et orchestre les opérations dans `callClient.ts`. L'interface `CallOverlay.tsx` affiche l'état courant et les commandes disponibles.

Le cycle nominal est :

1. l'appelant demande les médias locaux et récupère les identifiants TURN ;
2. il envoie `call:invite` avec l'identifiant de conversation et le type audio/vidéo ;
3. l'API vérifie que la conversation est privée, qu'elle comporte exactement deux membres et que l'appelant en est membre ;
4. le destinataire reçoit `call:incoming` ;
5. après acceptation, les participants négocient la connexion WebRTC ;
6. lorsque la connexion est établie, le client démarre la collecte de qualité ;
7. l'un des participants raccroche ou un événement de fin est déclenché ; les ressources locales et la connexion sont nettoyées.

Les invitations concurrentes sont sérialisées côté base par des verrous transactionnels. Un participant déjà engagé dans un appel reçoit un état occupé. Une invitation non acceptée expire après le délai de sonnerie configuré. Une déconnexion est suivie d'un délai de grâce avant la terminaison de l'appel.

### Schéma 7.2 — Cycle de vie applicatif

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> outgoing: call:invite
    idle --> incoming: call:incoming
    incoming --> connecting: accept
    incoming --> ended: reject / timeout
    outgoing --> connecting: accepted
    outgoing --> ended: cancel / busy / timeout
    connecting --> connected: ICE connected
    connecting --> ended: erreur / échec ICE
    connected --> ended: hangup / removed / disconnected
    ended --> idle: dismiss
```

## 7.3. Signalisation côté serveur

La classe `CallSignaling` de `apps/api/src/realtime/calls.ts` enregistre les événements suivants :

| Événement client → serveur | Rôle |
|---|---|
| `call:invite` | Créer un appel et inviter le correspondant |
| `call:accept` | Accepter un appel entrant |
| `call:reject` | Refuser un appel |
| `call:hangup` | Terminer un appel |
| `call:media-state` | Informer l'autre participant de l'état de la caméra |
| `rtc:offer` | Relayer une offre SDP |
| `rtc:answer` | Relayer une réponse SDP |
| `rtc:ice-candidate` | Relayer un candidat ICE |

Les événements sont validés avec les schémas TypeBox. Les ACK suivent un format commun : succès avec `{ ok: true, data }`, ou erreur avec un code, un message et un identifiant de requête.

Avant de relayer une offre, une réponse ou un candidat, le serveur vérifie :
- que l'appel existe et n'est pas terminé ;
- que deux participants sont présents ;
- que les deux participants n'ont pas quitté l'appel ;
- que la cible demandée est bien l'autre participant de cet appel.

Des limites de fréquence sont appliquées aux invitations, actions d'appel et messages de signalisation. Le serveur ne relaie donc pas aveuglément les événements vers un identifiant arbitraire.

## 7.4. Acquisition des médias et contrôles utilisateur

Le navigateur utilise `getUserMedia()` pour demander l'accès au microphone et, pour un appel vidéo, à la caméra. Les pistes obtenues sont ajoutées à la `RTCPeerConnection`.

L'interface permet :
- d'accepter ou refuser un appel entrant ;
- d'annuler un appel sortant ;
- de couper/rétablir le microphone ;
- de couper/rétablir la caméra ;
- de raccrocher ;
- de visualiser le flux distant et l'aperçu local lors d'un appel vidéo.

La désactivation du microphone ou de la caméra agit sur `MediaStreamTrack.enabled`, sans renégociation SDP. L'état de la caméra est également transmis au correspondant via `call:media-state`.

Les erreurs d'autorisation, l'absence de périphérique, les erreurs réseau et les échecs ICE sont convertis en états d'appel affichables.

## 7.5. Configuration et intégration de coturn

Le client demande les identifiants TURN à `GET /turn/credentials`. La route est authentifiée et limitée en fréquence. L'API calcule les identifiants temporaires à partir du secret partagé et du mécanisme REST de coturn (`use-auth-secret`). Le secret lui-même n'est jamais transmis au navigateur.

La VM dédiée est provisionnée par Terraform. Le dépôt fixe l'image coturn `4.6.2` et documente les ports suivants :

| Port | Protocole | Usage |
|---|---|---|
| 3478 | UDP/TCP | STUN/TURN |
| 49152–49252 | UDP | Plage de relais média |
| 5349 | TCP | Non activé dans la configuration documentée |
| 9641 | TCP | Métriques destinées à Prometheus, accès interne uniquement |

La configuration active notamment l'authentification par secret partagé, les quotas, les limites de bande passante et le filtrage des adresses privées, loopback et multicast.

### Schéma 7.3 — Distribution des identifiants TURN

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant T as coturn

    C->>A: GET /turn/credentials (JWT)
    A->>A: Vérifie l'authentification
    A->>A: Génère username temporaire + HMAC
    A-->>C: URLs, username, credential, TTL
    C->>T: Allocation TURN avec identifiants temporaires
    T->>T: Vérifie le HMAC et l'expiration
    T-->>C: Allocation acceptée ou refusée
```

## 7.6. Collecte des métriques de qualité

Quand la `RTCPeerConnection` passe à l'état `connected`, le client instancie `CallQualityCollector`. Celui-ci interroge `getStats()` toutes les cinq secondes.

Les mesures extraites sont :
- RTT courant du candidat pair sélectionné ;
- jitter entrant ;
- pourcentage de paquets perdus ;
- débit sortant calculé à partir de la variation des octets envoyés ;
- type du candidat ICE local sélectionné.

Les échantillons sont regroupés par lots de six par défaut, dans la limite de soixante par requête, puis envoyés à `POST /calls/:id/quality`. Le reliquat est envoyé à la fin de l'appel. La route vérifie que l'utilisateur authentifié participe à l'appel et valide les valeurs reçues.

### Schéma 7.4 — Chaîne de collecte

```mermaid
flowchart LR
    PC["RTCPeerConnection"] --> STATS["getStats()"]
    STATS --> EXTRACT["Extraction RTT / jitter / pertes / débit / ICE"]
    EXTRACT --> BATCH["Lots d'échantillons"]
    BATCH --> REST["POST /calls/:id/quality"]
    REST --> VALID["Validation + contrôle participant"]
    VALID --> DB[("call_quality_samples")]
    DB --> PY["Analyse Python hors ligne"]
```

## 7.7. Tests et validation déjà documentés

Les tests présents dans le dépôt couvrent notamment :
- le relais SDP/ICE uniquement entre les participants autorisés ;
- les invitations, acceptations, refus et fins d'appel ;
- les transitions d'état du client ;
- l'extraction des métriques `getStats()` ;
- la validation de la route de réception des échantillons ;
- le rejet des identifiants TURN invalides et expirés ;
- le filtrage des pairs privés et loopback.

Le rapport TURN du 2 décembre 2026 consigne notamment :
- STUN UDP 3478 fonctionnel depuis un poste hors GCP ;
- test de relais UDP : 20 messages envoyés, 20 reçus, aucune perte, délai aller-retour moyen de 23,3 ms et gigue moyenne de 3,85 ms ;
- test TCP depuis la VM web : 20/20 reçus ;
- rejet des mots de passe incorrects, identifiants expirés et identifiants forgés ;
- rejet des destinations privées et loopback ;
- quotas et métriques coturn vérifiés.

Ces essais valident le service TURN et ses contrôles. Ils ne prouvent pas à eux seuls qu'un appel WebRTC du navigateur a effectivement utilisé TURN : le type de candidat `relay` doit être relevé pendant un appel réel. Le rapport du 2 décembre indique que ce relevé n'a pas été conservé.

Référence : [`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md).

## 7.8. Limites et points restant à valider

- La campagne de dégradation réseau `tc netem` n'est pas encore documentée comme exécutée dans le rapport de protocole.
- Il faut relever le candidat ICE `relay` pendant un appel réel, avec Theo, pour prouver le passage effectif par coturn.
- Les essais TURN à 9,6 Mbit/s par client ont observé 19 % de perte ; la cause exacte n'est pas isolée.
- Le port 5349/TLS n'est pas activé ; les réseaux qui n'autorisent que TCP 443 peuvent empêcher le relais.
- Le PoC de détection d'anomalies ne peut pas être évalué sans jeu de données labellisé.
- Les résultats d'un banc d'essai ne sont pas généralisables à tous les navigateurs, appareils et réseaux.

---

# 8. PoC IA et qualité d'appel — issue #25

> **Responsable : Mathys.** Le rapport `docs/reports/call-quality-netem.md` décrit un protocole et un outil préparés, mais précise qu'aucune campagne réelle n'a encore été exécutée et qu'aucun jeu de données labellisé n'est disponible. Cette section présente donc la méthode prévue et l'état réel, sans inventer de résultats.

## 8.1. Objectif

Évaluer la qualité des appels WebRTC sous plusieurs conditions réseau, puis comparer deux méthodes simples de détection d'anomalies :
- un détecteur à seuils fixes ;
- un détecteur utilisant une moyenne mobile exponentielle (EWMA).

L'objectif expérimental est de déterminer si les métriques collectées permettent de repérer les scénarios de dégradation injectés. Le label expérimental décrit la présence d'une dégradation réseau contrôlée ; il ne constitue pas une mesure directe de la qualité ressentie.

## 8.2. Protocole expérimental

Préparer deux clients de test, une API configurée avec `TURN_URLS` et `TURN_SHARED_SECRET`, ainsi qu'une base migrée.

Pour chaque scénario :
1. établir un appel audio ou vidéo 1-1 ;
2. vérifier que des lignes sont écrites dans `call_quality_samples` pendant l'appel ;
3. appliquer une condition réseau ;
4. conserver la configuration exacte, l'interface, la machine et le sens de la dégradation ;
5. répéter chaque scénario au moins trois fois avec une durée identique ;
6. restaurer la configuration réseau après chaque essai.

Scénarios prévus :

| Scénario | Commande indicative `tc netem` | Label |
|---|---|---:|
| Témoin | Aucune dégradation | 0 |
| Latence | `delay 100ms` | 1 |
| Jitter | `delay 50ms 20ms` | 1 |
| Perte | `loss 2%` | 1 |
| Combiné | `delay 100ms 20ms loss 2%` | 1 |

Exemple de commande à adapter à l'interface du banc de test :

```bash
# Exemple : injection de latence, gigue et pertes
sudo tc qdisc replace dev <interface> root netem delay 100ms 20ms loss 2%

# Suppression de la règle après l'essai
sudo tc qdisc del dev <interface> root
```

Ces commandes nécessitent Linux et les privilèges nécessaires. Elles doivent être exécutées dans un environnement de test isolé, jamais sur une interface de production.

## 8.3. Pipeline de données

Le client collecte un échantillon toutes les cinq secondes. Six échantillons sont regroupés par défaut pour un envoi périodique d'environ trente secondes ; le dernier lot est envoyé au raccrochage.

Format CSV prévu :

```csv
call_id,scenario,ts,rtt_ms,jitter_ms,packet_loss_pct,bitrate_kbps,candidate_type,degraded
```

- `call_id` : identifiant de l'appel ;
- `scenario` : `baseline`, `latency`, `jitter`, `loss` ou `combined` ;
- `ts` : horodatage ISO-8601 avec fuseau ;
- `rtt_ms`, `jitter_ms`, `packet_loss_pct`, `bitrate_kbps` : métriques mesurées ;
- `candidate_type` : `host`, `srflx` ou `relay` ;
- `degraded` : `0` pour le témoin, `1` pour un scénario dégradé.

Le label doit provenir du scénario réellement appliqué, et non d'une interprétation des métriques. Si une note subjective des participants est recueillie, elle doit être stockée séparément.

### Schéma 8.1 — Pipeline expérimental

```mermaid
flowchart TD
    NET["Scénario réseau contrôlé"] --> CALL["Appel WebRTC"]
    CALL --> STATS["getStats() toutes les 5 s"]
    STATS --> STORE["Échantillons call_quality_samples"]
    STORE --> EXPORT["Export CSV + label expérimental"]
    EXPORT --> DETECT["Détecteurs : seuil fixe et EWMA"]
    DETECT --> EVAL["Précision / rappel / F1 / matrice de confusion"]
    EVAL --> REPORT["Analyse des résultats et limites"]
```

## 8.4. Détecteurs comparés

Le script `scripts/analyze_call_quality.py` compare deux méthodes.

### Détecteur 1 — Seuils fixes

Une anomalie est signalée si au moins une des conditions suivantes est vraie :

- RTT supérieur ou égal à 150 ms ;
- jitter supérieur ou égal à 30 ms ;
- perte de paquets supérieure ou égale à 3 %.

### Détecteur 2 — EWMA

Les métriques sont lissées par moyenne mobile exponentielle avant d'appliquer les mêmes seuils. Le paramètre initial est `alpha = 0,3`, avec un état séparé par appel.

Ces seuils sont des paramètres initiaux du PoC, pas des SLO ni des garanties de qualité. Ils doivent être évalués et éventuellement recalibrés à partir des mesures réelles.

## 8.5. Évaluation

Le script produit :
- précision ;
- rappel ;
- F1-score ;
- matrice de confusion ;
- répartition des labels selon le type de candidat ICE.

Les métriques sont calculées par rapport au label du scénario réseau injecté. Elles mesurent donc la capacité à reconnaître les scénarios contrôlés, pas directement la qualité perçue par les utilisateurs.

Commandes de reproduction :

```bash
python scripts/analyze_call_quality.py path/to/call-quality-netem.csv \
  --output docs/reports/call-quality-analysis.json

python -m unittest discover -s scripts -p 'test_*.py'
```

## 8.6. Résultats à renseigner après la campagne

**Aucun résultat expérimental n'est disponible dans le rapport source consulté.** Les cellules ci-dessous doivent être complétées à partir des exports réels.

| Scénario | RTT médian / p95 | Jitter médian / p95 | Perte moyenne | Part TURN | Note utilisateur |
|---|---:|---:|---:|---:|---|
| Témoin | À mesurer | À mesurer | À mesurer | À mesurer | À recueillir |
| Latence | À mesurer | À mesurer | À mesurer | À mesurer | À recueillir |
| Jitter | À mesurer | À mesurer | À mesurer | À mesurer | À recueillir |
| Perte | À mesurer | À mesurer | À mesurer | À mesurer | À recueillir |
| Combiné | À mesurer | À mesurer | À mesurer | À mesurer | À recueillir |

| Détecteur | Précision | Rappel | F1 |
|---|---:|---:|---:|
| Seuil fixe | À calculer | À calculer | À calculer |
| EWMA (`alpha = 0,3`) | À calculer | À calculer | À calculer |

## 8.7. Limites expérimentales

- `getStats()` varie selon le navigateur, le codec et les compteurs disponibles.
- Le type de candidat ICE décrit le chemin sélectionné, mais ne démontre pas à lui seul la cause d'une dégradation.
- Le label `degraded` décrit l'injection réseau et non une vérité sur la perception utilisateur.
- L'EWMA peut retarder la détection au début d'une dégradation et prolonger une alerte après son arrêt.
- Un petit banc d'essai ne permet pas de généraliser les résultats à tous les réseaux, appareils et navigateurs.
- La campagne doit être répétée et ses conditions précisément consignées.

---

# Références du dépôt

- `docs/adr/0002-client-preact-vite.md`
- `docs/adr/0003-serveur-fastify.md`
- `docs/adr/0004-socketio-temps-reel.md`
- `docs/adr/0005-contrats-typebox.md`
- `docs/adr/0006-donnees-postgresql-redis-kysely.md`
- `docs/adr/0007-sessions-jwt-refresh-rotatif.md`
- `docs/adr/0009-webrtc-p2p-coturn.md`
- `docs/adr/0016-point-d-entree-caddy-et-ports-turn.md`
- `docs/adr/0017-base-de-donnees-cloud-sql.md`
- `docs/adr/0018-terraform-et-load-balancer-gcp.md`
- `docs/adr/0019-coturn-vm-dediee.md`
- `docs/adr/0022-registre-ghcr-et-deploiement-manuel-j1.md`
- `docs/reports/call-quality-netem.md`
- `docs/reports/tests-turn-2026-12-02.md`
- `apps/web/src/features/calls/`
- `apps/api/src/realtime/calls.ts`
- `apps/api/src/modules/turn/routes.ts`
- `apps/api/src/modules/calls/routes.ts`
- `packages/shared/src/calls.ts`
- `infra/coturn/`
- `infra/terraform/turn.tf`
- `scripts/analyze_call_quality.py`

---

# Checklist avant version finale

- [ ] Confirmer avec Theo la partie commune du chapitre 7.
- [ ] Réaliser un appel réel et conserver une preuve du candidat ICE `relay`.
- [ ] Exécuter la campagne `tc netem` (#25), exporter les données et compléter les tableaux.
- [ ] Calculer et commenter précision, rappel et F1 des deux détecteurs.
- [ ] Ajouter les résultats de l'optimisation avant/après (#24, #26) après exécution et mesure ; ne pas annoncer d'optimisation non appliquée.
- [ ] Vérifier les ADR encore au statut « proposé » et les références exactes.
- [ ] Relire les chapitres avec les propriétaires concernés.