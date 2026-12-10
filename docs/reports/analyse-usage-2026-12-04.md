# Rapport : analyse des données d'usage et d'exploitation (4 décembre 2026)

> Issue #28 · NFR-06 · Livrable 8 (Data and AI) · Extraction : [`scripts/usage/extract.sh`](../../scripts/usage/extract.sh) · Analyse : [`scripts/analyze_usage.py`](../../scripts/analyze_usage.py) · Tests : [`scripts/test_analyze_usage.py`](../../scripts/test_analyze_usage.py)

## En bref

Extraction de la production le 2026-12-04 à 12:04 UTC, en lecture seule et pseudonymisée, cinq questions committées avant d'ouvrir les données. Volume très faible (5 comptes, 18 messages, 23 appels) : ce sont les essais de l'équipe, pas des utilisateurs réels.

- **0 %** de données de test en base : les tests de charge suppriment leurs données, la charge se lit donc dans les rapports k6, pas en base.
- Usage **uniquement en séance** (11 h-17 h, heure de Paris), **94 %** en privé ; 4 comptes sur 5 reviennent un autre jour.
- **22 % d'échecs de négociation d'appel** (5 sur 23), aucun depuis le 2/12 à 14:49 UTC ; RTT médian 4 ms en direct, 64 ms par TURN.
- **Un seul échantillon de qualité par appel** : la production confirme le défaut #271 (corrigé par #272, pas encore vérifié par un appel).
- Deux angles morts d'exploitation : **journaux de l'API perdus à chaque déploiement** (38 min d'historique) et **Prometheus sans données 76 % du temps** (même VM, arrêtée la nuit) ; disponibilité de 98,98 % pendant les heures observées seulement.

Ces chiffres datent du 4 décembre ; aucune nouvelle extraction n'a été faite depuis.

## Objectif

Le sujet demande de collecter, structurer et analyser des données d'usage (conversations, sessions, activité) et d'exploitation (charge, erreurs, ressources) « avec des questions claires », et des résultats mesurés, pas supposés. Ce rapport pose les questions, décrit la chaîne d'extraction et de nettoyage, puis donne les chiffres obtenus sur la production.

## Questions posées avant d'ouvrir les données

Ces questions et les hypothèses associées ont été écrites et committées **avant** la première extraction (commit qui introduit ce fichier), pour ne pas choisir les questions d'après les réponses.

| | Question | Hypothèse de départ | Source |
| --- | --- | --- | --- |
| Q1 | Quelle part de l'activité enregistrée en production vient de **comptes de test automatisés** (k6, Playwright) plutôt que d'humains ? | Plus de 90 % des comptes et des messages : la prod a surtout servi aux tests de charge. | Cloud SQL |
| Q2 | **Quand et où** les humains écrivent-ils : jours, heures (Paris), conversations privées ou de groupe, concentration sur quelques conversations ? | Activité pendant les séances de cours (heures ouvrées), majoritairement en privé, très concentrée. | Cloud SQL |
| Q3 | Les comptes humains **reviennent-ils** un autre jour, et comment vivent leurs **sessions** (connexions, rafraîchissements, déconnexions, connexion Microsoft) ? Les messages sont-ils lus ? | Peu de retours hors des séances ; la connexion Microsoft reste minoritaire. | Cloud SQL |
| Q4 | Comment les **appels** sont-ils utilisés (audio ou vidéo), aboutissent-ils, combien durent-ils, et avec quelle **qualité** (RTT, gigue, pertes, part des appels relayés par TURN) ? | Peu d'appels, surtout des essais courts ; qualité bonne en direct, relais rare (VM TURN éteinte une partie du temps). | Cloud SQL |
| Q5 | Quels **taux d'erreurs** (5xx, 429) et quelles **latences** voit-on en exploitation, d'où viennent les pics de trafic, et quelle a été la **disponibilité** mesurée de l'API ? | Erreurs rares hors tests ; les pics sont les tests de charge du 2/12 ; disponibilité dégradée par les arrêts de la VM. | Journaux de l'API, Prometheus |

## Méthode

### Sources et extraction

`scripts/usage/extract.sh` est lancé **sur la VM** (SSH par IAP depuis le poste d'un membre de l'équipe, avec son compte), sans rien installer :

- **Cloud SQL**, par le conteneur `postgres-backup` qui passe déjà par le Cloud SQL Auth Proxy. Chaque requête tourne avec `default_transaction_read_only=on` : une écriture échoue (`cannot execute CREATE TABLE in a read-only transaction`, vérifié sur une base locale).
- **Journaux de l'API** (pino, `docker compose logs api`), réduits par `scripts/usage/filter_api_logs.py` à une ligne par requête : heure, méthode, route normalisée, statut, durée.
- **Prometheus** (rétention 15 jours) : `avg_over_time(up{job="api"}[1h])`, la part de chaque heure où l'API répondait au scrape.

### Protection des données

Aucune donnée personnelle ne quitte la VM : ni nom d'utilisateur, ni e-mail, ni texte de message (seulement sa **longueur**), ni adresse IP. Les identifiants sont remplacés par `md5(sel || id)` tronqué à 12 caractères, avec un **sel aléatoire tiré à chaque extraction et jamais écrit** : les pseudonymes ne sont pas reliables d'une extraction à l'autre ni aux identifiants réels. Le classement d'un compte (test ou humain) est calculé **dans la base**, si bien que le nom d'utilisateur ne sort pas. Les CSV restent sur le poste de l'opérateur, hors du dépôt ; seuls les agrégats de `results.json` sont publiés ici.

### Nettoyage

- **Comptes de test** (Q1) : `k6u_` et `k6r_` (scripts `infra/loadtest/`) ; `infratest_` ajouté après l'extraction du 4/12, sans effet sur elle puisque la base ne contenait plus de compte de test (Q1) ; `alice_`, `bob_`, `owner_` (Playwright, `apps/web/e2e/helpers.ts`), adresses réservées `example.*` (RFC 2606), et noms contenant `test`, `demo` ou `essai` (comptes créés à la main, **heuristique**). Toutes les analyses Q2 à Q4 portent sur les comptes humains seuls.
- Lignes à horodatage illisible et doublons `(conversation, seq)` retirés et comptés.
- Les requêtes HTTP émises pendant les **fenêtres des tests de charge** consignées dans [`charge-k6-2026-12-02.md`](charge-k6-2026-12-02.md) sont marquées, et les latences « d'exploitation » sont calculées hors de ces fenêtres.
- Heures exprimées en heure de Paris pour l'usage (Q2, Q3), en UTC pour l'exploitation (Q5, comme les autres rapports).

### Calculs

Bibliothèque standard Python seulement. Quantiles par **rang le plus proche**, sans interpolation. Un appel est « abouti » s'il a eu au moins deux participants ; sa durée va de `started_at` à `ended_at`. Le type de candidat ICE d'un appel est celui du **dernier** échantillon de qualité, comme la métrique `chatisen_calls_by_ice_candidate_type` de l'API. Les 9 tests unitaires de `scripts/test_analyze_usage.py` (lancés par la CI avec `python3 -m unittest discover -s scripts -p 'test_*.py'`) vérifient chaque indicateur sur un jeu construit à la main, et que le filtre de journaux retire IP, e-mails et identifiants.

### Reproduire

```bash
# Sur la VM (gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap), scripts copiés dans /tmp :
sudo bash /tmp/usage-28/scripts/usage/extract.sh /tmp/usage-28/out
# Puis, où que soient les CSV :
python3 scripts/analyze_usage.py out --output out/results.json --charts docs/reports/analyse-usage
# Graphiques seuls, depuis les agrégats publiés :
python3 scripts/analyze_usage.py --from-results docs/reports/analyse-usage/results.json --charts docs/reports/analyse-usage
```

## Résultats

**Extraction du 2026-12-04 à 12:04 UTC** (questions committées à 08:37 UTC le même jour), lancée par Théo depuis son poste (accord donné dans le fil de travail de l'issue). Sortie du script : 5 comptes, 43 lignes de sessions, 9 conversations, 18 appartenances, 18 messages, 23 appels, 13 échantillons de qualité, 309 requêtes journalisées, Prometheus joignable. Agrégats complets : [`analyse-usage/results.json`](analyse-usage/results.json) ; aucune donnée ligne à ligne n'est publiée.

**Volume très faible** : tous les pourcentages ci-dessous portent sur quelques dizaines de lignes. Ils décrivent l'usage de l'équipe pendant la construction du projet, pas une tendance.

### Q1 : part des comptes de test — hypothèse réfutée

| Indicateur | Valeur |
| --- | --- |
| Comptes (humains / test) | **5 / 0** |
| Messages, conversations, appels de comptes de test | **0 %** |
| Lignes retirées au nettoyage (horodatage illisible, doublon) | **0** |

La production ne contient **aucun** compte de test, alors que l'hypothèse en attendait plus de 90 %. Ce n'est pas un défaut du classement : les données des tests de charge ont été **supprimées après chaque tir** (127 comptes et 17 429 messages le 2/12, puis les comptes des tirs du 4/12 ; voir [`charge-k6-2026-12-02.md`](charge-k6-2026-12-02.md) § « Nettoyage » et [`charge-k6-pool-2026-12-04.md`](charge-k6-pool-2026-12-04.md)). Conséquence : la base ne garde aucune trace de la charge réellement subie ; elle se mesure dans les rapports k6, pas ici.

### Q2 : quand et où les humains écrivent — hypothèse confirmée

![Messages par jour](analyse-usage/messages-par-jour.svg)

![Messages par heure](analyse-usage/messages-par-heure.svg)

| Indicateur | Valeur |
| --- | --- |
| Messages, auteurs | **18** messages de **5** comptes (médiane 4 par compte, max 6) |
| Jours d'activité | **4** jours sur 9 (26/11, 2/12, 3/12, 4/12), dont **13 messages un jeudi** (26/11 et 3/12) |
| Heures (Paris) | uniquement entre **11 h et 17 h** ; pic à 16 h (7 messages) |
| Conversations privées / de groupe | **17 / 1** messages (94 % en privé) |
| Concentration | les 20 % de conversations les plus actives (2 sur 6) portent **61 %** des messages |
| Longueur d'un message | médiane **6** caractères, max 27 |

L'application n'est utilisée **que pendant les séances de travail**, surtout en privé, et les messages sont des messages d'essai (6 caractères en médiane). Aucun usage spontané hors séance.

### Q3 : retours et sessions — hypothèse en partie réfutée

| Indicateur | Valeur |
| --- | --- |
| Méthode de connexion | **3** mot de passe, **2** Microsoft (40 %) |
| Comptes actifs au moins 2 jours différents | **4 sur 5** (80 %) ; médiane 3 jours actifs |
| Connexions (familles de jetons) | **10**, médiane 2 par compte, max 4 |
| Rafraîchissements par connexion | médiane **2**, max **8** (jeton d'accès de 15 min : 8 rafraîchissements correspondent à environ 2 h de session si le client rafraîchit à chaque expiration) |
| Connexions entièrement révoquées | **50 %** |
| Appartenances à jour (tout lu) | **83 %** ; au plus 1 message non lu |

Contrairement à l'hypothèse, les comptes **reviennent** (80 %), mais seulement aux séances suivantes, ce que Q2 montre. La connexion Microsoft, ajoutée le 26/11, représente déjà 2 comptes sur 5. La moitié des connexions se termine par une révocation (déconnexion volontaire ou détection de réutilisation) : les deux cas ne sont pas distinguables dans la base, et l'avertissement `refresh token reuse detected` n'apparaît pas dans la fenêtre de journaux disponible (Q5).

### Q4 : appels et qualité — hypothèse en partie confirmée

| Indicateur | Valeur |
| --- | --- |
| Appels | **23** (plus que de messages), **13 vidéo / 10 audio** |
| Raison de fin | raccroché **16**, échec **5**, refusé 1, occupé 1 |
| Appels aboutis (≥ 2 participants) | **78 %** ; durée médiane **24 s**, max 54 s |
| Taux d'échec de négociation | **5 sur 23 = 22 %**, au-dessus du seuil de 20 % de l'alerte `CallNegotiationFailureRateHigh` |
| Échantillons de qualité | **13**, un seul par appel, sur 13 des 18 appels aboutis |
| Dernier candidat ICE | **host 10, relay 3** (23 % relayés par TURN), aucun `srflx` |
| RTT / gigue / pertes | médiane **6 ms / 2 ms / 0 %** ; p95 (= max à n = 13) **122 ms / 11 ms / 4,4 %** |
| RTT direct (`host`, 10 appels) contre relayé (`relay`, 3 appels) | médiane **4 ms** (max 16) contre **64 ms** (57 à 122) |
| Débit (`bitrate_kbps`) | **0 sur les 13 échantillons** |

Les appels sont des essais courts entre membres de l'équipe. Quand ils aboutissent, la qualité médiane est très bonne (6 ms de RTT : les deux postes étaient souvent sur le même réseau, d'où `host`). Les 3 appels relayés, tous du 4/12 au matin, ont un RTT **plus de dix fois supérieur** (le média fait l'aller-retour par la VM TURN en Belgique) mais restent sous 150 ms, limite de confort pour la voix (recommandation UIT-T G.114) ; avec 3 appels, ce n'est qu'un ordre de grandeur. Deux constats sont **plus utiles que les moyennes** :

1. **Un appel sur cinq a échoué à la négociation, mais aucun depuis le 2 décembre après-midi.** Les 5 échecs datent du 26/11 (3, premier jour du déploiement) et du 2/12 vers 13 h UTC (2, en moins d'une minute, ce qui aurait déclenché l'alerte de 5 minutes). Les 10 appels passés depuis le 2/12 à 14:49 UTC ont tous abouti, dont les 3 premiers appels relayés. Le lien avec l'état de la VM TURN à ces moments est plausible mais **non vérifié**.
2. **La collecte de qualité était cassée, et les données le confirment** : exactement **un échantillon par appel**, ce qui correspond au défaut #271 (minuterie inactive dans le navigateur, seul l'échantillon du raccrochage était envoyé ; chapitre 8 § 6). Le correctif (PR #272) est déployé depuis le 2026-12-04 à 11:16 UTC, mais **aucun appel n'a eu lieu depuis** dans les données extraites. Le débit toujours nul reste **inexpliqué** : il peut venir de ce même échantillon de raccrochage ou d'un autre défaut, à vérifier lors du prochain appel. Les données actuelles **ne permettent pas** de comparer les appels relayés aux appels directs (3 appels relayés), ni d'entraîner ou d'évaluer le PoC de détection d'anomalies (#25) : il faut d'abord vérifier le correctif par un appel en production.

### Q5 : erreurs, latence, disponibilité — question en partie sans réponse

| Indicateur | Valeur |
| --- | --- |
| Fenêtre couverte par les journaux de l'API | **38 min** (11:25 à 12:04 UTC le 4/12) |
| Requêtes journalisées | **309**, toutes des sondes : `GET /api/v1/health/ready` (155) et `GET /metrics` (154) |
| Erreurs 5xx, réponses 429, avertissements | **0, 0, 0** |
| Latence des sondes | `health/ready` médiane **4 ms**, p95 33 ms ; `/metrics` médiane **18 ms**, p95 78 ms |
| Heures avec des données Prometheus | **46 sur 191** (24 %) entre le 26/11 et le 4/12 |
| Disponibilité de l'API **pendant les heures observées** | **98,98 %** ; 4 heures sous 99 % |

**Les journaux de l'API ne permettent pas de répondre à Q5** : `docker compose logs` repart de zéro à chaque recréation du conteneur, soit à chaque déploiement (le dernier à 11:25 UTC). Aucune requête d'utilisateur n'est tombée dans la fenêtre. **Prometheus n'a de données que pour un quart de la période**, parce qu'il tourne sur la même VM que l'API : quand la VM est arrêtée (la nuit, volontairement, et entre le 26/11 et le 2/12), il ne mesure rien et ne peut pas distinguer un arrêt voulu d'une panne. La disponibilité de 98,98 % ne vaut donc que **pendant que la VM tournait** (environ 28 minutes d'indisponibilité cumulée sur 46 heures). Les heures observées vont de 08 h à 23 h UTC les 26/11, 2/12, 3/12 et 4/12, ce qui correspond à l'arrêt nocturne volontaire de la VM. L'heure la plus dégradée, **60 % entre 09:04 et 10:04 UTC le 2/12**, correspond exactement à la **bascule vers Cloud SQL** (API arrêtée environ 23 minutes, [`bascule-cloudsql-2026-12-02.md`](bascule-cloudsql-2026-12-02.md)) : Prometheus retrouve le même ordre de grandeur (24 minutes) indépendamment. Les autres heures sous 99 % (97 % le 2/12 pendant les tests de charge, 98,75 % le 26/11 et le 4/12) n'ont pas été rapprochées un à un d'un événement.

## Conclusions

| | Hypothèse | Résultat |
| --- | --- | --- |
| Q1 | > 90 % de données de test | **réfutée** : 0 %, les tests nettoient derrière eux |
| Q2 | usage en séance, en privé, concentré | **confirmée** : 11 h-17 h, 94 % en privé, 61 % sur 2 conversations |
| Q3 | peu de retours, Microsoft minoritaire | **en partie réfutée** : 80 % de retours, Microsoft 40 % |
| Q4 | peu d'appels, bonne qualité, relais rare | **en partie confirmée** : 23 appels, RTT médian 6 ms (64 ms relayé), 23 % relayés ; **22 % d'échecs**, tous avant le 2/12 14:49 UTC ; collecte de qualité cassée jusqu'au 4/12 |
| Q5 | erreurs rares, disponibilité dégradée par les arrêts | **sans réponse fiable** : journaux perdus à chaque déploiement, Prometheus aveugle 76 % du temps |

**Ce que l'analyse change pour l'exploitation** (propositions, non appliquées) :

1. **Conserver les journaux au-delà du conteneur** (pilote `gcplogs` ou Ops Agent vers Cloud Logging, ou au minimum un volume) : sans cela, un incident antérieur au dernier déploiement est introuvable, contrairement à ce que suppose le chapitre 12 (« tant que le conteneur garde ses journaux »).
2. **Mesurer la disponibilité depuis l'extérieur de la VM** (sonde de disponibilité Cloud Monitoring) : c'est la seule façon de chiffrer la disponibilité sur toute la période et de séparer arrêt volontaire et panne.
3. **Suivre le taux d'échec de négociation** comme indicateur d'appel, et vérifier par un appel que la collecte envoie bien plusieurs échantillons avec un débit non nul avant la campagne #25 ; puis relancer cette extraction.
4. Les questions d'exploitation (Q5) se traitent désormais mieux avec les **métriques HTTP** ajoutées par la PR #261 (`chatisen_http_requests_total`, `chatisen_http_request_duration_seconds`) qu'avec les journaux : une prochaine extraction devrait les interroger.

## Limites

- **Pas d'utilisateurs réels au sens du sujet** : les comptes « humains » sont ceux de l'équipe et de quelques essais pendant le développement. Les chiffres décrivent l'usage de la plateforme pendant sa construction, pas celui d'une promotion.
- **Classement par heuristique** : un compte de test créé à la main sous un nom ordinaire est compté comme humain ; un humain dont le nom contient « test » est exclu.
- **Journaux de l'API partiels** : `docker compose logs` ne remonte qu'à la dernière recréation du conteneur `api` (chaque déploiement en crée un nouveau) ; ici 38 minutes, sans requête d'utilisateur.
- **Très petits effectifs** : 5 comptes, 18 messages, 23 appels, 13 échantillons de qualité. Avec n = 13, le p95 est le maximum ; aucun test statistique n'a de sens.
- **Données de test supprimées avant l'analyse** : le classement des comptes de test (Q1) n'a rien eu à retirer ; il n'est éprouvé que sur la base locale et par les tests unitaires.
- **Prometheus** ne garde que 15 jours, et une heure sans point peut venir d'un arrêt de la VM entière (Prometheus compris) autant que d'une panne de l'API.
- Les mesures de qualité d'appel ne sont envoyées que pendant un appel abouti et par les clients qui les remontent.
