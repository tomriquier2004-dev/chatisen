# Rapport : analyse des données d'usage et d'exploitation (4 décembre 2026)

> Issue #28 · NFR-06 · Livrable 8 (Data and AI) · Extraction : [`scripts/usage/extract.sh`](../../scripts/usage/extract.sh) · Analyse : [`scripts/analyze_usage.py`](../../scripts/analyze_usage.py) · Tests : [`scripts/test_analyze_usage.py`](../../scripts/test_analyze_usage.py)

## Objectif

Le sujet demande de collecter, structurer et analyser des données d'usage (conversations, sessions, activité) et d'exploitation (charge, erreurs, ressources) « avec des questions claires », et des résultats mesurés, pas supposés. Ce rapport pose les questions, décrit la chaîne d'extraction et de nettoyage, puis donne les chiffres obtenus sur la production.

## Questions posées avant d'ouvrir les données

Ces questions et les hypothèses associées ont été écrites et committées **avant** la première extraction (commit qui introduit ce fichier), pour ne pas choisir les questions d'après les réponses.

| | Question | Hypothèse de départ | Source |
| --- | --- | --- | --- |
| Q1 | Quelle part de l'activité enregistrée en production vient de **comptes de test automatisés** (k6, Playwright) plutôt que d'humains ? | Plus de 90 % des comptes et des messages : la prod a surtout servi aux tests de charge. | Cloud SQL |
| Q2 | **Quand et où** les humains écrivent-ils : jours, heures (Paris), conversations privées ou de groupe, concentration sur quelques conversations ? | Activité pendant les séances de cours (heures ouvrées), majoritairement en privé, très concentrée. | Cloud SQL |
| Q3 | Les comptes humains **reviennent-ils** un autre jour, et comment vivent leurs **sessions** (connexions, rafraîchissements, déconnexions, connexion Microsoft) ? Les messages sont-ils lus ? | Peu de retours hors des séances ; la connexion Microsoft reste minoritaire. | Cloud SQL |
| Q4 | Comment les **appels** sont-ils utilisés (audio ou vidéo), aboutissent-ils, combien durent-ils, et avec quelle **qualité** (RTT, gigue, pertes, part des appels relayés par TURN) ? | Peu d'appels, surtout des essais courts ; qualité bonne en direct, relais rare (VM TURN éteinte une partie du temps). | Cloud SQL |
| Q5 | Quels **taux d'erreurs** (5xx, 429) et quelles **latences** voit-on en exploitation, d'où viennent les pics de trafic, et quelle a été la **disponibilité** mesurée de l'API ? | Erreurs rares hors tests ; les pics sont les tests de charge du 2/12 ; disponibilité dégradée par les arrêts de la VM. | Journaux de l'API, Prometheus |

## Méthode

### Sources et extraction

`scripts/usage/extract.sh` est lancé **sur la VM** (SSH par IAP depuis le poste d'un membre de l'équipe, avec son compte), sans rien installer :

- **Cloud SQL**, par le conteneur `postgres-backup` qui passe déjà par le Cloud SQL Auth Proxy. Chaque requête tourne avec `default_transaction_read_only=on` : une écriture échoue (`cannot execute CREATE TABLE in a read-only transaction`, vérifié sur une base locale).
- **Journaux de l'API** (pino, `docker compose logs api`), réduits par `scripts/usage/filter_api_logs.py` à une ligne par requête : heure, méthode, route normalisée, statut, durée.
- **Prometheus** (rétention 15 jours) : `avg_over_time(up{job="api"}[1h])`, la part de chaque heure où l'API répondait au scrape.

### Protection des données

Aucune donnée personnelle ne quitte la VM : ni nom d'utilisateur, ni e-mail, ni texte de message (seulement sa **longueur**), ni adresse IP. Les identifiants sont remplacés par `md5(sel || id)` tronqué à 12 caractères, avec un **sel aléatoire tiré à chaque extraction et jamais écrit** : les pseudonymes ne sont pas reliables d'une extraction à l'autre ni aux identifiants réels. Le classement d'un compte (test ou humain) est calculé **dans la base**, si bien que le nom d'utilisateur ne sort pas. Les CSV restent sur le poste de l'opérateur, hors du dépôt ; seuls les agrégats de `results.json` sont publiés ici.

### Nettoyage

- **Comptes de test** (Q1) : `k6u_` et `k6r_` (scripts `infra/loadtest/`), `alice_`, `bob_`, `owner_` (Playwright, `apps/web/e2e/helpers.ts`), adresses réservées `example.*` (RFC 2606), et noms contenant `test`, `demo` ou `essai` (comptes créés à la main, **heuristique**). Toutes les analyses Q2 à Q4 portent sur les comptes humains seuls.
- Lignes à horodatage illisible et doublons `(conversation, seq)` retirés et comptés.
- Les requêtes HTTP émises pendant les **fenêtres des tests de charge** consignées dans [`charge-k6-2026-12-02.md`](charge-k6-2026-12-02.md) sont marquées, et les latences « d'exploitation » sont calculées hors de ces fenêtres.
- Heures exprimées en heure de Paris pour l'usage (Q2, Q3), en UTC pour l'exploitation (Q5, comme les autres rapports).

### Calculs

Bibliothèque standard Python seulement. Quantiles par **rang le plus proche**, sans interpolation. Un appel est « abouti » s'il a eu au moins deux participants ; sa durée va de `started_at` à `ended_at`. Le type de candidat ICE d'un appel est celui du **dernier** échantillon de qualité, comme la métrique `chatisen_calls_by_ice_candidate_type` de l'API. Les 12 tests unitaires (`python3 -m unittest discover -s scripts -p 'test_*.py'`, lancés par la CI) vérifient chaque indicateur sur un jeu construit à la main, et que le filtre de journaux retire IP, e-mails et identifiants.

### Reproduire

```bash
# Sur la VM (gcloud compute ssh chatisen-prod --zone=europe-west1-b --tunnel-through-iap), scripts copiés dans /tmp :
sudo bash /tmp/usage-28/scripts/usage/extract.sh /tmp/usage-28/out
# Puis, où que soient les CSV :
python3 scripts/analyze_usage.py out --output out/results.json --charts docs/reports/analyse-usage
# Graphiques seuls, depuis les agrégats publiés :
python3 scripts/analyze_usage.py --from-results docs/reports/analyse-usage/results.json --charts docs/reports/analyse-usage
```

## Résultats

_À compléter avec l'extraction de production._

## Limites

- **Pas d'utilisateurs réels au sens du sujet** : les comptes « humains » sont ceux de l'équipe et de quelques essais pendant le développement. Les chiffres décrivent l'usage de la plateforme pendant sa construction, pas celui d'une promotion.
- **Classement par heuristique** : un compte de test créé à la main sous un nom ordinaire est compté comme humain ; un humain dont le nom contient « test » est exclu.
- **Journaux de l'API partiels** : `docker compose logs` ne remonte qu'à la dernière recréation du conteneur `api` (chaque déploiement en crée un nouveau).
- **Prometheus** ne garde que 15 jours, et une heure sans point peut venir d'un arrêt de la VM entière (Prometheus compris) autant que d'une panne de l'API.
- Les mesures de qualité d'appel ne sont envoyées que pendant un appel abouti et par les clients qui les remontent.
