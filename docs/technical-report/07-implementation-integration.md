# 7. Implémentation et intégration

> Statut : 🟠 brouillon commun du 2026-12-04, à relire par Tom. Théo couvre la messagerie ; Mathys complète la partie appels (§ 5 et § 7) dans cette version unique. Le texte décrit l'état du code de main au 2026-12-04, correctif #272 compris ; les mesures non réalisées sont identifiées comme telles.

## En bref

- **Monorepo à trois paquets** : `packages/shared` (contrats), `apps/api` (Fastify + Socket.IO), `apps/web` (Preact). Le client et le serveur ne partagent que les contrats.
- **Messages** : ordre attribué par la base (`seq`) dans une transaction, doublons impossibles grâce au `clientMsgId` (§ 3).
- **Reprise** : après une coupure, le client se reconnecte avec un jeton neuf et réclame les messages manqués à partir du dernier `seq` reçu (§ 4).
- **Présence et frappe** : signaux éphémères, rien en base, limités aux personnes qui partagent une conversation (§ 6).
- Appels (§ 5) et intégration de bout en bout (§ 7) : partie de Mathys, complétée dans cette version.

## À dire à l'oral (partie messagerie)

1. « Le client génère un identifiant par message ; si le réseau coupe et qu'il renvoie, la base refuse le doublon. **Zéro doublon, zéro trou.** »
2. « Le serveur relit l'appartenance **à chaque événement**, pas seulement à la connexion. »
3. « Après une coupure, on rattrape par numéro de séquence : c'est testé à deux navigateurs dans la CI. »
4. « Limite connue : les envois concurrents dans une même conversation sont sérialisés, et la durée de reprise n'est pas mesurée. »

## Ce que ce chapitre établit

- L'organisation du code et les conventions qui la tiennent (dépôt, contrats, CI).
- Les points techniques notables : reprise de connexion, signalisation des appels, présence et indicateur de frappe.
- La manière dont les morceaux s'intègrent (contrats partagés, spécifications générées, tests à deux navigateurs) et les limites connues.

L'architecture (composants, flux, modèle de données) est au [chapitre 5](05-conception-architecture.md) et dans [`docs/architecture.md`](../architecture.md) ; ce chapitre ne la répète pas et se concentre sur **comment** elle est réalisée dans le code.

## 1. Organisation du code

Le dépôt est un **monorepo pnpm** (`pnpm-workspace.yaml`) à trois paquets :

| Paquet | Rôle | Dépendances principales |
| --- | --- | --- |
| `packages/shared` | **contrats** : schémas TypeBox des DTO REST, des payloads et des événements Socket.IO, codes d'erreur | `@sinclair/typebox` seulement |
| `apps/api` | serveur : REST (Fastify) et temps réel (Socket.IO) dans le même processus | `fastify`, `socket.io`, `@socket.io/redis-adapter`, `kysely`, `pg`, `redis`, `jose`, `@node-rs/argon2` |
| `apps/web` | client : SPA Preact construite par Vite | `preact`, `socket.io-client` |

**Serveur (`apps/api/src`).** Un module par domaine dans `modules/` (`auth`, `users`, `conversations`, `messages`, `calls`, `turn`), une couche temps réel transverse dans `realtime/` (connexion, rooms, présence, messages, signalisation d'appel), des plugins transverses dans `plugins/` (authentification, limites de débit), l'accès aux données dans `db/` (schéma typé Kysely et migrations `0001_initial_schema.ts`, `0002_calls_quality.ts`…). `app.ts` assemble l'application, `server.ts` la démarre ; `config.ts` lit et valide la configuration au démarrage. C'est le **monolithe modulaire** de l'[ADR-0023](../adr/0023-monolithe-modulaire-et-architecture-hexagonale.md) ; il n'est **pas encore hexagonal** (les services reçoivent le client Kysely) et les écarts aux règles entre modules sont listés dans [`architecture.md` § 13.2](../architecture.md#132-interfaces-entre-modules).

**Client (`apps/web/src`).** Un dossier par fonctionnalité dans `features/` (`auth`, `chat`, `conversations`, `calls`, `shell`, `home`, `theme`), les briques transverses dans `lib/` (`api.ts` client REST et session, `socket.ts` client temps réel, `live.ts` présence et frappe), les composants génériques dans `ui/`, les jetons de design dans `styles/tokens.css` ([`DESIGN_SYSTEM.md`](../DESIGN_SYSTEM.md)). La logique sans interface (machine d'état d'appel `callState.ts`, modèle des conversations `model.ts`) est séparée des composants pour être testée sans navigateur.

## 2. Conventions

- **Un contrat, une source.** Chaque DTO et chaque événement est un schéma TypeBox dans `packages/shared`. Le même schéma sert au type TypeScript (client et serveur), à la validation à l'exécution côté serveur (Fastify pour le REST, `TypeCompiler` pour chaque événement Socket.IO) et à la génération des spécifications ([ADR-0005](../adr/0005-contrats-typebox.md)). Le catalogue des événements (`packages/shared/src/realtime.ts`) est vérifié à la compilation contre `ClientToServerEvents` et `ServerToClientEvents`.
- **Spécifications générées, pas écrites.** `pnpm --filter @chatisen/api openapi` et `… asyncapi` produisent `docs/api/openapi/` et `docs/api/asyncapi/`. La CI (`ci.yml`) les régénère et échoue si `git diff -- docs/api` n'est pas vide : la documentation d'API ne peut pas diverger des routes sans faire échouer la PR.
- **Format d'erreur unique.** REST et Socket.IO renvoient `{ code, message, requestId }` avec un `code` pris dans une liste fermée (`packages/shared/src/errors.ts`) ; une erreur inattendue est journalisée avec son `requestId` et renvoyée comme `INTERNAL_ERROR`, sans détail interne (`handler()` dans `apps/api/src/realtime/index.ts`).
- **Accusé obligatoire.** Tout événement client → serveur attend un accusé (`emitWithAck`) au format `{ ok: true, data } | { ok: false, error }` ; un événement sans fonction d'accusé est ignoré. Côté client, chaque émission a un délai (10 s par défaut dans `lib/socket.ts`), au-delà duquel l'erreur devient `NETWORK_ERROR`.
- **Autorisation à chaque événement.** L'appartenance à la conversation est relue en base à chaque `message:send`, `conversation:sync`, `message:read`, `typing:set` et à chaque relais de signalisation, pas seulement au handshake (`requireMember`).
- **Langue et workflow.** Code, identifiants, commits et titres de PR en anglais ; commentaires, documentation et messages d'interface en français ([`AGENTS.md`](../../AGENTS.md)). Branches `feat|fix|docs|chore/<domaine>-<sujet>`, PR au format Conventional Commits avec `Closes #n` et une exigence `FR/NFR/SEC`, vérifiées par le job « PR hygiene » ; une approbation d'un autre domaine ; merge en squash ([`CONTRIBUTING.md`](../../CONTRIBUTING.md)).
- **Qualité automatique.** ESLint (typescript-eslint) et `tsc --noEmit` sur tout le dépôt, Vitest pour les tests unitaires et d'intégration, Playwright pour les parcours à deux navigateurs (`apps/web/e2e/`), Semgrep en SAST bloquant. Le détail des suites est au [chapitre 8](08-tests-automatises-validation.md).

## 3. Envoi des messages : ordre et idempotence

`storeMessage` (`apps/api/src/modules/messages/service.ts`) réalise l'[ADR-0008](../adr/0008-ordre-idempotence-messages.md) :

1. le client génère un `clientMsgId` avant l'envoi ;
2. le serveur cherche d'abord un message existant avec ce `clientMsgId` dans la conversation : s'il existe et vient du même expéditeur, il est renvoyé tel quel (`created: false`), sans nouvelle diffusion ; s'il vient d'un autre membre, l'envoi est refusé sans révéler le message (issue #74) ;
3. sinon, dans **une seule transaction**, `UPDATE conversations SET last_seq = last_seq + 1 RETURNING last_seq` puis insertion du message avec ce `seq` ;
4. si deux envois identiques arrivent en même temps, le second échoue sur la contrainte d'unicité, sa transaction (incrément compris) est annulée et le premier message est renvoyé.

```mermaid
flowchart LR
    S["message:send<br/>(clientMsgId)"] --> E{"clientMsgId<br/>déjà connu ?"}
    E -- "oui, même expéditeur" --> R["renvoie le message existant<br/>(pas de diffusion)"]
    E -- "oui, autre membre" --> X["refus"]
    E -- "non" --> T["transaction :<br/>last_seq + 1, INSERT"]
    T --> C["commit"] --> D["diffusion à conv:id"]
```

Le message n'est diffusé à la room `conv:<id>` qu'après le commit et seulement s'il vient d'être créé. Le `seq` est donc attribué par la base, sans trou ni doublon dans une conversation, et un renvoi après coupure ne crée pas de doublon (FR-17, FR-18).

**Limite.** La ligne `conversations` est verrouillée pendant la transaction : les envois concurrents dans **une même** conversation sont sérialisés. L'effet de ce verrou sous charge n'est pas isolé par les mesures k6 actuelles ([chapitre 11](11-evaluation-optimisation-performances.md)).

## 4. Reprise de connexion

La reprise est entièrement côté client, dans la classe `Realtime` (`apps/web/src/lib/socket.ts`, issue #77) :

- **Jeton relu à chaque (re)connexion.** L'option `auth` de Socket.IO est une fonction qui redemande le jeton d'accès à `ApiClient`, lequel le rafraîchit s'il expire dans moins de 30 s. Le rafraîchissement est mutualisé (une seule requête `/auth/refresh` en vol) et sérialisé entre onglets par Web Locks (issue #72, `lib/api.ts`).
- **Expiration côté serveur.** Le serveur programme la déconnexion de la socket à l'expiration du JWT (`setTimeout` au handshake, `realtime/index.ts`). Le client se reconnecte alors avec un jeton neuf ; un refus `UNAUTHENTICATED` au handshake déclenche un refresh puis une nouvelle tentative, et l'échec du refresh fait passer l'état à `disconnected`.
- **Fermeture voulue.** Une déconnexion décidée par le serveur (déconnexion, session révoquée) ou par le client ne relance pas de reconnexion automatique.
- **Rattrapage par `seq`.** Le client garde le dernier `seq` reçu par conversation suivie. À chaque reconnexion (pas à la première connexion), il envoie `conversation:sync { conversationId, afterSeq }` pour chacune et fait passer les messages manqués par les mêmes abonnés que `message:new`. Le serveur borne la réponse (`SYNC_LIMIT`).
- **Événements perdus.** Les événements autres que les messages (membres ajoutés ou retirés, conversations nouvelles) émis pendant la coupure sont perdus ; les abonnés `onResume` rechargent alors leur état par REST (issue #98).
- **État visible.** `connecting`, `connected`, `reconnecting`, `disconnected` sont exposés à l'interface (bandeau « Connexion perdue. Reconnexion en cours… » dans `features/shell/Shell.tsx`).

**Ce qui est vérifié.** Tests unitaires `lib/socket.test.ts` (rattrapage après reconnexion, refresh sur refus) et parcours Playwright de `apps/web/e2e/messagerie.e2e.ts` : après une coupure réseau, les messages manqués arrivent dans l'ordre et sans doublon, et la liste des conversations est rechargée ([`docs/reports/e2e-messagerie.md`](../reports/e2e-messagerie.md)). **Ce qui ne l'est pas** : aucun test ne mesure la durée de reprise ni le comportement sous coupure longue ou répétée sur un vrai réseau mobile.

## 5. Signalisation des appels

Le serveur ne transporte jamais le média ([ADR-0009](../adr/0009-webrtc-p2p-coturn.md)) : il gère l'**état de l'appel** en base et **relaie** l'offre, la réponse et les candidats ICE entre les deux participants. Le code est dans `apps/api/src/realtime/calls.ts` (serveur) et `apps/web/src/features/calls/` (client).

**Côté serveur (`CallSignaling`).**

- `call:invite` n'est possible que dans une conversation **privée à exactement deux membres**. La création de l'appel se fait en transaction, sous deux verrous consultatifs PostgreSQL (`pg_advisory_xact_lock`) pris dans un ordre fixe sur les deux participants : deux invitations croisées ne peuvent pas créer deux appels actifs. Un appelant déjà en appel reçoit `CALL_BUSY` ; un appelé déjà en appel produit un appel terminé immédiatement avec la raison `busy`.
- `call:accept` verrouille la ligne de l'appel (`FOR UPDATE`) et refuse un appel terminé, un appelant qui s'accepterait lui-même ou un non-membre.
- `rtc:offer`, `rtc:answer`, `rtc:ice-candidate` et `call:media-state` ne sont relayés que si l'appel est actif, qu'il a **exactement deux participants présents** et que la cible est l'autre participant (`authorizedRelayTarget`). Un client ne peut donc pas envoyer de SDP à un tiers.
- Une sonnerie sans réponse se termine après 30 s (`callRingTimeoutSeconds`) ; un participant dont toutes les sockets ont disparu laisse un **délai de grâce de 10 s** (`callDisconnectGraceSeconds`) avant que ses appels soient terminés avec la raison `disconnected`, ce qui absorbe une reconnexion courte.
- Chaque type d'événement a sa propre limite de débit par utilisateur (5 invitations par minute, 120 descriptions et 180 candidats ICE par minute).
- Le retrait d'un membre termine l'appel en cours dans la conversation (raison `removed`).

**Côté client (`CallClient`, `callState.ts`).** Une machine d'état explicite (`idle`, `outgoing`, `incoming`, `connecting`, `connected`, `ended`) pilote l'interface (`CallOverlay.tsx`). Avant chaque appel, le client demande des **identifiants TURN éphémères** à `GET /turn/credentials` (HMAC du secret partagé coturn, calculé côté serveur, `modules/turn/routes.ts`) puis les médias locaux. Les candidats ICE reçus avant la description distante sont mis en attente et appliqués ensuite. Couper le micro ou la caméra active ou désactive la piste existante, sans renégociation SDP ; l'état de la caméra est signalé à l'autre côté par `call:media-state`. Un passage de la connexion à `failed` termine l'appel avec `negotiationFailed`, compté dans les métriques d'appel.

### Machine d'états et erreurs visibles

La machine d'états sépare l'invitation de la connexion média : recevoir ou accepter un appel ne signifie pas que WebRTC est déjà connecté. L'interface n'affiche l'appel comme connecté qu'après l'événement connectionState === connected.

~~~mermaid
stateDiagram-v2
    [*] --> idle
    idle --> outgoing: call:invite
    idle --> incoming: call:incoming
    outgoing --> connecting: call:accepted
    incoming --> connecting: accept
    connecting --> connected: WebRTC connected
    outgoing --> ended: annulation / refus / timeout
    incoming --> ended: refus / timeout
    connecting --> ended: erreur SDP / ICE / réseau
    connected --> ended: raccrochage / déconnexion
    ended --> idle: fermer
~~~

Les erreurs techniques sont converties en états terminaux puis en messages compréhensibles par endedMessage() dans CallOverlay.tsx :

| Origine | État ou raison | Message affiché |
| --- | --- | --- |
| Permission micro/caméra refusée | permission-denied | Accès au micro ou à la caméra refusé. |
| Aucun périphérique média disponible | device-not-found | Aucun micro ou caméra disponible. |
| Échec de négociation SDP/ICE ou connexion média | ice-failed | Impossible d'établir la connexion média. |
| Délai d'accusé Socket.IO dépassé | network | Connexion au serveur perdue. |
| Refus par le correspondant | rejected | Appel refusé. |
| Pas de réponse avant la fin de la sonnerie | timeout | Sans réponse. |
| Correspondant déjà en appel | busy | Votre correspondant est déjà en appel. |
| Correspondant déconnecté | disconnected | Connexion perdue. |
| Utilisateur retiré de la conversation | removed | Vous avez été retiré de la conversation. |
| Échec signalé par le serveur | failed | Échec de l'appel. |
| Fin normale (raccrochage) ou autre raison non spécifique | hangup / autre | Appel terminé. |

Une erreur inconnue affiche un message générique ; les détails techniques et identifiants internes ne sont pas exposés dans l'interface.

**Ce qui est vérifié.** Tests unitaires et d'intégration `modules/calls/calls.test.ts`, `features/calls/callClient.test.ts`, `callState.test.ts` ; parcours Playwright à deux navigateurs `apps/web/e2e/appels.e2e.ts` (appel vocal accepté puis raccroché, appel vidéo avec image distante et caméra coupée, refus, absence de réponse, pas d'appel en groupe). Le relais coturn est testé à part ([`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md) : allocation, refus des identifiants faux ou expirés, pairs privés refusés, quota, perte de 19 % à 9,6 Mbit/s par client). Ces essais valident le service TURN, **pas qu'un appel du navigateur passe par lui** : le type de candidat `relay` n'a pas été relevé pendant un vrai appel. Ce relevé (deux réseaux différents, `chrome://webrtc-internals`) est prévu par Théo et Mathys et sera consigné dans l'issue #117.

**Limites constatées dans le code.**

- **Pas de redémarrage ICE.** Le code ne fait pas de `restartIce()` : un changement de réseau pendant l'appel (Wi-Fi vers 4G) qui fait passer la connexion à `failed` termine l'appel au lieu de le rétablir.
- **Minuteries en mémoire, reprises au démarrage.** Les minuteries de sonnerie et de grâce sont conservées en mémoire dans l'instance qui a reçu l'événement. **Avant la correction de l'issue #290**, leur perte au redémarrage laissait l'appel actif en base (`ended_at` vide) et les participants recevaient `CALL_BUSY` à chaque nouvelle invitation. Depuis, `CallSignaling.recoverAfterRestart()` reprend ces minuteries au démarrage : la sonnerie reprend avec le temps restant, et chaque participant d'un appel actif est traité comme s'il venait de se déconnecter, donc l'appel est terminé (`disconnected`) s'il ne s'est pas reconnecté au bout du délai de grâce. **On ne termine pas tous les appels** : le média est pair-à-pair, un appel en cours survit à un redémarrage si ses participants se reconnectent. Prouvé par trois tests d'intégration sur une vraie base (`realtime.test.ts`, « reprise des appels après un redémarrage »), dont deux échouent sans le correctif. **Limite** : un appel périmé dont les deux participants sont connectés n'est pas détecté (le serveur ne sait pas s'il est réellement en cours) ; la correction n'a pas été essayée en production.
- **Pas de TURN sur TLS.** coturn tourne avec `no-tls` et seul le port 3478 est ouvert (`infra/coturn/turnserver.conf`, `infra/coturn/README.md`) : un réseau qui ne laisse passer que TCP 443 empêche le relais. Le média reste chiffré par DTLS-SRTP.
- **Appels 1-1 uniquement.** Pas d'appel de groupe ni de conférence (hors périmètre, [ADR-0009](../adr/0009-webrtc-p2p-coturn.md)).

## 6. Présence et indicateur de frappe

Les deux sont des **signaux éphémères** : rien n'est stocké en base ni dans Redis en dehors des sockets elles-mêmes.

- **Présence.** À la connexion, le serveur regarde combien de sockets l'utilisateur a, toutes instances confondues (`fetchSockets()` sur la room `user:<id>`, qui passe par l'adapter Redis). À la **première** socket, il émet `presence:update { online: true }` aux seules conversations de l'utilisateur ; à la **dernière** déconnexion, `online: false`. Plusieurs onglets ne font donc pas clignoter la présence. À chaque (re)connexion, le client reconstruit son état par `presence:query`, limité aux utilisateurs qui partagent une conversation avec lui (moindre privilège) et à 200 identifiants.
- **Frappe.** Le client envoie `typing:set { typing: true }` au plus une fois toutes les 3 s pendant la saisie et `false` après 4 s d'inactivité, à l'envoi ou en quittant la conversation (`lib/live.ts`). Chez le destinataire, l'indicateur s'efface seul après 6 s sans signal, ce qui couvre la perte de réseau ou l'onglet fermé. Le serveur limite à 30 signaux par 10 s et par utilisateur et vérifie l'appartenance.
- **Accusés de lecture.** `message:read` fait avancer `last_read_seq`, qui ne recule jamais et ne dépasse pas le dernier message, puis diffuse `message:read-by` aux membres.

**Ce qui est vérifié.** `lib/live.test.ts`, `realtime/realtime.test.ts` et le parcours `apps/web/e2e/presence.e2e.ts`. **Limite** : le calcul de présence fait un `fetchSockets()` par connexion et par déconnexion ; avec plusieurs instances, c'est un aller-retour Redis vers toutes les instances. Son coût n'a pas été mesuré.

## 7. Intégration de bout en bout

- **Multi-instance.** Les rooms sont relayées entre instances par l'adapter Redis. La suite `apps/api/src/realtime/live-rooms.test.ts` démarre **deux instances** de l'API sur le même Redis et vérifie qu'un membre ajouté ou retiré sur l'une rejoint ou quitte la room sur l'autre (issue #57). En production, une seule instance tourne ([chapitre 9](09-infrastructure-deploiement.md)).
- **Redis indisponible.** Le limiteur de débit bascule sur un limiteur en mémoire et la sonde `/health/ready` répond en moins d'une seconde grâce à un délai sur le `PING` Redis (issue #88).
- **Collecte de la qualité d'appel.** Quand la connexion passe à `connected`, le client échantillonne `getStats()` toutes les 5 s (RTT, gigue, perte, débit sortant, type de candidat local) et envoie des lots de 6 échantillons (60 au plus par requête, le reste au raccrochage) à `POST /calls/:id/quality`, qui vérifie que l'utilisateur participe à l'appel avant d'écrire dans `call_quality_samples` (`features/calls/quality.ts`). Un défaut d'intégration a été trouvé le 2026-12-04 : `setInterval` était appelé détaché de `window`, ce qui lève « Illegal invocation » dans Chromium ; la collecte périodique ne démarrait pas et seul l'échantillon du raccrochage était envoyé. Le correctif, appel sur `globalThis` avec un test de non-régression, est fusionné (PR #272, issue #271) ; **il n'est pas encore vérifié en production** au moment de l'écriture. Les tests unitaires utilisaient une fausse minuterie et ne pouvaient pas voir ce défaut, et aucun test Playwright ne vérifie encore que des échantillons arrivent en base pendant l'appel.

## 8. Manques et travail restant

| Sujet | État au 2026-12-04 | Où |
| --- | --- | --- |
| Mesures de qualité d'appel sous dégradation réseau (`tc netem`) et PoC de détection d'anomalies | **non faites** : protocole écrit, aucune donnée | [`call-quality-netem.md`](../reports/call-quality-netem.md), issues #25 et #29 |
| Architecture hexagonale à l'intérieur des modules | non commencée ; écarts aux règles entre modules listés | ADR-0023, [`architecture.md` § 13.2](../architecture.md#132-interfaces-entre-modules) |
| Règle ESLint interdisant les imports entre intérieurs de modules | proposée, non écrite | ADR-0023, « Conséquences » |
| Preuve d'un appel relayé par TURN (candidat `relay`) | à faire ; la PR #272 est déployée depuis le 2026-12-04 (11:16 UTC) | § 5, issue #117 |
| Test Playwright des échantillons de qualité pendant un appel | absent | § 7 |
| Reprise des appels après redémarrage de l'API | implémentée et couverte par trois tests d'intégration ; non vérifiée en production | § 5, issue #290 |
| Redémarrage ICE pendant un appel | absent | § 5 |
| Mesure de la durée de reprise après coupure | absente | § 4 |
