# Rapport : tests de sécurité côté infrastructure (2 décembre 2026)

> Issues #27, #112 · NFR-04, NFR-07 · Livrable 5 (Security) · Complète [`ports-tls-2026-11-25.md`](ports-tls-2026-11-25.md) et [`ssh-iap-et-rollback-2026-11-26.md`](ssh-iap-et-rollback-2026-11-26.md)

## Périmètre et méthode

Tests **boîte noire** du site de production `dc-ops.isen.fedyna.fr` et des deux VM, plus des analyses du dépôt. Version déployée : images `sha-5abdda23dd9a` (plus ancienne que `main`). Aucune IP, aucun secret n'est consigné (dépôt public). Les résultats bruts sont conservés par l'auteur ; chaque ligne ci-dessous vient d'une commande exécutée le 2026-12-02.

## 1. Ports exposés

**Piège de méthode** : depuis le poste de l'auteur, de nombreux ports répondent « refusé (RST)... » y compris sur `1.1.1.1:3000` et `9.9.9.9:6379`. Un équipement du réseau local répond à la place des machines visées : **ce balayage ne prouve rien pour ces ports**. Le balayage a donc été refait **depuis l'intérieur de GCP** (VM TURN vers l'IP publique de la VM web, et inversement), ce qui traverse le pare-feu VPC comme un client Internet.

| Cible | Ports ouverts | Fermés ou filtrés |
| --- | --- | --- |
| VM web | 80, 443 | 22, 2019, 3000, 3389, 3478, 5349, 5432, 6379, 8080, 9090, 9641, 49152, 49252 |
| VM TURN | 3478 (TCP) | 22, 80, 443, 2019, 3000, 3389, 5349, 5432, 6379, 8080, 9090, 9641, 49152, 49252 (TCP) |

UDP : 3478 répond (STUN) sur la VM TURN ; **UDP 49200 atteint la VM TURN, UDP 49300 non** (capture `tcpdump`). SSH : 22 filtré sur les deux VM, l'accès passe par IAP. Sur les VM, Docker ne publie que 80/443 (web, Caddy), 3000 et 9090 sur `127.0.0.1`, et 3478, 49152-49252, 9641 (IP privée) pour coturn.

## 2. TLS (testssl.sh 3.2 et OpenSSL)

✅ TLS 1.2 et 1.3 seulement (SSLv2/3, TLS 1.0/1.1 refusés), certificat Let's Encrypt (ECDSA P-256, SHA384) valide jusqu'au 24/02/2027, chaîne valide, SAN correct, Certificate Transparency, ALPN `h2`. Aucune des vulnérabilités testées (Heartbleed, CCS, ROBOT, CRIME, BREACH, POODLE, SWEET32, FREAK, DROWN, LOGJAM, BEAST, LUCKY13, RC4, renégociation) n'est présente. HTTP renvoie un `308` vers HTTPS.
⚠️ **HSTS à 1 jour** (recommandé : 6 mois) : choix documenté de départ (ADR-0016), à relever. Pas d'OCSP stapling ni de CAA (Let's Encrypt n'utilise plus OCSP).

## 3. En-têtes et application

| Test | Résultat |
| --- | --- |
| Routes protégées sans jeton (`users/me`, `conversations`, `turn/credentials`, historique, recherche) | ✅ 401 au format d'erreur unique, jeton falsifié : 401 |
| JSON mal formé, champs manquants | ✅ 400 `VALIDATION_FAILED`, sans trace interne |
| Route inconnue, méthode inattendue | ✅ 404 au format unique |
| `/metrics` depuis Internet | ✅ renvoie la page d'accueil (repli du client), **aucune métrique** |
| CORS depuis une origine tierce | ✅ aucun `Access-Control-Allow-Origin` |
| Cookie de refresh | ✅ `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=30 jours` ; le jeton de refresh n'est pas dans le corps de la réponse |
| Compte inexistant vs mauvais mot de passe | ✅ même réponse 401 ; temps médians 127 ms contre 144 ms (10 essais), pas d'écart exploitable à cette échelle |
| En-têtes | ✅ `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, pas d'en-tête `Server` ; ⚠️ **ni CSP, ni `X-Frame-Options`, ni `Permissions-Policy`** |
| Corps de 2 Mo sur `/auth/login` | ⚠️ la connexion est coupée (`SSLEOFError`) au lieu d'une réponse 413 lisible |
| Mot de passe de 3 caractères | ✅ refusé (400) |
| **Mot de passe `12345678`** | ❌ **accepté (201)** : seule une longueur minimale de 8 est exigée, aucune règle de complexité ni liste de mots de passe courants |

## 4. Limitation de débit (en production)

| Règle | Attendu | Observé |
| --- | --- | --- |
| Connexion : 20 par minute et par IP | 20 × 401 puis 429 | ✅ 20 × 401, puis 5 × 429, `Retry-After` 58 s |
| Connexion : 10 par 15 min et par compte | 10 × 401 puis 429 | ✅ 10 × 401, puis 2 × 429, `Retry-After` 896 s |

Conséquence pratique : un test de charge depuis une seule IP bute sur ces limites (inscription : 10 par heure et par IP).

## 5. Secrets, dépôt et dépendances

- ✅ **gitleaks** sur tout l'historique git (2,5 Mo) : aucun secret.
- ✅ `.env` en `600` sur les deux VM ; secret TURN en `640 root:nogroup` ; clé privée de sauvegarde absente des VM.
- ⚠️ **`pnpm audit --prod`** : 1 vulnérabilité haute, `ws` 8.21.3 dans `apps/web > socket.io-client > engine.io-client` (côté navigateur, `ws` n'y est pas utilisé ; pas dans l'image de l'API).
- ⚠️ **VM TURN : 11 mises à jour de sécurité apt en attente** (0 sur la VM web), pas de mises à jour automatiques vérifiées.
- ℹ️ `default-allow-internal` autorise tous les ports sur `10.128.0.0/9` (voir l'[inventaire](inventaire-gcp-2026-11-26.md)) ; `systemd-resolved` écoute sur le port 5355 (non exposé par le pare-feu).

## 6. Données créées par les tests

Des comptes de test `infratest_*` ont été créés en production par ces tests (dont un avec le mot de passe faible ci-dessus). Ils ont été **supprimés le jour même** avec l'accord de Sha, avec les comptes du test de charge (voir [`charge-k6-2026-12-02.md`](charge-k6-2026-12-02.md)).

## Points à traiter, par ordre

1. Politique de mot de passe (liste de mots courants ou longueur de 12) : décision du back.
2. Mises à jour de sécurité de la VM TURN et `unattended-upgrades`.
3. ~~En-têtes `Content-Security-Policy`, `X-Frame-Options`, HSTS plus long~~ : corrigé dans `infra/caddy/Caddyfile` (issue #205) ; `Permissions-Policy` reste absent.
4. ~~Réponse 413 pour les corps trop gros~~ : limite de 64 Ko sur `/api/*` dans Caddy (issue #205).

> **Vérification des points 3 et 4** (2026-12-02, en local, hors production) : Caddy 2.11.9 en conteneur avec le build du client et une fausse API. Les en-têtes sont renvoyés ; un corps de 1 Ko passe (200), un corps de 2 Mo reçoit 413 (en `Content-Length` comme en chunked) ; le client se charge, change de thème et affiche les règles du mot de passe sans violation CSP, alors qu'un script en ligne, un style en ligne et un appel vers un autre domaine sont bloqués. **Limites** : testé en HTTP (HSTS ignoré par le navigateur dans ce cas), avec une fausse API (ni WebSocket réel, ni appel audio/vidéo, ni connexion Microsoft exercés) ; à reconstater en production après déploiement.

> **Constat en production** (2026-12-03, après déploiement de `12693e6` puis `82cc5cd` par le workflow `Deploy`) :
>
> | Contrôle | Méthode | Résultat |
> | --- | --- | --- |
> | CSP, HSTS (`max-age=15552000`), `X-Frame-Options: DENY` | `curl -I` | présents (déjà appliqués à la main avant le premier déploiement) |
> | `/prometheus/` | `curl` | 404 |
> | Corps de plus de 64 Ko sur la connexion | `curl`, 70 000 caractères | 413 |
> | `/api/v1/health/ready` | `curl` | 200, PostgreSQL et Redis `up` |
> | Page de connexion sous CSP | navigateur, console | aucune violation (deux 401 attendus sans session), premier déploiement seulement |
> | Connexion par mot de passe et par compte Microsoft, messages | manuel, par une personne de l'équipe | fonctionnent |
> | Appels audio et vidéo dans les deux sens, coupure du micro et de la caméra | manuel | fonctionnent |
> | Tableaux de bord Grafana | manuel | affichent des données |
> | Saisie en cours, présence, « Vu » (après `82cc5cd`) | manuel, à deux | fonctionnent |
>
> **Limites** : navigateurs, réseaux et type de candidat ICE des appels non relevés (le passage par le relais TURN n'est donc pas démontré) ; tests manuels non répétés ; les parcours connectés n'ont pas été contrôlés à la console pour des violations CSP. Un compte Microsoft de l'école est refusé tant que l'administration n'a pas autorisé l'application. Le partage d'écran (FR-15) n'est pas développé.
5. Mettre à jour `engine.io-client` quand une version corrigée existe (`ws`).
6. ~~Supprimer les comptes `infratest_*`~~ : fait.
