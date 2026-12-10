# ADR-0027 : Copie hors de l'hôte des sauvegardes vers un bucket Cloud Storage

- **Statut** : proposé
- **Date** : 2026-12-10
- **Auteur (domaine)** : Théo (messagerie), pour le compte de l'infra
- **Relecteur (autre domaine)** : Sha (infra), relu et approuvé le 2026-12-10 (PR 355) ; reste « proposé » tant que la restauration depuis le bucket n'est pas testée
- **Exigences concernées** : NFR-03, NFR-04, NFR-07
- **Issue** : #42 · consigne C5 de [`prof-qa.md`](../prof-qa.md) (stockage dans GCP)

## Contexte

Les dumps chiffrés (`postgres-backup`, issue #9) restent dans le volume `pg-backups` de la VM web : la perte de la VM ou de son disque les emporte. Cloud SQL a ses propres sauvegardes quotidiennes, mais elles disparaissent avec le projet Cloud SQL et ne sont pas chiffrées par une clé que l'équipe seule détient.

## Options considérées

1. **Bucket Cloud Storage, envoi par `postgres-backup`** : dans GCP (C5), identité de la VM sans clé, fichier déjà chiffré par age. Même projet GCP : ne protège pas contre la perte du projet.
2. **Copie régulière sur un poste de l'équipe** : hors de GCP, contraire à C5, manuelle.
3. **Export Cloud SQL vers un bucket** : géré, mais en clair côté application (chiffrement Google seulement) et ne couvre pas le PostgreSQL local d'un retour arrière.
4. **Instantanés du disque de la VM** : restaurent la machine entière, pas la base seule.

Pour l'envoi : **SDK `gcloud`** dans l'image (simple à écrire, mais plusieurs centaines de Mo et un Python de plus à faire passer au scan Trivy) ou **API JSON par `curl`** avec le jeton du serveur de métadonnées (quelques dizaines de lignes, testables avec un faux serveur).

## Décision

Option 1, envoi par `curl` ([`infra/backup/offsite.sh`](../../infra/backup/offsite.sh)).

- Bucket en `europe-west1`, accès uniforme, accès public interdit, versioning, `force_destroy = false` et `prevent_destroy` ([`storage.tf`](../../infra/terraform/storage.tf)).
- Le compte `chatisen-vm` reçoit `roles/storage.objectCreator` **sur ce bucket seulement** : ni lecture, ni liste, ni écrasement, ni suppression.
- Rétention : 30 jours, puis 7 jours en version archivée. Plus long que les 7 jours locaux, pour pouvoir revenir avant une corruption découverte tard ; borné, car les dumps contiennent des données personnelles.
- L'envoi a lieu après la sauvegarde locale. Son échec ne la supprime pas et ne la compte pas comme ratée : journal `backup_offsite_failed`, conteneur `unhealthy` après deux intervalles sans envoi complet, et nouvel essai au passage suivant pour tout fichier non encore envoyé.
- Désactivé tant que `BACKUP_GCS_BUCKET` est vide : le code peut être déployé avant la création du bucket.

## Conséquences

- La perte de la VM ne fait plus perdre les sauvegardes, (copie en service depuis le 2026-12-10, [rapport](../reports/copie-sauvegardes-gcs-2026-12-10.md)).
- Restaurer depuis le bucket demande un compte qui peut lire les objets (`roles/storage.objectViewer`) **et** la clé privée age : la VM n'a ni l'un ni l'autre.
- Lecture : par les liaisons par défaut du bucket, les Lecteurs, Éditeurs et Propriétaires du projet peuvent aussi télécharger les dumps (chiffrés).
- La suppression réversible (*soft delete*) par défaut de Cloud Storage, 7 jours, s'ajoute à la rétention : un dump supprimé peut rester récupérable jusqu'à environ 44 jours.
- Limites assumées : même projet et même région que le reste (ni la perte du projet, ni celle de la région ne sont couvertes) ; un administrateur du projet peut supprimer les objets ; pas de verrou de rétention (il interdirait de supprimer des données personnelles à la demande) ; tout conteneur de la VM peut obtenir le jeton de son compte et donc **créer** des objets dans le bucket ; personne n'est alerté d'un échec (aucun destinataire d'alerte).
- Coût : quelques dumps de petite taille, négligeable à l'échelle du crédit (non mesuré).
