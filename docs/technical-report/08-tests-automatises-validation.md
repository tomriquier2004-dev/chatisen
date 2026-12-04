# 8. Tests automatisés et validation

> Statut : 🟠 brouillon du 2026-12-04 (Théo), à relire par Mathys. Les chiffres viennent d'une exécution du 2026-12-04 sur `main` (`e1769cf`) et des rapports de `docs/reports/` ; chacun est daté.

## Ce que ce chapitre établit

- Quelles exigences fonctionnelles sont validées par un test automatisé, et lesquelles ne le sont pas.
- Comment on teste la fiabilité : coupure réseau, reconnexion, plusieurs instances, pannes de dépendances, restauration.
- Où tournent ces tests (CI), ce qu'ils ont trouvé, et leurs limites.

Les tests de **sécurité** (SAST, scan d'images, ports, TLS, STRIDE) sont traités au [chapitre 10](10-evaluation-securite.md) et les tests de **charge** au [chapitre 11](11-evaluation-optimisation-performances.md) ; ils sont seulement situés ici.

## 1. Stratégie

Trois niveaux, du plus rapide au plus réaliste, plus des contrôles d'infrastructure :

| Niveau | Ce qu'il prouve | Outil | Où |
| --- | --- | --- | --- |
| **Unitaire** | une règle isolée : schéma, calcul, état du client | Vitest | `packages/shared`, `apps/web/src/**/*.test.ts` |
| **Intégration** | l'API réelle (Fastify, Socket.IO) sur un **vrai PostgreSQL 16 et un vrai Redis 7**, sans simulacre de base | Vitest + `fastify.inject` + clients `socket.io-client` | `apps/api/src/**/*.test.ts` |
| **Bout en bout** | un parcours d'utilisateur dans de **vrais navigateurs**, à deux personnes en parallèle, sur la pile complète | Playwright (Chromium) | `apps/web/e2e/` |
| **Infrastructure** | la sauvegarde se restaure ; Terraform, Compose, Caddyfile et scripts sont valides | scripts shell, `terraform validate`, `docker compose config`, `caddy validate`, shellcheck | `infra/`, workflows `backup-restore.yml` et `infra.yml` |

**Choix assumé : pas de simulacre de base de données.** Les tests d'intégration de l'API tournent contre PostgreSQL et Redis réels (services de la CI, `pnpm db:up` en local). Ils sont plus lents (environ 16 s pour l'API) mais vérifient les contraintes d'unicité, les transactions et l'adapter Redis tels qu'ils seront en production. Le seul simulacre notable est le fournisseur Microsoft (jetons signés par une clé de test), qu'on ne peut pas appeler depuis la CI.

## 2. Ce qui tourne, et quand

| Workflow | Déclencheur | Contenu | Bloquant |
| --- | --- | --- | --- |
| `CI` (`ci.yml`) | chaque PR et chaque commit sur `main` | hygiène de PR, Semgrep, **lint, typecheck, tests**, contrats d'API à jour, tests Python de l'analyse qualité, build | oui (« PR hygiene » et « Semgrep » sont des contrôles requis de `main`) |
| `E2E` (`e2e.yml`) | PR qui touche `apps/`, `packages/` ou le lockfile | les 12 scénarios Playwright, avec un coturn local pour les appels ; rapport HTML en artefact en cas d'échec | oui pour la PR concernée |
| `Backup restore test` (`backup-restore.yml`) | PR qui touche `infra/backup/`, et chaque lundi | sauvegarde chiffrée de 500 000 messages, restauration dans une base vierge, comparaison | oui pour la PR concernée |
| `Infra` (`infra.yml`) | PR qui touche `infra/` | shellcheck, `terraform fmt` et `validate`, `docker compose config` des fichiers de production, `caddy validate` | oui pour la PR concernée |
| `Images` (`images.yml`) | PR et `main` | construction des images, scan Trivy bloquant | oui (chapitre 9) |

Sur `main` (`e1769cf`, 2026-12-04 07:53 UTC) : `CI`, `Infra`, `Images` et `Release` sont verts. Dernières exécutions `E2E` et `Backup restore test` : vertes (PR du 2026-12-04 et du 2026-12-03). Liens dans l'onglet Actions du dépôt.

## 3. Résultats mesurés

**Exécution du 2026-12-04**, sur le commit `e1769cf`, dans un conteneur Linux (Node 22.23, PostgreSQL 16 et Redis 7 locaux), commandes du dépôt :

| Commande | Résultat | Durée |
| --- | --- | --- |
| `pnpm test` — `packages/shared` | **109 tests** réussis, 2 fichiers | 0,4 s |
| `pnpm test` — `apps/web` | **89 tests** réussis, 16 fichiers | 2,0 s |
| `pnpm test` — `apps/api` | **165 tests** réussis, 14 fichiers | 15,6 s |
| `python3 -m unittest discover -s scripts -p 'test_*.py'` | 3 tests réussis | < 0,1 s |
| `pnpm lint`, `pnpm typecheck` | aucune erreur | — |
| `pnpm --filter @chatisen/web test:e2e` (Playwright, Chromium) | **12 scénarios** réussis, 0 relance | 1,0 min |

Soit **363 tests** unitaires et d'intégration TypeScript et 12 scénarios de bout en bout. Le nombre de tests de `packages/shared` est gonflé par des tests générés (un exemple par événement du catalogue Socket.IO).

**Pas de mesure de couverture de code** : aucun outil de couverture n'est configuré. On ne peut donc pas donner de pourcentage ; la section 4 donne la couverture **par exigence**, plus utile pour ce rapport.

## 4. Couverture des exigences fonctionnelles

« Intégration » désigne un test de l'API réelle sur PostgreSQL et Redis ; « e2e » un scénario Playwright.

| Exigence | Ce qui est vérifié automatiquement | Tests | État |
| --- | --- | --- | --- |
| FR-01 Authentification | inscription, connexion, même erreur pour mauvais mot de passe et compte inconnu, règles de mot de passe ; connexion Microsoft : PKCE, `state`, `nonce`, jeton d'une autre application, d'un autre tenant, expiré, signé par une autre clé | `auth.test.ts`, `microsoft.test.ts` (25 tests), e2e 1 | ✅ (Microsoft réel : manuel seulement) |
| FR-02 Comptes et profils | profil courant, recherche (y compris `%` et `_`), présence | `auth.test.ts`, `conversations.test.ts`, `realtime.test.ts`, e2e « présence » | ✅ |
| FR-03 Accès contrôlé | non-membre refusé en REST et en temps réel ; membre retiré qui ne reçoit plus rien, **sans recharger** et sur **une autre instance** | `conversations.test.ts`, `realtime.test.ts`, `live-rooms.test.ts`, e2e 4 | ✅ |
| FR-04 Session | rotation du refresh token, détection de réutilisation et révocation de la famille, deux refresh simultanés, fenêtre de grâce, logout qui ferme les sockets de **cette** session seulement | `auth.test.ts`, `live-rooms.test.ts` | ✅ |
| FR-05 Temps réel | `seq` croissant, diffusion aux seuls membres, diffusion entre deux instances par Redis, indicateur de frappe | `realtime.test.ts`, e2e 2 et « présence » | ✅ |
| FR-06 Conversations privées et de groupe | une seule conversation privée par paire, création de groupe, liste limitée aux membres | `conversations.test.ts`, `schema.test.ts` | ✅ |
| FR-07 Messages liés à l'expéditeur | identité prise du jeton, pas du client | `realtime.test.ts`, `calls.test.ts` (« ignore le userId client ») | ✅ |
| FR-08 Historique | pagination par `seq`, refus des non-membres | `realtime.test.ts` | ✅ |
| FR-09, FR-10 Appels voix et vidéo 1-1 | signalisation relayée **uniquement entre participants**, refus, sonnerie expirée, déconnexion au-delà du délai de grâce ; dans le navigateur : appel vocal accepté puis raccroché, **image distante reçue** en vidéo | `realtime.test.ts`, `calls.test.ts`, `turn.test.ts`, e2e « appels » (3) | ✅ en local et en CI ; passage par le relais TURN non prouvé (§ 7) |
| FR-11 Micro et caméra | caméra coupée visible des deux côtés | e2e « appel vidéo » | ✅ caméra ; micro non vérifié côté pair |
| FR-13 Qualité de communication | extraction RTT, gigue, perte, débit, type de candidat depuis `getStats` ; route d'envoi : participant seulement, lot borné, horodatage, fréquence | `quality.test.ts`, `calls.test.ts` (8 tests) | ⚠️ voir § 6 : la collecte périodique ne démarrait pas dans un vrai navigateur |
| FR-16 Gestion des groupes | ajout, retrait, départ, héritage de la propriété, rôles, événement émis **après** le commit | `conversations.test.ts` (20 tests), `live-rooms.test.ts` | ✅ |
| FR-17 Reprise après coupure | messages manqués reçus **dans l'ordre, sans doublon** ; liste des conversations rechargée (nouvelle conversation, aperçu, non-lus) ; idempotence par `clientMsgId` | `realtime.test.ts`, e2e 3 et 5, `model.test.ts` | ✅ |
| FR-18 Erreurs et intégrité | format d'erreur unique, aucun détail interne dans un 5xx ni dans un 400 de parseur, contraintes d'unicité en base | `app.test.ts`, `errors.test.ts`, `contracts.test.ts`, `schema.test.ts` | ✅ |
| FR-12 Conférences, FR-14 Fichiers, FR-15 Partage d'écran | — | — | non développés, donc non testés |

## 5. Tests de fiabilité

L'énoncé demande de tester les interruptions, la reconnexion et le comportement en panne. Ce qui existe, avec sa nature exacte :

| Situation | Comment c'est provoqué | Résultat | Source |
| --- | --- | --- | --- |
| **Coupure de la connexion temps réel** d'un utilisateur pendant que l'autre écrit | relais WebSocket Playwright qui ferme la socket et refuse les reconnexions, puis les autorise | ✅ messages manqués reçus dans l'ordre, sans doublon ; liste rechargée sans rechargement de page | e2e 3 et 5, [`e2e-messagerie.md`](../reports/e2e-messagerie.md) (12 sur 12 en `--repeat-each=3` le 2026-11-23) |
| **Deux instances d'API** derrière un même Redis | deux serveurs dans le même test, clients répartis | ✅ message, retrait, ajout et logout relayés à l'autre instance | `live-rooms.test.ts`, `realtime.test.ts` |
| **Redis indisponible** pour la limitation de débit | compteur Redis en panne simulée | ✅ repli sur des compteurs en mémoire : la limite reste appliquée | `rate-limit.test.ts` |
| **PostgreSQL injoignable** | base pointée vers une adresse fermée | ✅ `/health/ready` répond 503 | `app.test.ts` |
| Participant d'un appel qui disparaît | socket fermée pendant l'appel | ✅ appel terminé après le délai de grâce | `realtime.test.ts` |
| **Perte de la base** | sauvegarde chiffrée puis restauration dans une base vierge | ✅ données identiques (empreinte MD5), restauration en 2,4 s pour 500 000 messages | [`backup-restore-test.md`](../reports/backup-restore-test.md), chaque lundi en CI |
| Restauration **par une personne**, sur une vraie sauvegarde de production | exercice chronométré | ✅ 3 min 49 s, compteurs identiques ; procédure partielle (pas de réouverture du service) | [`exercice-restauration-2026-12-03.md`](../reports/exercice-restauration-2026-12-03.md) |
| **coturn arrêté** en production | `docker stop` sur la VM TURN | ✅ alerte `firing` en 1 à 2 min, retour à `inactive` en moins d'une minute | [`tests-supervision-sauvegardes-2026-12-02.md`](../reports/tests-supervision-sauvegardes-2026-12-02.md) |
| Déploiement d'une version qui ne démarre pas | `deploy.sh` revient à la version précédente si la sonde échoue | ⚠️ **non essayé** : seuls deux déploiements réussis ont été exercés (ADR-0025) | [chapitre 9](09-infrastructure-deploiement.md) |
| Retour à la version précédente (manuel) | `git checkout` + `IMAGE_TAG` | ✅ 19 s, avec les mêmes images | [`ssh-iap-et-rollback-2026-11-26.md`](../reports/ssh-iap-et-rollback-2026-11-26.md) |

**Pas de test sous dégradation réseau partielle** (latence, gigue, perte avec `tc netem`) : le protocole est écrit ([`call-quality-netem.md`](../reports/call-quality-netem.md)) mais la campagne n'a pas été exécutée (#25). Les coupures testées sont franches.

## 6. Défauts trouvés, puis couverts par un test

Un test qui n'a jamais rien trouvé ne prouve pas grand-chose. Exemples tirés des issues et des PR ; chaque défaut corrigé a reçu un test qui le rejoue :

- **Deux refresh simultanés déconnectaient l'utilisateur** (#72) : la détection de réutilisation révoquait la famille quand deux onglets rafraîchissaient en même temps. Corrigé par une fenêtre de grâce, test dédié dans `auth.test.ts`.
- **L'idempotence de `clientMsgId` n'était pas limitée à l'expéditeur** (#74). Un `clientMsgId` déjà utilisé par un autre membre est désormais refusé sans rien diffuser (`realtime.test.ts`).
- **Cookie `Secure` et valeurs obligatoires dépendants de `NODE_ENV`** (#73) : un serveur exposé sans `NODE_ENV=production` pouvait démarrer avec les valeurs de développement. Il refuse désormais de démarrer sur une adresse non locale avec des valeurs de développement (`config.test.ts`).
- **Liste des conversations périmée après une coupure** (#98) : trouvé en écrivant le scénario e2e 5, corrigé par une réconciliation avec le serveur (`model.test.ts`).
- **Collecte de qualité des appels inactive dans le navigateur** (trouvé le 2026-12-04 en rédigeant ce chapitre) : le journal du serveur Vite pendant les scénarios e2e d'appel montre « TypeError: Illegal invocation » à `quality.ts:113`. `CallQualityCollector` appelle `setInterval` détaché de `window`, ce que Chromium refuse ; la collecte périodique de `getStats` ne démarre donc jamais et seul l'échantillon du raccrochage est envoyé. Les tests unitaires ne le voyaient pas, car ils injectent un faux minuteur, et les scénarios e2e restaient verts car ils ne vérifient pas l'envoi des échantillons. **Correctif** de deux lignes préparé (appel sur `globalThis`), vérifié : 89 tests web et 3 scénarios d'appel verts, l'erreur disparaît. **À fusionner avant toute campagne de mesure de qualité (#25)**. Leçon : un scénario e2e doit vérifier l'effet attendu (ici, des lignes dans `call_quality_samples` pendant l'appel), pas seulement l'interface.

## 7. Validation en production (manuelle)

Les tests automatiques tournent sur une pile locale. Ce qui a été vérifié **à la main** sur la production, après les déploiements par la CI du 2026-12-03 ([`tests-securite-infra-2026-12-02.md`](../reports/tests-securite-infra-2026-12-02.md), encadré « Constat en production ») : connexion par mot de passe et par compte Microsoft, messages, appels audio et vidéo dans les deux sens avec coupure du micro et de la caméra, frappe, présence et « Vu », tableaux de bord Grafana, `health/ready` à 200, corps de plus de 64 Ko refusé (413).

Limites : une seule personne ou un binôme, non répété, navigateurs et réseaux non relevés ; **le type de candidat ICE n'a pas été relevé**, donc le passage par le relais TURN en production n'est pas démontré.

## 8. Limites

- **Un seul navigateur** (Chromium) : Firefox et Safari ne sont pas testés, alors que WebRTC et `getStats` diffèrent selon les navigateurs.
- **Coupures franches seulement** ; pas de `tc netem` ni de bascule entre réseaux.
- **Une seule instance d'API en e2e** ; la diffusion entre instances est couverte par les tests d'intégration seulement.
- **Pas de mesure de couverture de code.**
- **Les scénarios e2e vérifient l'interface, pas toujours l'effet** (cas de la collecte de qualité, § 6).
- **Tests en série sur une base partagée** (1 worker) : la suite e2e prend environ une minute ; elle n'a pas de problème d'isolation connu mais n'en est pas protégée.
- **Microsoft simulé** : le vrai flux Entra ID n'est vérifié qu'à la main, et les comptes de l'école attendent l'autorisation de l'administration.
- **Le chemin d'échec du déploiement par la CI** (retour arrière automatique, refus sur drift) n'est pas exercé.
- L'exécution du 2026-12-04 a été faite hors CI, avec un Chromium de Playwright d'une révision voisine de celle attendue par la version installée ; la CI utilise la version exacte.

## Reproduire

```bash
pnpm install --frozen-lockfile
pnpm db:up                                   # PostgreSQL et Redis de développement (sinon TEST_DATABASE_URL, TEST_REDIS_URL)
pnpm test
pnpm --filter @chatisen/web test:e2e         # Playwright ; installer Chromium avant : pnpm --filter @chatisen/web exec playwright install chromium
bash infra/backup/restore-test.sh            # restauration de 500 000 messages (Docker)
```
