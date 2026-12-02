# Test de charge (issue #24)

Script k6 : [`chatisen.js`](chatisen.js). Scénarios qui se suivent, avec des jetons obtenus une seule fois dans `setup` : des lectures REST par paliers de 40 s (20, 50, 100, 150, 200, 300 itérations par seconde ; chaque itération lit `users/me`, `conversations` et `health/ready`), puis des connexions (Argon2id) de 2 à 40 par seconde, puis 100 clients Socket.IO qui envoient chacun un message par seconde (délai d'acquittement mesuré).

```powershell
docker run --rm -v "${PWD}/infra/loadtest:/s" grafana/k6 run -e USERS=40 -e BASE_URL=https://dc-ops.isen.fedyna.fr /s/chatisen.js
```

`-e PROFILE=smoke` lance une version de 45 secondes pour vérifier le script.

## Préconditions

- Le **générateur tourne hors de l'hôte testé**. Depuis un poste, la bande passante et la latence du poste entrent dans la mesure : à consigner.
- **La limitation de débit bloque le test depuis une seule IP** (inscription : 10 par heure ; connexion : 20 par minute ; 20 messages par 10 secondes et par utilisateur). Pour mesurer la capacité de l'application et non celle du limiteur, il faut la désactiver **le temps du test** (`RATE_LIMIT_ENABLED=false` sur l'API), puis la remettre. C'est un affaiblissement temporaire d'un contrôle de sécurité en production : décision de l'équipe.
- Le test crée des comptes `k6u_*` et des messages en production : à supprimer ensuite.

**État : exécuté deux fois le 2026-12-02** ; résultats, limites et suites dans [`docs/reports/charge-k6-2026-12-02.md`](../../docs/reports/charge-k6-2026-12-02.md).

## Profil réaliste

[`realiste.js`](realiste.js) : une classe de 40 connectés (message toutes les 15 à 25 s, liste des conversations toutes les 5 s). Avec `-e REUSE=1`, il réutilise les comptes déjà créés et les connecte un par un, ce qui permet de le lancer **avec la limitation de débit active**. Les comptes sont `k6r_<RUN_ID>_<n>`, mot de passe `K6-<RUN_ID>-pw-<n>`.

## Dépendance distante

Les scripts importent `k6-utils` 1.4.0 depuis `https://jslib.k6.io` (version fixée, **sans vérification d'intégrité**). Pour s'en passer, copier le fichier dans le dépôt et l'importer en local.
