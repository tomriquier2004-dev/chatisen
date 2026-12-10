# 10. Évaluation de sécurité

> Statut : version rendue le 2026-12-10 (rédaction : Tom, avec Théo). Le modèle de menaces a été relu séparément par les quatre domaines (« Relecture de l'équipe ») ; **les tests d'autorisation systématiques et le scan dynamique ne sont pas faits** (issue #27, ouverte).

## Ce que ce chapitre doit établir

- Modèle de menaces (STRIDE) et exigences de sécurité numérotées (`SEC-xx`)
- Protections implémentées, **démontrées fonctionnelles**
- Faiblesses identifiées **et testées**, résultats documentés
- **Limites énoncées**

## Modèle de menaces (STRIDE)

> **Brouillon du 2026-12-03 (issue #237), à valider par une relecture des quatre membres** : il a été établi à partir de `docs/architecture.md` § 9, des tests du dépôt et des rapports de `docs/reports/`, **pas** par l'équipe réunie. Les exigences `SEC-xx` ci-dessous sont des **propositions** ; elles ne sont adoptées qu'après relecture des quatre membres. La relecture se fait sans atelier réuni, chacun de son côté, et est consignée sous « Relecture de l'équipe » : les quatre lignes sont remplies au 2026-12-10, mais **aucune décision d'adoption collective des `SEC-xx` n'est consignée**, elles restent donc des propositions.

### Synthèse

**Ce qui a été fait.** 28 menaces STRIDE (T1 à T28), établies par composant puis complétées par une lecture **par flux** (12 flux), et 13 exigences `SEC-01` à `SEC-13` **proposées**. Chaque menace dit sa protection, sa **preuve** (un test, une mesure, ou la lacune écrite) et son risque résiduel. Rien n'est adopté avant la relecture des quatre membres (jeudi 10 décembre, midi).

| État de la preuve | Menaces | Lesquelles |
| --- | --- | --- |
| ✅ démontrée (test ou mesure) | 12 | T1 (essai de mots de passe), T3 (connexion Microsoft), T4 (identifiants TURN), T7 (transit : TLS et en-têtes constatés en production), T8 (chaîne d'approvisionnement), T9 (sauvegarde restaurée), T11 (accès à la conversation d'autrui), T12 (supervision non exposée), T13 (secrets), T15 (saturation, 413 en production), T16 (abus du relais), T19 (rôles de groupe) |
| ⚠️ en place mais pas démontrée | 12 | T5 et T20 (déploiement par OIDC : essayé, refus et limites de droits non testés), T10 (aucun audit infalsifiable), T17 (point de défaillance unique), T18 (exception Trivy sur Caddy), T22 et T23 (notifications, présence), **T27** (corrigée par #291 et vérifiée par des tests, **jamais essayée en production**), et **T24, T26 et T28, lues dans le code mais jamais testées**, et **T25** (exposition des adresses IP constatée par mesure le 10/12, risque ouvert car inhérent au pair-à-pair) |
| ❌ lacune connue | 4 | T2 (l'inscription révèle l'existence d'un compte), T6 (aucun scan dynamique), T14 (pas de chiffrement de bout en bout, choix assumé), T21 (profil de sécurité des conteneurs non évalué) |

**Ce que la démarche a changé pendant le projet** (la preuve que le modèle n'est pas décoratif) : le brouillon a montré que les en-têtes de sécurité et Prometheus privé étaient fusionnés mais **pas déployés** : ils l'ont été et sont constatés en production (T7, T12, T15) ; le chemin de déploiement par OIDC, jamais exercé, a été essayé (déploiement, refus sur dérive, retour arrière) ; la relecture d'Infra a rattrapé le cas de l'énumération par l'inscription (T2) ; la menace T27 (appels coincés après un redémarrage de l'API) a été corrigée par la PR #291, fusionnée et déployée, avec ses tests d'intégration ; elle n'a été **essayée qu'en test, pas en production**.

**Ce qui reste ouvert.** Trois menaces lues dans le code mais jamais testées (T24, T26, T28) et une corrigée mais pas essayée en production (T27) ; le scan dynamique (OWASP ZAP) n'a jamais été lancé et vise la production ; les tests d'autorisation verticale ne sont pas systématiques ; aucune alerte n'est notifiée à quelqu'un (SEC-11) ; la sauvegarde reste sur la même machine (T9) ; l'exception Trivy sur Caddy, revue le 10/12, est prolongée jusqu'au 17/12 (#181, #325).

**Décisions proposées** (points A à G, ci-dessous). Les avis de Flex et d'Infra concordent : A, C, D et G acceptés comme limites écrites, E corrigé (#291, fusionnée et déployée, essayé en test seulement), F « non fait », B accepté comme limite si la présence n'est pas restreinte avant la présentation. Les avis de Messagerie et d'Appels (10/12) sont dans le tableau « Relecture de l'équipe ».

**Limites de cette analyse.** Risques qualitatifs (ni probabilité ni impact chiffrés) ; relecture individuelle, sans discussion croisée ; une partie des preuves vient de la lecture du code et non d'un essai. Rien ici ne remplace un test offensif.

### Actifs et frontières de confiance

| Actif | Pourquoi il compte |
| --- | --- |
| Identités et sessions | mots de passe (Argon2id), identités Microsoft, jeton d'accès (15 min, en mémoire), jeton de rafraîchissement (cookie `httpOnly`, rotation) |
| Conversations | messages et appartenance aux conversations ; le serveur peut les lire (pas de chiffrement de bout en bout, choix assumé) |
| Appels | signalisation, identifiants TURN éphémères, média WebRTC chiffré DTLS-SRTP |
| Secrets d'exécution | `JWT_SECRET`, `TURN_SHARED_SECRET`, `MICROSOFT_CLIENT_SECRET`, mot de passe Cloud SQL, dans un `.env` hors dépôt |
| Sauvegardes | `pg_dump` chiffrés par age ; clé privée hors des serveurs |
| Chaîne de livraison | dépôt public, images GHCR publiques, accès de déploiement à GCP |
| Disponibilité | une VM web derrière un load balancer, une VM TURN, une base Cloud SQL |

Frontières de confiance : **F1** Internet vers le load balancer et Caddy (TLS) · **F2** Caddy vers l'API et vers Grafana (réseau Docker) · **F3** API vers Cloud SQL (IP privée) et Redis · **F4** clients vers coturn (VM dédiée) · **F5** API vers Microsoft Entra ID · **F6** GitHub Actions vers GCP (OIDC, IAP) · **F7** opérateurs vers les VM (SSH par IAP) · **F8** Internet vers Grafana (public, authentifié).

### Menaces, protections et preuves

Légende de la colonne « Preuve » : ✅ démontré par un test ou une mesure (renvoi donné) · ⚠️ protection en place **non démontrée** ou démontrée en local seulement · ❌ lacune connue.

| # | Catégorie | Menace | Protection en place | Preuve | Risque résiduel |
| --- | --- | --- | --- | --- | --- |
| T1 | **S**poofing | Deviner ou réutiliser un mot de passe (brute force, pulvérisation) | Argon2id ; limitation de débit par IP et par compte ; règles de composition (12 caractères, 4 classes) | ✅ `rate-limit.test.ts` ; en production, **par IP : 20 × 401 puis 429** (20 par minute) et **par compte : 10 × 401 puis 429** (10 par 15 minutes) (`tests-securite-infra-2026-12-02.md` § 4) ; règles : section suivante | Pas de MFA ni de liste de mots de passe compromis ; comptes antérieurs aux règles inchangés. Sur un compte ciblé, **10 essais par 15 minutes, soit 960 par jour** : une liste des 1 000 mots de passe les plus courants se parcourt en un peu plus d'un jour. La pulvérisation (un mot de passe sur beaucoup de comptes) n'est bornée que par les 20 essais par minute et par IP. Seuils non calibrés |
| T2 | **S** | Savoir si un compte existe (énumération) | **Connexion** : même réponse 401 pour compte inconnu et mauvais mot de passe. **Inscription** : réponse `409 EMAIL_TAKEN` ou `USERNAME_TAKEN` (`routes.ts`), freinée seulement par la limite de 10 inscriptions par heure et par IP | ✅ connexion : temps médians 127 ms et 144 ms sur 10 essais (§ 3 du rapport), sans écart exploitable à cette échelle ; ❌ **inscription : non corrigée** | Les adresses e-mail (non publiques) peuvent être sondées, à raison de 10 par heure et par IP ; les noms d'utilisateur le sont de toute façon par la recherche d'utilisateurs. **À décider à la relecture** : accepter (limite de débit, usage restreint à l'école) ou répondre de façon uniforme avec vérification par e-mail (hors périmètre Core) |
| T3 | **S** | Se faire passer pour un utilisateur via la connexion Microsoft | PKCE, `state` signé, `nonce`, validation complète du jeton ID, identité `tid:oid` (ADR-0020) | ✅ `microsoft.test.ts` (URL PKCE S256, tenant refusé) ; ✅ connexion d'un compte Microsoft en production après la bascule vers Cloud NAT (manuel, 2026-12-03) ; les comptes de l'école attendent l'autorisation de l'administration | Dépendance à Microsoft ; secret client à renouveler |
| T4 | **S** | Utiliser coturn sans y avoir droit | Identifiants éphémères HMAC | ✅ mauvais mot de passe, identifiant expiré et identifiant forgé refusés (`tests-turn-2026-12-02.md`, T4a à T4c) | `TURN_SHARED_SECRET` unique, sans rotation automatique |
| T5 | **S** | Se faire passer pour le workflow de déploiement | Fédération OIDC limitée au dépôt (identifiant numérique), à `main` et à l'environnement `prod` ; approbation manuelle | ✅ déploiements réussis par ce chemin les 3 et 4/12/2026 (ADR-0025) ; ⚠️ les refus (autre branche, autre dépôt) ne sont pas testés | Un administrateur du dépôt peut s'approuver lui-même (`prevent_self_review` à `false`) |
| T6 | **T**ampering | Altérer des données par une entrée forgée (JSON mal formé, champs en trop, injection) | Schémas TypeBox sur tout le REST et les événements Socket.IO ; requêtes paramétrées (Kysely) | ✅ 400 `VALIDATION_FAILED` sans trace interne (§ 3 du rapport) ; tests de validation des événements ; ❌ aucun scan dynamique (ZAP) | Injection SQL non testée de façon dirigée |
| T7 | **T** | Modifier du trafic en transit | TLS 1.2 et 1.3, HSTS, WSS, DTLS-SRTP | ✅ testssl.sh (§ 2) ; ✅ HSTS à 6 mois et CSP présents en production (`tests-securite-infra-2026-12-02.md`, constat en production du 2026-12-03) | Relais TURN : voit les métadonnées, pas le contenu |
| T8 | **T** | Corrompre le code ou une image livrée (chaîne d'approvisionnement) | Semgrep, Dependabot avec délai de 7 jours, actions épinglées par SHA, Trivy bloquant, `CODEOWNERS` sur `.github/workflows/` et `infra/` | ✅ trois classes de failles trouvées puis corrigées par Trivy le 2026-12-02 (#177, #178) ; incident Trivy de mars 2026 : version du scanner épinglée (#210) | Image Semgrep épinglée par condensat depuis #246, mais les règles `p/default` sont téléchargées à chaque exécution et ne sont donc pas figées ; les jobs d'images Trivy ne sont pas des contrôles obligatoires du ruleset (ADR-0015) |
| T9 | **T** | Altérer ou perdre une sauvegarde | Chiffrement age, somme SHA-256 vérifiée à la restauration | ✅ restauration réelle par une personne en 3 min 49 s (`exercice-restauration-2026-12-03.md`) | Copie hors hôte depuis le 2026-12-10, restauration depuis elle non testée ; clé privée sur un seul poste |
| T10 | **R**epudiation | Nier avoir envoyé un message ou lancé un déploiement | Identité de l'expéditeur prise du jeton côté serveur ; journaux JSON (`requestId`, `userId`, `socketId`) ; exécutions Actions avec approbation | ✅ `clientMsgId` d'un autre membre refusé (`realtime.test.ts`) ; ⚠️ pas de journal d'audit infalsifiable, conservation des journaux non vérifiée | Journaux sur la même infrastructure que ce qu'ils surveillent ; **aucun historique consultable des actions de groupe** (ajout, retrait, changement de rôle) : événements diffusés et journaux JSON seulement, pas de table d'audit (3 migrations, aucune d'audit) |
| T11 | **I**nformation disclosure | Lire la conversation d'un autre (IDOR) | Appartenance vérifiée côté serveur à chaque route et chaque événement ; rooms choisies par le serveur | ✅ `conversations.test.ts` (détail refusé à un non-membre, un membre simple ne modifie rien), `realtime.test.ts` (envoi, historique et accusé de lecture refusés), `live-rooms.test.ts` (membre retiré) | Un membre retiré peut recevoir jusqu'à 15 min si Redis perd un `socketsLeave` |
| T12 | **I** | Lire les métriques ou la supervision depuis Internet | `/metrics` non publié ; Prometheus sans route publique ; Grafana derrière sa propre authentification, inscription et accès anonyme désactivés | ✅ `/metrics` ne renvoie aucune métrique (§ 3) ; ✅ `/prometheus/` répond 404 en production (`tests-securite-infra-2026-12-02.md`, constat en production du 2026-12-03) | Grafana est public, sur la même origine que l'application |
| T13 | **I** | Fuite d'un secret | Aucun secret dans le dépôt ; `.env` en 600 ; secret TURN en 640 | ✅ gitleaks sur tout l'historique (§ 5) ; secrets du déploiement posés dans l'environnement `prod` sans valeur dans le dépôt | Trois secrets d'exécution durables sur la VM et dans l'état Terraform |
| T14 | **I** | Lire les messages côté serveur | Accès à Cloud SQL par IP privée, connexions directes refusées, TLS exigé | ✅ configuration documentée (ADR-0017, #189) ; ❌ pas de chiffrement de bout en bout | **Assumé** : le serveur lit l'historique, la recherche en dépend |
| T15 | **D**enial of service | Saturer l'API ou le coût d'Argon2id | Limites de débit REST et temps réel ; corps limité à 64 Ko par Caddy (413) | ✅ `socket-rate-limit.test.ts` ; ✅ 413 constaté en local et en production | Seuils non calibrés ; un test de charge depuis une IP bute sur les limites |
| T16 | **D** | Abus du relais TURN | Quotas, plages privées refusées | ✅ pairs `10.x` et `127.0.0.1` refusés (T5 du rapport TURN) ; UDP 49200 atteint la VM, 49300 non | VM TURN unique |
| T17 | **D** | Indisponibilité d'un composant unique | Sonde TCP du load balancer, alerte `ApiUnavailable`, restauration documentée | ✅ coupure de bascule mesurée à environ 38 s (ADR-0018) ; ✅ **panne réelle le 2026-12-03** : la VM TURN s'est figée (207 processus `docker-proxy`, environ 1,1 Go sur 2 Go), cause probable mais élément déclencheur non identifié, réglage appliqué à la main (issue #247) ; ⚠️ une seule VM web, sonde qui ne teste pas l'API, aucune métrique mémoire sur la VM TURN | **Point de défaillance unique** assumé ; le réglage de la VM TURN n'est pas posé par Terraform |
| T18 | **D** | Faille dans une dépendance du point d'entrée (CVE-2026-78661, `x/net` de Caddy) | Configuration sans `templates` ni `browse` : aucun HTML fourni par un client n'est interprété ; exception datée, revue le 2026-12-10 et prolongée jusqu'au 2026-12-17 (#181, #325) | ✅ mesure Trivy de l'ADR-0015 ; ⚠️ l'argument de non-exploitabilité n'a pas été testé par une requête forgée | Aucune version corrigée de Caddy n'existe au 2026-12-10 (2.11.9 du 2026-11-05 reste la dernière) ; la correction n'est que dans la branche principale |
| T19 | **E**levation of privilege | Un simple membre agit comme propriétaire d'un groupe | Rôles vérifiés côté serveur | ✅ `conversations.test.ts` (un simple membre ne peut ni ajouter ni retirer) | Tests d'autorisation verticale systématiques encore à faire (#27) |
| T20 | **E** | Prendre le contrôle d'une VM via le compte de déploiement | Compte limité à la seule VM web, rôle de projet réduit à une permission, approbation de l'environnement | ✅ chemin exercé les 3 et 4/12/2026 ; ⚠️ les limites des droits du compte ne sont pas testées ; le compte est administrateur de la VM (`osAdminLogin`) : **qui fusionne dans `main` et approuve `prod` contrôle la VM** | Garde-fous humains seulement |
| T21 | **E** | Sortir d'un conteneur ou abuser d'un composant inutile | API exécutée sans privilèges (`USER node`), image sans npm ni corepack, `gosu` retiré de l'image de sauvegarde | ✅ lecture des Dockerfiles ; ❌ aucune politique de profil de sécurité des conteneurs testée | Non évalué plus loin |
| T22 | **I** | Voir le texte d'un message hors de l'application (notification du système, écran verrouillé ou partagé) | Notification du navigateur seulement si l'utilisateur l'a autorisée, 120 caractères au plus, titre = auteur | ⚠️ tests unitaires de `notify.ts` (PR #235) ; notification système non testée en vrai | Le texte du message quitte l'interface ; choix de l'utilisateur |
| T23 | **I** | Suivre la présence, la frappe et la lecture d'un utilisateur sans son accord (indicateurs de la PR #254) | Appartenance vérifiée à chaque signal de frappe ; présence limitée aux utilisateurs qui partagent une conversation ; « Vu » affiché en conversation privée seulement | ✅ tests de la PR #254, CI verte sur `main` ; ✅ fonctionnement constaté à deux en production ; ⚠️ le risque ci-contre reste ouvert | **Tout utilisateur peut ouvrir une conversation privée avec un autre et devenir son « contact »** ; aucune option pour masquer sa présence ; le serveur émet `message:read-by` et expose `lastReadSeq` aussi dans les groupes, alors que l'interface ne l'y montre pas. À décider à la relecture |
| T24 | **S** / **E** | Rejouer un jeton d'accès volé sur l'API REST jusqu'à 15 min après la déconnexion ou la révocation de la session | Jeton court (15 min) gardé en mémoire, rafraîchissement rotatif avec détection de réutilisation ; à la révocation, les **sockets** de la session sont fermées tout de suite | ✅ lecture du code : `plugins/authenticate.ts` ne vérifie que la signature et l'expiration (`verifyAccessToken`), sans lire la session ; ✅ **limite assumée par écrit** dans l'ADR-0007 ; ⚠️ aucun test ne rejoue un jeton après `POST /auth/logout` | Jusqu'à 15 min d'accès REST avec un jeton volé. **À décider à la relecture** (point C) : accepter, ou lire la session à chaque requête |
| T25 | **I** | L'autre participant d'un appel voit les adresses IP de l'appelant (candidats `host` et `srflx` de l'ICE) | L'appel doit être accepté par l'autre participant ; média chiffré DTLS-SRTP | ✅ lecture du code : `callClient.ts` ne passe que `iceServers`, aucun `iceTransportPolicy: "relay"` ; ✅ mesuré le 2026-12-10 : chaque navigateur reçoit les candidats `host` (adresses privées) et `srflx` (adresse publique) de l'autre participant (observé côté appelant) ([`appel-relay-turn-2026-12-10.md`](../reports/appel-relay-turn-2026-12-10.md)) | Inhérent au pair-à-pair (ADR-0009). Combiné à T23, un inconnu devenu « contact » dont l'appel est accepté obtient l'adresse publique. **À décider** (point D) : accepter, ou proposer un mode « relais seulement » |
| T26 | **T** | Un participant envoie des mesures de qualité inventées, ce qui fausse le jeu de données du PoC (#25) | Participant **actif** de l'appel seulement ; `user_id` jamais accepté dans le corps (pris du jeton) ; horodatage borné (−10 min, +30 s) ; valeurs bornées par le schéma (RTT, gigue, perte ≤ 100 %, 60 échantillons par lot) ; limite de 30 requêtes par minute | ✅ lecture du code (`modules/calls/routes.ts`, `CallQualitySampleInput`) ; ⚠️ aucun test de valeurs forgées dans les bornes | Un participant peut fausser **ses propres** mesures sur **ses propres** appels. À écrire comme **limite du PoC**, pas comme défaut à corriger |
| T27 | **D** | Après un redémarrage de l'API (déploiement ou panne), un appel en sonnerie ou en cours reste actif en base et bloque les appels suivants (`CALL_BUSY`) | Appel terminé à la déconnexion après un délai de grâce ; sonnerie limitée dans le temps | ✅ lecture du code : minuteries de sonnerie et de grâce **en mémoire** (`realtime/calls.ts`), refus `CALL_BUSY` tant qu'une ligne `calls` a `ended_at` nul, aucun nettoyage au démarrage trouvé (état avant le correctif) ; ✅ **corrigée** par la PR #291 (fusionnée le 4 décembre, déployée) : au démarrage, `recoverAfterRestart()` relance la minuterie de sonnerie avec le temps restant et fait repasser les participants des appels actifs par le délai de grâce ; **3 tests d'intégration** (PostgreSQL et Redis réels) dont 2 échouent sans le correctif ; ⚠️ **essayée en test seulement, pas en production** (aucun redémarrage d'`api` pendant un appel réel) | **Chaque déploiement redémarre l'API**, donc une répétition d'appel pendant un déploiement reste un cas à éviter en soutenance. Défaut fonctionnel plus que décision, corrigé (point E). Risque résiduel : si les participants ne se reconnectent pas, l'appel se termine à la fin du délai de grâce (motif « disconnected ») |
| T28 | **I** | Lire ou altérer Redis depuis un autre conteneur du réseau Docker (aucun mot de passe) | Aucun port publié ; image épinglée par condensat ; `no-new-privileges` ; rien de durable (ni snapshot ni journal, ADR-0006) | ✅ lecture de `compose.prod.yml` : `redis-server` sans `requirepass`, `REDIS_URL` sans mot de passe ; ⚠️ non essayé depuis un autre conteneur | Un conteneur compromis du réseau pourrait remettre à zéro les compteurs de limite de débit ou écouter le relais Socket.IO. Interne au Compose : **un seul réseau Docker** relie tous les services, et sa séparation (#153) est reportée. **À décider** : accepter (avis de l'infra du 04/12 : à écrire comme limite), ou ajouter un mot de passe |

### Exigences de sécurité proposées (`SEC-xx`)

| SEC | Exigence proposée | Menaces | État de la preuve |
| --- | --- | --- | --- |
| SEC-01 | L'authentification résiste à l'essai de mots de passe : Argon2id, règles de composition, limitation par IP et par compte | T1, T2 | ✅ connexion : tests et mesure en production ; ⚠️ l'inscription révèle l'existence d'une adresse ou d'un nom (T2), décision à prendre à la relecture |
| SEC-02 | Les sessions sont de courte durée et révocables : jeton d'accès 15 min, rafraîchissement rotatif avec détection de réutilisation | T1, T3, T24 | ✅ `auth.test.ts` (rotation, réutilisation détectée, toute la famille révoquée) ; ⚠️ pas de test de bout en bout du vol de jeton ; ⚠️ un jeton d'accès reste valable jusqu'à son expiration après la révocation (T24, limite assumée, ADR-0007) |
| SEC-03 | Toute ressource est autorisée **côté serveur**, à chaque route et chaque événement, selon l'appartenance et le rôle, **y compris la signalisation d'appel** (relais seulement vers l'autre participant d'un appel accepté) | T11, T19 | ✅ pour l'horizontal ; ⚠️ vertical incomplet (#27) ; ✅ signalisation d'appel : `calls.test.ts` (un membre qui ne participe pas à l'appel est refusé) |
| SEC-04 | Toute entrée est validée par un schéma avant usage | T6 | ✅ validation ; ❌ pas de scan dynamique |
| SEC-05 | Le transport est chiffré et les en-têtes de sécurité du navigateur sont posés (TLS, HSTS, CSP, `X-Frame-Options`) | T7 | ✅ TLS et en-têtes constatés en production |
| SEC-06 | Aucun secret dans le dépôt ni dans les journaux ; permissions de fichiers restreintes | T13 | ✅ gitleaks |
| SEC-07 | Chaque dépendance et image est scannée avant publication, selon des seuils et une politique d'exceptions écrits | T8, T18 | ✅ ADR-0015 (proposé) ; limites dans l'ADR |
| SEC-08 | L'accès de déploiement est de moindre privilège, approuvé et traçable | T5, T20 | ⚠️ déploiement, retour arrière et refus sur drift essayés (ADR-0025) ; refus OIDC et limites des droits non testés |
| SEC-09 | Les identifiants TURN sont éphémères et le relais refuse les pairs privés | T4, T16 | ✅ `tests-turn-2026-12-02.md` |
| SEC-10 | Les interfaces d'administration exposées sont minimales et authentifiées | T12 | ✅ Prometheus privé en production ; ⚠️ Grafana reste public |
| SEC-11 | Un incident se reconstitue depuis les journaux | T10 | ⚠️ journaux oui, audit infalsifiable non |
| SEC-12 | Les sauvegardes sont chiffrées et leur restauration est prouvée | T9 | ✅ restauration réelle (depuis la VM) ; ✅ copie chiffrée hors hôte depuis le 2026-12-10 (#42) ; ❌ restauration depuis cette copie non testée |
| SEC-13 | Le service dégrade proprement sous charge et en cas de panne d'un composant | T15, T17, T27 | ⚠️ limites oui, point de défaillance unique assumé ; ✅ un redémarrage de l'API ne laisse plus un appel coincé (T27, PR #291), mais ⚠️ essayé en test seulement, pas en production |

### Points à décider à la relecture

Chaque relecteur donne son avis dans le tableau « Relecture de l'équipe » ; la recommandation est une proposition, pas une décision.

| # | Question | Options | Recommandation |
| --- | --- | --- | --- |
| **A** | T2 : l'inscription révèle si une adresse ou un nom existe | 1. Accepter (10 essais par heure et par IP, usage restreint à l'école, noms déjà visibles par la recherche d'utilisateurs) · 2. Réponse uniforme avec vérification par e-mail | 1, écrit comme risque accepté avec sa justification : l'option 2 demande un envoi d'e-mails, hors périmètre Core |
| **B** | T23 : tout utilisateur peut devenir « contact » et voir présence, frappe et « Vu » | 1. Accepter · 2. Option « masquer ma présence » · 3. Ne pas émettre `message:read-by` dans les groupes (l'interface ne l'y affiche pas) | 3 est le moins coûteux et supprime une fuite sans usage ; 1 pour le reste, écrit comme limite |
| **C** | T24 : jeton d'accès valable jusqu'à 15 min après la déconnexion | 1. Accepter (ADR-0007 : jeton court sans état) · 2. Lire la session à chaque requête | Faire d'abord le test ; si confirmé, 1 avec la limite écrite et le renvoi à l'ADR-0007 |
| **D** | T25 : adresse IP visible par l'autre participant d'un appel | 1. Accepter · 2. Mode « relais seulement » | 1, écrit comme limite liée au pair-à-pair (ADR-0009) |
| **E** | T27 : appels restés actifs après un redémarrage de l'API | **Corrigé** (PR #291, fusionnée le 4 décembre et déployée) | Au démarrage, l'API relance la minuterie de sonnerie et applique le délai de grâce aux participants des appels actifs (plutôt que de tout terminer : une mutation « tout terminer au démarrage » est détectée par le 3ᵉ test). **Essayé en test seulement, pas en production** ; défaut fonctionnel plus que décision |
| **F** | Scan dynamique (OWASP ZAP) | Lancer d'ici le 7 décembre, ou l'écrire comme non fait | Un scan actif vise la **production réelle** : seulement avec l'accord de toute l'équipe et hors démonstration ; sinon écrire « non fait » |
| **G** | T28 : Redis sans mot de passe | 1. Accepter (réseau interne au Compose, aucun port publié) · 2. Ajouter un mot de passe | 1, écrit comme limite ; l'option 2 touche l'API, le Compose et le limiteur à quelques jours du gel |

### Ce qui reste à faire (issue #27)

- **Relecture par les quatre membres** pour valider, corriger et compléter ce brouillon (menaces absentes, risques jugés trop faibles ou trop forts, choix des `SEC-xx`, points « à décider à la relecture »).
- **Tests d'autorisation horizontale et verticale** systématiques (un cas par route et par événement).
- **Scan dynamique** (OWASP ZAP) : jamais lancé.
- **Confirmer T24, T26 et T28 par un test**, car elles ne reposent aujourd'hui que sur la lecture du code : rejouer le jeton d'accès sur `GET /conversations` après `POST /auth/logout` (T24 : 200 attendu) ; envoyer des mesures forgées dans les bornes (T26) ; joindre Redis depuis un autre conteneur du réseau (T28).
- **Essayer T27 en production** (lancer un appel, redémarrer le conteneur `api`, relancer un appel) : le correctif n'a été exercé que par des tests d'intégration ; à faire hors démonstration et hors répétition d'appel.
- **Essayer** les refus OIDC du déploiement par la CI (autre branche, autre dépôt) et les limites des droits du compte (T5, T20).

### Relecture de l'équipe

| Domaine | Date | Remarques et décisions |
| --- | --- | --- |
| Flex (sécurité) | 10/12 | **Menaces** : pas de menace manquante côté pipeline ; T24, T26 et T28 sont justes mais **lues dans le code, pas testées** ; T25 est **constatée par mesure** le 10/12 (#329) : l'exposition des adresses IP entre participants est réelle, inhérente au pair-à-pair. **Points à décider** : A accepté comme risque écrit (10 inscriptions par heure et par IP, usage restreint à l'école, l'option 2 demande des e-mails, hors périmètre Core) ; B accepté comme limite, en accord avec Infra : si la présence n'est pas restreinte avant la présentation, on l'écrit telle quelle ; l'option 3 (ne plus émettre `message:read-by` dans les groupes) seulement si elle tient avant jeudi sans rouvrir le gel ; C accepté comme limite écrite (ADR-0007) ; le test qui rejoue un jeton après `POST /auth/logout` **n'a pas été fait** ; D accepté, limite du pair-à-pair (ADR-0009) ; E corrigé : correctif fusionné par la PR #291 et déployé en production le 04/12/2026 ; les scénarios sont couverts par des tests d'intégration, sans essai manuel en production ; F non fait : un scan actif vise la production, il exige l'accord de tous et doit se faire hors démonstration ; G accepté comme limite (réseau Docker unique, #153 reportée). **Exigences** : garder les 13 `SEC-xx` ; `SEC-02`, `SEC-03` et `SEC-13` corrigées (T24, signalisation d'appel, T27) ; `SEC-07` reste proposée tant que l'ADR-0015 n'est pas accepté ; `SEC-11` : aucun destinataire d'alerte, écrit comme limite. **Pipeline** : exception Trivy sur Caddy : revue faite le 10/12 (#181), aucune version corrigée de Caddy, **prolongée jusqu'au 17/12** (#326, suivi #325) ; Trivy n'est pas un contrôle obligatoire du ruleset (ADR-0015). |
| Messagerie | 10/12 | Pas de menace manquante côté messagerie : l'absence d'historique des actions de groupe est rattachée à T10, et l'absence de limite de débit sur conversation:sync et message:read reste un choix écrit. Avis : A accepté ; B : option 3 si le temps le permet (ne plus émettre message:read-by dans les groupes), sinon limite écrite, d'accord avec l'infra sur la présence ; C accepté après test ; D accepté ; E corrigé par #291 (fusionné et déployé en production le 04/12/2026 ; scénarios couverts par des tests d'intégration, sans essai manuel en production) ; F non fait. SEC-01 à SEC-04 et SEC-11 gardées telles quelles. |
| Appels | 10/12 | **T25 — Exposition des adresses IP :** risque accepté comme limite inhérente au fonctionnement pair-à-pair (ADR-0009). La mesure du 10/12 confirme que les candidats ICE `host` et `srflx` exposent les adresses IP entre participants. Aucun mode « relais seulement » n'est demandé. **T26 — Falsification des mesures de qualité :** acceptée comme limite du PoC. Un participant actif peut falsifier ses propres mesures dans les bornes prévues. L'identité de l'émetteur est déterminée côté serveur à partir du jeton. Ces protections ont été vérifiées par lecture du code, sans test spécifique de valeurs forgées. **T27 — Appels bloqués après redémarrage de l'API :** considérée comme corrigée par la PR #291, fusionnée et déployée en production le 04/12/2026. Les trois scénarios sont couverts par des tests d'intégration utilisant PostgreSQL et Redis réels. Aucun redémarrage de l'API pendant un appel réel n'a toutefois été effectué en production. |
| Infra | 04/12 |Pas de menace manquante côté infra en dehors de T28 (Redis sans mot de passe sur le réseau Docker), à garder comme limite avec le réseau Docker unique (#153). Avis : A accepté ; B : ne plus afficher la presence avec des personnes avec qui on n'a jamais echangé, accepté comme limite si ce n'est pas changé d'ici la présentation ; C accepté après test ; D accepté ; E à tester puis corriger ; F non fait.|

### Limite assumée : connexion Microsoft et comptes ISEN (consigne C4)

L'encadrant a demandé que l'authentification passe par un compte Microsoft de l'école (consigne C4, [`prof-qa.md`](../prof-qa.md)). La connexion Microsoft Entra ID est **implémentée** (OIDC avec PKCE, [ADR-0020](../adr/0020-connexion-microsoft-entra-id.md), menace T3 démontrée par `microsoft.test.ts`), mais **les comptes ISEN ne sont pas utilisables** : leur locataire exige le consentement d'un administrateur de l'école, que l'équipe n'a pas demandé (décision du 2026-12-04, jugée non bloquante pour le périmètre).

Conséquences :

- La consigne C4 n'est **pas satisfaite telle qu'elle a été formulée** ; c'est un écart assumé, pas un oubli.
- La démonstration utilise un compte Microsoft hors école, ou le mot de passe local (Argon2id), qui reste le chemin principal ; la connexion Microsoft avec un compte ISEN n'a **jamais été essayée de bout en bout**.
- Le risque de sécurité est inchangé : aucun mot de passe Microsoft ne passe par ChatISEN, et les mots de passe locaux sont couverts par T1.

### Limites de ce brouillon

STRIDE par composant a été préféré à STRIDE par flux de données : plus court, mais il peut manquer une menace propre à un flux (par exemple la signalisation d'appel entre deux navigateurs). Une lecture **par flux** (12 flux, [`docs/reports/relecture-stride-aide.md`](../reports/relecture-stride-aide.md)) a comblé en partie cet écart : elle a ajouté T24 à T28 et rattaché un manque d'audit à T10. **Ces ajouts viennent de la lecture du code, pas d'essais** : ils sont marqués ⚠️ tant qu'aucun test ne les confirme. Les risques résiduels sont qualitatifs : ni probabilité ni impact chiffrés. La validation par relectures individuelles, sans atelier réuni, laisse moins de place à la discussion croisée entre domaines. Rien ici ne remplace un test offensif.

## Règles du mot de passe (inscription)

> Code : `Password`, `PASSWORD_RULES` et `passwordChecks` dans [`packages/shared/src/auth.ts`](../../packages/shared/src/auth.ts) · tests : `contracts.test.ts`, `auth.test.ts` (API), `validation.test.ts` (web)

Menace visée : un mot de passe trivial (`password`, `aaaaaaaa`) que le brute force ou la pulvérisation trouvent en quelques essais, malgré la limitation de débit ci-dessous.

| Règle | Valeur |
| --- | --- |
| Longueur | 12 à 128 caractères (le maximum borne le coût d'Argon2id) |
| Composition | au moins une minuscule, une majuscule, un chiffre et un caractère spécial |

- **Source de vérité : l'API.** Le schéma `Password` (TypeBox) valide le corps de `POST /auth/register` ; un refus répond `400 VALIDATION_FAILED` avec une phrase en français, sans exposer l'expression régulière. Le formulaire réutilise le même schéma et coche chaque règle pendant la saisie ; il n'est pas une frontière de confiance.
- **Comptes existants** : la connexion (`LoginRequest`) n'applique pas ces règles, un compte créé avant elles reste utilisable (testé). Le changement de mot de passe n'existe pas encore : il devra réutiliser `Password`.
- **Hors périmètre** : la connexion Microsoft (pas de mot de passe chez ChatISEN, ADR-0020).
- Démontré par les tests automatisés : un mot de passe qui manque une seule règle est refusé pour chacune des 5 règles, sans créer de compte ; une espace ou une lettre accentuée compte comme caractère spécial ; un ancien mot de passe faible permet toujours la connexion.

**Limites**
- Les règles de composition ne mesurent pas la robustesse réelle : `Motdepasse1!` passe. Le NIST SP 800-63B déconseille même ces règles au profit de la longueur et d'une **liste de mots de passe compromis**, qui n'est pas en place.
- Les classes sont ASCII (le schéma est compilé sans le drapeau `u`) : `É` compte comme caractère spécial, pas comme majuscule.
- Aucune vérification que le mot de passe ne contient pas le nom d'utilisateur ou l'adresse.
- Les comptes existants ne sont pas forcés à changer leur mot de passe.

## Limitation de débit (issue #71)

> Code : [`apps/api/src/plugins/rate-limit.ts`](../../apps/api/src/plugins/rate-limit.ts) · tests : `rate-limit.test.ts`

Menaces visées : brute force sur un compte, attaque par pulvérisation (un mot de passe sur beaucoup de comptes), déni de service par le coût d'Argon2id (~19 MiB et du CPU par inscription ou connexion), parcours de l'annuaire par la recherche d'utilisateurs.

| Route | Règle | Seuil de départ |
| --- | --- | --- |
| `POST /auth/login` | par adresse IP | 20 / minute |
| `POST /auth/login` | par compte (nom d'utilisateur, sans casse) | 10 / 15 minutes |
| `POST /auth/register` | par adresse IP | 10 / heure |
| `POST /auth/refresh` | par adresse IP | 60 / minute |
| `GET /users?query=` | par utilisateur connecté | 30 / minute |

- Dépassement : `429` avec le code `RATE_LIMITED` et l'en-tête `Retry-After`. La limite est vérifiée **avant** le hachage Argon2id : une requête refusée ne coûte presque rien.
- Compteurs en fenêtre fixe dans **Redis** (script Lua atomique), partagés entre les instances d'API. En mémoire quand l'API tourne sans Redis.
- Démontré par les tests automatisés : blocage d'un compte depuis des adresses différentes, blocage d'une adresse sur des comptes différents, inscription, recherche, compteurs partagés entre deux clients Redis et expiration de la fenêtre.

**Limites**
- Les seuils sont des valeurs de départ, **pas encore calibrées par une mesure** (axes sécurité #27 et performance #24).
- **Adresses partagées** : derrière un NAT (réseau de l'école), plusieurs personnes partagent la même adresse et donc le même compteur.
- **Proxy** : derrière Caddy, il faut `TRUST_PROXY=true` pour compter l'adresse réelle du client. Sans proxy, l'activer laisserait un client choisir l'adresse comptée via `X-Forwarded-For`.
- **Verrouillage par un tiers** : la limite par compte permet à quelqu'un de bloquer la connexion d'un autre pendant 15 minutes en tentant de mauvais mots de passe. C'est le compromis classique face au brute force.
- La fenêtre fixe autorise jusqu'à deux fois la limite à cheval sur deux fenêtres.

### Temps réel (issue #88)

| Cible | Règle | Seuil de départ |
| --- | --- | --- |
| `message:send` | par utilisateur, toutes sockets et instances confondues | 20 / 10 secondes |
| Connexions Socket.IO | simultanées par utilisateur, toutes instances confondues | 10 |

- `message:send` au-delà de la limite : ack `{ ok: false, error: { code: "RATE_LIMITED" } }`. La vérification a lieu **avant** le contrôle d'appartenance et toute écriture : ni transaction, ni verrou de conversation.
- Connexion de trop : refusée au handshake (`connect_error` « RATE_LIMITED »). Le décompte passe par l'adapter Redis (`fetchSockets` sur la room `user:<id>`), donc il couvre toutes les instances.
- Démontré par `socket-rate-limit.test.ts`, avec deux instances d'API et des compteurs Redis communs : le 21e message est refusé alors que les envois étaient répartis sur deux instances, et la base contient exactement 20 messages. La 11e connexion est refusée puis acceptée quand une place se libère, sans effet sur les autres utilisateurs.

### Redis indisponible : décision

Les compteurs passent par un `FallbackRateLimiter` : si Redis ne répond pas, chaque instance **bascule sur des compteurs en mémoire**. Le client Redis du limiteur est en `disableOfflineQueue`, pour qu'une commande échoue tout de suite au lieu d'attendre la reconnexion.

- Pourquoi : **tout refuser** rendrait la connexion et la messagerie inutilisables pendant une panne de Redis, ce qui contredit NFR-03. **Tout laisser passer** supprimerait la protection contre le brute force au moment où l'on est déjà en mode dégradé.
- Vérifié à la main (bundle de l'API, Redis arrêté) : les connexions répondent en environ 0,3 s avec la bascule journalisée, et `/health/ready` répond 503 `redis: down` en environ 1 s. Avant ce correctif, la sonde ne répondait plus, car le ping Redis attendait la reconnexion.
- **Limite** : pendant la panne, les limites s'appliquent **par instance**. Avec N instances, un attaquant peut obtenir jusqu'à N fois la limite. Le plafond de connexions dépend aussi de l'adapter Redis : pendant la panne, il ne voit que les sockets de l'instance locale.

**Limites (temps réel)**
- Seuils non mesurés, à calibrer avec les tests de charge (#24). 20 messages en 10 s couvre une conversation animée, mais pas un collage massif de lignes.
- Les autres événements (`conversation:sync`, `message:read`) ne sont pas limités : ils ne font que lire, ou une écriture bornée par utilisateur.
