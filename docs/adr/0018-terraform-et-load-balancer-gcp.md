# ADR-0018 : Infrastructure as code avec Terraform et load balancer réseau GCP

- **Statut** : proposé
- **Date** : 2026-11-25
- **Auteur (domaine)** : Sha (infra)
- **Relecteur (autre domaine)** : Tom (Flex)
- **Exigences concernées** : NFR-02, NFR-03, NFR-07

> Numéro 0018 : le 0015 est réservé à Tom (seuils de blocage du pipeline de sécurité) et le 0017 au brouillon « base de données hors de la VM » (Theo). Cet ADR traite l'issue #129. Il concerne la **vue cible** du § 8.3 de [`architecture.md`](../architecture.md) ; la vue J1 (27 novembre) reste faite à la main, comme décrit dans [`infra/README.md`](../../infra/README.md).

## Contexte

- Toutes les ressources GCP (projet, VM, IP statique, règles de pare-feu, compte de service, calendrier d'arrêt) ont été créées à la main, avec `gcloud` et la console ([ADR-0012](0012-deploiement-et-hebergement.md)). NFR-07 demande un déploiement reproductible : une configuration faite à la main n'est ni relue en pull request ni rejouable.
- La vue cible ajoute des ressources : un load balancer, une VM TURN séparée (à confirmer avec le prof et Tom), des règles de pare-feu pour IAP et les sondes de santé, et peut-être Cloud NAT.
- Le 25 novembre 2026, l'équipe a décidé d'utiliser **le load balancer de GCP** et **Terraform**. Cet ADR consigne ces choix, leur coût et leurs limites.
- Selon le prof (relayé par Theo, § 8.3), coturn consomme beaucoup et peut geler Caddy : d'où l'idée d'une VM TURN séparée, qui reste **à confirmer** et que cet ADR n'engage pas.

## Options considérées

**Description de l'infrastructure**

1. **Continuer à la main** (commandes `gcloud` documentées dans `infra/README.md`) — rien à installer, mais ni relecture, ni état connu, ni détection des écarts.
2. **Terraform** (fournisseur Google) — description déclarative relue en pull request, `plan` avant chaque changement, `import` des ressources existantes, destruction ciblée d'une ressource. Un état à protéger et un outil de plus à installer.
3. **Pulumi** (TypeScript, comme le reste du dépôt) — non évalué.

**Load balancer** (tarifs lus en novembre 2026 sur la page [Tarifs du réseau](https://cloud.google.com/vpc/network-pricing#cloud-load-balancing), en dollars ; les types sont décrits d'après la connaissance générale de GCP, à confirmer dans la documentation)

- **A. Load balancer réseau passthrough externe** — transmet le TCP (web) et l'UDP (TURN) sur une même IP statique, sans terminer le TLS.
- **B. Load balancer d'application externe** — HTTP(S) seulement : inutilisable pour TURN.
- **C. Load balancer réseau proxy** — TCP seulement : pas d'UDP.
- **D. Aucun load balancer** — une IP statique propre à la VM TURN et un nom `turn.dc-ops.isen.fedyna.fr` (sous-domaine à demander au prof). Moins cher, mais pas de façade unique ni de sondes de santé.

Tarifs relevés : règles de transfert, les cinq premières, 0,025 $ par heure (je lis ce tarif comme couvrant l'ensemble des cinq premières règles, à confirmer dans le calculateur), puis 0,01 $ par heure et par règle ; données traitées 0,008 $ par Gio en entrée et autant en sortie ; IP statique attribuée à une règle de transfert : sans frais. La région `europe-west1` figure dans la liste du tableau. La page ne propose **aucun forfait mensuel** : le tarif horaire et le tarif par Gio s'additionnent.

## Décision

1. **Terraform décrit les ressources GCP de la vue cible**, dans `infra/terraform/` (à créer). La vue J1 n'est pas migrée avant le 27 novembre.
2. **Load balancer réseau passthrough externe** (option A) pour la vue cible, avec l'IP statique `chatisen-ip` portée par sa règle de transfert, où elle n'est pas facturée.
3. **Aucun état Terraform, secret ni identifiant en clair dans le dépôt** (il est public) : `.gitignore` exclut déjà `*.tfstate` et `.terraform/` ; les valeurs propres au projet passent par des variables.
4. **Points ouverts, à trancher avant le premier `apply`** : emplacement de l'état (bucket GCS ou fichier local), import des ressources créées à la main ou recréation, authentification de la CI.

## Mise en œuvre (2026-12-02)

Terraform est en service (état dans un bucket Cloud Storage, imports appliqués, Cloud SQL et VM TURN créés). **Le load balancer n'a pas été créé** : la VM TURN a sa propre IP statique, ce qui correspond à l'option D ci-dessus (sans sous-domaine : l'API annonce l'IP). L'hypothèse « coturn derrière un load balancer passthrough » n'a donc pas été testée.

## Mise en œuvre du load balancer web (2026-12-03)

Le load balancer est décrit dans [`infra/terraform/lb.tf`](../../infra/terraform/lb.tf), **pour le seul trafic web** : option A (passthrough externe régional, TCP 80 et 443) devant la VM web, option D gardée pour TURN.

- L'IP `chatisen-ip` passe de la VM à la règle de transfert `chatisen-web-lb` : **le DNS ne change pas**. Caddy garde le TLS et Let's Encrypt (le TCP arrive tel quel), l'IP du client est conservée.
- Backend service régional, groupe d'instances non géré `chatisen-web-ig` (une VM), sonde TCP 443, règle de pare-feu `chatisen-lb-health-check` pour les plages des sondes (35.191.0.0/16, 209.85.204.0/22, et 209.85.152.0/22 par prudence).
- La VM web n'a plus d'IP publique ; elle sort par **Cloud NAT** (`chatisen-router`, `chatisen-nat`) pour GHCR, Let's Encrypt, Microsoft Entra ID et les API Google.
- **coturn reste hors du load balancer**, sur sa propre IP (option D) : les paquets qu'il relaie vers les pairs, émis à son initiative, ne porteraient pas l'adresse du load balancer. Le premier point de la liste ci-dessous est donc abandonné.
- La variable `web_load_balancer` (faux par défaut jusqu'à la bascule, pour qu'un `apply` complet ne coupe pas le HTTPS par surprise) rend le load balancer réversible : à `false`, la règle de transfert est supprimée et l'IP revient sur la VM, **sans changer d'adresse**. La crainte « chaque création déplace l'IP statique » ne s'applique pas : l'IP est une ressource réservée, distincte de la règle.
- **État** : **appliqué le 2026-12-03**, bascule de 13:32:24 à 13:33:00 (heure de Paris). Coupure HTTPS mesurée : **environ 38 s** (une requête par seconde sur `/api/v1/health/ready` depuis un poste : dernière réponse 200 à 13:32:31, 8 requêtes sur 78 en échec, retour à 200 à 13:33:09). Backend `HEALTHY` à 13:33:25. Limites : mesure depuis un seul poste, à la seconde près.

## Conséquences

- **Coût fixe** : environ 0,60 $ par jour (18 $ pour 720 heures) pour la règle de transfert, plus Cloud NAT pour la VM web : 0,0014 $ par heure pour la passerelle (une VM), 0,005 $ par heure pour son IP et 0,045 $ par Gio traité ([tarifs](https://cloud.google.com/nat/pricing), lus le 2026-12-03), soit environ 4,60 $ pour 720 heures hors volume. Il court **VM éteintes** : la règle « éteinte, la VM ne coûte que son disque et son IP » de `infra/README.md` ne vaut plus tant que le load balancer existe. Le traitement des données n'égalerait ce coût fixe qu'au-delà d'environ 1 100 Gio par mois. Jusqu'au 11 décembre, l'ordre de grandeur est de 9 $, à relever dans le rapport de facturation.
- **La durée est le levier** : avec Terraform, le load balancer pourrait n'exister que pendant les mesures et les répétitions. Pratique **à valider**, car chaque création déplace l'IP statique.
- **Bascule de l'IP** : l'IP, aujourd'hui attachée à la VM, doit être détachée avant d'être attribuée à la règle de transfert, ce qui interrompt le HTTPS le temps de la bascule (TURN, sur sa propre IP, n'est pas concerné). À faire hors d'une répétition de démo.
- **Une IP statique réservée mais attribuée à rien coûte 0,01 $ par heure**, le double d'une IP sur VM (0,005 $ par heure) : la configuration doit la laisser toujours attribuée.
- **Hypothèse à mesurer** : coturn derrière un load balancer passthrough. Les paquets relayés doivent porter l'adresse du load balancer comme source ; derrière Cloud NAT, ils porteraient celle de la passerelle et pourraient être ignorés par le pair. À vérifier avec un appel relayé ; en cas d'échec, l'option D reste ouverte.
- **L'état Terraform est sensible** et sa perte oblige à tout réimporter. Une modification faite à la main (`gcloud`, console) crée un écart avec le code : une fois Terraform adopté, les changements passent par pull request.
- **La CI ne doit pas détenir de clé de compte de service durable** (règle de `infra/README.md`) ; le mécanisme d'authentification reste à concevoir.
- **Cet ADR n'engage ni la VM TURN séparée, ni la base chez Supabase** (ADR-0017) : ces deux points attendent l'avis du prof et de Tom.
- **À revoir** si le test coturn échoue, si le coût devient un problème, ou si le prof refuse la séparation de coturn.

## À vérifier avant de passer à « accepté »

- [x] ~~Un appel relayé par TURN passe, coturn étant derrière le load balancer.~~ Abandonné le 2026-12-03 : TURN garde sa propre IP (option D), seul le web passe par le load balancer.
- [x] Emplacement de l'état Terraform décidé et documenté : bucket Cloud Storage versionné, nom passé à `terraform init` ([`infra/terraform/README.md`](../../infra/terraform/README.md)).
- [x] Ressources existantes importées, `terraform plan` sans changement : « 5 to import, 0 to add, 0 to change, 0 to destroy » le 26/11/2026 (#160).
- [x] Bascule de l'IP testée, durée de l'interruption mesurée : environ 38 s le 2026-12-03 (procédure : [`infra/terraform/README.md`](../../infra/terraform/README.md#load-balancer-lbtf)).
- [ ] Sorties de la VM web par Cloud NAT vérifiées (tirage d'image, connexion Microsoft, renouvellement Let's Encrypt). Le 2026-12-03 : sortie vers ghcr.io vérifiée depuis la VM ; restent la connexion Microsoft et le renouvellement Let's Encrypt.
- [ ] Coût du load balancer relevé dans le rapport de facturation et joint au chapitre 12.
- [x] Règle d'extinction de `infra/README.md` corrigée au moment où le load balancer est créé.
- [ ] Avis du prof et de Tom sur la VM TURN séparée.
