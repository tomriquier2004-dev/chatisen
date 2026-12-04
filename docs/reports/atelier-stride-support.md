# Support de l'atelier STRIDE (chapitre 10)

- **Pour** : Tom et Théo (Sha et Mathys bienvenus) · **Durée** : 1 heure
- **Préparé le** : 2026-12-04, à partir de `main` (chapitre 10 après la PR #238, ADR-0015, `docs/architecture.md`, issues #27, #112, #42, et lecture du code)
- **Exigences** : NFR-04 ; `SEC-01` à `SEC-13` proposées au chapitre 10
- **Sortie attendue** : les décisions de la section 5 écrites dans le chapitre 10, les `SEC-xx` adoptées ou corrigées, et une liste d'actions avec un nom et une date. Ce support est un document de travail : une fois l'atelier tenu, son contenu utile passe dans le chapitre 10 et ce fichier peut être supprimé ou gardé comme compte rendu.

> Rien ici n'est une décision. Les menaces « nouvelles » de la section 3 viennent d'une **lecture du code**, pas d'un essai : chacune doit être confirmée par un test avant d'entrer dans le chapitre 10.

## 1. Déroulé (60 min)

| Temps | Sujet | Support |
| --- | --- | --- |
| 0 à 5 min | Cadrage : périmètre (ce qui est déployé au 2026-12-04), règle du « ✅ seulement avec une preuve » | § 2 |
| 5 à 25 min | Passage **par flux** : pour chaque flux, la menace est-elle couverte par une ligne T1 à T23 ? Sinon, l'ajouter | § 3 |
| 25 à 40 min | Points à trancher | § 5 |
| 40 à 50 min | Adoption des `SEC-xx` : garder, corriger, fusionner, retirer | § 6 |
| 50 à 60 min | Actions : qui, quoi, pour quand (avant le rendu du 8 décembre) | § 7 |

## 2. État de départ

- Le chapitre 10 contient 23 menaces (T1 à T23) classées **par composant** et 13 exigences `SEC-xx` proposées. Sa propre section « Limites de ce brouillon » note que l'analyse par composant peut manquer une menace propre à un flux : c'est l'objet de la § 3.
- **Les deux nuances demandées par Sha dans la PR #238 sont déjà dans le texte** (revue « changes requested » puis approbation du 2026-12-03) :
  1. **T2, énumération des comptes à l'inscription** : `POST /auth/register` répond `409 EMAIL_TAKEN` ou `USERNAME_TAKEN` ; T2 et `SEC-01` le disent (❌ et ⚠️). **Il reste la décision** (§ 5, point A).
  2. **T8, image Semgrep `latest`** : épinglée par condensat depuis la PR #246 ; le texte de T8 et l'ADR-0015 le disent, avec la limite restante (règles `p/default` téléchargées à chaque exécution). Rien à trancher, à relire seulement.
  - Sa remarque non bloquante sur T22 (« #235 non fusionnée ») est aussi levée : T22 renvoie maintenant à la PR #235, fusionnée.
- **Contradiction à lever** : l'issue #27 demande une validation « par une relecture des quatre membres (asynchrone, sans atelier) », alors que le chapitre 10 et l'issue #237 parlent d'un « atelier à 4 ». § 5, point G.

## 3. STRIDE par flux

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
| **Fl9** Opérateurs → VM (SSH) | S, E | T20 | SSH par IAP (`infra/README.md`) | **#112 ouverte** : fermeture du port 22 depuis Internet et des ports 3389, 5432, 6379, 3000, 9090 encore à prouver ; à confirmer en séance |
| **Fl10** Sauvegardes (VM → volume local) | T, I, D | T9 | Chiffrement age, SHA-256 vérifié, restauration réelle en 3 min 49 s | Copie hors de l'hôte absente (#42) ; clé privée sur un seul poste |
| **Fl11** Internet → Grafana | S, I | T12 | Authentification Grafana, inscription et anonyme désactivés ; Prometheus sans route publique (404) | Grafana public sur la même origine que l'application (ADR-0024) |
| **Fl12** Notifications du navigateur | I | T22 | Seulement si l'utilisateur l'autorise ; 120 caractères | Non testé en vrai |

### Menaces candidates (absentes du chapitre 10, à confirmer par un test)

| # | Catégorie | Menace | Ce que dit le code | Test proposé |
| --- | --- | --- | --- | --- |
| **N1** | S / E | Un jeton d'accès volé reste utilisable sur l'API REST **jusqu'à 15 min après la déconnexion** ou la révocation de la session | `verifyAccessToken` (`modules/auth/tokens.ts`) vérifie seulement la signature et l'expiration du JWT, sans lire la session en base ; les sockets, elles, sont coupées à la révocation | Se déconnecter, puis rejouer le jeton d'accès sur `GET /conversations` : 200 attendu d'après le code. Décider : accepter (durée courte, choix de l'ADR-0007) ou vérifier la session à chaque requête |
| **N2** | I | Pendant un appel, l'autre participant voit **les adresses IP** de l'appelant (candidats `host` et `srflx` dans le SDP et l'ICE) | Aucun `iceTransportPolicy: "relay"` dans `callClient.ts` ; combiné à T23 (tout utilisateur peut devenir « contact »), un inconnu peut obtenir l'IP publique de quelqu'un qui décroche | Appel entre deux comptes, lire `rtc:ice-candidate` reçus. Décider : accepter (le P2P l'exige, l'appel doit être accepté) ou proposer un mode « relais seulement » |
| **N3** | T | Un participant envoie des **mesures de qualité inventées**, ce qui fausse le jeu de données du PoC IA (#25, #29) | Les bornes du schéma et l'attribution au jeton limitent l'effet à ses propres mesures, sur ses propres appels | Aucun test nécessaire ; l'écrire comme limite du PoC |
| **N4** | D | Après un **redémarrage de l'API** (déploiement, panne) pendant une sonnerie ou un appel, l'appel reste actif en base et ses participants reçoivent `CALL_BUSY` à chaque nouvel appel | Minuteries de sonnerie et de grâce en mémoire (`realtime/calls.ts`), aucun nettoyage des appels actifs au démarrage | Lancer un appel, redémarrer le conteneur `api`, relancer un appel. Corriger si confirmé (terminer les appels actifs au démarrage) |
| **N5** | R | Les actions d'administration de groupe (ajout, retrait, changement de rôle) ne laissent pas de trace consultable hors journaux | Événements diffusés aux membres, journaux JSON ; pas de table d'audit | À rattacher à T10 plutôt qu'en ligne séparée ? |
| **N6** | I | Redis accessible sans mot de passe depuis n'importe quel conteneur du réseau Docker | `infra/compose/compose.prod.yml` : `redis-server` lancé sans `requirepass`, `REDIS_URL: redis://redis:6379` sans mot de passe ; Redis ne contient rien de durable (ADR-0006), mais porte les compteurs de limite de débit et le relais Socket.IO | Décider : accepter (réseau interne au compose, aucun port publié) ou ajouter un mot de passe |

## 4. Mesures réellement en place et manques (résumé)

| Domaine | En place et démontré | En place, non démontré | Manquant |
| --- | --- | --- | --- |
| Authentification | Argon2id, limites par IP et par compte, règles de mot de passe, rotation du refresh avec détection de réutilisation | — | MFA, liste de mots de passe compromis, réponse uniforme à l'inscription (T2), révocation immédiate du jeton d'accès (N1) |
| Autorisation | Horizontale : appartenance à chaque route et chaque événement ; rooms choisies par le serveur ; relais de signalisation limité au participant | Verticale : rôles testés sur quelques routes | Tests systématiques « un cas par route et par événement » (#27) |
| Entrées | Schémas TypeBox partout, 400 sans trace interne | Requêtes paramétrées (Kysely), sans test dirigé | Scan dynamique ZAP (jamais lancé) |
| Transport | TLS 1.2/1.3, HSTS, CSP, WSS, DTLS-SRTP | — | — |
| Chaîne de livraison | Semgrep obligatoire, Trivy bloquant la publication, Dependabot, actions épinglées, exceptions datées | Refus OIDC hors `main` | Trivy obligatoire à la fusion, scan planifié, SBOM, scan de secrets en CI |
| Exposition réseau | `/metrics` et Prometheus non publics, Cloud SQL privé | Fermeture des ports et SSH par IAP seulement (#112) | Preuve de #112 |
| Disponibilité | Limites de débit, bascule du limiteur, restauration prouvée, alerte `ApiUnavailable` | — | Sauvegarde hors hôte (#42), VM web et VM TURN uniques, N4 |

## 5. Points à trancher (Tom et Théo)

Pour chacun : décision, puis où l'écrire (ligne du chapitre 10 et, si besoin, issue).

| # | Question | Options | Recommandation pour la discussion |
| --- | --- | --- | --- |
| **A** | T2 : l'inscription révèle si une adresse ou un nom existe | 1. Accepter (10 essais par heure et par IP, usage restreint à l'école, noms déjà visibles par la recherche) · 2. Réponse uniforme avec vérification par e-mail | 1, écrit comme risque accepté avec sa justification : l'option 2 demande un envoi d'e-mails, hors périmètre Core à 4 jours du rendu |
| **B** | T23 : tout utilisateur peut devenir « contact » et voir présence, frappe et « Vu » | 1. Accepter · 2. Option « masquer ma présence » · 3. Ne pas émettre `message:read-by` dans les groupes (l'interface ne l'affiche pas) | 3 est le moins coûteux et supprime une fuite sans usage ; 1 pour le reste, écrit comme limite |
| **C** | N1 : jeton d'accès valable jusqu'à 15 min après déconnexion | 1. Accepter (ADR-0007 : jeton court sans état) · 2. Lire la session à chaque requête | Faire d'abord le test ; si confirmé, 1 avec la limite écrite et le renvoi à l'ADR-0007 |
| **D** | N2 : adresse IP visible par l'autre participant | 1. Accepter · 2. Mode relais seulement | 1 pour le rendu, écrit comme limite liée au P2P (ADR-0009) |
| **E** | N4 : appels restés actifs après un redémarrage | Tester, puis corriger | Correctif simple côté API ; c'est un défaut fonctionnel plus qu'une décision |
| **F** | T20 : qui fusionne dans `main` et approuve `prod` administre la VM | 1. Accepter (garde-fous humains) · 2. `prevent_self_review` à `true` (T5) | 2 coûte un réglage du dépôt : à décider par Tom, propriétaire du dépôt |
| **G** | Forme de la validation du modèle | Atelier (chapitre 10, #237) ou relecture asynchrone (#27) | Écrire dans #27 ce qui a été fait réellement (cet atelier à 2, relecture de Sha et Mathys ?) et aligner le chapitre 10 |
| **H** | Granularité du modèle | Garder par composant, ajouter la § 3 par flux, ou fusionner | Garder la table par composant et ajouter seulement les lignes manquantes (Fl3, N1 à N4) : moins de réécriture |
| **I** | Scan dynamique ZAP | Lancer d'ici le 7 décembre ou l'écrire comme non fait | Un scan actif vise la production réelle : le lancer seulement avec l'accord de toute l'équipe et hors démonstration ; sinon écrire « non fait » au chapitre 10 |

## 6. Adoption des `SEC-xx`

Pour chaque ligne du chapitre 10 : garder, reformuler ou retirer. Propositions de retouche :

- **SEC-02** : ajouter la révocation, ou écrire la limite N1 (« un jeton d'accès reste valable jusqu'à son expiration »).
- **SEC-03** : ajouter la signalisation d'appel (relais seulement vers l'autre participant), aujourd'hui couverte par le code et `calls.test.ts` mais absente du texte.
- **SEC-13** : ajouter N4 si confirmé.
- Vérifier qu'aucune `SEC-xx` n'est marquée ✅ sans renvoi à un test ou à une mesure.

## 7. Actions à répartir

| Action | Suivi | Proposé pour |
| --- | --- | --- |
| Écrire les décisions A à I dans le chapitre 10 et passer les `SEC-xx` retenues en « adoptées » | #27 | Tom |
| Tester N1 et N4 ; corriger N4 si confirmé | nouvelle issue | Théo (messagerie) ou Mathys (appels) |
| Tests d'autorisation systématiques | #27 | à répartir |
| Preuves de fermeture des ports et SSH par IAP | #112 | Sha |
| Copie des sauvegardes hors hôte | #42 | Sha |
| Revue de l'exception Caddy le 2026-12-09 | #181 | Tom |
