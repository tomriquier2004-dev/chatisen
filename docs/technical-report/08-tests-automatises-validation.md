# 8. Tests automatisés et validation

> Statut : 🟠 brouillon du 2026-12-04 (Théo), à relire par Mathys. Les chiffres viennent de la CI du 2026-12-04 sur `main` (`4aaec97`) et des rapports de `docs/reports/` ; chacun est daté.

## En bref

- **376 tests** unitaires et d'intégration et **12 scénarios** de bout en bout à deux navigateurs, tous verts en CI le 2026-12-04.
- Les tests d'intégration tournent sur un **vrai PostgreSQL et un vrai Redis**, sans simulacre de base.
- La fiabilité est testée par des **pannes provoquées** : coupure réseau, deux instances, Redis ou PostgreSQL absents, restauration de 500 000 messages, échec de déploiement simulé.
- Limites : Chromium seul, coupures franches seulement (pas de `tc netem`), pas de mesure de couverture de code.

## À dire à l'oral

1. « Chaque exigence fonctionnelle développée a au moins un test automatique ; le tableau du § 4 fait le lien exigence → test. »
2. « On coupe le réseau d'un utilisateur pendant que l'autre écrit : à la reconnexion, les messages arrivent **dans l'ordre et sans doublon**. »
3. « Nos tests ont trouvé de vrais défauts : deux onglets qui se déconnectaient, une collecte de qualité qui ne démarrait pas. Chacun a reçu un test qui le rejoue. »
4. « Leçon retenue : un test e2e doit vérifier l'**effet** (des lignes en base), pas seulement l'écran. »

## Ce que ce chapitre établit

- Quelles exigences fonctionnelles sont validées par un test automatisé, et lesquelles ne le sont pas.
- Comment on teste la fiabilité : coupure réseau, reconnexion, plusieurs instances, pannes de dépendances, restauration.
- Où tournent ces tests (CI), ce qu'ils ont trouvé, et leurs limites.

Les tests de **sécurité** (SAST, scan d'images, ports, TLS, STRIDE) sont au [chapitre 10](10-evaluation-securite.md), les tests de **charge** au [chapitre 11](11-evaluation-optimisation-performances.md).

## 1. Stratégie

Trois niveaux, du plus rapide au plus réaliste, plus des contrôles d'infrastructure :

| Niveau | Ce qu'il prouve | Outil | Où |
| --- | --- | --- | --- |
| **Unitaire** | une règle isolée : schéma, calcul, état du client | Vitest | `packages/shared`, `apps/web/src/**/*.test.ts` |
| **Intégration** | l'API réelle (Fastify, Socket.IO) sur un **vrai PostgreSQL 16 et un vrai Redis 7** | Vitest + `fastify.inject` + clients `socket.io-client` | `apps/api/src/**/*.test.ts` |
| **Bout en bout** | un parcours dans de **vrais navigateurs**, à deux personnes en parallèle, sur la pile complète | Playwright (Chromium) | `apps/web/e2e/` |
| **Infrastructure** | la sauvegarde se restaure ; Terraform, Compose, Caddyfile et scripts sont valides | scripts shell, `terraform validate`, `docker compose config`, `caddy validate`, shellcheck | `infra/`, workflows `backup-restore.yml` et `infra.yml` |

**Choix assumé : pas de simulacre de base.** Plus lent (environ 16 s pour l'API), mais les contraintes d'unicité, les transactions et l'adapter Redis sont vérifiés tels qu'en production. Seul simulacre notable : le fournisseur Microsoft (jetons signés par une clé de test), qu'on ne peut pas appeler depuis la CI.

## 2. Ce qui tourne, et quand

| Workflow | Déclencheur | Contenu | Bloquant |
| --- | --- | --- | --- |
| `CI` (`ci.yml`) | chaque PR et chaque commit sur `main` | hygiène de PR, Semgrep, **lint, typecheck, tests**, contrats d'API à jour, tests Python, build | oui (« PR hygiene » et « Semgrep » sont requis sur `main`) |
| `E2E` (`e2e.yml`) | PR qui touche `apps/`, `packages/` ou le lockfile | les 12 scénarios Playwright, avec un coturn local pour les appels | oui pour la PR concernée |
| `Backup restore test` (`backup-restore.yml`) | PR qui touche `infra/backup/`, et chaque lundi | sauvegarde chiffrée de 500 000 messages, restauration dans une base vierge, comparaison | oui pour la PR concernée |
| `Infra` (`infra.yml`) | PR qui touche `infra/` | shellcheck, `terraform fmt` et `validate`, `docker compose config`, `caddy validate` | oui pour la PR concernée |
| `Images` (`images.yml`) | PR et `main` | construction des images, scan Trivy bloquant | oui ([chapitre 9](09-infrastructure-deploiement.md)) |

État au 2026-12-04 : sur `main` (`4aaec97`, 11:26 UTC), `CI`, `Infra`, `Images` et `Release` sont verts. Dernier `E2E` vert le 2026-12-04 (PR #272) ; dernier `Backup restore test` vert le 2026-12-03.

## 3. Résultats mesurés

Exécution du workflow `CI` sur `main` (`4aaec97`, 2026-12-04, [run 47325294422](https://github.com/tomriquier2004-dev/chatisen/actions/runs/47325294422)) et du workflow `E2E` sur la PR #272 ([run 47323240147](https://github.com/tomriquier2004-dev/chatisen/actions/runs/47323240147)) :

| Suite | Résultat | Durée |
| --- | --- | --- |
| `packages/shared` (Vitest) | **109 tests**, 2 fichiers | 0,4 s |
| `apps/web` (Vitest) | **90 tests**, 16 fichiers | 2,9 s |
| `apps/api` (Vitest, PostgreSQL et Redis réels) | **177 tests**, 17 fichiers | 16,5 s |
| Scripts Python (`unittest`) | 3 tests | < 0,1 s |
| `pnpm lint`, `pnpm typecheck` | aucune erreur | — |
| Playwright (Chromium) | **12 scénarios** | 43 s |

**Total : 376 tests** TypeScript et 12 scénarios de bout en bout, tous réussis. Le nombre de `packages/shared` est gonflé par des tests générés (un exemple par événement du catalogue Socket.IO).

**Pas de mesure de couverture de code** : aucun outil n'est configuré. Le § 4 donne à la place la couverture **par exigence**.

## 4. Couverture des exigences fonctionnelles

« Intégration » = test de l'API réelle sur PostgreSQL et Redis ; « e2e » = scénario Playwright.

| Exigence | Ce qui est vérifié automatiquement | Tests | État |
| --- | --- | --- | --- |
| FR-01 Authentification | inscription, connexion, même erreur pour mauvais mot de passe et compte inconnu, règles de mot de passe ; Microsoft : PKCE, `state`, `nonce`, jeton d'une autre application, d'un autre tenant, expiré, mal signé | `auth.test.ts`, `microsoft.test.ts` (25 tests), e2e 1 | ✅ (Microsoft réel : manuel seulement) |
| FR-02 Comptes et profils | profil courant, recherche (y compris `%` et `_`), présence | `auth.test.ts`, `conversations.test.ts`, `realtime.test.ts`, e2e « présence » | ✅ |
| FR-03 Accès contrôlé | non-membre refusé en REST et en temps réel ; membre retiré qui ne reçoit plus rien, **sans recharger** et sur **une autre instance** | `conversations.test.ts`, `realtime.test.ts`, `live-rooms.test.ts`, e2e 4 | ✅ |
| FR-04 Session | rotation du refresh token, réutilisation détectée et famille révoquée, deux refresh simultanés, logout qui ferme les sockets de **cette** session seulement | `auth.test.ts`, `live-rooms.test.ts` | ✅ |
| FR-05 Temps réel | `seq` croissant, diffusion aux seuls membres, diffusion entre deux instances, indicateur de frappe | `realtime.test.ts`, e2e 2 et « présence » | ✅ |
| FR-06 Conversations privées et de groupe | une seule conversation privée par paire, création de groupe, liste limitée aux membres | `conversations.test.ts`, `schema.test.ts` | ✅ |
| FR-07 Messages liés à l'expéditeur | identité prise du jeton, pas du client | `realtime.test.ts`, `calls.test.ts` | ✅ |
| FR-08 Historique | pagination par `seq`, refus des non-membres | `realtime.test.ts` | ✅ |
| FR-09, FR-10 Appels voix et vidéo 1-1 | signalisation relayée **uniquement entre participants**, refus, sonnerie expirée, délai de grâce ; dans le navigateur : appel vocal accepté puis raccroché, **image distante reçue** en vidéo | `realtime.test.ts`, `calls.test.ts`, `turn.test.ts`, e2e « appels » (3) | ✅ en local et en CI ; relais TURN non prouvé (§ 7) |
| FR-11 Micro et caméra | caméra coupée visible des deux côtés | e2e « appel vidéo » | ✅ caméra ; micro non vérifié côté pair |
| FR-13 Qualité de communication | extraction RTT, gigue, perte, débit, type de candidat ; route d'envoi : participant seulement, lot borné, fréquence ; démarrage réel de la minuterie (test de non-régression de #271) | `quality.test.ts`, `calls.test.ts` | ✅ en test ; ⚠️ collecte en production non vérifiée (§ 6) |
| FR-16 Gestion des groupes | ajout, retrait, départ, héritage de la propriété, rôles, événement émis **après** le commit | `conversations.test.ts` (20 tests), `live-rooms.test.ts` | ✅ |
| FR-17 Reprise après coupure | messages manqués reçus **dans l'ordre, sans doublon** ; liste des conversations rechargée ; idempotence par `clientMsgId` | `realtime.test.ts`, e2e 3 et 5, `model.test.ts` | ✅ |
| FR-18 Erreurs et intégrité | format d'erreur unique, aucun détail interne dans un 5xx, contraintes d'unicité | `app.test.ts`, `errors.test.ts`, `contracts.test.ts`, `schema.test.ts` | ✅ |
| FR-12 Conférences, FR-14 Fichiers, FR-15 Partage d'écran | — | — | non développés, donc non testés |

## 5. Tests de fiabilité

L'énoncé demande de tester les interruptions, la reconnexion et le comportement en panne.

| Situation | Comment c'est provoqué | Résultat | Source |
| --- | --- | --- | --- |
| **Coupure temps réel** d'un utilisateur pendant que l'autre écrit | relais WebSocket Playwright qui ferme la socket puis autorise la reconnexion | ✅ messages manqués dans l'ordre, sans doublon ; liste rechargée sans recharger la page | e2e 3 et 5, [`e2e-messagerie.md`](../reports/e2e-messagerie.md) (12 sur 12 en `--repeat-each=3`) |
| **Deux instances d'API**, un Redis | deux serveurs dans le même test | ✅ message, retrait, ajout et logout relayés à l'autre instance | `live-rooms.test.ts`, `realtime.test.ts` |
| **Redis indisponible** (limitation de débit) | panne simulée du compteur Redis | ✅ repli sur des compteurs en mémoire, la limite reste appliquée | `rate-limit.test.ts` |
| **PostgreSQL injoignable** | base pointée vers une adresse fermée | ✅ `/health/ready` répond 503 | `app.test.ts` |
| Participant d'un appel qui disparaît | socket fermée pendant l'appel | ✅ appel terminé après le délai de grâce | `realtime.test.ts` |
| **Perte de la base** | sauvegarde chiffrée puis restauration dans une base vierge | ✅ données identiques (empreinte MD5), **2,4 s pour 500 000 messages** | [`backup-restore-test.md`](../reports/backup-restore-test.md), chaque lundi en CI |
| Restauration **par une personne**, sur une vraie sauvegarde de production | exercice chronométré | ✅ **3 min 49 s**, compteurs identiques ; sans réouverture du service | [`exercice-restauration-2026-12-03.md`](../reports/exercice-restauration-2026-12-03.md) |
| **coturn arrêté** en production | `docker stop` sur la VM TURN | ✅ alerte `firing` en 1 à 2 min, retour à `inactive` en moins d'une minute | [`tests-supervision-sauvegardes-2026-12-02.md`](../reports/tests-supervision-sauvegardes-2026-12-02.md) |
| **Déploiement qui échoue** | `deploy.sh` avec un premier contrôle de santé forcé en échec (2026-12-04) | ✅ retour automatique à la version précédente, **38 s** au total ; échec **simulé**, lancé hors du workflow | [ADR-0025](../adr/0025-deploiement-lance-par-la-ci.md) |
| **Dérive de la VM** (fichier modifié à la main) | ligne ajoutée à un fichier suivi, puis `Deploy` (2026-12-04) | ✅ déploiement refusé (code 3), rien changé | ADR-0025 |
| Retour à la version précédente | workflow `Deploy` avec l'ancien SHA (2026-12-04) ; à la main (2026-11-26) | ✅ **17 s** par le workflow ; 19 s à la main | ADR-0025, [`ssh-iap-et-rollback-2026-11-26.md`](../reports/ssh-iap-et-rollback-2026-11-26.md) |

**Pas de test sous dégradation partielle** (latence, gigue, perte avec `tc netem`) : protocole écrit ([`call-quality-netem.md`](../reports/call-quality-netem.md)), campagne non exécutée (#25). Les coupures testées sont franches.

## 6. Défauts trouvés, puis couverts par un test

Un test qui n'a jamais rien trouvé ne prouve pas grand-chose. Chaque défaut corrigé a reçu un test qui le rejoue :

| Défaut | Trouvé par | Correctif et test |
| --- | --- | --- |
| **Deux refresh simultanés déconnectaient l'utilisateur** (#72) : deux onglets qui rafraîchissent en même temps étaient pris pour une réutilisation de jeton | relecture de la PR #64 | fenêtre de grâce ; test dédié dans `auth.test.ts` |
| **Idempotence de `clientMsgId` non limitée à l'expéditeur** (#74) | relecture de la PR #70 | un `clientMsgId` d'un autre membre est refusé sans rien diffuser (`realtime.test.ts`) |
| **Valeurs de développement acceptées en production** (#73) : cookie `Secure` et valeurs obligatoires dépendaient de `NODE_ENV` | relecture des PR #59 et #64 | refus de démarrer sur une adresse non locale avec des valeurs de développement (`config.test.ts`) |
| **Liste des conversations périmée après une coupure** (#98) | écriture du scénario e2e 5 | réconciliation avec le serveur (`model.test.ts`) |
| **Collecte de qualité des appels inactive dans le navigateur** (#271) : `setInterval` appelé détaché de `window` lève « Illegal invocation » dans Chromium ; seul l'échantillon du raccrochage était envoyé | journal du serveur Vite pendant les e2e d'appel, en rédigeant ce chapitre | appel sur `globalThis` + test de non-régression ; **fusionné (PR #272) et déployé le 2026-12-04 à 11:16 UTC**, pas encore vérifié par un appel en production |

**Pourquoi le dernier défaut avait échappé aux tests** : les tests unitaires injectaient un faux minuteur, et les scénarios e2e vérifiaient l'interface, pas l'envoi des échantillons. **Leçon** : un scénario e2e doit vérifier l'effet attendu (ici, des lignes dans `call_quality_samples` pendant l'appel). Ce test n'existe pas encore.

## 7. Validation en production (manuelle)

Les tests automatiques tournent sur une pile locale. Vérifié **à la main** en production après les déploiements du 2026-12-03 ([`tests-securite-infra-2026-12-02.md`](../reports/tests-securite-infra-2026-12-02.md), encadré « Constat en production ») : connexion par mot de passe et Microsoft, messages, appels audio et vidéo dans les deux sens avec micro et caméra coupés, frappe, présence et « Vu », Grafana, `health/ready` à 200, corps de plus de 64 Ko refusé (413).

Limites : une personne ou un binôme, non répété, navigateurs et réseaux non relevés ; **le type de candidat ICE n'a pas été relevé**, donc le passage par le relais TURN en production n'est pas démontré.

## 8. Limites

| Limite | Conséquence |
| --- | --- |
| **Un seul navigateur** (Chromium) | Firefox et Safari non testés, alors que WebRTC et `getStats` diffèrent |
| **Coupures franches seulement** | ni `tc netem` ni bascule Wi-Fi → 4G |
| **Une seule instance d'API en e2e** | la diffusion entre instances n'est couverte que par les tests d'intégration |
| **Pas de couverture de code** | pas de pourcentage, seulement la couverture par exigence |
| **Les e2e vérifient l'interface, pas toujours l'effet** | cas de la collecte de qualité (§ 6) |
| **Tests e2e en série sur une base partagée** (1 worker) | pas de problème d'isolation connu, mais rien ne l'empêche |
| **Microsoft simulé** | le vrai flux Entra ID n'est vérifié qu'à la main ; les comptes de l'école attendent l'accord de l'administration |
| **Échec de déploiement simulé** | aucune image réellement défectueuse, aucune migration entre les versions essayées ; le code de sortie 4 (retour arrière en échec) n'est pas essayé |

## Reproduire

```bash
pnpm install --frozen-lockfile
pnpm db:up                                   # PostgreSQL et Redis de développement (sinon TEST_DATABASE_URL, TEST_REDIS_URL)
pnpm test
pnpm --filter @chatisen/web test:e2e         # Playwright ; installer Chromium avant : pnpm --filter @chatisen/web exec playwright install chromium
bash infra/backup/restore-test.sh            # restauration de 500 000 messages (Docker)
```
