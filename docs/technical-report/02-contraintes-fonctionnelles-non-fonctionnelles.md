# 2. Contraintes fonctionnelles et non fonctionnelles

> Statut : version rendue le 2026-12-10 (rédaction : Tom). La relecture croisée prévue le 7 décembre n'est pas consignée pour ce chapitre : sa relecture n'est pas attestée. Les seuils proposés ici ne sont pas validés par l'équipe (§ 8).

## Ce que ce chapitre établit

- Les sept exigences non fonctionnelles (`NFR-01` à `NFR-07`), chacune **rendue mesurable** : un seuil, une méthode de mesure, le résultat obtenu, la limite de la mesure.
- Les contraintes **fonctionnelles** que le fonctionnement impose (ordre des messages, un seul appel à la fois, limites de débit).
- Les contraintes **imposées de l'extérieur** : consignes de l'encadrant, délai, équipe, hébergement.
- Ce qui n'est **pas** tenu ou pas mesuré, dit sans détour.

Les chapitres 9 à 12 détaillent les mesures ; celui-ci dit **quelle question chaque mesure tranche**. Chaque affirmation renvoie à un ADR, un rapport de `docs/reports/` ou un fichier du dépôt.

## 1. Comment lire les seuils

[`docs/requirements/requirements.md`](../requirements/requirements.md) formule chaque NFR comme une **question** (« Comment le système se comporte-t-il sous charge croissante ? ») et ne donne **aucun seuil chiffré**. Les seuils des tableaux suivants ont donc trois origines, indiquées à chaque ligne :

| Origine | Sens |
| --- | --- |
| **[ADR-0026]** | proposé dans l'[ADR-0026](../adr/0026-slo-et-alertes-mwmbr.md), statut « proposé », dérivé du test de charge |
| **[proposé ici]** | proposé par ce chapitre, **à valider par l'équipe** |
| **[imposé]** | donné par l'encadrant ou le briefing |

**Mise en garde de méthode.** La plupart des seuils ont été fixés **après** les premières mesures, pas avant : ils sont ancrés sur ce que le système fait. Ce n'est pas la même chose qu'un objectif posé d'abord puis vérifié. Le rapport ne présente donc pas « seuil tenu » comme une réussite indépendante, mais comme la preuve que la mesure et la cible sont cohérentes. Le test de rupture, lui, a cherché la limite sans cible préalable.

## 2. NFR-01 : performance

**Question.** Comment la messagerie et les appels se comportent-ils sous charge croissante, et qu'est-ce qui affecte la latence et la qualité ?

| Contrainte mesurable | Seuil | Méthode | Résultat | Statut |
| --- | --- | --- | --- | --- |
| Requêtes REST de l'API servies en moins de 500 ms | 99 % **[ADR-0026]** | k6 sur la production, profil réaliste de 40 utilisateurs, 4 min ([`charge-k6-2026-12-02.md`](../reports/charge-k6-2026-12-02.md)) | p95 de 118 à 125 ms, p99 de 177 à 230 ms, 0 échec | ✅ tenu sur ce profil |
| Envoi de message acquitté en moins de 500 ms | 99 % **[ADR-0026]** | même test, `message:send` | 408 sur 408 acquittés, p95 53 ms, p99 67 ms | ✅ tenu |
| Messages à 100 clients simultanés | 0 perte **[proposé ici]** | 100 clients Socket.IO, 1 message par seconde, 60 s | 5 800 sur 5 800 acquittés, p99 162 ms | ✅ tenu |
| Point de rupture de la lecture REST | à mesurer (pas de cible) | paliers de 20 à 900 itérations/s, générateur hors de l'hôte | **entre 300 et 450 requêtes/s**, au-delà la file d'attente atteint plusieurs secondes | limite connue |
| Poids du client | le plus faible possible, comparé | même fonctionnalité en Preact et en React ([`bundle-preact-vs-react.md`](../reports/bundle-preact-vs-react.md)) | 6,3 kB gzip contre 68,9 kB ; client complet 43,3 kB gzip | ✅ ; mesure du client complet **non refaite** |
| Relais TURN | débit d'un appel | [`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md) | 0 perte à 2,4 Mbit/s par client ; 19 % de perte à 9,6 Mbit/s (cause non isolée) | ⚠️ suffisant pour un appel, limite non expliquée |

**Limites.** La limitation de débit était **désactivée** pendant le test de rupture (sur accord de l'équipe) ; le profil réaliste l'avait **active**. Le générateur de charge tournait sur un poste, dont la bande passante n'a pas été mesurée. Le profil de 40 utilisateurs est un **modèle**, pas un usage observé. Le goulot en lecture est côté serveur mais **non identifié** : l'hypothèse du pool PostgreSQL à 10 connexions n'est pas confirmée (pool à 18 : aucun gain). Détail : [chapitre 11](11-evaluation-optimisation-performances.md).

## 3. NFR-02 : scalabilité

**Question.** Comment le système évolue-t-il quand utilisateurs, conversations et conférences augmentent ?

La consigne **C7** de l'encadrant range la scalabilité parmi les fonctionnalités avancées, donc non prioritaires ; c'est pourquoi l'équipe l'a traitée **par la mesure d'une instance**, pas par la redondance ([ADR-0012](../adr/0012-deploiement-et-hebergement.md), `docs/architecture.md` § 10.3).

| Contrainte mesurable | Seuil | Méthode | Résultat | Statut |
| --- | --- | --- | --- | --- |
| Marge entre l'usage prévu et la rupture | au moins un facteur 10 **[proposé ici]** | usage d'une classe de 40, mesuré à environ 5 requêtes/s, comparé au point de rupture | **60 à 90 fois** de marge pour la lecture | ✅ pour ce modèle d'usage |
| Plusieurs instances d'API | fonctionner derrière le même Redis | tests d'intégration à deux instances (`live-rooms.test.ts`) | message, retrait, ajout et déconnexion relayés d'une instance à l'autre | ✅ en test, ❌ **jamais en charge** ni en production |
| Connexions simultanées par adresse IP | 40 comptes depuis la même adresse | profil réaliste, limitation active | **20 réussites, 20 refus** (limite de 20 connexions par minute et par IP) | ❌ risque identifié : une classe derrière l'adresse unique de l'école ne passerait pas |

**Limites.** Une seule instance d'API en production (ADR-0011 ouvert). L'architecture est sans état, donc duplicable, mais **aucun test de charge n'a été fait sur deux instances** et le goulot n'est pas identifié. Le résultat le plus utile du chapitre 11 est le risque de la limite par adresse IP, pas le point de rupture.

## 4. NFR-03 : disponibilité

**Question.** Que se passe-t-il quand une partie devient indisponible ?

| Contrainte mesurable | Seuil | Méthode | Résultat | Statut |
| --- | --- | --- | --- | --- |
| Disponibilité de l'API (SLO) | 99,5 % **[ADR-0026]** | alertes à taux de consommation, testées par `promtool` | règles testées (9 scénarios) ; **aucune mesure sur 30 jours** | ⚠️ défini et testé, **non mesuré** |
| Coupure du temps réel | messages manqués reçus dans l'ordre, sans doublon **[proposé ici]** | coupure de WebSocket pilotée par Playwright | 12 sur 12 en `--repeat-each=3` ([`e2e-messagerie.md`](../reports/e2e-messagerie.md)) | ✅ pour des coupures franches |
| Panne de Redis | la limitation de débit reste appliquée | panne simulée du compteur | repli sur des compteurs en mémoire (`rate-limit.test.ts`) | ✅ |
| Retour arrière d'un déploiement | API saine après retour | exercice du 2026-11-26 ([`ssh-iap-et-rollback-2026-11-26.md`](../reports/ssh-iap-et-rollback-2026-11-26.md)) | API « healthy » en **19 s** | ✅ |
| Perte de données maximale (RPO) | 6 h **[proposé ici]** | intervalle de sauvegarde ([`backup-restore-test.md`](../reports/backup-restore-test.md)) | 6 h par construction ; **des trous réels** : aucune sauvegarde du 26/11 au 02/12 car la VM était éteinte | ⚠️ |
| Temps de restauration (RTO) | quelques minutes **[proposé ici]** | exercice de restauration d'une sauvegarde de production par une personne ([`exercice-restauration-2026-12-03.md`](../reports/exercice-restauration-2026-12-03.md)) | **3 min 49 s** (base de 7 messages) ; 2,4 s sur 500 000 messages, en CI | ⚠️ restauration partielle |
| Alerte sur panne de coturn | détection en quelques minutes | arrêt volontaire de coturn en production | `firing` en 2 min 12 | ✅, mais **personne n'est notifié** |

**Limites.**

- **Une seule VM web** : si elle tombe, tout est indisponible ; le load balancer n'ajoute pas de redondance. C'est **assumé** par écrit (`docs/architecture.md` § 10).
- **Les deux VM sont éteintes chaque nuit à minuit** (coût) : aucune mesure ni sauvegarde pendant ces heures, et le SLO porte sur les requêtes servies, pas sur le temps d'ouverture. La VM TURN éteinte fait échouer les appels avec relais.
- **Copie des sauvegardes non restaurée** : depuis le 2026-12-10 les dumps chiffrés sont copiés dans un bucket Cloud Storage (#42), mais la restauration depuis ce bucket n'est pas testée. L'exercice de restauration n'a ni arrêté l'API ni restauré dans Cloud SQL, et son durée n'inclut pas le diagnostic.
- **Aucun incident réel n'a été détecté par une alerte** ([chapitre 12](12-monitoring-evaluation-operationnelle.md)).

## 5. NFR-04 : sécurité et vie privée

**Question.** Comment protéger identités et sessions, contrôler l'accès, protéger les données en transit et au repos ?

La réponse complète est le [chapitre 10](10-evaluation-securite.md) (modèle STRIDE : 28 menaces, 13 exigences `SEC-xx` **proposées**). Ici, les contraintes rendues mesurables :

| Contrainte mesurable | Seuil | Méthode | Résultat | Statut |
| --- | --- | --- | --- | --- |
| Failles de **gravité critique ou haute avec correctif** dans les images publiées | 0 **[ADR-0015, proposé]** | Trivy (v0.76.2) sur les trois images, `--ignore-unfixed` | `api` 0, `postgres-backup` 0, `web` 1 (exception Caddy, #181) | ⚠️ une exception documentée |
| Alertes de l'analyse statique | 0 | Semgrep `p/default`, contrôle **obligatoire** de `main` | job obligatoire, bloquant | ✅ |
| Ports exposés | uniquement 80 et 443 (+ ports TURN sur leur VM) | tests de connexion depuis Internet | 3389, 5432, 6379, 3000, 9090, 5349 et 2019 injoignables ; SSH uniquement par IAP | ✅ ([`ssh-iap-et-rollback-2026-11-26.md`](../reports/ssh-iap-et-rollback-2026-11-26.md)) |
| Chiffrement en transit | TLS 1.3 avec certificat reconnu | `openssl s_client`, `curl` sans `-k` | Let's Encrypt, TLS 1.3 | ✅ |
| Chiffrement au repos | sauvegardes chiffrées | `postgres-backup` (`.dump.age`) | produit et **déchiffré** lors de l'exercice du 3 décembre | ✅ pour la sauvegarde ; la base elle-même relève de Cloud SQL |
| Mots de passe | hachage coûteux | Argon2id (paramètres OWASP) | 40 connexions/s sans dégradation, 157 ms au p95 | ✅ |
| Durée de vie d'une session | jeton d'accès de 15 min, rafraîchissement rotatif avec détection de réutilisation | tests d'authentification | rotation et réutilisation détectées ; **le jeton d'accès reste valable après la déconnexion** (T24, non testé) | ⚠️ |
| Abus de l'inscription et de la connexion | 20 connexions/minute et 10 inscriptions/heure par IP | tests de limitation | appliqué, mais voir le risque du § 3 | ⚠️ |

**Limites.** Les failles **sans correctif** ne sont pas surveillées (25 sur `api`, 103 sur `postgres-backup`, mesure du 3 décembre) ; le scan a lieu à la construction seulement ; Trivy ne bloque pas la fusion, seulement la publication ; **aucun scan dynamique** (OWASP ZAP jamais lancé) ; **pas de chiffrement de bout en bout** (choix assumé, T14). Douze des vingt-huit menaces sont « en place mais non démontrées ».

## 6. NFR-05 : maintenabilité

**Question.** Le système est-il évolutif et testable ?

| Contrainte mesurable | Seuil | Méthode | Résultat | Statut |
| --- | --- | --- | --- | --- |
| Tests automatisés verts en CI | 100 % | Vitest et Playwright, contrôle obligatoire « Lint, typecheck, tests » | **376 tests** et **12 scénarios de bout en bout** verts le 2026-12-04 ([chapitre 8](08-tests-automatises-validation.md)) | ✅ |
| Couverture par exigence fonctionnelle | chaque `FR-xx` développée a un test | tableau du § 4 du chapitre 8 | 15 exigences développées sur 18, chacune avec au moins un test (micro non vérifié côté pair pour FR-11 ; collecte de qualité non vérifiée en production pour FR-13) ; FR-12, FR-14 et FR-15 non développées | ✅ |
| Couverture de code (lignes) | aucun seuil | — | **aucun outil de couverture n'est configuré** | ❌ non mesuré |
| Frontières d'architecture | `apps/web` et `apps/api` ne dépendent que de `packages/shared` | structure du monorepo et compilation | un changement de contrat casse la compilation des deux côtés (voulu) | ✅ par construction, **non vérifié par un outil** |
| Décisions tracées | une décision structurante = un ADR relu par un autre domaine | `docs/adr/` | 24 ADR plus le modèle : **6 acceptés** (0001, 0002, 0003, 0006, 0024, 0025), **18 proposés** | ⚠️ |

**Limites.** Un seul navigateur testé (Chromium). Le découpage en monolithe modulaire à architecture hexagonale (consigne C7, [ADR-0023](../adr/0023-monolithe-modulaire-et-architecture-hexagonale.md)) est **proposé**, et la règle de dépendance entre modules n'est pas contrôlée automatiquement.

## 7. NFR-06 et NFR-07 : observabilité et déploiement reproductible

### NFR-06 : observabilité

**Question.** Comment observer l'état, détecter et investiguer les pannes ?

| Contrainte mesurable | Seuil | Méthode | Résultat | Statut |
| --- | --- | --- | --- | --- |
| Une alerte par SLI et par niveau de gravité | 4 SLI × 3 niveaux **[ADR-0026]** | `promtool test rules`, 9 scénarios, 5 mutations volontaires | 12 alertes, mutations toutes détectées | ✅ testé ; ⚠️ chargement en production **non confirmé** |
| Détection d'un composant en panne | moins de 5 minutes **[proposé ici]** | arrêt volontaire de coturn | `firing` en 2 min 12 | ✅ |
| Notification d'un humain | quelqu'un est prévenu | — | **aucun Alertmanager, aucun destinataire** | ❌ |
| Rétention des métriques | 30 jours (fenêtre du budget d'erreur) | configuration Prometheus | 30 jours, effectifs **après un redémarrage manuel** de la supervision | ⚠️ |
| Investigation d'une panne | journaux consultables après un déploiement | — | **journaux perdus à chaque déploiement** (pas de collecte centralisée en production) | ❌ angle mort |

### NFR-07 : déploiement reproductible

**Question.** Comment rendre le déploiement reproductible ?

| Contrainte mesurable | Seuil | Méthode | Résultat | Statut |
| --- | --- | --- | --- | --- |
| Un déploiement = une image identifiée | image taguée par le SHA du commit | `images.yml` publie `sha-<12>` ; `deploy.yml` déploie un SHA | en place | ✅ |
| Dérive de l'hôte détectée | le déploiement refuse | `infra/deploy/deploy.sh` (code de sortie 3), essayé | refus constaté | ✅ |
| Retour arrière | automatique en cas d'échec | exercice du 2026-11-26 | 19 s | ✅ |
| Infrastructure décrite en code | Terraform | `infra.yml` : `terraform validate` ; ressources importées | décrite ; **jamais rejouée depuis zéro** | ⚠️ |
| Reproductibilité complète | tout le déploiement scripté | — | `.env`, réglage de la VM TURN et pile de supervision **restent manuels** ; l'observabilité n'est pas déployée par le workflow | ❌ partielle |

## 8. Contraintes fonctionnelles que le fonctionnement impose

Ce ne sont pas des exigences du briefing mais des **règles de comportement** choisies, qui encadrent les exigences `FR-xx`. Elles sont testées, ce qui les rend vérifiables.

| Contrainte | Valeur | Origine | Vérifiée par |
| --- | --- | --- | --- |
| Ordre des messages | un numéro `seq` par conversation, attribué par le serveur | [ADR-0008](../adr/0008-ordre-idempotence-messages.md) | `UNIQUE (conversation_id, seq)`, tests temps réel |
| Pas de doublon après renvoi | idempotence par `clientMsgId` ; refus d'un identifiant d'un autre membre | ADR-0008, #74 | `realtime.test.ts` |
| Taille d'un message | 1 à 4 000 caractères ; corps de requête `/api/*` limité à 64 Ko (réponse 413) | `packages/shared`, Caddy (#206) | tests de contrat ; vérifié en production |
| Une conversation privée par paire | contrainte d'unicité en base | schéma initial | `schema.test.ts` |
| Un appel actif par personne | refus `CALL_BUSY` tant qu'un appel n'est pas terminé | signalisation | tests d'appel ; correctif de redémarrage T27 (#291) |
| Appels 1-1 seulement | pas de conférence (FR-12 suspendue) | consigne « Core uniquement » | — |
| Sonnerie et reconnexion | sonnerie à durée limitée, délai de grâce avant fin d'appel sur déconnexion | signalisation (`realtime/calls.ts`) | `realtime.test.ts` |
| Échantillons de qualité | 1 à 60 par lot, 30 lots par minute et par utilisateur | `docs/architecture.md` (routes REST) | `calls.test.ts` |
| Droits d'accès vérifiés côté serveur | seuls les membres lisent et écrivent ; un membre retiré perd l'accès en direct | NFR-04, FR-03 | `conversations.test.ts`, `live-rooms.test.ts`, E2E 4 |

## 9. Contraintes imposées de l'extérieur

### Consignes de l'encadrant

[`docs/prof-qa.md`](../prof-qa.md) les consigne avec leur date et ce qui en a été fait.

| Consigne | Contrainte | Traduction | Exigence touchée |
| --- | --- | --- | --- |
| **C1** | La base de données ne doit pas être sur la VM GCP | Cloud SQL, IP privée ([ADR-0017](../adr/0017-base-de-donnees-cloud-sql.md)) | NFR-03, NFR-04 |
| **C2** | Séparer le flux vers coturn du flux vers Caddy | VM TURN dédiée ([ADR-0019](../adr/0019-coturn-vm-dediee.md)) | NFR-03 |
| **C3** | L'IP statique est portée par le load balancer | load balancer passthrough, TURN gardant sa propre IP ([ADR-0018](../adr/0018-terraform-et-load-balancer-gcp.md)) | NFR-07 |
| **C4** | Authentification par compte Microsoft (ISEN) | connexion Entra ID ([ADR-0020](../adr/0020-connexion-microsoft-entra-id.md)) ; **inutilisable tant que le consentement administrateur manque** | FR-01, NFR-04 |
| **C5** | Stockage dans GCP | Cloud SQL et bucket Cloud Storage ([ADR-0017](../adr/0017-base-de-donnees-cloud-sql.md)) | NFR-04 |
| **C6** | Les secrets des environnements GitHub ne servent que dans la CI | identités IAM à l'exécution, Workload Identity Federation pour la CI ([ADR-0021](../adr/0021-secrets-identites-iam.md), proposé) | NFR-04, NFR-07 |
| **C7** | Monolithe modulaire puis hexagonal ; interfaces définies ; scalabilité non prioritaire | [ADR-0023](../adr/0023-monolithe-modulaire-et-architecture-hexagonale.md), `docs/api/` | NFR-02, NFR-05 |

### Contraintes de contexte

| Contrainte | Valeur | Conséquence |
| --- | --- | --- |
| **Délai** | soutenance le **11 décembre 2026**, environ 18 jours depuis le 23 novembre (R9) | squelette déployé dès le 27 novembre, périmètre gelé le 4 décembre, ordre de sacrifice écrit ([`planning.md`](../planning.md)) |
| **Équipe** | 4 personnes, notes individuelles et collective | un axe d'investigation au moins par personne ; contributions nominatives (R11) |
| **Axes d'investigation** | les six sont **obligatoires** « tout au long du développement » | mesures lancées dès que la messagerie tournait |
| **Hébergement** | Google Cloud sur crédit d'essai (inscription Oracle bloquée) | alerte de budget à 25, 50, 75 et 90 % de 135 € ; VM éteintes la nuit ; risque R10 de crédit épuisé |
| **Dépôt public** | aucun secret, aucune donnée personnelle, aucune adresse IP fixe dans le dépôt | secrets hors dépôt, IP jamais écrite ([ADR-0021](../adr/0021-secrets-identites-iam.md)) |
| **Réseau de la salle** | UDP et TURN **non connus** (question 8 sans réponse) | plan B écrit ; test depuis la salle si possible (R4) |
| **Technologies actées** | seuls Preact avec Vite et TypeScript avec Fastify sont acquis | tout le reste est proposé par ADR (`AGENTS.md`) |

## 10. Bilan et limites

| NFR | Mesurable ? | Tenu ? | Principale réserve |
| --- | --- | --- | --- |
| NFR-01 Performance | oui | ✅ sur le profil modélisé | goulot non identifié, usage modélisé et non observé |
| NFR-02 Scalabilité | en partie | ✅ marge de 60 à 90 fois sur une instance | jamais mesurée à deux instances ; limite par adresse IP |
| NFR-03 Disponibilité | en partie | ⚠️ | une VM, éteinte la nuit ; SLO non mesuré ; sauvegarde sur la même machine |
| NFR-04 Sécurité | oui | ⚠️ | 12 menaces non démontrées ; aucun scan dynamique |
| NFR-05 Maintenabilité | en partie | ✅ tests, ❌ couverture | aucun outil de couverture |
| NFR-06 Observabilité | oui | ⚠️ | personne n'est notifié ; journaux perdus au déploiement |
| NFR-07 Déploiement | oui | ⚠️ | jamais rejoué depuis zéro ; parties manuelles |

**Limites de ce chapitre.**

1. **Les seuils sont, pour la plupart, proposés après la mesure** (§ 1). Aucun n'a été validé collectivement.
2. **Les résultats ne se transposent pas à une autre charge** : le profil de 40 utilisateurs est un modèle ; l'usage réel de la production se limite aux séances de l'équipe ([chapitre 12](12-monitoring-evaluation-operationnelle.md)).
3. **Les mesures de performance viennent d'un poste, un jour donné**, sans répétition sur plusieurs jours.
4. **Les chiffres sont repris des rapports et chapitres cités**, sans nouvelle mesure pour ce chapitre. Une mesure qui a changé depuis (après le 4 décembre) n'est pas reflétée.
5. **Le chapitre 2 ne dit pas ce qui est acceptable** pour un utilisateur : aucun seuil n'a été confronté à un besoin réel.
