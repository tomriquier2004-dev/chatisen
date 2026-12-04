# Aide à la relecture STRIDE du chapitre 10

- **Pour** : les quatre membres, chacun de son côté · **À rendre** : jeudi 10 décembre avant midi (le rapport part le même jour à 18 h)
- **Préparé le** : 2026-12-04, à partir de `main` (chapitre 10 après la PR #238, ADR-0015, `docs/architecture.md`, issues #27, #112, #42, et lecture du code)
- **Exigences** : NFR-04 ; `SEC-01` à `SEC-13` proposées au chapitre 10

L'atelier STRIDE est remplacé par une relecture asynchrone (PR #281, issue #280). Ce fichier n'est qu'une aide : **les remarques et les avis vont dans le chapitre 10**, pas ici. Il peut être supprimé une fois les décisions écrites dans le chapitre.

> Rien ici n'est une décision. Les menaces candidates N1 à N6 viennent d'une **lecture du code**, pas d'un essai : chacune doit être confirmée par un test avant d'entrer dans le chapitre 10.

## 1. Ce que chacun fait

1. Relire le chapitre 10 : menaces T1 à T23 et exigences `SEC-01` à `SEC-13`, en priorité les lignes de son domaine.
2. Noter ses remarques sur sa ligne du tableau « Relecture de l'équipe » (date, menaces manquantes, risques jugés trop faibles ou trop forts, `SEC-xx` à garder, corriger ou retirer).
3. Donner son avis sur les points « à décider à la relecture » : T2 et T23 dans le chapitre, plus les points C à F de la § 3 ci-dessous s'ils sont retenus.
4. Facultatif : dire pour chaque menace candidate N1 à N6 (§ 2) si elle doit entrer dans le chapitre.

## 2. STRIDE par flux : ce que la table par composant ne montre pas

Colonnes : **S**poofing, **T**ampering, **R**epudiation, **I**nformation disclosure, **D**enial of service, **E**levation of privilege. Les renvois T1 à T23 sont les lignes du chapitre 10 ; **N1 à N6** sont des menaces candidates qui n'y figurent pas.

| Flux | Menaces | Couvert par | En place (preuve) | Manque |
| --- | --- | --- | --- | --- |
| **Fl1** Navigateur → Caddy → API REST (auth, conversations, utilisateurs) | S, T, I, D, E | T1, T2, T6, T7, T11, T15, T19 ; **N1** | TLS, HSTS, CSP (testssl.sh, constat en production) ; schémas TypeBox ; appartenance vérifiée à chaque route (tests) ; limites de débit (429 en production) | Pas de scan dynamique (ZAP) ; autorisation verticale non systématique (#27) ; **N1** |
| **Fl2** Navigateur ↔ Socket.IO (messages, lecture, présence, frappe) | S, T, R, I, D | T10, T11, T15, T23 | JWT vérifié au handshake, socket coupée à l'expiration et à la révocation de session (`disconnectSockets`) ; appartenance relue à chaque événement ; rooms choisies par le serveur ; limites `message:send`, `typing:set`, connexions (`socket-rate-limit.test.ts`) | `conversation:sync` et `message:read` non limités (choix écrit au ch. 10) ; présence et « Vu » exposés à tout « contact » (T23, à trancher) |
| **Fl3** Signalisation d'appel (navigateur → API → navigateur : invitation, SDP, ICE) | S, T, I, D | partiellement T11 ; **N2, N4** | Appel seulement en conversation privée à deux ; relais seulement vers l'autre participant d'un appel accepté (`authorizedRelayTarget`, `calls.test.ts`) ; verrous PostgreSQL contre les invitations croisées ; limites par type d'événement | **Aucune ligne du ch. 10 ne traite ce flux** ; **N2** (adresses IP dans les candidats ICE) ; **N4** (appels restés actifs après un redémarrage) |
| **Fl4** Média navigateur ↔ navigateur ou via coturn | S, I, D | T4, T7, T16, T17 | DTLS-SRTP ; identifiants TURN HMAC éphémères (10 demandes par minute et par utilisateur) ; pairs privés refusés ; quota (`tests-turn-2026-12-02.md`) | VM TURN unique (T17, panne réelle du 2026-12-03, #247) ; secret TURN sans rotation (T4) |
| **Fl5** Navigateur → `POST /calls/:id/quality` (mesures de qualité) | T | **N3** | Participant actif seulement ; `user_id` pris du jeton ; horodatage borné (−10 min, +30 s) ; valeurs bornées par schéma ; limite de débit | **N3** : mesures inventées possibles par un participant |
| **Fl6** API → Cloud SQL et Redis | I, T, D | T14, T17 | Cloud SQL par IP privée et Auth Proxy, connexions directes refusées (#189) ; Redis sur le réseau Docker ; bascule du limiteur en mémoire si Redis tombe | Redis sans mot de passe sur le réseau Docker (N6, non évoqué au ch. 10) |
| **Fl7** API ↔ Microsoft Entra ID (OIDC) | S, I | T3 | PKCE S256, `state` signé, `nonce`, validation du jeton ID (`microsoft.test.ts`) ; sortie par Cloud NAT | Secret client à renouveler (date non écrite) |
| **Fl8** GitHub Actions → GHCR → VM (livraison) | S, T, E | T5, T8, T18, T20 | OIDC limité au dépôt, à `main` et à `prod` ; approbation manuelle ; Trivy et Semgrep (ADR-0015) ; actions épinglées par SHA | Trivy n'est pas un contrôle obligatoire de fusion (ADR-0015) ; refus OIDC non testés ; auto-approbation possible (T5) ; qui approuve `prod` administre la VM (T20) |
| **Fl9** Opérateurs → VM (SSH) | S, E | T20 | SSH par IAP (`infra/README.md`) | **#112 ouverte** : fermeture du port 22 depuis Internet et des ports 3389, 5432, 6379, 3000, 9090 encore à prouver |
| **Fl10** Sauvegardes (VM → volume local) | T, I, D | T9 | Chiffrement age, SHA-256 vérifié, restauration réelle en 3 min 49 s | Copie hors de l'hôte absente (#42) ; clé privée sur un seul poste |
| **Fl11** Internet → Grafana | S, I | T12 | Authentification Grafana, inscription et anonyme désactivés ; Prometheus sans route publique (404) | Grafana public sur la même origine que l'application (ADR-0024) |
| **Fl12** Notifications du navigateur | I | T22 | Seulement si l'utilisateur l'autorise ; 120 caractères | Non testé en vrai |

### Menaces candidates (absentes du chapitre 10, à confirmer par un test)

| # | Catégorie | Menace | Ce que dit le code | Test proposé |
| --- | --- | --- | --- | --- |
| **N1** | S / E | Un jeton d'accès volé reste utilisable sur l'API REST **jusqu'à 15 min après la déconnexion** ou la révocation de la session | `verifyAccessToken` (`modules/auth/tokens.ts`) vérifie seulement la signature et l'expiration du JWT, sans lire la session en base ; les sockets, elles, sont coupées à la révocation | Se déconnecter, puis rejouer le jeton d'accès sur `GET /conversations` : 200 attendu d'après le code. Décider : accepter (durée courte, choix de l'ADR-0007) ou vérifier la session à chaque requête |
| **N2** | I | Pendant un appel, l'autre participant voit **les adresses IP** de l'appelant (candidats `host` et `srflx` dans le SDP et l'ICE) | Aucun `iceTransportPolicy: "relay"` dans `callClient.ts` ; combiné à T23 (tout utilisateur peut devenir « contact »), un inconnu peut obtenir l'IP publique de quelqu'un qui décroche | Appel entre deux comptes, lire `rtc:ice-candidate` reçus. Décider : accepter (le P2P l'exige, l'appel doit être accepté) ou proposer un mode « relais seulement » |
| **N3** | T | Un participant envoie des **mesures de qualité inventées**, ce qui fausse le jeu de données du PoC IA (#25, #29) | Les bornes du schéma et l'attribution au jeton limitent l'effet à ses propres mesures, sur ses propres appels | Aucun test nécessaire ; l'écrire comme limite du PoC |
| **N4** | D | Après un **redémarrage de l'API** (déploiement, panne) pendant une sonnerie ou un appel, l'appel reste actif en base et ses participants reçoivent `CALL_BUSY` à chaque nouvel appel | Minuteries de sonnerie et de grâce en mémoire (`realtime/calls.ts`), aucun nettoyage des appels actifs au démarrage | Lancer un appel, redémarrer le conteneur `api`, relancer un appel. Corriger si confirmé (terminer les appels actifs au démarrage). Aussi noté au chapitre 7 § 5 |
| **N5** | R | Les actions d'administration de groupe (ajout, retrait, changement de rôle) ne laissent pas de trace consultable hors journaux | Événements diffusés aux membres, journaux JSON ; pas de table d'audit | À rattacher à T10 plutôt qu'en ligne séparée ? |
| **N6** | I | Redis accessible sans mot de passe depuis n'importe quel conteneur du réseau Docker | `infra/compose/compose.prod.yml` : `redis-server` lancé sans `requirepass`, `REDIS_URL: redis://redis:6379` sans mot de passe ; Redis ne contient rien de durable (ADR-0006), mais porte les compteurs de limite de débit et le relais Socket.IO | Décider : accepter (réseau interne au compose, aucun port publié) ou ajouter un mot de passe |

## 3. Points à décider, avec une recommandation

Les points A et B sont déjà dans le chapitre 10 (« à décider à la relecture ») ; C à F sont proposés ici.

| # | Question | Options | Recommandation |
| --- | --- | --- | --- |
| **A** | T2 : l'inscription révèle si une adresse ou un nom existe | 1. Accepter (10 essais par heure et par IP, usage restreint à l'école, noms déjà visibles par la recherche) · 2. Réponse uniforme avec vérification par e-mail | 1, écrit comme risque accepté avec sa justification : l'option 2 demande un envoi d'e-mails, hors périmètre Core |
| **B** | T23 : tout utilisateur peut devenir « contact » et voir présence, frappe et « Vu » | 1. Accepter · 2. Option « masquer ma présence » · 3. Ne pas émettre `message:read-by` dans les groupes (l'interface ne l'affiche pas) | 3 est le moins coûteux et supprime une fuite sans usage ; 1 pour le reste, écrit comme limite |
| **C** | N1 : jeton d'accès valable jusqu'à 15 min après déconnexion | 1. Accepter (ADR-0007 : jeton court sans état) · 2. Lire la session à chaque requête | Faire d'abord le test ; si confirmé, 1 avec la limite écrite et le renvoi à l'ADR-0007 |
| **D** | N2 : adresse IP visible par l'autre participant | 1. Accepter · 2. Mode relais seulement | 1, écrit comme limite liée au P2P (ADR-0009) |
| **E** | N4 : appels restés actifs après un redémarrage | Tester, puis corriger | Correctif simple côté API ; c'est un défaut fonctionnel plus qu'une décision |
| **F** | Scan dynamique ZAP | Lancer d'ici le 7 décembre ou l'écrire comme non fait | Un scan actif vise la production réelle : le lancer seulement avec l'accord de toute l'équipe et hors démonstration ; sinon écrire « non fait » au chapitre 10 |

## 4. Retouches proposées aux `SEC-xx`

- **SEC-02** : ajouter la révocation, ou écrire la limite N1 (« un jeton d'accès reste valable jusqu'à son expiration »).
- **SEC-03** : ajouter la signalisation d'appel (relais seulement vers l'autre participant), couverte par le code et `calls.test.ts` mais absente du texte.
- **SEC-13** : ajouter N4 si confirmé.
- Vérifier qu'aucune `SEC-xx` n'est marquée ✅ sans renvoi à un test ou à une mesure.
