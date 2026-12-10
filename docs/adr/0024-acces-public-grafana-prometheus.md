# ADR-0024 : Accès public à Grafana et accès privé à Prometheus

- **Statut** : accepté (2026-12-10, après vérification en production)
- **Date** : 2026-12-03
- **Auteur (domaine)** : Mathys (exploitation)
- **Relecteurs (autres domaines)** : Sha (infra), Tom (Flex)
- **Exigences concernées** : NFR-04, NFR-07
- **Décision** : remplace la proposition initiale d'exposer les deux interfaces via Caddy ; précise l'ADR-0016 § 4 pour la supervision.

## Contexte

L'accès aux tableaux de bord Grafana depuis un navigateur ou un téléphone est utile à l'exploitation. En revanche, Prometheus expose une interface d'administration et d'inspection qui n'a pas besoin d'être accessible depuis Internet. L'accès par tunnel SSH suffit pour les opérations ponctuelles sur Prometheus.

## Décision proposée

1. **Caddy reste l'unique ingress public**. Il publie uniquement Grafana sur `https://dc-ops.isen.fedyna.fr/grafana/`.
2. **Grafana** utilise `GF_SERVER_ROOT_URL=https://dc-ops.isen.fedyna.fr/grafana/` et `GF_SERVER_SERVE_FROM_SUB_PATH=true`. L'authentification native est conservée, les inscriptions sont désactivées (`GF_USERS_ALLOW_SIGN_UP=false`) et l'accès anonyme reste désactivé (`GF_AUTH_ANONYMOUS_ENABLED=false`). La CSP native de Grafana est activée (`GF_SECURITY_CONTENT_SECURITY_POLICY=true`) et les cookies sont marqués Secure (`GF_SECURITY_COOKIE_SECURE=true`).
3. **Prometheus n'a aucune route Caddy**. Les chemins `/prometheus` et `/prometheus/*` renvoient explicitement HTTP 404. Le service reste lié à `127.0.0.1:9090` sur l'hôte et peut être consulté depuis la VM ou par tunnel SSH. Il n'est pas nécessaire de configurer une URL externe ou un préfixe de route public.
4. **La communication Grafana → Prometheus reste interne** : la datasource provisionnée utilise `http://prometheus:9090` sur le réseau Docker `chatisen-observability`. Elle ne passe ni par Internet ni par Caddy.
5. Les ports hôte Grafana (3000) et Prometheus (9090) restent liés à `127.0.0.1`. Aucun port GCP supplémentaire n'est ouvert.
6. Caddy, Grafana, Prometheus et l'API partagent le réseau Docker `chatisen-observability` afin que Caddy atteigne Grafana et Prometheus atteigne les métriques de l'API. Cette adhésion au réseau ne crée aucune route publique vers Prometheus.
7. L'accès à Prometheus par tunnel SSH est conservé : `-L 9090:localhost:9090`. Grafana reste également accessible par tunnel de secours : `-L 3000:localhost:3000`.

## Conséquences et risques

- La surface d'exposition publique est réduite : seule l'interface Grafana est accessible depuis Internet, avec son authentification native.
- Prometheus n'est pas protégé par Basic Auth Caddy, car il n'est plus routé publiquement. Son port hôte demeure lié à la boucle locale.
- La datasource Grafana utilise HTTP sur le réseau Docker privé. Ce trafic ne traverse pas Internet ; le réseau Docker constitue la frontière de confiance entre les conteneurs de supervision.
- HSTS, `nosniff`, `X-Frame-Options: DENY` et Referrer-Policy restent appliqués globalement par Caddy. La CSP stricte du client ChatISEN est exclue uniquement des routes Grafana ; Grafana applique sa propre CSP.
- Toute modification des routes de supervision doit être vérifiée pour garantir qu'aucune route publique Prometheus n'est réintroduite.

## Vérifications à effectuer après application

- [x] `https://dc-ops.isen.fedyna.fr/grafana/` redirige vers la connexion Grafana.
- [x] `https://dc-ops.isen.fedyna.fr/prometheus/` et `/prometheus` renvoient HTTP 404, sans redirection ni authentification.
- [x] Depuis la VM, `http://127.0.0.1:9090/-/healthy` renvoie `Prometheus Server is Healthy.`.
- [x] La datasource Grafana utilise toujours `http://prometheus:9090`.
- [x] Les cibles Prometheus API, coturn et Prometheus sont `UP`.
- [x] Les ports hôte 3000 et 9090 sont liés uniquement à `127.0.0.1`.
- [x] La CSP native Grafana est activée et les cookies de session sont Secure.

Vérifié par Sha (infra) le 2026-12-10 sur la production : `/grafana/` répond 302 vers la page de connexion, `/prometheus` et `/prometheus/` répondent 404, `/-/healthy` répond « Healthy », les 3 cibles (api, coturn, prometheus) sont `up`, les ports 3000 et 9090 sont liés à `127.0.0.1`, et le conteneur Grafana porte `GF_USERS_ALLOW_SIGN_UP=false`, `GF_AUTH_ANONYMOUS_ENABLED=false`, `GF_SECURITY_CONTENT_SECURITY_POLICY=true` et `GF_SECURITY_COOKIE_SECURE=true`. Limite : Grafana reste public derrière sa seule authentification native (SEC-10, chapitre 10).
