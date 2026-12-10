# Copie hors de l'hôte des sauvegardes PostgreSQL chiffrées (issue #42, ADR-0027, consigne C5 : stockage dans GCP).
# Le service postgres-backup de la VM web y envoie ses fichiers .dump.age, déjà chiffrés avec la clé PUBLIQUE age :
# le bucket ne contient jamais la base en clair, ni clé privée, ni mot de passe.

resource "google_storage_bucket" "backups" {
  # Le nom contient l'identifiant du projet (unicité mondiale) : il n'est donc écrit nulle part dans le dépôt.
  name          = "${var.project_id}-chatisen-backups"
  location      = upper(var.region)
  storage_class = "STANDARD"

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  # Supprimer le bucket ne doit jamais emporter les sauvegardes avec lui.
  force_destroy = false

  # Un objet écrasé ou supprimé reste récupérable comme version archivée (règle ci-dessous).
  versioning {
    enabled = true
  }

  # Rétention : une sauvegarde passe en version archivée après backup_bucket_retention_days jours...
  lifecycle_rule {
    condition {
      age = var.backup_bucket_retention_days
    }
    action {
      type = "Delete"
    }
  }

  # ... puis disparaît backup_noncurrent_retention_days jours plus tard.
  lifecycle_rule {
    condition {
      days_since_noncurrent_time = var.backup_noncurrent_retention_days
      with_state                 = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Droit minimal du compte de la VM : créer des objets, rien d'autre. Sans lecture, liste, écrasement ni suppression,
# une VM compromise ne peut ni lire les anciennes sauvegardes ni les effacer. Rôle donné sur ce bucket seulement,
# pas sur le projet.
resource "google_storage_bucket_iam_member" "vm_backup_writer" {
  bucket = google_storage_bucket.backups.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.vm.email}"
}

output "backup_bucket" {
  description = "Nom du bucket des sauvegardes, à reporter dans BACKUP_GCS_BUCKET du .env de la VM (jamais dans le dépôt)."
  value       = google_storage_bucket.backups.name
}
