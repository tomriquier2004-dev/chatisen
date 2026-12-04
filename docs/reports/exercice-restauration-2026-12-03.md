# Rapport : exercice de restauration par une personne (3 décembre 2026)

> Issue #46 · NFR-03 · Complète [`backup-restore-test.md`](backup-restore-test.md) (mesure automatique) · Runbook : [chapitre 12](../technical-report/12-monitoring-evaluation-operationnelle.md#runbook--sauvegarde-et-restauration-de-postgresql)

## Objectif

Vérifier qu'une sauvegarde de production se déchiffre avec la clé privée de l'équipe et se restaure, et mesurer la durée avec les gestes humains.

## Méthode

- **Opérateur** : Sha (infra). Le mécanisme de sauvegarde a été écrit par une autre personne de l'équipe.
- **Sauvegarde** : `chatisen-20261203T080338Z.dump.age` (30 823 octets), produite par la production à partir de Cloud SQL.
- **Cible** : base PostgreSQL 16 jetable en conteneur sur le poste de l'opérateur. La production n'a pas été modifiée.
- **Outil** : `restore.sh`, dans l'image `postgres-backup` déployée en production (`sha-b32b683dd3ba`).
- **Chronomètre** : de la récupération de la sauvegarde (images Docker déjà téléchargées) à la vérification des données.
- Les commandes avaient été préparées à l'avance avec un assistant IA.

## Résultats

| Mesure | Valeur |
| --- | --- |
| Durée totale (10:35:03 à 10:38:52) | **3 min 49 s** |
| Dont déchiffrement et `pg_restore` (`duration_ms`) | 0,33 s |
| Empreinte SHA-256 | vérifiée (aucun avertissement à la seconde tentative) |
| Lignes restaurées : utilisateurs, conversations, messages | 4, 7, 7 |
| Mêmes compteurs en production après l'exercice | 4, 7, 7 (aucun message postérieur à la sauvegarde) |
| Nettoyage | base, réseau et copies de la sauvegarde supprimés (poste et VM) |

## Blocages rencontrés

1. **Première connexion à la VM depuis ce poste** : `plink` demande de valider la clé d'hôte. La question non remplie, la copie n'a pas été préparée et la restauration a échoué ensuite faute de fichier.
2. **Messages trompeurs de `restore.sh`** quand le fichier n'existe pas : avertissement « no sha256 file », puis erreurs `age` et `pg_restore`. Corrigé : le script s'arrête dès le départ avec « Fichier introuvable ».
3. **Le runbook ne décrivait pas** la récupération d'une sauvegarde sur un poste. Ajouté au chapitre 12.

## Limites

- La procédure suivie **n'est pas le runbook d'incident complet** : ni arrêt de l'API, ni copie de la clé sur le serveur, ni restauration dans Cloud SQL, ni réouverture du service.
- **Le RTO réel serait plus long** : le diagnostic et le choix de la sauvegarde ne sont pas comptés, les commandes étaient prêtes et la clé privée était déjà sur le poste.
- **Base très petite** (7 messages) : la durée de `pg_restore` ne dit rien sur une grosse base (voir la mesure sur 500 000 messages).
- Un seul essai, une seule personne.
- La perte de la VM ferait perdre les sauvegardes `pg_dump`, qui restent sur le même hôte (#42).
