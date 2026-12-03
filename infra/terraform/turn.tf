# VM dédiée à coturn (ADR-0019, consigne C2 du prof : séparer le flux TURN du flux Caddy).
# Aucune IP ni identifiant de projet en clair (dépôt public) : l'adresse sort par `terraform output`.

variable "turn_machine_type" {
  description = "Type de machine de la VM TURN. e2-medium : plus de mémoire et de CPU de base qu'e2-small (marge, non mesurée sous charge)."
  type        = string
  default     = "e2-medium"
}

resource "google_compute_address" "turn" {
  name         = "chatisen-turn-ip"
  region       = var.region
  address_type = "EXTERNAL"
  network_tier = "PREMIUM"
}

# Compte de service dédié, sans aucun rôle IAM : coturn n'a besoin d'aucune API Google.
resource "google_service_account" "turn" {
  account_id   = "chatisen-turn"
  display_name = "VM TURN (coturn)"
}

resource "google_compute_instance" "turn" {
  name         = "chatisen-turn"
  zone         = var.zone
  machine_type = var.turn_machine_type

  # Changer de type de machine impose un arrêt : sans cette option, Terraform refuse de le faire.
  allow_stopping_for_update = true
  tags                      = ["chatisen-turn"]
  resource_policies         = [google_compute_resource_policy.nightly_stop.self_link]

  metadata = {
    enable-oslogin = "TRUE"
  }

  # Docker Engine et le plugin Compose, depuis le dépôt apt officiel de Docker. Idempotent : sans effet si Docker
  # est déjà installé. Exécuté à chaque démarrage, il ne touche pas à /srv ni aux conteneurs.
  metadata_startup_script = <<-SCRIPT
    #!/bin/bash
    set -eu
    if ! command -v docker >/dev/null 2>&1; then
      apt-get update
      apt-get install -y ca-certificates curl gnupg
      install -m 0755 -d /etc/apt/keyrings
      curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
      chmod a+r /etc/apt/keyrings/docker.asc
      echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
      apt-get update
      apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
    fi
  SCRIPT

  boot_disk {
    auto_delete = true

    initialize_params {
      image = "debian-cloud/debian-12"
      size  = 20
      type  = "pd-balanced"
    }
  }

  network_interface {
    network    = "default"
    subnetwork = "default"
    stack_type = "IPV4_ONLY"

    access_config {
      nat_ip       = google_compute_address.turn.address
      network_tier = "PREMIUM"
    }
  }

  scheduling {
    automatic_restart   = true
    on_host_maintenance = "MIGRATE"
    preemptible         = false
    provisioning_model  = "STANDARD"
  }

  service_account {
    email  = google_service_account.turn.email
    scopes = ["https://www.googleapis.com/auth/logging.write", "https://www.googleapis.com/auth/monitoring.write"]
  }

  shielded_instance_config {
    enable_integrity_monitoring = true
    enable_secure_boot          = false
    enable_vtpm                 = true
  }

  lifecycle {
    # L'image de démarrage ne sert qu'à la création : une image Debian plus récente ne doit pas recréer la VM.
    ignore_changes = [boot_disk[0].initialize_params]
  }
}

output "turn_internal_ip" {
  description = "Adresse privée de la VM TURN (TURN_METRICS_BIND_IP, cible Prometheus 9641)."
  value       = google_compute_instance.turn.network_interface[0].network_ip
}

output "turn_external_ip" {
  description = "Adresse publique de la VM TURN (TURN_EXTERNAL_IP de infra/coturn/.env, TURN_URLS de l'API)."
  value       = google_compute_address.turn.address
}
