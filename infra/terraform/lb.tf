# Load balancer réseau passthrough externe régional devant la VM web (ADR-0018, option A ; consigne C3 du prof :
# l'IP publique est portée par le load balancer, pas par la VM).
# L'IP statique `chatisen-ip` (compute.tf) passe de la VM à la règle de transfert : le DNS de l'école ne change pas.
# Passthrough : le TCP arrive tel quel sur la VM, Caddy garde le TLS et Let's Encrypt, l'IP du client est conservée.
# coturn reste hors du load balancer, sur sa propre IP (turn.tf) : les paquets qu'il relaie vers les pairs ne
# porteraient pas l'adresse du load balancer.

variable "web_load_balancer" {
  description = "true : l'IP chatisen-ip est portée par le load balancer et la VM web n'a plus d'IP publique. false : retour à l'IP sur la VM (retour arrière, ou économie hors séance : la règle de transfert est facturée à l'heure)."
  type        = bool
  # false jusqu'à la bascule : un `apply` complet (par exemple celui de deploy.tf) ne doit pas couper le HTTPS par
  # surprise. Passé à true dans la PR, une fois la bascule faite (le code décrit alors l'état réel).
  default = false
}

# Sonde TCP sur le port de Caddy. Limite : elle vérifie que Caddy accepte la connexion, pas que l'API répond
# (l'alerte ApiUnavailable de Prometheus couvre ce cas).
resource "google_compute_region_health_check" "web" {
  name                = "chatisen-web-hc"
  region              = var.region
  check_interval_sec  = 10
  timeout_sec         = 5
  healthy_threshold   = 2
  unhealthy_threshold = 3

  tcp_health_check {
    port = 443
  }

  log_config {
    enable = false
  }
}

# Groupe d'instances non géré : une seule VM aujourd'hui (C7, scalabilité non prioritaire). Ajouter une VM ici
# suffira à répartir la charge, à condition de traiter les sessions Socket.IO (architecture.md § 8.1).
resource "google_compute_instance_group" "web" {
  name      = "chatisen-web-ig"
  zone      = var.zone
  instances = [google_compute_instance.web.self_link]
}

resource "google_compute_region_backend_service" "web" {
  name                  = "chatisen-web-backend"
  region                = var.region
  protocol              = "TCP"
  load_balancing_scheme = "EXTERNAL"
  health_checks         = [google_compute_region_health_check.web.id]

  backend {
    group          = google_compute_instance_group.web.id
    balancing_mode = "CONNECTION"
  }
}

# Seule ressource facturée à l'heure du load balancer. L'IP qu'elle porte n'est pas facturée en plus.
resource "google_compute_forwarding_rule" "web" {
  count                 = var.web_load_balancer ? 1 : 0
  name                  = "chatisen-web-lb"
  region                = var.region
  ip_address            = google_compute_address.web.address
  ip_protocol           = "TCP"
  ports                 = ["80", "443"]
  load_balancing_scheme = "EXTERNAL"
  network_tier          = "PREMIUM"
  backend_service       = google_compute_region_backend_service.web.id

  # L'IP doit d'abord être détachée de la VM (compute.tf) : sinon GCP refuse la règle (« address in use »).
  depends_on = [google_compute_instance.web]
}

# Sondes de santé du load balancer. La documentation Google donne 35.191.0.0/16 et 209.85.204.0/22 pour un
# backend service, et 209.85.152.0/22 pour les target pools : cette dernière est gardée par prudence (plages
# de sondes de Google, sans autre usage). Déjà couvertes par `chatisen-web` (0.0.0.0/0), décrites à part pour
# qu'un resserrement de cette règle ne coupe pas les sondes.
resource "google_compute_firewall" "lb_health_check" {
  name          = "chatisen-lb-health-check"
  network       = "default"
  description   = "Load balancer health check probes"
  direction     = "INGRESS"
  priority      = 1000
  source_ranges = ["35.191.0.0/16", "209.85.152.0/22", "209.85.204.0/22"]
  target_tags   = ["chatisen"]

  allow {
    protocol = "tcp"
    ports    = ["443"]
  }
}

# Sans IP publique, la VM web sort par Cloud NAT : images GHCR, Let's Encrypt, Microsoft Entra ID, API Google
# (Cloud SQL Auth Proxy). Les VM qui gardent une IP publique (TURN) ne passent pas par la passerelle.
resource "google_compute_router" "nat" {
  name    = "chatisen-router"
  region  = var.region
  network = "default"
}

resource "google_compute_router_nat" "nat" {
  name                               = "chatisen-nat"
  router                             = google_compute_router.nat.name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"

  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}
