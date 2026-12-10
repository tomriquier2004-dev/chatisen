# 12. Monitoring et évaluation opérationnelle

> Statut : version rendue le 2026-12-10 (rédaction : Théo). La relecture croisée prévue le 7 décembre n'est pas consignée pour ce chapitre : sa relecture n'est pas attestée. **Analyse des données d'usage (#28) faite le 2026-12-04 sur la production** (§ 4) ; **le PoC de détection d'anomalies (#25 et #29) n'est pas évalué**, limite assumée du volet « Data and AI » (§ 4) ; les runbooks sont en fin de chapitre. État décrit : production du 2026-12-04 après le déploiement de 11:16 UTC (version 0.12.0). Depuis, **la production tourne avec le code de la version 0.13.0** (release publiée le 2026-12-10) : déploiement par la CI le 2026-12-10 à 10:55 UTC du commit `58bdfd8` ; les commits suivants jusqu'à la release ne touchent que la documentation et le numéro de version.

## En bref

- **Prometheus + Grafana** sur la VM web : disponibilité de l'API et de coturn, cycle de vie des appels, relais TURN ; depuis le 2026-12-04, **métriques HTTP et d'acquittement des messages** (PR #261).
- **SLO proposés** (99,5 % de disponibilité, 99 % sous 500 ms) et **alertes sur le taux de consommation du budget d'erreur**, testées par `promtool` (ADR-0026) ; leur chargement en production n'est pas encore confirmé.
- Une alerte testée en production (coturn arrêté → `firing` en 2 min 12), mais **personne n'est prévenu** : pas d'Alertmanager.
- Runbooks écrits pour les pannes probables ; exercés : déploiement, retour arrière, restauration (partielle).
- **Aucun incident réel n'a été détecté par une alerte** : c'est la principale limite opérationnelle.
- **Analyse des données d'usage (#28)** sur la production, en lecture seule et pseudonymisée : usage limité aux séances de l'équipe, 22 % d'échecs de négociation d'appel, et deux angles morts (journaux perdus à chaque déploiement, Prometheus aveugle quand la VM est arrêtée).

## Ce que ce chapitre établit

- Ce qui est observé en production (métriques, tableaux de bord, journaux, sondes, alertes), avec les preuves qu'il fonctionne.
- Comment une panne est détectée et investiguée, d'après les incidents réellement vécus.
- L'analyse des données d'usage et de qualité, et le PoC IA (résultats mesurés, pas supposés).
- Les procédures d'exploitation (runbooks), en précisant celles qui ont été exercées.

## 1. Ce qui est observé

La supervision tourne sur la VM web, dans le Compose [`infra/observability/`](../../infra/observability/compose.yml) : **Prometheus 3.0.1** (collecte toutes les 15 s ; rétention portée de 15 à **30 jours** par la PR #262, effective seulement après un redémarrage manuel de la supervision, que le déploiement par la CI ne fait pas ; non confirmé au 2026-12-04) et **Grafana 11.4.0** (tableaux de bord et sources provisionnés depuis le dépôt).

| Signal | Source | En service | Preuve |
| --- | --- | --- | --- |
| Disponibilité de l'API et de coturn | `up{job="api"}`, `up{job="coturn"}` (Prometheus) | ✅ | cible `api` à 1 vérifiée le 2026-12-02 après réalignement de la VM ; test d'alerte coturn (§ 2) |
| Cycle de vie des appels : démarrés, acceptés, terminés par raison, échecs de négociation, durée | compteurs de l'API (`apps/api/src/realtime/call-metrics.ts`), exposés sur `/metrics` | ✅ | `call-metrics.test.ts`, `app.test.ts` |
| Qualité des appels : échantillons et appels par type de candidat ICE (`host`, `srflx`, `relay`) | table `call_quality_samples`, lue par `/metrics` | ⚠️ jusqu'au 2026-12-04, alimentée seulement au raccrochage (défaut #271) ; correctif déployé à 11:16 UTC, **pas encore vérifié par un appel** | chapitre 8 § 6 |
| Requêtes HTTP (nombre par route et classe de statut, durée) et acquittement de `message:send` | `chatisen_http_requests_total`, `chatisen_http_request_duration_seconds` (`plugins/http-metrics.ts`) `chatisen_message_send_total` et `chatisen_message_send_ack_seconds` (`realtime/message-metrics.ts`), sur `/metrics` | ✅ exposées depuis le déploiement du 2026-12-04 (PR #261) ; aucune donnée encore analysée | tests de la PR #261 |
| Relais TURN : allocations actives, octets relayés | exporteur intégré de coturn (`9641`, VPC seulement) | ✅ | cible `coturn` « UP » ; [`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md) |
| Santé des conteneurs | healthchecks Docker : `api` (`/health/ready` = PostgreSQL + Redis), `caddy`, `redis`, `postgres`, `postgres-backup` (aucune sauvegarde réussie depuis 2 intervalles = `unhealthy`) | ✅ | `docker compose ps` (rapports de déploiement et de bascule) |
| Santé vue du load balancer | sonde TCP 443 `chatisen-web-hc` | ✅ | `HEALTHY` le 2026-12-03 ; elle teste Caddy, pas l'API |
| Base Cloud SQL : CPU, connexions | console Google Cloud (Cloud Monitoring), hors Prometheus | ✅ consultée à la main | [`charge-k6-2026-12-02.md`](../reports/charge-k6-2026-12-02.md) (`num_backends`, CPU) |
| Journaux | logs JSON de l'API (pino), un `reqId` par requête, **le même** que le `requestId` renvoyé dans chaque erreur | ✅ dans `docker compose logs` | `apps/api/src/app.ts` (`genReqId`) |
| Coût | alerte de budget GCP à 25, 50, 75 et 90 % de 135 €, par e-mail | ✅ | [`infra/README.md`](../../infra/README.md) |

**Tableau de bord** « ChatISEN — appels et TURN » (`infra/observability/dashboards/calls.json`), 8 panneaux : disponibilité de l'API et de coturn, appels démarrés et acceptés par minute, appels terminés par raison, échecs de négociation par minute, durée d'appel p95, **part des appels relayés par TURN**, allocations TURN actives, trafic relayé. Il affiche des données en production (constat manuel du 2026-12-03, [`tests-securite-infra-2026-12-02.md`](../reports/tests-securite-infra-2026-12-02.md)).

**Accès** ([ADR-0024](../adr/0024-acces-public-grafana-prometheus.md), proposé) : Grafana est publié par Caddy sous `/grafana/`, avec son authentification native, inscription et accès anonyme désactivés ; Prometheus n'a **aucune** route publique (404 vérifié le 2026-12-03) et se consulte depuis la VM ou par tunnel SSH ; `/metrics` n'est pas publié par Caddy.

**Ce qui n'est pas observé** (écart avec [`architecture.md` § 10.1](../architecture.md#101-signaux-collectés)) :

- **Disponibilité et latence perçues : pas encore d'historique.** Les métriques de requêtes et d'acquittement existent en production depuis le 2026-12-04 seulement (PR #261) ; aucun tableau de bord ne les affiche encore, et il n'y aura pas 30 jours de données avant la soutenance.
- **Pas de Loki** : les journaux ne sont ni centralisés ni conservés au-delà des conteneurs, et Compose ne fixe pas de rotation (`logging`) ; leur durée de vie et leur taille dépendent du réglage par défaut de Docker sur la VM, non relevé.
- **Ni l'hôte ni les conteneurs ne sont mesurés en continu** (pas de node-exporter ni de cAdvisor) : les CPU et mémoires du chapitre 11 ont été relevés pendant les tests de charge seulement.
- **Ni Redis ni PostgreSQL** n'ont d'exporteur ; Cloud SQL se lit dans la console.

## 2. Alertes

Trois règles, dans [`infra/observability/alerts.yml`](../../infra/observability/alerts.yml) :

| Alerte | Condition | Sévérité | Testée |
| --- | --- | --- | --- |
| `ApiUnavailable` | `up{job="api"} == 0` pendant 1 min | critique | ❌ chargée (2026-12-02), jamais déclenchée volontairement |
| `CoturnUnavailable` | `up{job="coturn"} == 0` pendant 1 min | critique | ✅ **le 2026-12-02** : coturn arrêté, `pending` à +55 s, **`firing` à +2 min 12**, retour à `inactive` moins d'une minute après le redémarrage ([rapport](../reports/tests-supervision-sauvegardes-2026-12-02.md)) |
| `CallNegotiationFailureRateHigh` | plus de 20 % d'échecs de négociation sur 5 min, pendant 5 min | avertissement | ❌ |

**Limites, par ordre d'importance :**

1. **Personne n'est prévenu.** Aucun Alertmanager ni destinataire n'est configuré : une alerte n'est visible que si quelqu'un ouvre Grafana ou Prometheus. Le test de `CoturnUnavailable` prouve la **détection**, pas la **notification**.
2. **Pas d'alerte sur les sauvegardes** : l'âge de la dernière sauvegarde n'est pas une métrique Prometheus, seulement un healthcheck Docker. Le trou du 26/11 au 02/12 (aucune sauvegarde, VM éteinte) a été trouvé en lisant les fichiers, pas par une alerte.
3. **Seuils statiques, sans SLO mesuré** : ces trois alertes sont à seuil statique. Des SLI, des SLO **proposés** et des alertes sur le taux de consommation du budget (multi-fenêtres, demandées par le cours SRE) sont écrits et testés (PR #262, [ADR-0026](../adr/0026-slo-et-alertes-mwmbr.md), sous-section suivante). Les métriques dont ils dépendent sont en production depuis le 2026-12-04 (PR #261), mais le chargement des règles demande un redémarrage manuel de la supervision, **non confirmé** ; aucun SLO n'est donc encore mesuré.
4. **`ApiUnavailable` mélange deux causes** : la route `/metrics` lit PostgreSQL, donc une base indisponible fera aussi tomber la cible `api` (déduit du code, non testé). Inversement, la sonde du load balancer ne teste que Caddy.
5. **La supervision tombe avec la VM web**, et toutes les VM s'arrêtent à minuit : la nuit, rien n'est observé (par conception, pour le coût).

### SLI, SLO et alertes de budget d'erreur (ADR-0026)

> Proposition du 2026-12-04, **à valider par l'équipe**, issue du cours SRE du professeur (SLI/SLO/SLA et MWMBR). Décision, mesures et limites : [ADR-0026](../adr/0026-slo-et-alertes-mwmbr.md). Les métriques (#259, PR #261) sont déployées depuis le 2026-12-04 à 11:16 UTC ; les règles doivent encore être chargées dans Prometheus (redémarrage manuel de la supervision, non confirmé). Aucun SLO n'est encore mesuré.

**Ce que l'on mesure (SLI)**, en proportion d'événements bons, à l'API, sur 30 jours glissants :

| SLI | Événement bon | SLO proposé |
| --- | --- | --- |
| `rest_availability` | requête HTTP sans erreur 5xx | 99,5 % (216 min de budget) |
| `rest_latency` | requête HTTP en moins de 500 ms | 99 % |
| `message_availability` | `message:send` acquitté sans erreur interne | 99,5 % |
| `message_latency` | `message:send` acquitté en moins de 500 ms | 99 % |

Pas de moyenne : une latence se juge par une part de requêtes sous un seuil (percentile). Pas de SLA : il n'y a pas de client ni de pénalité. Les refus attendus (4xx, limite de débit) ne consomment pas le budget.

**Quand on alerte (MWMBR).** Une alerte exige une fenêtre longue (la tendance) **et** une fenêtre courte (le problème est en cours) :

| Niveau | Fenêtres | Taux de consommation | Budget consommé | Gravité |
| --- | --- | --- | --- | --- |
| `Fast` | 1 h et 5 min | 14,4 | 2 % | page |
| `Medium` | 6 h et 30 min | 6 | 5 % | page |
| `Slow` | 3 j et 6 h | 1 | 10 % | ticket |

12 alertes (4 SLI × 3 niveaux), générées et testées (`infra/observability/slo/generate.py`, `promtool test rules`, 9 scénarios dont « une minute de panne ne déclenche rien » et « l'alerte s'éteint à la fin de l'incident »). **Limite** : il n'y a ni Alertmanager ni destinataire : une alerte passe en `firing` dans Prometheus mais personne n'est prévenu.

## 3. Détection et investigation : ce que les incidents réels ont montré

Le chemin d'investigation prévu, que suivent les runbooks en fin de chapitre :

```mermaid
flowchart LR
    A["Alerte ou symptôme"] --> G["Grafana<br/>quel service ?"]
    G --> P["Prometheus, Status → Targets<br/>quelle cible, quelle erreur ?"]
    P --> D["Sur la VM : docker compose ps<br/>puis logs"]
    D --> Q["Erreur signalée par un utilisateur :<br/>grep requestId"]
```

Le dernier pas fonctionne parce que l'API renvoie dans chaque erreur le même `requestId` que celui qu'elle journalise.

Les incidents réellement rencontrés disent comment la détection s'est faite **en pratique** :

| Date | Incident | Détecté par | Durée | Ce qui a changé ensuite |
| --- | --- | --- | --- | --- |
| 2026-12-02 | Bascule vers Cloud SQL : mauvais mot de passe dans `.env`, puis raccourcis shell perdus à la reconnexion SSH | l'opérateur, par l'erreur de la commande | **API arrêtée 23 min** (10:05-10:28, Paris), aucune donnée perdue | runbook corrigé : tester le mot de passe **avant** d'arrêter l'API, commandes écrites en entier ([rapport](../reports/bascule-cloudsql-2026-12-02.md)) |
| 2026-12-02 | coturn ne démarrait pas sur sa VM : cinq défauts de configuration (droits du secret, `/run/coturn`, healthcheck, Content-Type de l'exporteur, script non exécutable) | l'opérateur au déploiement ; cible `coturn` absente dans Prometheus | non mesurée | PR #203, README de coturn ([chapitre 9 § 8](09-infrastructure-deploiement.md#8-difficultés-rencontrées)) |
| 26/11 → 02/12 | aucune sauvegarde pendant 6 jours (VM éteinte, minuteur à l'arrêt) | lecture manuelle du volume de sauvegardes | 6 jours sans sauvegarde de la VM | RPO réel dépendant de l'allumage, écrit dans le rapport ; pas d'alerte (§ 2) |
| 2026-12-02 | configuration de la VM et images désalignées | relecture manuelle | — | règle « même commit pour la configuration et les images », reprise par `deploy.sh` (refus sur drift) |
| 2026-12-03 | bascule vers le load balancer | sonde horodatée une fois par seconde | **38 s** (8 requêtes sur 78) | durée notée dans l'ADR-0018 et le chapitre 9 |

**Constat** : aucun de ces incidents n'a été détecté par une alerte. Ils l'ont été par la personne qui faisait l'opération, ce qui suffit pour des opérations planifiées mais pas pour une panne la nuit ou pendant que personne ne regarde. C'est la principale limite opérationnelle du projet.

## 4. Analyse des données d'usage et de qualité ; PoC IA

| Axe | Issue | État |
| --- | --- | --- |
| Qualité de communication et **PoC de détection d'anomalies** (seuil fixe contre EWMA, précision, rappel, F1) | #25 et #29 (Mathys) | collecteur, script et tests implémentés ; **évaluation réelle non faite** : appel de collecte non vérifié, campagne `tc netem` non exécutée et aucun jeu de données labellisé ([rapport PoC](../reports/call-quality-netem.md)) ; une **démonstration sur 8 échantillons synthétiques** ([`poc-ia-demonstration.md`](../poc-ia-demonstration.md), #354) montre que le script tourne, pas que le détecteur est efficace sur de vrais appels |
| **Analyse des données d'usage et d'exploitation** | #28 (Théo) | **faite le 2026-12-04** sur la production : [rapport](../reports/analyse-usage-2026-12-04.md), `scripts/usage/extract.sh`, `scripts/analyze_usage.py`, 9 tests |

**Limite : le PoC de détection d'anomalies n'est pas évalué.** Le détecteur (seuil fixe contre EWMA) et son script existent, mais n'ont jamais tourné sur des données de qualité réelles : pas de campagne `tc netem`, pas de jeu de données labellisé, donc **ni précision, ni rappel, ni F1 mesurés**. Les critères d'acceptation de #29 (issue fermée) et de #25 (ouverte) ne sont pas remplis. Le volet « Data and AI » repose donc sur l'analyse d'usage (#28) ci-dessous ; le PoC est une méthode prête à être évaluée, **pas un résultat**.

**Méthode (#28).** Cinq questions et leurs hypothèses ont été committées **avant** la première extraction. L'extraction tourne sur la VM, en **transaction en lecture seule** sur Cloud SQL, et ne sort que des données **pseudonymisées** (identifiants hachés avec un sel jetable, longueur des messages au lieu du texte, ni nom, ni e-mail, ni IP) ; seuls les agrégats sont publiés. Les comptes de test (k6, Playwright) sont séparés par leur préfixe, les heures d'usage sont en heure de Paris.

**Résultats (#28)**, sur un volume très faible (5 comptes, 18 messages, 23 appels) : ils décrivent l'usage de l'équipe, pas celui d'utilisateurs réels.

| | Question | Résultat |
| --- | --- | --- |
| Q1 | Part des données de test en production ? | **0 %** (hypothèse : > 90 %) : les tests de charge suppriment leurs données après chaque tir |
| Q2 | Quand et où écrit-on ? | uniquement en séance, **11 h-17 h**, **94 %** en privé, 61 % des messages sur 2 conversations |
| Q3 | Les comptes reviennent-ils ? | **4 sur 5** actifs au moins deux jours ; 2 comptes sur 5 par Microsoft ; 50 % des connexions finissent révoquées |
| Q4 | Les appels aboutissent-ils, avec quelle qualité ? | 23 appels, **78 %** aboutis (médiane 24 s), **22 % d'échecs de négociation**, aucun depuis le 2/12 14:49 UTC ; RTT médian 4 ms en direct, 64 ms par TURN (3 appels) ; **un seul échantillon de qualité par appel**, ce qui confirme en production le défaut #271 (chapitre 8 § 6), et un débit toujours nul, inexpliqué |
| Q5 | Erreurs, latence, disponibilité ? | **sans réponse fiable** : les journaux de l'API ne couvraient que 38 min (perdus à chaque déploiement), et Prometheus, sur la même VM, n'a de données que pour **46 h sur 191** ; pendant ces heures, API disponible à **98,98 %**, et Prometheus retrouve de lui-même la coupure de la bascule Cloud SQL (24 min mesurées, 23 min relevées) |

**Ce que l'analyse apporte à l'exploitation** : deux angles morts réels (journaux perdus à chaque déploiement, supervision arrêtée avec la VM) et un indicateur d'appel à suivre (taux d'échec de négociation). Les propositions sont dans le rapport ; aucune n'est appliquée.

## 5. Évaluation opérationnelle

| Question | Réponse au 2026-12-04 | Appui |
| --- | --- | --- |
| Sait-on si le service est en panne ? | **oui pour l'API et coturn**, en ouvrant Grafana ; personne n'est prévenu | § 2 |
| Sait-on si le service est lent ou renvoie des erreurs ? | **pas encore** : les métriques existent en production depuis le 2026-12-04 (PR #261), mais aucun tableau de bord ni SLO chargé ne les exploite encore | § 1, § 2 |
| Peut-on retrouver la cause d'une erreur signalée par un utilisateur ? | **oui**, par le `requestId`, **mais seulement depuis le dernier déploiement** : les journaux disparaissent avec le conteneur (le 2026-12-04, 38 min d'historique ; § 4, Q5) | § 1, § 4 |
| Peut-on restaurer la base ? | **oui** : prouvé en CI (500 000 messages, 2,4 s) et par une personne sur une vraie sauvegarde (3 min 49 s, procédure partielle) | runbook ci-dessous |
| Peut-on revenir à la version précédente ? | **oui** : par le workflow `Deploy` (17 s, 2026-12-04), à la main (19 s), et retour automatique sur échec **simulé** (38 s) | chapitre 9, ADR-0025 |
| Disponibilité mesurée | **98,98 % pendant les heures où la VM tournait** (46 h sur 191 entre le 26/11 et le 4/12, Prometheus étant sur la même VM) ; inconnue en dehors ; interruptions connues : 23 min (bascule de la base), 38 s (load balancer), et l'arrêt nocturne volontaire | § 3, § 4 |

## Runbooks : index

| Situation | Runbook | Exercé ? |
| --- | --- | --- |
| Base perdue ou corrompue | [Sauvegarde et restauration de PostgreSQL](#runbook--sauvegarde-et-restauration-de-postgresql) (ci-dessous) | en CI chaque semaine ; par une personne sur un poste (2026-12-03), pas sur la production |
| Déployer une version, revenir en arrière | [Déployer et revenir en arrière](#runbook--déployer-et-revenir-en-arrière) | déploiements par la CI (depuis le 2026-12-03) ; retour par le workflow, retour automatique sur échec simulé et refus sur drift (2026-12-04) ; retour manuel (2026-11-26) |
| API indisponible (`ApiUnavailable`) | [API indisponible](#runbook--api-indisponible) | non |
| Budget d'erreur consommé (alerte `*BurnFast`, `*BurnMedium`, `*BurnSlow`) | [Budget d'erreur consommé](#runbook--budget-derreur-consommé-slo) | non (règles écrites et testées, chargement en production non confirmé) |
| coturn indisponible (`CoturnUnavailable`), appels relayés en échec | [coturn indisponible](#runbook--coturn-indisponible) | détection seulement (2026-12-02) |
| Base Cloud SQL injoignable | [Base Cloud SQL injoignable](#runbook--base-cloud-sql-injoignable) | non |
| Site injoignable derrière le load balancer, retour arrière du load balancer | [`infra/terraform/README.md` § Load balancer](../../infra/terraform/README.md#load-balancer-lbtf) | bascule une fois (2026-12-03) ; retour arrière non essayé |
| Bascule de la base locale vers Cloud SQL (et retour) | [`infra/README.md` § Basculer la base vers Cloud SQL](../../infra/README.md#basculer-la-base-vers-cloud-sql) | une fois (2026-12-02) |
| Avant une démonstration ou une séance de mesure | [Avant une démonstration](#runbook--avant-une-démonstration-ou-une-séance-de-mesure) | non |

## Runbook : sauvegarde et restauration de PostgreSQL

> Issue #9 · NFR-03, NFR-04, NFR-07 · Code : [`infra/backup/`](../../infra/backup/) · Topologie : [architecture § 8.1](../architecture.md#81-topologie-docker-compose)

### Principe

| Élément | Choix |
| --- | --- |
| Outil | `pg_dump --format=custom` (sauvegarde logique, restaurable avec `pg_restore`) |
| Chiffrement | [age](https://age-encryption.org), **asymétrique** : le serveur ne détient que la clé publique (`BACKUP_AGE_RECIPIENT`). Un attaquant qui prend le serveur ne peut pas lire les sauvegardes. |
| Planification | Service Compose `postgres-backup` : une sauvegarde au démarrage, puis toutes les 6 h (`BACKUP_INTERVAL_SECONDS`) |
| Stockage | Volume `pg-backups`, **distinct** du volume de la base `pg-data` ; fichier `chatisen-<horodatage UTC>.dump.age` + `.sha256` |
| Rétention | 7 jours (`BACKUP_RETENTION_DAYS`), purge uniquement après une sauvegarde réussie |
| Objectifs | **RPO** (perte de données max) = 6 h · **RTO** technique mesuré : 2,4 s pour 500 000 messages (déchiffrement + `pg_restore`, [rapport](../reports/backup-restore-test.md)) ; le RTO réel inclut les étapes humaines ci-dessous |
| Supervision | Healthcheck Docker : `unhealthy` si aucune sauvegarde réussie depuis 2 intervalles ; logs JSON (`backup_succeeded`, `backup_failed`) |
| Preuve | Workflow [`backup-restore.yml`](../../.github/workflows/backup-restore.yml) : sauvegarde chiffrée, restauration dans une base vierge et comparaison des données, à chaque PR qui touche `infra/backup/` et chaque lundi |

### Mise en place (une fois)

1. Sur un **poste de l'équipe** (pas le serveur), générer la paire de clés : `age-keygen -o chatisen-backup.key`. La commande affiche la clé publique (`age1…`).
2. Ranger la clé privée `chatisen-backup.key` **hors du serveur, en deux exemplaires** (gestionnaire de mots de passe de l'équipe + copie hors ligne). Perdre la clé privée = perdre toutes les sauvegardes.
3. Sur le serveur, mettre la clé publique dans `.env` : `BACKUP_AGE_RECIPIENT=age1…`. Elle n'est pas secrète.
4. `docker compose up -d postgres-backup`, puis vérifier : `docker compose logs postgres-backup` doit montrer `backup_succeeded`, et `docker compose ps` l'état `healthy` après le premier intervalle de healthcheck.

### Vérifier les sauvegardes

```bash
docker compose exec postgres-backup ls -lh /backups
docker compose exec postgres-backup sh -c 'cd /backups && sha256sum --check *.sha256'
docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q postgres-backup)"
```

### Restaurer (incident : base perdue ou corrompue)

> **Attention, depuis la bascule vers Cloud SQL (2026-12-02)** : les étapes 5 et 8 ci-dessous visent encore le PostgreSQL local du Compose. Voir « Limites des runbooks » en fin de chapitre avant de suivre cette procédure en production.

1. **Prévenir** l'équipe et noter l'heure de début (mesure du RTO réel).
2. **Arrêter les écritures** : `docker compose stop api`. Le client affiche déjà une erreur explicite quand la base est indisponible (architecture § 10.2).
3. **Choisir la sauvegarde** : en général la plus récente, `docker compose exec postgres-backup ls -1t /backups`. Si la corruption est ancienne, prendre la dernière sauvegarde antérieure à l'incident.
4. **Copier la clé privée sur le serveur, temporairement** (par exemple dans `/run/user/$UID/age-identity`, en mémoire) avec les droits `0400`.
5. **Recréer une base vide** si le volume est perdu : `docker compose up -d postgres` (crée `chatisen` vide), attendre `healthy`.
6. **Restaurer** :
   ```bash
   docker compose run --rm -T \
     -v /run/user/$UID/age-identity:/run/secrets/age-identity:ro \
     -e RESTORE_CONFIRM=chatisen \
     --entrypoint restore.sh postgres-backup \
     /backups/chatisen-AAAAMMJJTHHMMSSZ.dump.age /run/secrets/age-identity
   ```
   **`--clean` remplace le contenu de la base cible.** Le script refuse donc de tourner si `RESTORE_CONFIRM` ne vaut pas exactement le nom de la base cible (`PGDATABASE`, ici `chatisen`) : écrire ce nom est la confirmation explicite, après avoir vérifié `PGHOST` / `PGDATABASE`. Le script vérifie ensuite l'empreinte SHA-256, déchiffre, puis lance `pg_restore --clean --if-exists --exit-on-error`. La sortie donne `duration_ms`.
7. **Supprimer la clé privée du serveur** dès la fin de la restauration.
8. **Vérifier** : `docker compose exec postgres psql -U chatisen -c 'SELECT count(*) FROM messages'`, puis `GET /api/v1/health/ready`.
9. **Rouvrir** : `docker compose start api`. Les clients se reconnectent et rattrapent par `seq` (§ 6.3) ; les messages postérieurs à la sauvegarde sont perdus (RPO). Les messages restés en file d'attente locale côté client sont renvoyés avec leur `clientMsgId`.
10. **Post-mortem** : heure de l'incident, sauvegarde utilisée, données perdues, RTO réel, cause.

### Restaurer sur un poste (exercice, sans toucher la production)

1. Sur la VM, sortir la sauvegarde et son `.sha256` du volume : `sudo docker cp chatisen-postgres-backup-1:/backups/<fichier> /tmp/rt/`, puis les rendre lisibles (`sudo chmod 644 /tmp/rt/*`).
2. Les copier sur le poste avec `gcloud compute scp --tunnel-through-iap`. À la première connexion depuis un poste, valider la clé d'hôte (`y`).
3. Démarrer une base `postgres:16-bookworm` jetable et y lancer `restore.sh` depuis l'image `postgres-backup`, avec la clé privée montée en lecture seule.
4. Comparer les compteurs, puis **supprimer** la base et les copies de la sauvegarde (poste et VM) : elle contient des données d'utilisateurs.

Durée mesurée et limites : [exercice du 2026-12-03](../reports/exercice-restauration-2026-12-03.md).

### Restaurer depuis le bucket (VM perdue)

> Copie en service depuis le 2026-12-10 ([ADR-0027](../adr/0027-copie-des-sauvegardes-vers-cloud-storage.md), [`infra/README.md`](../../infra/README.md#copie-des-sauvegardes-vers-cloud-storage)). **Jamais exercé avec le vrai bucket**, qui contient des sauvegardes depuis le 2026-12-10 ([rapport](../reports/copie-sauvegardes-gcs-2026-12-10.md)) : seules les commandes Docker de restauration ont été essayées, sur un dump de test local.

Il faut un compte qui peut lire les objets (`roles/storage.objectViewer` sur le bucket, ou un rôle Lecteur, Éditeur ou Propriétaire du projet) (le compte de la VM ne peut pas lire) et la **clé privée age**, sur un poste de l'équipe, jamais sur la VM. Commandes en bash (Linux, macOS ou WSL), depuis la racine du dépôt, dans un dossier de travail vide pour les données.

1. Choisir et télécharger la sauvegarde et sa somme :
   ```bash
   gcloud storage ls -l gs://<BUCKET>/postgres/
   mkdir -p /tmp/rt && gcloud storage cp "gs://<BUCKET>/postgres/chatisen-AAAAMMJJTHHMMSSZ.dump.age*" /tmp/rt/
   chmod 755 /tmp/rt && chmod 644 /tmp/rt/*
   ```
   Un fichier expiré ou écrasé reste visible 7 jours avec `gcloud storage ls -a`.
2. Préparer une base jetable :
   ```bash
   docker build -t chatisen/postgres-backup:local infra/backup
   docker network create rt
   docker run -d --name rt-db --network rt -e POSTGRES_USER=chatisen -e POSTGRES_PASSWORD=jetable -e POSTGRES_DB=chatisen postgres:16-bookworm
   until docker exec rt-db pg_isready -h 127.0.0.1 -U chatisen; do sleep 1; done
   ```
3. Restaurer (la somme SHA-256 est vérifiée avant le déchiffrement ; la clé doit être lisible par l'utilisateur du conteneur : en faire une copie temporaire en `0444` dans un dossier à vous seul, supprimée à l'étape 5) :
   ```bash
   docker run --rm --network rt -v /tmp/rt:/restore:ro -v <chemin de la copie de la clé>:/run/secrets/age-identity:ro \
     -e PGHOST=rt-db -e PGUSER=chatisen -e PGPASSWORD=jetable -e PGDATABASE=chatisen -e RESTORE_CONFIRM=chatisen \
     --entrypoint restore.sh chatisen/postgres-backup:local /restore/chatisen-AAAAMMJJTHHMMSSZ.dump.age /run/secrets/age-identity
   ```
4. Vérifier : `docker exec rt-db psql -U chatisen -c 'SELECT count(*) FROM messages'`. Pour remettre le service en route, charger ensuite le même fichier dans une base Cloud SQL neuve par le Cloud SQL Auth Proxy (mêmes variables `PG*` pointant sur le proxy) : **non écrit en détail ni exercé**.
5. Nettoyer : `docker rm -f rt-db && docker network rm rt`, supprimer `/tmp/rt` et la copie de la clé. Le dump contient des données d'utilisateurs.

### Tester la restauration sans toucher la production

```bash
bash infra/backup/restore-test.sh                       # 500 000 messages par défaut
RESTORE_TEST_ROWS=2000000 bash infra/backup/restore-test.sh
```

Le script crée une base jetable, la peuple, la sauvegarde avec une clé age jetable, restaure dans une seconde base vierge, compare le nombre de lignes de chaque table et une empreinte MD5 du contenu des messages, puis affiche les durées. Il tourne sous Linux, macOS ou WSL avec Docker (les durées côté hôte utilisent `date +%s%N`, ou perl quand `date` ne le permet pas, comme sur macOS). Résultats et limites : [`docs/reports/backup-restore-test.md`](../reports/backup-restore-test.md).

### Limites actuelles

- **Copie hors de l'hôte en service depuis le 2026-12-10, restauration depuis elle non testée.** Chaque dump chiffré est envoyé dans un bucket Cloud Storage du projet (consigne C5 de [`prof-qa.md`](../prof-qa.md), [ADR-0027](../adr/0027-copie-des-sauvegardes-vers-cloud-storage.md), [rapport](../reports/copie-sauvegardes-gcs-2026-12-10.md)). Même projet et même région que la VM ; personne n'est alerté d'un envoi raté.
- **Pas de restauration à un instant précis** (PITR / archivage WAL) : la granularité est l'intervalle de sauvegarde. Suffisant pour le périmètre du projet ; à reconsidérer si le RPO de 6 h devient inacceptable.
- **Test en CI sur données synthétiques** : le schéma de `seed.sql` imite le § 4 de l'architecture ; une vraie sauvegarde de production n'a été restaurée qu'une fois, sur un poste (2026-12-03).
- **Pas d'alerte Prometheus sur les sauvegardes** (âge de la dernière, échecs) : seul le healthcheck Docker les surveille (§ 2).

## Conventions communes aux runbooks suivants

- Connexion à la VM web : `gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap` (la VM n'a plus d'IP publique depuis le 2026-12-03). VM TURN : même commande avec `chatisen-turn`.
- Sur la VM web, se placer dans le dossier `infra/compose` du clone de déploiement (`sudo docker compose ls` donne son chemin). **Toute** commande Compose de production prend **les trois fichiers**, écrits en entier (les raccourcis shell se perdent à la reconnexion, c'est arrivé le 2026-12-02) :
  ```bash
  sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml <commande>
  ```
  Sans `compose.cloudsql.yml`, l'API repart sur l'ancien PostgreSQL local, qui ne reçoit plus d'écritures depuis la bascule : les utilisateurs verraient des données du 2 décembre.
- Le `.env` est en `600` : le lire avec `sudo`, ne jamais l'afficher en entier ni le copier dans un ticket.
- Noter l'heure de début et de fin de chaque intervention : c'est la mesure du temps de rétablissement.

## Runbook : déployer et revenir en arrière

Décisions : [ADR-0022](../adr/0022-registre-ghcr-et-deploiement-manuel-j1.md) (manuel), [ADR-0025](../adr/0025-deploiement-lance-par-la-ci.md) (par la CI). Détail : [`infra/README.md`](../../infra/README.md#déployer-depuis-github-actions).

**Par la CI (chemin normal)**

1. Allumer la VM web ; attendre que le workflow `Images` du commit soit vert.
2. Actions, `Deploy`, « Run workflow » sur `main` (champ `sha` vide = dernier commit de `main`), puis approuver l'environnement `prod`.
3. Le script [`infra/deploy/deploy.sh`](../../infra/deploy/deploy.sh) refuse de déployer s'il trouve un **drift** (fichier suivi modifié sur la VM, ou commit de la VM absent de `main`) : reporter la modification dans une PR ou l'annuler, ne pas forcer. Il prévient si les migrations changent.
4. Si `health/ready` ne répond pas après la mise à jour, le script **revient seul** à la version précédente (commit et `IMAGE_TAG`). Code de sortie 4 = le retour lui-même a échoué : passer au retour manuel.
5. Vérifier : `curl -fsS https://dc-ops.isen.fedyna.fr/api/v1/health/ready`, connexion dans un navigateur, cible `api` à 1 dans Prometheus.
6. Le script ne touche ni à la supervision, ni à coturn, ni au `.env` : s'il signale un changement dans `infra/observability` ou `infra/coturn`, l'appliquer à la main.

**Retour arrière volontaire** : relancer `Deploy` avec le SHA de la version précédente.

**Manuel (secours)** : dans le clone, `sudo -u <propriétaire du clone> git checkout <sha>` ; régler `IMAGE_TAG=sha-<12 premiers caractères du même sha>` dans `.env` (après une copie `sudo cp -p .env .env.bak-<date>`) ; puis `pull` et `up -d` avec les trois fichiers. **Même commit pour la configuration et les images** : changer seulement `IMAGE_TAG` ne ramène pas le `Caddyfile` ni les fichiers Compose.

Exercé : déploiements par la CI (depuis le 2026-12-03) ; le 2026-12-04, retour à la version précédente par le workflow (17 s), retour automatique sur un échec **simulé** (38 s) et refus sur drift (code 3) ([ADR-0025](../adr/0025-deploiement-lance-par-la-ci.md)) ; un retour manuel en 19 s (2026-11-26). **Jamais exercés** : un échec réel (image défectueuse), un retour arrière après une migration, le code de sortie 4.

## Runbook : API indisponible

Déclencheur : alerte `ApiUnavailable`, `health/ready` en erreur, ou site qui affiche « Connexion perdue » chez tout le monde.

1. **Grafana**, panneau « API / coturn disponibles » ; puis Prometheus (tunnel SSH, `http://localhost:9090`), `Status → Targets`, cible `api` : lire l'erreur de collecte. Une cible `DOWN` peut venir de l'API, du réseau Docker de supervision, ou de PostgreSQL (la route `/metrics` lit la base).
2. Sur la VM web :
   ```bash
   sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml ps
   sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml logs --tail=200 api cloudsql-proxy
   ```
3. Si `cloudsql-proxy` est en erreur ou si les journaux de l'API montrent `postgres unreachable` : passer au runbook « Base Cloud SQL injoignable ». Ne pas redémarrer ni supprimer de volume pour une simple panne de l'API.
4. Pour une erreur signalée par un utilisateur, chercher son `requestId` : `... logs api | grep <requestId>`.
5. Si l'API est bloquée et que ses dépendances sont saines, recréer **l'API seule** :
   ```bash
   sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml up -d --no-deps --force-recreate api
   ```
6. Vérifier : conteneur `healthy`, `health/ready` à 200 depuis l'extérieur, cible `api` revenue à 1, alerte retombée. Les clients se reconnectent seuls et rattrapent les messages par `seq` ; les compteurs d'appels de `/metrics` repartent de zéro (ils sont en mémoire).

Une version plus ancienne de ce runbook, dans [`infra/README.md`](../../infra/README.md#runbook-court--api-indisponible), omettait `compose.cloudsql.yml` ; elle est corrigée dans la même PR que ce chapitre.

## Runbook : budget d'erreur consommé (SLO)

> Écrit à partir de la configuration et des tests ; **non déroulé en incident réel**. Les commandes `docker compose` se lancent sur la VM web (`gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap`), dans `infra/compose` ; `gh` et `curl` depuis votre poste.

**Déclencheur.** Une alerte `*BurnFast` ou `*BurnMedium` (page), ou `*BurnSlow` (ticket), avec les étiquettes `sli` et `slo`. Prometheus s'ouvre par tunnel SSH sur `127.0.0.1:9090` (il n'est pas publié).

**1. Vérifier (état sain contre état dégradé).**

| Vérification | Sain | Dégradé |
| --- | --- | --- |
| `curl -s https://dc-ops.isen.fedyna.fr/api/v1/health/ready` | `{"status":"ready","checks":{"postgres":"up","redis":"up"}}` | code 503, ou `down` sur postgres ou redis |
| Prometheus : `slo:rest_availability:error_ratio_rate5m` | proche de 0 | au-dessus de 0,072 (seuil `Fast`) |
| `topk(5, sum by (route) (rate(chatisen_http_requests_total{status_class="5xx"}[15m])))` | aucune série | une ou deux routes dominent : c'est là qu'il faut chercher |
| `histogram_quantile(0.99, sum by (le) (rate(chatisen_http_request_duration_seconds_bucket{route!~"/metrics\|/api/v1/health/.*\|unmatched"}[15m])))` | moins de 0,3 s (mesuré : 230 ms au pire en profil réaliste) | plus de 0,5 s |
| `sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml ps` | tous `healthy` | un service `unhealthy` ou redémarré |
| `gh run list --workflow deploy.yml --limit 3` (depuis votre poste) | pas de déploiement juste avant l'alerte | un déploiement réussi quelques minutes avant |

**2. Atténuer, du moins risqué au plus risqué.**

1. **Un déploiement précède l'incident** : relancer le workflow `Deploy` avec `sha` = le commit précédent (retour arrière, ADR-0025 ; essayé une fois le 2026-12-04, 17 s).
2. **Un seul service est défaillant** (voir `ps`) : `sudo docker compose -f compose.prod.yml -f compose.observability.yml -f compose.cloudsql.yml restart <service>` pour ce service seulement. Redémarrer Redis remet à zéro les compteurs de limite de débit.
3. **Latence qui monte avec un processeur bas** : le pool de connexions n'est **pas** le goulot (passer de 10 à 18 n'apporte rien, [mesure du 2026-12-04](../reports/charge-k6-pool-2026-12-04.md)) ; premier suspect : Cloud SQL `db-f1-micro` (cœur partagé), sans preuve. Pas de correctif à chaud : réduire la charge.

**À ne jamais faire** : `docker compose down -v` (efface les volumes, donc les sauvegardes locales), tout redémarrer d'un coup (le rush de reconnexions des clients aggrave la panne, c'est le *thundering herd* du cours), modifier le `.env` sans le noter, corriger à la main un fichier suivi par Git sur la VM (le déploiement par la CI refuserait ensuite : dérive).

**3. Escalader.** Accuser réception sous 5 minutes (cible du cours, **aucun outil ne la mesure ici**). Sans atténuation au bout de 15 minutes : appeler la personne du domaine, Infra (Sha) pour la VM, le réseau et Cloud SQL, Messagerie (Théo) pour le code de l'API, Appels (Mathys) pour coturn.

**4. Après.** Compte rendu sans recherche de coupable dans `docs/reports/` : chronologie, cause, ce qui a mesuré l'incident (MTTD, MTTM, MTTR), correctif durable.

## Runbook : coturn indisponible

Procédure détaillée : [`infra/README.md` § Runbook court : coturn indisponible](../../infra/README.md#runbook-court--coturn-indisponible). L'essentiel :

1. **Cas le plus fréquent : la VM TURN est éteinte** (arrêt à minuit ou à la main). `gcloud compute instances list` ; la démarrer si `TERMINATED`, puis attendre que la cible `coturn` repasse à `UP`.
2. Sinon, sur la VM TURN : état du conteneur `chatisen-coturn`, journaux, ports en écoute (3478 UDP/TCP, 49152-49252 UDP), puis recréation du service.
3. Vérifier par un appel entre deux réseaux différents, en relevant le type de candidat `relay` dans `chrome://webrtc-internals` (la collecte du client devrait aussi le remonter depuis le déploiement du correctif #271 le 2026-12-04 ; non vérifié).

Effet pendant la panne : les appels directs (P2P) continuent ; les nouveaux appels qui ont besoin du relais échouent. Messagerie non touchée.

## Runbook : base Cloud SQL injoignable

Non exercé. Déclencheur : `health/ready` renvoie `postgres: down`, journaux `postgres unreachable`, ou `cloudsql-proxy` en erreur.

1. État de l'instance : `gcloud sql instances describe chatisen-pg --format="value(state)"` doit valoir `RUNNABLE`. Si elle est arrêtée (`activation_policy = NEVER`), la démarrer : `gcloud sql instances patch chatisen-pg --activation-policy=ALWAYS`. **Ne jamais l'arrêter** pour économiser : elle porte la production depuis le 2026-12-02.
2. Proxy : `... logs --tail=100 cloudsql-proxy`. Une erreur d'autorisation indique un problème de rôle (`roles/cloudsql.client` du compte `chatisen-vm`) ou de scope de la VM (Terraform, `iam.tf`).
3. Instance saine et proxy sain mais connexion refusée : vérifier `CLOUDSQL_INSTANCE` et `CLOUDSQL_PASSWORD` dans `.env` (cause de l'incident du 2026-12-02), sans les afficher : comparer leur longueur.
4. Après correction : `up -d cloudsql-proxy`, puis le runbook « API indisponible » à partir de l'étape 5.
5. Données perdues ou corrompues : runbook de restauration ci-dessus, en notant que sa section « Restaurer (incident) » est encore écrite pour la base locale (voir Limites).

**Interdit sans décision de l'équipe** : revenir sur le PostgreSQL local (retour arrière de la bascule) ; les écritures faites dans Cloud SQL depuis le 2 décembre y seraient absentes.

## Runbook : avant une démonstration ou une séance de mesure

À dérouler la veille et une heure avant. Non exercé à ce jour.

1. **Ne rien basculer** les 9 et 10 décembre (load balancer, base, déploiement non nécessaire) : règle de l'équipe.
2. **Suspendre l'arrêt automatique** de minuit si la séance le dépasse (calendrier d'instance, console), et le noter pour le réactiver après.
3. Allumer **les deux VM**, la VM TURN comprise ; vérifier `RUNNABLE` pour Cloud SQL.
4. Vérifier : `health/ready` à 200 ; Grafana accessible ; cibles `api` et `coturn` à `UP` ; aucune alerte active ; `gcloud compute backend-services get-health chatisen-web-backend --region=europe-west1` à `HEALTHY`.
5. Faire un **appel d'essai entre deux réseaux** (par exemple Wi-Fi et partage de connexion d'un téléphone) et relever le type de candidat ; depuis le réseau de la salle si possible (risque R4 : un réseau qui ne laisse sortir que le 443 bloque le relais TURN, qui n'est pas servi sur 443).
6. Avoir sous la main : la dernière sauvegarde datée (`ls -1t /backups` dans `postgres-backup`), le SHA en production, et les comptes de démonstration (hors dépôt).
7. Après la séance : réactiver l'arrêt automatique, éteindre les VM.

## Limites des runbooks et de l'exploitation

- **Un seul runbook a été exercé de bout en bout** (déployer et revenir en arrière, échec simulé compris). La restauration ne l'a été que partiellement (sur un poste, sans réouverture du service) ; les runbooks d'incident (API, Cloud SQL) jamais.
- **La section « Restaurer (incident) » du runbook de sauvegarde date d'avant Cloud SQL** : ses étapes 5 et 8 (`docker compose up -d postgres`, `psql` sur le conteneur local) visent l'ancienne base. Depuis la bascule, le conteneur `postgres-backup` sauvegarde Cloud SQL via `cloudsql-proxy` ; la restauration en production devrait viser Cloud SQL par le même proxy, ou s'appuyer sur les sauvegardes automatiques de Cloud SQL (7 conservées, restauration **jamais testée**). À réécrire et à exercer (#46).
- **Personne n'est alerté** (§ 2) et la supervision s'éteint avec la VM.
- **Restauration depuis le bucket non testée** : les sauvegardes ont une copie hors de la VM depuis le 2026-12-10 (#42), mais aucune n'a été déchiffrée et restaurée depuis cette copie.
- Ces runbooks supposent les accès IAM de l'équipe ; ils n'ont pas été suivis par quelqu'un qui ne les a pas écrits, sauf la restauration (Sha).
