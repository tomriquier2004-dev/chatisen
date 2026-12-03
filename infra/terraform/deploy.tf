# Identité du déploiement depuis GitHub Actions (ADR-0025) : fédération OIDC, aucune clé de compte de service.

variable "github_repository" {
  description = "Dépôt GitHub autorisé à déployer, sous la forme propriétaire/nom."
  type        = string
  default     = "tomriquier2004-dev/chatisen"
}

variable "github_repository_id" {
  description = "Identifiant numérique du dépôt : un dépôt recréé sous le même nom n'hérite pas de l'accès."
  type        = string
  default     = "1468495476"
}

resource "google_project_service" "deploy" {
  for_each           = toset(["iam.googleapis.com", "iamcredentials.googleapis.com", "sts.googleapis.com"])
  service            = each.value
  disable_on_destroy = false
}

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "chatisen-github"
  depends_on                = [google_project_service.deploy]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
  }

  # Seul un job de ce dépôt, sur main et dans l'environnement « prod » (donc approuvé), obtient un jeton.
  attribute_condition = "assertion.repository_id == '${var.github_repository_id}' && assertion.ref == 'refs/heads/main' && assertion.environment == 'prod'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "deployer" {
  account_id   = "chatisen-deployer"
  display_name = "Deploiement GitHub Actions"
}

resource "google_service_account_iam_member" "deployer_wif" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repository}"
}

# SSH par IAP, avec sudo (docker), sur la seule VM web.
resource "google_iap_tunnel_instance_iam_member" "deployer" {
  zone     = var.zone
  instance = google_compute_instance.web.name
  role     = "roles/iap.tunnelResourceAccessor"
  member   = google_service_account.deployer.member
}

resource "google_compute_instance_iam_member" "deployer" {
  for_each      = toset(["roles/compute.osAdminLogin", "roles/compute.viewer"])
  zone          = var.zone
  instance_name = google_compute_instance.web.name
  role          = each.value
  member        = google_service_account.deployer.member
}

# Exigé par OS Login quand la VM porte un compte de service.
resource "google_service_account_iam_member" "deployer_uses_vm_sa" {
  service_account_id = google_service_account.vm.name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deployer.member
}

# `gcloud compute ssh` lit les métadonnées du projet : ce seul droit, pas un rôle de lecture sur tout le projet.
resource "google_project_iam_custom_role" "deploy_project_get" {
  role_id     = "chatisenDeployProjectGet"
  title       = "ChatISEN deploiement : lecture du projet"
  permissions = ["compute.projects.get"]
}

resource "google_project_iam_member" "deployer_project_get" {
  project = var.project_id
  role    = google_project_iam_custom_role.deploy_project_get.name
  member  = google_service_account.deployer.member
}

output "deploy_wif_provider" {
  description = "Secret GCP_WIF_PROVIDER de l'environnement GitHub prod."
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "deploy_service_account" {
  description = "Secret GCP_DEPLOY_SA de l'environnement GitHub prod."
  value       = google_service_account.deployer.email
}
