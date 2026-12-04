# Rapport : effet de la taille du pool PostgreSQL (4 décembre 2026)

> Issues #24, #26 · NFR-01, NFR-02 · Livrable 6 · Suite de [`charge-k6-2026-12-02.md`](charge-k6-2026-12-02.md)

## Question

Le test du 2 décembre voyait les lectures REST se dégrader au moment où les 10 connexions du pool de l'API étaient toutes ouvertes. **Le pool est-il le goulot ?** Si oui, l'agrandir doit repousser la dégradation.

## Méthode

- Production, images `sha-82cc5cd113bf`, VM web `e2-standard-2`, une instance d'API, Cloud SQL `db-f1-micro` (`max_connections` = 25, dont 3 réservées).
- Pool réglé par `DATABASE_POOL_SIZE` : **10 puis 18, deux fois chacun, en alternance** (08:26 à 08:47 UTC), API recréée à chaque changement.
- k6 (`-e PROFILE=rest`, 40 comptes) : paliers de 40 s à 20, 50, 100, 150, 200 et 300 itérations par seconde, 3 requêtes par itération. Générateur : un poste hors GCP, dans Docker.
- Relevés sur la VM environ toutes les 7 s : charge, CPU des conteneurs, connexions à la base (totales et actives). CPU de Cloud SQL par Cloud Monitoring.
- Limitation de débit désactivée pendant la campagne (accord de Sha), avec un **rétablissement automatique armé sur la VM** (40 min) ; rétablie à la fin et vérifiée (10 réponses 401 puis des 429).

## Résultats

p95 en millisecondes, par palier (itérations par seconde). Aucun échec HTTP dans les quatre passages.

| Passage | Pool | 20 | 50 | 100 | 150 | 200 | 300 | Requêtes servies | Itérations abandonnées |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 10 | 61 | 43 | 56 | 2 431 | 14 336 | 12 098 | 47 454 | 17 025 |
| 2 | 18 | 50 | 49 | 8 227 | 10 161 | 13 211 | 13 209 | 33 693 | 21 612 |
| 3 | 10 | 52 | 44 | 10 253 | 11 066 | 14 772 | 11 309 | 32 214 | 22 107 |
| 4 | 18 | 308 | 289 | 7 734 | 12 221 | 10 837 | 10 001 | 34 185 | 21 449 |

| Passage | Pool | CPU API moy. / max | CPU Caddy max | Charge max | Connexions ouvertes max | Actives max (au relevé) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 10 | 40 % / 84 % | 68 % | 2,6 | 11 | 4 |
| 2 | 18 | 26 % / 52 % | 67 % | 2,6 | 19 | 5 |
| 3 | 10 | 24 % / 69 % | 49 % | 2,3 | 11 | 5 |
| 4 | 18 | 27 % / 61 % | 52 % | 2,5 | 19 | 11 |

(Les connexions comptent celle du relevé. CPU : 100 % = un cœur.) CPU de Cloud SQL : 39 % au maximum ; l'indicateur de mémoire de Cloud SQL est resté à 100 %, y compris avant le test.

## Second générateur : depuis une VM du projet

Pour écarter le poste, mêmes paliers lancés depuis la VM TURN (`e2-medium`, même zone, vers le nom public du site), pool à 10, deux passages (08:55 à 09:05 UTC). Mêmes conditions et même rétablissement automatique ; 80 comptes de test supprimés ensuite, k6 retiré de la VM.

| Passage | 20 | 50 | 100 | 150 | 200 | 300 | Requêtes servies | Itérations abandonnées |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 14 | 13 | 15 | 1 428 | 10 681 | 12 165 | 48 207 | 16 774 |
| 2 | 12 | 11 | 11 482 | 11 663 | 13 433 | 12 710 | 29 763 | 22 923 |

(p95 en ms. Médiane de 6 à 8 ms aux paliers non saturés, contre environ 30 ms depuis le poste. CPU API au plus 77 % d'un cœur, charge au plus 2,5, 11 connexions ouvertes, 6 actives au plus.)

**Le poste n'était pas la cause** : le point de rupture est le même depuis l'intérieur de GCP, il est donc **côté serveur**. Dans les deux campagnes, le premier passage tient 100 itérations par seconde et les suivants non. **Hypothèse non testée** : le crédit de CPU de `db-f1-micro` (cœur partagé) s'épuise après une première charge, et les 39 % affichés seraient alors son plafond. Elle se testerait en refaisant ces paliers avec un type de machine Cloud SQL à cœur dédié. La génération depuis la VM passe aussi par l'adresse publique et le load balancer, qui restent dans la mesure.

## Conclusion

1. **Passer le pool de 10 à 18 n'apporte aucun gain mesurable.** L'hypothèse « le pool est le goulot » **n'est pas confirmée**. Les connexions s'ouvrent jusqu'au maximum, mais peu sont actives en même temps aux instants relevés. **Le pool reste à 10.**
2. **La dispersion entre passages identiques dépasse l'effet cherché** : à 100 itérations par seconde et pool 10, p95 de 56 ms au passage 1 et de 10 s au passage 3.
3. **Le goulot est côté serveur mais pas identifié** : le second générateur donne la même rupture. Ni le CPU de l'API ni la machine virtuelle ne saturent ; Cloud SQL (`db-f1-micro`) est le premier suspect, sans preuve.
4. Le point de rupture « 100 à 150 itérations par seconde » du 2 décembre est retrouvé, mais seulement pour un premier passage : après une charge récente, la dégradation commence dès 100.

## Limites

Deux générateurs, mais le pool n'a été comparé que depuis le poste ; deux passages par réglage ; relevés des connexions espacés (un pic bref peut échapper) ; temps de réponse non mesurés côté serveur ; mémoire de Cloud SQL non étudiée ; lectures seules (ni connexions Argon2id ni messagerie).

## Données de test

160 comptes `k6u_*` et 80 conversations créés, puis supprimés en une transaction après vérification qu'aucun autre compte n'y participait. 5 comptes restants, inchangés.
