# ADR-0024 : Accès public aux interfaces Grafana et Prometheus via Caddy

- **Statut** : proposé
- **Date** : 2026-12-03
- **Auteur (domaine)** : Mathys (exploitation)
- **Relecteurs (autres domaines)** : Sha (infra), Tom (Flex)
- **Exigences concernées** : NFR-04, NFR-07
- **Décision remplaçant** : ADR-0016 § 4, pour l'accès aux interfaces Grafana et Prometheus uniquement

## Contexte

L'ADR-0016 § 4 retenait initialement des interfaces Grafana et Prometheus non exposées à Internet, accessibles par tunnel SSH. En production, cet accès est peu pratique depuis un téléphone et pour consulter rapidement les tableaux de bord. L'équipe a donc choisi de rendre les deux interfaces accessibles depuis le nom d'hôte existant, sans demander de sous-domaine ni ouvrir de port GCP supplémentaire.

Cette évolution ne rend pas les ports des conteneurs directement publics : Caddy reste l'unique point d'entrée HTTP(S). Les ports hôte Grafana (3000) et Prometheus (9090) restent liés à `127.0.0.1`.

## Options considérées

1. **Conserver uniquement le tunnel SSH** : surface d'attaque minimale, mais accès opérateur moins pratique depuis un appareil mobile et nécessité d'établir le tunnel.
2. **Exposer les interfaces via Caddy, avec authentification** : accès HTTPS sur le nom existant, sans nouveau port ni sous-domaine ; surface d'attaque publique plus large, à compenser par une authentification forte et une maintenance régulière.
3. **Créer des sous-domaines dédiés** : séparation des noms d'hôte, mais nécessite des modifications DNS et de certificats sans bénéfice déterminant pour cette petite stack.

## Décision

1. **Caddy reste l'unique ingress public** et publie les interfaces sur le nom existant :
   - `https://dc-ops.isen.fedyna.fr/grafana/` vers `grafana:3000` ;
   - `https://dc-ops.isen.fedyna.fr/prometheus/` vers `prometheus:9090`.
2. **Grafana** est configuré pour le sous-chemin avec `GF_SERVER_ROOT_URL=https://dc-ops.isen.fedyna.fr/grafana/` et `GF_SERVER_SERVE_FROM_SUB_PATH=true`. L'authentification native Grafana est conservée et les inscriptions restent désactivées (`GF_USERS_ALLOW_SIGN_UP=false`). Aucun accès anonyme n'est prévu.
3. **Prometheus** est configuré avec `--web.external-url=https://dc-ops.isen.fedyna.fr/prometheus/` et `--web.route-prefix=/`. Caddy retire le préfixe public avec `handle_path` et applique Basic Auth avant de transmettre les requêtes à Prometheus. L'identifiant et le hash du mot de passe sont fournis à Caddy par le `.env` non versionné ; le hash bcrypt est entouré de guillemets simples dans ce fichier pour empêcher l'interpolation des caractères `$` par Compose. Aucun secret n'est commité. Le flag `--web.enable-lifecycle` est volontairement absent : les endpoints d'arrêt/rechargement à distance restent désactivés.
4. **La communication Grafana → Prometheus reste interne** : la datasource provisionnée utilise `http://prometheus:9090`, via le réseau Docker `chatisen-observability`. Elle ne passe ni par le domaine public ni par Caddy.
5. **Aucun port GCP supplémentaire n'est ouvert.** Les ports hôte 3000 et 9090 restent liés à `127.0.0.1`. Caddy, Grafana, Prometheus et l'API partagent le réseau Docker `chatisen-observability` ; Loki et les métriques coturn ne sont pas publiés par ces routes.
6. L'accès par tunnel SSH aux ports locaux est conservé comme procédure de secours lorsque Caddy ou le DNS est indisponible.

## Conséquences et risques

- Les pages de connexion sont accessibles publiquement : cela augmente la surface d'attaque par rapport au tunnel SSH. Les identifiants doivent être uniques et robustes ; les images Grafana/Prometheus/Caddy doivent être mises à jour et les journaux surveillés.
- Prometheus est protégé par Basic Auth au niveau de Caddy. La route de redirection `/prometheus` vers `/prometheus/` ne renvoie aucune donnée ; toutes les routes applicatives sous `/prometheus/*` passent par l'authentification.
- Grafana s'appuie sur son authentification native. Les inscriptions sont désactivées ; les comptes et mots de passe administrateurs doivent être contrôlés. L'authentification multifacteur ou un SSO pourront être étudiés si l'usage s'élargit.
- HSTS, `nosniff`, `X-Frame-Options: DENY` et la politique Referrer-Policy restent appliqués globalement par Caddy. La CSP stricte du client ChatISEN (`script-src 'self'`) est limitée aux routes de l'application et exclut explicitement `/grafana` et `/prometheus`, dont les interfaces chargent leurs propres ressources. Toute évolution de ces routes ou des en-têtes doit être retestée après mise à jour des images.
- La datasource interne utilise HTTP sur le réseau Docker privé. Ce trafic ne traverse pas Internet ; le réseau Docker constitue la frontière de confiance entre les conteneurs de supervision.
- L'accès public n'implique pas que les métriques soient publiques : Prometheus reste protégé par Basic Auth et les ports 9090/3000 ne sont pas directement publiés sur une interface réseau publique.

## Vérifications réalisées

- [x] Caddy redirige `/grafana/` vers la page de connexion Grafana (HTTP 302).
- [x] Prometheus renvoie HTTP 401 sans authentification sur `/prometheus/`.
- [x] L'API Prometheus répond avec `status: success` après authentification.
- [x] Les ressources JavaScript et CSS de Prometheus sont servies par Caddy (HTTP 200).
- [x] La datasource provisionnée est `http://prometheus:9090`.
- [x] Grafana et Prometheus sont membres du réseau Docker `chatisen-observability`.
- [x] Depuis le conteneur Grafana, `http://prometheus:9090/-/healthy` renvoie `Prometheus Server is Healthy.`
- [x] Les cibles Prometheus API, coturn et Prometheus ont été vérifiées `UP`.
- [ ] Safari mobile : l'API et les ressources statiques répondent, mais une page blanche a été observée après connexion. Le rendu complet de l'interface n'est donc pas considéré comme validé et reste à diagnostiquer.

## À revoir

Revoir cette décision si l'interface devient accessible à un public plus large, si des incidents d'authentification apparaissent, si un SSO/MFA est introduit, ou si les interfaces peuvent être restreintes à un VPN ou à une liste d'adresses IP sans gêner l'exploitation.
