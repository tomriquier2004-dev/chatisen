# 11. Évaluation et optimisation des performances

> Statut : 🟠 rédigé le 2026-12-02, complété le 2026-12-04. **L'hypothèse du pool PostgreSQL a été testée et n'est pas confirmée** ([mesure du 4 décembre](../reports/charge-k6-pool-2026-12-04.md)) ; le goulot est côté serveur (confirmé depuis un second générateur) mais non identifié. Reste : test avec un Cloud SQL à cœur dédié, relecture par un autre domaine.

## Ce que ce chapitre établit

- Les **mesures** : méthode, conditions, résultats, limites.
- Les **goulots** relevés et ce qui est prouvé ou seulement supposé.
- La **consommation de ressources** sous charge.
- Les décisions d'optimisation **justifiées par une mesure**, et celles qui ne le sont pas encore.

## 1. Ce qu'on mesure et pourquoi

| Axe | Question | Exigence |
| --- | --- | --- |
| Client | combien de JavaScript livre-t-on au navigateur ? | NFR-01 |
| API et base | à partir de quelle charge la production se dégrade-t-elle, et quelle est la marge pour l'usage prévu ? | NFR-02 |
| Relais TURN | le relais tient-il le débit d'un appel ? | FR-09, FR-10 |
| Sauvegarde | combien de temps pour restaurer ? | NFR-03 |

**Deux types de test à ne pas confondre.** Le test de **rupture** pousse volontairement le système jusqu'à ce qu'il se dégrade : il donne une limite, pas un usage. Le profil **réaliste** modélise une classe : il dit si la marge est suffisante.

## 2. Le client : poids du bundle

Mesure à fonctionnalité égale ([`bundle-preact-vs-react.md`](../reports/bundle-preact-vs-react.md), ADR-0002) :

| Variante | JS minifié | JS gzip |
| --- | --- | --- |
| Preact 11.2.0 | 14,6 kB | 6,3 kB |
| React 19.3.1 et react-dom | 220,1 kB | 68,9 kB |

React pèse environ **11 fois plus** compressé. Le client ChatISEN complet (connexion, chat, Socket.IO, validation) pèse **146,5 kB minifié, soit 43,3 kB gzip** (mesure de la PR #89, **non refaite** sur la version actuelle). Cette mesure justifie le choix de Preact.

## 3. L'API en production : test de rupture

Rapport complet, avec ses limites : [`charge-k6-2026-12-02.md`](../reports/charge-k6-2026-12-02.md). Script : [`infra/loadtest/chatisen.js`](../../infra/loadtest/chatisen.js).

**Conditions.** Production (VM web `e2-standard-2`, une instance d'API, Redis, Cloud SQL `db-f1-micro`, pool de connexions de l'API à 10), images `sha-5abdda23dd9a`. Générateur k6 **hors de l'hôte testé**, sur un poste (sa bande passante n'est pas mesurée). **La limitation de débit a été désactivée le temps des tests** (sur accord de l'équipe) : sans cela, une seule adresse IP bute sur 10 inscriptions par heure et 20 connexions par minute, et on mesurerait le limiteur au lieu de l'application. Elle a été rétablie et vérifiée après chaque exécution.

**Méthode.** Jetons obtenus une fois, puis lectures REST par paliers de 40 s à 20, 50, 100, 150, 200 et 300 itérations par seconde (3 requêtes par itération : `users/me`, `conversations`, `health/ready`), puis connexions de 2 à 40 par seconde, puis 100 clients Socket.IO envoyant un message par seconde.

**Résultats** (lectures REST) :

| Requêtes/s | p50 | p95 | p99 | Échecs | CPU API moy. | CPU Caddy max | Charge système max |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 60 | 32 ms | 54 ms | 82 ms | 0 % | 23 % | 18 % | 0,41 |
| 150 | 29 ms | 50 ms | 73 ms | 0 % | 37 % | 19 % | 0,54 |
| 300 | 30 ms | 158 ms | 362 ms | 0 % | 50 % | 34 % | 1,95 |
| 450 | 30 ms | 448 ms | **7,2 s** | 0,07 % | 59 % | 41 % | 2,94 |
| 600 | **2,7 s** | **10,0 s** | 10,7 s | 0 % | 29 % | 71 % | 2,87 |
| 900 | **4,5 s** | **11,5 s** | 11,8 s | 0 % | 23 % | 39 % | 3,48 |

(CPU : 100 % = un cœur ; la VM en a deux. 16 186 itérations ont été abandonnées au total, la cible de débit n'étant plus tenue aux paliers de 600 et 900 requêtes par seconde.)

- **Connexions** (Argon2id) de 2 à 40 par seconde : p95 157 ms, 0 % d'échec.
- **Messagerie**, 100 clients à un message par seconde pendant 60 s : **5 800 messages sur 5 800 acquittés**, délai médian 36 ms, p95 96 ms, p99 162 ms, 0 échec WebSocket.

**Point de rupture de la lecture REST : entre 300 et 450 requêtes par seconde.** Au-delà, les requêtes sont mises en file d'attente (latence de plusieurs secondes) plutôt que rejetées.

## 4. Où ça sature : ce qui est prouvé et ce qui est supposé

| Affirmation | Statut | Appui |
| --- | --- | --- |
| Le processeur de l'API **n'est pas** le goulot en lecture | mesuré | CPU API moyen de 23 à 29 % aux paliers qui se dégradent |
| Cloud SQL **n'est pas** saturé en CPU | mesuré | maximum 39 % (10:35 UTC) |
| Les 10 connexions du pool de l'API sont **toutes utilisées** pendant la dégradation | mesuré | `num_backends` côté Cloud SQL : 10 de 10:34 à 10:36 UTC (pendant la dégradation), 1 hors test |
| **Le pool de 10 connexions est la cause** de la dégradation | **non confirmée** | pool 10 contre 18, deux passages chacun : aucun gain ([mesure du 4 décembre](../reports/charge-k6-pool-2026-12-04.md)) |
| La charge système dépasse 2 (2,9 à 3,5) sur une VM à 2 vCPU | mesuré | Caddy (TLS) et le noyau comptent aussi |

**Première exécution écartée.** Un premier essai mêlait des connexions Argon2id aux lectures (chaque client se reconnectait) et concluait à une saturation du processeur de l'API (jusqu'à 188 %). La seconde exécution, avec des jetons obtenus une fois, **infirme** cette conclusion pour la lecture seule. Le premier rapport le dit ; ses chiffres de capacité ne doivent pas être cités.

## 5. Profil d'usage réaliste

Script [`infra/loadtest/realiste.js`](../../infra/loadtest/realiste.js) : **40 utilisateurs connectés** pendant 4 minutes, chacun avec une WebSocket ouverte, **un message toutes les 15 à 25 s**, sa liste de conversations relue **toutes les 5 s** et son historique toutes les 30 s. **Limitation de débit active**, comme en production.

| Mesure | Résultat |
| --- | --- |
| Liste des conversations | médiane 40 ms, **p95 118 ms**, p99 177 ms |
| Historique | médiane 66 ms, **p95 125 ms**, p99 230 ms |
| Messages envoyés / acquittés | **408 / 408** |
| Délai d'acquittement | médiane 37 ms, **p95 53 ms**, p99 67 ms |
| Échecs HTTP et WebSocket | **0** |
| Débit | **≈ 5 requêtes par seconde** |

**Conclusion** : une classe de 40 personnes génère environ **5 requêtes par seconde**, soit près de **cent fois moins** que le point de rupture mesuré, sans aucune dégradation (p95 inférieur à 130 ms). Pour l'usage prévu, la capacité de la configuration actuelle est très largement suffisante. Cette conclusion vaut pour ce modèle d'usage ; il n'a pas été validé auprès de vrais utilisateurs.

**Le risque est ailleurs** : avec la limitation active, 40 comptes qui se connectent **depuis la même adresse IP**, à raison d'une par seconde, donnent **20 réussites et 20 refus** (429, `Retry-After` 41 s). Une classe derrière l'adresse unique de l'établissement ne passerait pas (limite de 20 connexions par minute et par IP, 10 inscriptions par heure). C'est le résultat le plus utile de la campagne pour la démonstration.

## 6. Relais TURN et consommation de ressources

**Relais TURN** ([`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md)), depuis un poste hors GCP : 20 messages sur 20 échangés par le relais, **0 perte**, délai aller-retour moyen **23 ms** en UDP ; **0 perte** à 300 Ko/s (2,4 Mbit/s) par client ; **19 % de perte** à 1 200 Ko/s (9,6 Mbit/s). La cause de cette perte n'est pas isolée (plafond `max-bps` de coturn ou liaison montante du poste). Un appel vidéo (1 à 2,5 Mbit/s) reste dans la zone sans perte.

**Consommation sous charge** (VM web) :

| Conteneur | CPU max | Mémoire max |
| --- | --- | --- |
| API | 87 % (rupture REST), 132 % (connexions) | 236 à 259 Mio selon l'exécution |
| Caddy | 71 % | 196 Mio |
| Redis | 11 % | 23 Mio |
| Cloud SQL Auth Proxy | 22 % | 19 Mio |

La mémoire est très loin de la limite (8 Go) : la VM est dimensionnée large pour sa mémoire, et c'est le **calcul partagé entre Caddy, l'API et le noyau** qui limite.

**Sauvegarde** ([`backup-restore-test.md`](../reports/backup-restore-test.md), CI) : sur une base de 500 000 messages, sauvegarde chiffrée de 34 Mio en 2,9 s, **restauration en 2,4 s** (RTO technique, base de test, pas la production).

## 7. Décisions d'optimisation

| Décision ou piste | Justifiée par une mesure ? |
| --- | --- |
| Client en **Preact** plutôt que React | **oui** : 11 fois moins de JavaScript compressé (§ 2) |
| Limitation de débit vérifiée **avant** le hachage Argon2id (une requête refusée ne coûte presque rien) | conception, **non mesurée** isolément ; le test de connexion montre que 40 connexions par seconde passent sans dégradation |
| HTTP/3 désactivé (l'UDP 443 n'est pas ouvert) | non, décision de configuration |
| **Pool PostgreSQL gardé à 10** | **oui** : 18 connexions n'apportent rien ([mesure du 4 décembre](../reports/charge-k6-pool-2026-12-04.md)) |
| Réduire le nombre de requêtes SQL par appel de la liste des conversations et de `health/ready` | **à mesurer d'abord** |
| Passer Cloud SQL à `db-g1-small`, ou deux instances d'API derrière le même Redis | Cloud SQL est le premier suspect, à tester avant de décider (ADR-0011 ouvert) |

**Expérience réalisée le 2026-12-04** ([mesure du 4 décembre](../reports/charge-k6-pool-2026-12-04.md)) : `max_connections` de `db-f1-micro` vaut 25. Les mêmes paliers depuis une VM du projet donnent la même rupture : le poste n'est pas en cause. **Expérience suivante** : les refaire avec un Cloud SQL à cœur dédié, avec les temps de réponse relevés côté serveur.

## 8. Limites

- **Un seul générateur sur un poste** : sa bande passante et ses connexions n'ont pas été mesurées.
- **Une exécution par configuration**, sans répétition : pas d'écart-type ; paliers de 40 s, régime établi non garanti.
- **Données simples** : chaque compte n'avait qu'une conversation et peu d'historique ; les requêtes d'un utilisateur réel sont plus lourdes.
- **L'audio et la vidéo des appels ne passent pas par l'API** : ils ne sont pas dans la charge de l'API, seulement dans les tests TURN.
- **Version testée** : images `sha-5abdda23dd9a`, plus anciennes que la production du 02/12 (règles de mot de passe, correctifs de sécurité) ; les mesures n'ont pas été refaites sur la version actuelle.
- **Cloud SQL** observé sur un seul indicateur de CPU et de connexions.

## Reproduire

```powershell
docker run --rm -v "${PWD}/infra/loadtest:/s" grafana/k6 run -e USERS=40 -e BASE_URL=https://dc-ops.isen.fedyna.fr /s/chatisen.js
```

Le test de rupture exige de désactiver la limitation de débit le temps de l'essai : à ne faire que sur accord de l'équipe, avec un rétablissement vérifié ([`infra/loadtest/README.md`](../../infra/loadtest/README.md)). Le profil réaliste se lance avec `realiste.js` et la limitation **active** (`-e REUSE=1`).
