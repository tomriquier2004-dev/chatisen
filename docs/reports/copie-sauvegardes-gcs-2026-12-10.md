# Mise en service de la copie des sauvegardes vers Cloud Storage (2026-12-10)

> Issue #42 · NFR-03, NFR-04, NFR-07 · [ADR-0027](../adr/0027-copie-des-sauvegardes-vers-cloud-storage.md) · PR #355

## Ce qui a été fait (heures UTC)

1. Bucket et rôle `roles/storage.objectCreator` créés par un `terraform apply` ciblé (2 ajouts, 0 changement, 0 suppression), puis PR #355 relue et fusionnée.
2. `BACKUP_GCS_BUCKET` ajouté au `.env` de la VM (copie du fichier gardée à côté).
3. Déploiement par la CI du commit `fb87574` (workflow `Deploy`, approuvé par Sha), terminé à 15:12.

## Résultats

| Vérification | Résultat |
| --- | --- |
| Journal de `postgres-backup` | une sauvegarde au démarrage, puis `backup_offsite_succeeded` pour les 17 sauvegardes locales, aucun `backup_offsite_failed` |
| Contenu du bucket | 34 objets (17 dumps chiffrés et leurs 17 sommes), 569 Kio |
| Dernier dump retéléchargé sur un poste | somme SHA-256 correcte, en-tête `age-encryption.org/v1` |
| Site après le déploiement | `health/ready` à 200 |

## Non fait et limites

- **Restauration depuis le bucket non testée** : le dump retéléchargé n'a pas été déchiffré ni restauré (la clé privée age n'a pas été utilisée). Le critère correspondant de #42 n'est donc pas rempli ; l'issue est fermée sur décision de Théo.
- Un seul passage observé : l'envoi périodique (toutes les 6 h) et le rattrapage après un échec réel n'ont pas été observés en production.
- Personne n'est alerté d'un échec d'envoi (aucun destinataire d'alerte).
- Même projet et même région que le reste : la perte du projet ou de la région n'est pas couverte.
