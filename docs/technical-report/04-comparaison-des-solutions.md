# 4. Comparaison des solutions possibles

> Statut : version rendue le 2026-12-10 (rédaction : Tom). La relecture croisée prévue le 7 décembre n'est pas consignée pour ce chapitre : sa relecture n'est pas attestée. Les comparaisons viennent de la lecture des ADR ; peu sont mesurées (§ 4).

## Ce que ce chapitre établit

- Pour chaque décision structurante, **les alternatives qui ont été réellement considérées**, comparées sur des critères explicites.
- Ce qui a **tranché**, et si c'est une **mesure** ou un **jugement**.
- Les décisions qui ont **changé** en cours de projet, preuve que la comparaison n'était pas décorative.
- Ce que la comparaison **n'a pas fait** (alternatives non évaluées, décisions non prises).

Ce chapitre compare ; il ne justifie pas chaque technologie une à une (chapitre 6) et ne présente pas l'état de l'art (chapitre 3). Les sections « Options considérées » des [ADR](../adr/) sont la source ; ce chapitre les met en regard.

## 1. Méthode

### Critères

Six critères, repris de ce que le projet valorise (`AGENTS.md` : la justification et la mesure, l'infrastructure, la CI/CD et l'exploitation) :

| # | Critère | Question posée |
| --- | --- | --- |
| C1 | **Adéquation** | l'option couvre-t-elle l'exigence (`FR-xx`, `NFR-xx`) sans contournement ? |
| C2 | **Coût d'exploitation** | combien de composants, de configuration, de secrets à faire tourner pour **quatre personnes en 18 jours** ? |
| C3 | **Sécurité** | l'option réduit-elle ou élargit-elle la surface d'attaque ? |
| C4 | **Prouvabilité** | peut-on la **mesurer ou la tester** dans le temps imparti ? |
| C5 | **Coût financier** | combien, sur un crédit d'essai limité (alerte de budget à 135 €) ? |
| C6 | **Réversibilité** | que coûte un retour en arrière si le choix est mauvais ? |

### Comment lire les verdicts

| Symbole | Sens |
| --- | --- |
| ✅ | l'option satisfait le critère |
| ⚠️ | l'option le satisfait en partie, ou avec une réserve |
| ❌ | l'option ne le satisfait pas |
| 📏 | le verdict s'appuie sur une **mesure** du dépôt ; sinon c'est un **jugement** écrit dans l'ADR |

**Aucune note chiffrée ni pondération n'est utilisée.** Un score pondéré donnerait une apparence de précision que les données ne permettent pas : la plupart des verdicts sont des jugements, pas des mesures. Le **critère décisif** est donné à chaque ligne, car c'est lui qu'il faut pouvoir défendre.

## 2. Comparaisons

### 2.1 Client : Preact, React, Svelte, Next.js ([ADR-0002](../adr/0002-client-preact-vite.md), accepté)

| Option | C1 adéquation | C2 coût | C4 prouvabilité | Retenue |
| --- | --- | --- | --- | --- |
| React 19 + Vite | ✅ | ✅ connu de tous | 📏 68,9 kB gzip pour le seul runtime | non |
| **Preact + Vite** | ✅ même API pour notre usage | ✅ | 📏 **6,3 kB gzip**, soit environ 11 fois moins | **oui** |
| Svelte / SvelteKit | ✅ | ⚠️ nouveau langage de gabarits pour l'équipe | — | non |
| Next.js | ⚠️ orienté rendu serveur, hors sujet pour une application servie par Caddy | ❌ | — | non |

**Critère décisif : le poids du client, mesuré** ([`bundle-preact-vs-react.md`](../reports/bundle-preact-vs-react.md)). Le client complet pèse 43,3 kB gzip : avec React, le seul runtime dépasserait ce total. **Limite** : une seule application jouet, ni temps d'exécution ni Time to Interactive mesurés ; l'écart relatif diminue quand le code grossit. Preact avec Vite était déjà **acté par l'équipe en phase 0** (ADR-0002) : la mesure confirme un choix déjà fait plus qu'elle ne le décide.

### 2.2 Serveur : Express, NestJS, Fastify, autre langage ([ADR-0003](../adr/0003-serveur-fastify.md), accepté)

| Option | C1 | C2 | Retenue |
| --- | --- | --- | --- |
| Express | ⚠️ ni validation de schéma ni typage des routes | ⚠️ logs à ajouter | non |
| NestJS | ✅ | ❌ beaucoup de concepts pour une API de cette taille | non |
| **Fastify** | ✅ validation et sérialisation par JSON Schema, `inject()` pour tester sans port, accès au serveur HTTP pour Socket.IO | ✅ | **oui** |
| Go ou Python | ❌ obligerait à dupliquer les contrats avec le client TypeScript | — | non |

**Critère décisif : un seul langage et des contrats partagés**, avec validation et format d'erreur unique sans code supplémentaire. Fastify avec TypeScript était lui aussi **acté en phase 0** (ADR-0003) ; l'ADR ne contient **aucun benchmark** de débit entre Express et Fastify, donc « Fastify est plus rapide » n'est pas une affirmation du rapport.

### 2.3 Temps réel : WebSocket natif, SSE, Socket.IO ([ADR-0004](../adr/0004-socketio-temps-reel.md), proposé)

| Option | C1 | C2 | Retenue |
| --- | --- | --- | --- |
| WebSocket natif | ⚠️ tout à écrire : conventions d'événements, accusés, reconnexion, multi-instance | ❌ | non |
| SSE + HTTP | ❌ échanges client vers serveur par requêtes séparées, mal adapté à la signalisation d'appel | ⚠️ | non |
| **Socket.IO** | ✅ événements, accusés, reconnexion, adaptateur Redis | ⚠️ une dépendance et un protocole applicatif de plus | **oui** |

**Critère décisif : reconnexion, accusés et diffusion entre instances sont fournis**, ce qui sert FR-17 et NFR-02. **Contrepartie assumée** : le protocole Socket.IO se place au-dessus des transports, pas de WebSocket « pur ». 📏 La messagerie tient 100 clients à un message par seconde (5 800 sur 5 800 acquittés, p99 162 ms), mais **aucune mesure ne compare Socket.IO à un WebSocket natif** : le choix est un jugement sur le coût de développement, pas sur la performance.

### 2.4 Contrats : types seuls, Zod, JSON Schema, TypeBox ([ADR-0005](../adr/0005-contrats-typebox.md), proposé)

| Option | C1 | C2 |
| --- | --- | --- |
| Types TypeScript seuls | ❌ aucune validation à l'exécution (NFR-04) | ✅ |
| Zod | ✅ | ⚠️ conversion vers JSON Schema pour Fastify, écarts possibles entre Zod et Ajv |
| JSON Schema à la main + types générés | ✅ | ❌ verbeux, étape de génération |
| **TypeBox** | ✅ le même objet donne le type, la validation Fastify et la validation dans le navigateur | ✅ **retenue** |

**Critère décisif : zéro conversion** entre le schéma, le type et la validation. C'est ce qui permet qu'un changement de contrat casse la compilation des deux côtés (NFR-05).

### 2.5 Données : base, état partagé, accès ([ADR-0006](../adr/0006-donnees-postgresql-redis-kysely.md), proposé)

| Décision | Options | Retenue | Critère décisif |
| --- | --- | --- | --- |
| Base durable | PostgreSQL 16 · MongoDB · SQLite | **PostgreSQL** | modèle relationnel, unicités composées, transactions ; SQLite n'a qu'un écrivain et ne se partage pas entre instances |
| État partagé | Redis 7 · PostgreSQL (`LISTEN/NOTIFY`) | **Redis** | adaptateur officiel de Socket.IO, compteurs atomiques ; PostgreSQL économiserait une dépendance mais chargerait la base principale |
| Accès | Kysely · Drizzle · Prisma · SQL brut | **Kysely + `pg`** | SQL lisible et maîtrisé (par exemple `UPDATE … RETURNING` dans une transaction), sans génération de code ; Prisma s'éloigne du SQL |

**Limite.** Aucune de ces trois comparaisons n'est mesurée : ce sont des jugements d'architecture. Seule la **taille du pool de connexions** a été testée (§ 3).

### 2.6 Sessions : session serveur, JWT long, JWT court avec rafraîchissement ([ADR-0007](../adr/0007-sessions-jwt-refresh-rotatif.md), proposé)

| Option | C1 | C3 sécurité | C2 |
| --- | --- | --- | --- |
| Session serveur + cookie | ✅ révocation immédiate | ⚠️ cookie envoyé partout, protection CSRF à ajouter | ⚠️ une consultation de la base ou de Redis par requête et par connexion Socket.IO |
| JWT long en `localStorage` | ✅ | ❌ lisible par tout script injecté (XSS), impossible à révoquer avant expiration | ✅ |
| **JWT de 15 min en mémoire + rafraîchissement opaque rotatif en cookie `httpOnly`** | ✅ | ✅ invisible pour un script, rotation avec détection de réutilisation | ✅ le jeton se vérifie sans base : adapté aux instances multiples |

**Critère décisif : la sécurité face au XSS**, sans perdre la vérification sans état. **Coût accepté** : le jeton d'accès reste valable jusqu'à 15 minutes après la déconnexion (menace T24 du chapitre 10, **non testée**). Le critère C4 est rempli côté rotation : les tests couvrent la rotation et le rejeu d'un jeton.

### 2.7 Ordre et doublons des messages ([ADR-0008](../adr/0008-ordre-idempotence-messages.md), proposé)

| Option d'ordre | Défaut | Retenue |
| --- | --- | --- |
| Horodatage du client | faux dès que les horloges divergent, manipulable | non |
| Horodatage du serveur (`created_at`) | deux messages au même instant ; dérive entre instances | non |
| Identifiant ordonné global (séquence, ULID) | ordre total mais **ne détecte pas un message manquant** dans une conversation | non |
| **Compteur `seq` par conversation**, dans la transaction d'insertion | — | **oui** |

**Critère décisif : détecter les trous**, pour rattraper après une coupure par « tout ce qui suit `seq = n` » (FR-17). Les doublons sont évités par un `client_msg_id` unique par conversation ; sans cela, un renvoi après délai dépassé crée un doublon. 📏 Vérifié par les scénarios de coupure de bout en bout (12 sur 12 en trois passages, [`e2e-messagerie.md`](../reports/e2e-messagerie.md)).

### 2.8 Appels : P2P seul, P2P avec TURN, serveur média ([ADR-0009](../adr/0009-webrtc-p2p-coturn.md), proposé)

| Option | C1 couverture réseau | C2 / C5 coût | Retenue |
| --- | --- | --- | --- |
| WebRTC P2P sans TURN | ❌ échoue derrière un NAT symétrique ou un pare-feu restrictif | ✅ | non |
| **WebRTC P2P, STUN et coturn en secours** | ✅ | ⚠️ une VM TURN et sa bande passante | **oui** |
| SFU ou relais média systématique | ✅ | ❌ coûts et complexité non justifiés pour le 1-1 | non |

**Critère décisif : un compromis qualité, couverture réseau et coût** pour des appels 1-1. 📏 Le relais TURN seul est mesuré (0 perte à 2,4 Mbit/s par client ; 19 % de perte à 9,6 Mbit/s). Un appel de production relayé est **démontré le 2026-12-10**, sur un seul couple de réseaux (paire `relay` des deux côtés, PR #329, [`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md)).

**Conférences de groupe (FR-12) : mesh ou SFU, non tranché.** `docs/architecture.md` § 7 compare les deux (mesh : aucune infrastructure média mais n × (n − 1) flux, qui explosent au-delà de 3 ou 4 participants ; SFU : passe à l'échelle mais nouveau composant critique) et propose un mesh limité à 3-4 participants avec une limite à mesurer. **L'ADR correspondant n'a jamais été écrit et FR-12 est suspendue** : aucune limite n'a été mesurée. Cette comparaison reste théorique.

### 2.9 Architecture : monolithe non structuré, modulaire, micro-services ([ADR-0023](../adr/0023-monolithe-modulaire-et-architecture-hexagonale.md), proposé)

| Option | C1 | C2 | C4 |
| --- | --- | --- | --- |
| Monolithe non structuré | ✅ | ✅ le plus rapide à écrire | ❌ dépendances mêlées, tests et relecture difficiles |
| **Monolithe modulaire** | ✅ | ✅ un seul artefact à déployer et à restaurer | ✅ modules testables |
| Micro-services | ⚠️ | ❌ une image, un pipeline, des sondes et des flux à justifier par service | ❌ le temps manquerait pour les mesures |

**Critère décisif : le coût d'exploitation, « qui est ce qui est noté »**, et la transaction unique qui attribue `seq`, vérifie l'appartenance et écrit (ADR-0008) : l'éclater remplacerait une transaction par des échanges réseau. La séparation utile existe déjà là où elle apporte quelque chose : coturn sur sa propre VM. Cette décision répond à la consigne **C7** de l'encadrant.

### 2.10 Hébergement et orchestration ([ADR-0012](../adr/0012-deploiement-et-hebergement.md), proposé)

| Option d'hébergement | Verdict | Raison |
| --- | --- | --- |
| **Google Cloud, Compute Engine** | **retenu** | IP statique réservable, pare-feu simple, amd64, compte et VM en quelques minutes |
| Oracle Cloud, offre gratuite (ARM) | écarté | **inscription bloquée**, capacité parfois indisponible, images ARM64 à construire : le délai menaçait le premier jalon |
| VPS loué | plan B | non préparé |
| Machine d'un membre | écarté | IP instable, UDP rarement joignable, disponibilité liée à un poste (risque R10) |

| Option d'orchestration | Verdict | Raison |
| --- | --- | --- |
| **Docker Compose sur un hôte unique** | **retenu** | reproductible, versionné, suffisant pour le Core, rapide à mettre en place |
| k3s | suspendu | réplicas et déploiements progressifs, mais coût de mise en place et d'exploitation incompatible avec 18 jours |

**Critère décisif : le délai.** Oracle était la réponse initiale de l'encadrant ; l'équipe a changé et l'a informé. **Ce que ce choix coûte** : une seule VM, donc aucun test de bascule et aucune redondance (chapitre 2, NFR-03). La comparaison Compose et k3s n'a pas été **mesurée** : k3s n'a jamais été installé.

### 2.11 Base de données déployée ([ADR-0017](../adr/0017-base-de-donnees-cloud-sql.md), proposé)

| Option | Respecte C1 (consigne) | C3 | C2 | C5 |
| --- | --- | --- | --- | --- |
| PostgreSQL dans le Compose de la VM | ❌ | ⚠️ la VM reste un point unique pour les données | ✅ | ✅ |
| Supabase (offre gratuite) | ⚠️ hors GCP | ❌ joignable depuis Internet, un fournisseur et un secret de plus | ⚠️ | ✅ |
| **Cloud SQL pour PostgreSQL** | ✅ | ✅ **IP privée** dans le VPC, sauvegardes automatiques | ✅ géré | ⚠️ payant |
| Seconde VM avec PostgreSQL | ✅ | ⚠️ à durcir soi-même | ❌ sauvegardes, mises à jour | ⚠️ coût voisin |

**Critère décisif : la consigne de l'encadrant (C1 et C5) et l'absence d'exposition à Internet.** 📏 Vérifié par la bascule du 2 décembre : instance sans IP publique, 3 utilisateurs, 4 conversations et 6 messages retrouvés à l'identique ([`bascule-cloudsql-2026-12-02.md`](../reports/bascule-cloudsql-2026-12-02.md)). **Contrôle qui a changé la configuration** : une connexion sans certificat client était acceptée ; elle est refusée depuis `connector_enforcement = REQUIRED` (#189).

### 2.12 Infrastructure, point d'entrée, secrets

| Décision (ADR) | Options | Retenue | Critère décisif |
| --- | --- | --- | --- |
| **Infrastructure décrite en code** ([ADR-0018](../adr/0018-terraform-et-load-balancer-gcp.md)) | à la main · **Terraform** · Pulumi | Terraform | relue en PR, `plan` avant chaque changement, `import` de l'existant. Pulumi : **non évalué** |
| **Load balancer** (même ADR) | réseau passthrough · application (HTTP seul) · réseau proxy (TCP seul) · aucun | passthrough | seul à porter **TCP et UDP** sur une même IP statique. TURN garde pourtant sa **propre IP** : un load balancer ne peut pas porter l'adresse source de ses relais |
| **Point d'entrée** ([ADR-0016](../adr/0016-point-d-entree-caddy-et-ports-turn.md)) | **Caddy** · Traefik · Nginx + certbot | Caddy | HTTPS automatique, configuration courte, WebSocket sans réglage |
| **Noms d'hôte** (même ADR) | **un seul nom, routage par chemin** · un sous-domaine par service | un nom | une seule demande DNS à l'encadrant, un certificat, même origine (pas de CORS, cookie `SameSite=Strict`) |
| **Secrets** ([ADR-0021](../adr/0021-secrets-identites-iam.md)) | `.env` à la main · Secret Manager · **identités IAM** | IAM | supprime les identifiants que IAM sait remplacer, sans service de plus ; **les clés symétriques restantes sont assumées** |

**Limite.** Les tarifs du load balancer ont été relevés dans l'ADR-0018 mais **marqués « à confirmer dans le calculateur »** : la comparaison de coût n'est pas fiable.

### 2.13 CI/CD et livraison

| Décision (ADR) | Options | Retenue | Critère décisif |
| --- | --- | --- | --- |
| **Registre d'images** ([ADR-0022](../adr/0022-registre-ghcr-et-deploiement-manuel-j1.md)) | **GHCR** · Docker Hub · Artifact Registry · construire sur la VM | GHCR | le `GITHUB_TOKEN` suffit, aucun secret de plus ; construire sur la VM n'atteste pas que l'image déployée est celle qui a été scannée |
| **Déploiement** ([ADR-0025](../adr/0025-deploiement-lance-par-la-ci.md), accepté) | script à la main · **workflow avec approbation, OIDC et SSH par IAP** · la VM tire les images · clé JSON dans un secret GitHub | workflow | tracé, approuvé, **sans secret de longue durée** ; la clé JSON est écartée par l'ADR-0021 |
| **Versionnement** ([ADR-0014](../adr/0014-release-please.md)) | à la main · semantic-release · Changesets · **release-please** | release-please | une Release PR laisse le choix du moment de la release (par exemple avant une démonstration), sans fichier de plus à écrire dans chaque PR |

📏 **Le déploiement par la CI a été essayé** : déploiement, refus sur dérive de la configuration, retour arrière ([chapitre 10](10-evaluation-securite.md)). Ce qui n'a pas été essayé : les refus OIDC (autre branche, autre dépôt).

### 2.14 Sécurité du pipeline et exploitation : deux comparaisons mesurées

**Seuils du scan d'images** ([ADR-0015](../adr/0015-seuils-de-blocage-du-pipeline-de-securite.md), proposé). Cinq options, **mesurées** sur les trois images le 2026-12-03 :

| Option | Verdict | Mesure 📏 |
| --- | --- | --- |
| `CRITICAL` seul | laisse passer des `HIGH` corrigeables | les trois classes de failles de #177 étaient `HIGH` |
| `CRITICAL` et `HIGH`, **y compris sans correctif** | **inutilisable** | `api` : 25 failles sans correctif ; `postgres-backup` : **103** ; le scan serait rouge en permanence sans levier d'action |
| **`CRITICAL` et `HIGH` avec correctif (`--ignore-unfixed`)** | **retenue** | `api` 0, `postgres-backup` 0, `web` 1 (l'exception Caddy, #181) |
| Rapport sans blocage | une image vulnérable serait publiée sans décision | — |
| Ajouter `MEDIUM` | non mesuré ; pas le temps de les trier | — |

**Critère décisif : un seuil atteignable.** **Contrepartie** : les failles sans correctif deviennent invisibles (par exemple CVE-2026-116587 dans le binaire de Caddy).

**Alertes** ([ADR-0026](../adr/0026-slo-et-alertes-mwmbr.md), proposé). Quatre options : seuils statiques · un seul seuil de taux de consommation · **taux de consommation multi-fenêtres (MWMBR)** · tableaux de bord sans alerte. MWMBR est retenu car il exige la fenêtre longue (la tendance) **et** la fenêtre courte (le problème est en cours). 📏 Les neuf scénarios de `promtool test rules` et les cinq mutations volontaires (toutes détectées) le montrent : une minute de panne ne déclenche rien, une panne franche déclenche `Fast`, l'alerte s'éteint à la fin de l'incident. **Limite** : ces alertes ne notifient personne.

## 3. Quand une mesure a changé la décision, et quand elle ne l'a pas fait

| Décision | Avant | Après | Ce qui l'a provoqué |
| --- | --- | --- | --- |
| Hébergement | offre gratuite d'Oracle (réponse de l'encadrant) | Google Cloud | inscription bloquée ([ADR-0012](../adr/0012-deploiement-et-hebergement.md)) |
| Base de données | PostgreSQL dans le Compose, puis piste Supabase | Cloud SQL | consigne C1 de l'encadrant |
| Place de coturn | prévu sur la VM web | VM dédiée | consigne C2 (« coturn consomme beaucoup et peut geler Caddy ») |
| HSTS | 1 jour au démarrage | 6 mois | HTTPS jugé stable ([ADR-0016](../adr/0016-point-d-entree-caddy-et-ports-turn.md), #205) |
| Image Semgrep | `latest` | version épinglée par condensat | revue de l'ADR-0015 (#246) |
| Connexions Cloud SQL | certificat client seul | + `connector_enforcement` | essai d'une connexion sans certificat, acceptée (#189) |
| **Pool PostgreSQL** | gardé à 10 | **gardé à 10** | hypothèse du goulot testée : 18 connexions n'apportent aucun gain ([`charge-k6-pool-2026-12-04.md`](../reports/charge-k6-pool-2026-12-04.md)). Une comparaison où **l'alternative a perdu** |
| Désactiver `docker-proxy` sur la VM TURN | activé | désactivé | mesure avant et après ([chapitre 11](11-evaluation-optimisation-performances.md)) |

## 4. Ce que ce chapitre ne fait pas

1. **Presque rien n'est mesuré.** Les seules comparaisons chiffrées sont : Preact contre React (poids), les seuils Trivy (nombre de failles), le pool PostgreSQL à 10 contre 18, `docker-proxy`, et le rejeu des alertes par `promtool`. **Aucun benchmark** ne compare Express et Fastify, Socket.IO et WebSocket natif, Kysely et Prisma, PostgreSQL et MongoDB, Compose et k3s. Ces choix reposent sur le jugement écrit dans les ADR.
2. **Les ADR sont presque tous « proposés ».** Sur 23 ADR, 6 sont acceptés (0001, 0002, 0003, 0006, 0024, 0025) et 17 sont proposés. Une comparaison qui n'a pas été relue et acceptée n'engage pas l'équipe.
3. **Alternatives non évaluées.** Pulumi (marqué « non évalué » dans l'ADR-0018), k3s (jamais installé), SFU (jamais déployé), MEDIUM dans Trivy. Dire « option écartée » ne veut pas dire « option testée et perdante ».
4. **Les comparaisons sont celles des auteurs des ADR**, et un ADR est relu par un autre domaine, pas contredit par un essai. Aucune décision n'a été prise par vote ni par une grille commune de notation.
5. **Les critères ont été énoncés après coup** : l'ADR de chaque décision a ses propres critères ; la grille C1 à C6 de ce chapitre est une relecture, pas la grille utilisée à l'époque.
6. **Les coûts financiers ne sont pas comparés de façon fiable** : les tarifs du load balancer sont « à confirmer » et le coût réel du projet sur le crédit d'essai n'est pas rapporté ici.
7. **Deux décisions ouvertes** : conférences de groupe (mesh ou SFU, ADR jamais écrit) et passage à plusieurs instances d'API (ADR-0011 ouvert).
