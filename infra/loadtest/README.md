# Test de charge (issue #24)

Script k6 : [`chatisen.js`](chatisen.js). Deux scénarios qui se suivent : `rest_read` (5 minutes, taux d'arrivée de 5 à 300 itérations par seconde, chaque itération lit `users/me`, `conversations` et `health/ready`) puis `chat` (4,5 minutes, de 0 à 150 utilisateurs connectés en Socket.IO qui envoient chacun un message par seconde, mesure du délai d'acquittement).

```powershell
docker run --rm -v "${PWD}/infra/loadtest:/s" grafana/k6 run -e USERS=40 -e BASE_URL=https://dc-ops.isen.fedyna.fr /s/chatisen.js
```

`-e PROFILE=smoke` lance une version de 45 secondes pour vérifier le script.

## Préconditions

- Le **générateur tourne hors de l'hôte testé**. Depuis un poste, la bande passante et la latence du poste entrent dans la mesure : à consigner.
- **La limitation de débit bloque le test depuis une seule IP** (inscription : 10 par heure ; connexion : 20 par minute ; 20 messages par 10 secondes et par utilisateur). Pour mesurer la capacité de l'application et non celle du limiteur, il faut la désactiver **le temps du test** (`RATE_LIMIT_ENABLED=false` sur l'API), puis la remettre. C'est un affaiblissement temporaire d'un contrôle de sécurité en production : décision de l'équipe.
- Le test crée des comptes `k6u_*` et des messages en production : à supprimer ensuite.

**État : le test complet a été exécuté le 2026-12-02** ; résultats, limites du test et suites dans [`docs/reports/charge-k6-2026-12-02.md`](../../docs/reports/charge-k6-2026-12-02.md). Défaut connu : la phase REST mêle lectures et connexions (voir le rapport).
