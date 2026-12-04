# Suivi des livrables

Un seul tableau, relu à chaque point. **Pas de preuve = pas fini.** Échéances alignées sur [`planning.md`](planning.md) (soutenance le 11 décembre).

Dernière mise à jour : 3 décembre 2026.

Statut : 🔴 non démarré · 🟠 en cours · 🟢 terminé et prouvé

| # | Livrable | Propriétaire | Contributeurs | Échéance | Statut | Preuve (chemin) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Specification | Flex (assemblage) | toute l'équipe ; architecture dans `docs/architecture.md` | 27 nov | 🟠 | `docs/requirements/`, `docs/architecture.md` |
| 2 | Justification (ADR) | Flex (registre) | chacun écrit les ADR de son domaine, un autre relit | 27 nov (socle) | 🟠 | `docs/adr/` (22 fichiers dont le modèle : 3 acceptés, les autres proposés, relecture croisée à finir ; ADR-0015 en relecture, PR #239) |
| 3 | Application + déploiement reproductible | Infra (plateforme, déploiement) | Dev Messagerie (messagerie), Dev Appels (appels, coturn) | 4 déc (Core) | 🟠 | `apps/`, `infra/` ; images construites et scannées par `.github/workflows/images.yml` ; déployé sur GCP (VM web derrière un load balancer, VM TURN, Cloud SQL ; chapitre 9, `docs/reports/deploiement-j1-2026-11-26.md`) ; reste : déploiement de la version courante ; déploiement par la CI préparé (ADR-0025) mais jamais exécuté (#12) |
| 4 | Tests (automatisés + rapports) | Dev Messagerie (stratégie, e2e, rapport) | chacun teste sa tranche | 7 déc | 🟠 | `docs/reports/e2e-messagerie.md`, tests dans `apps/` et `packages/`, `apps/web/e2e/`, `.github/workflows/ci.yml` et `e2e.yml` ; chapitre 8 en brouillon (2026-12-04 : 363 tests et 12 scénarios e2e verts ; défaut de la collecte de qualité des appels trouvé) |
| 5 | Security (analyse + validation) | Flex | toute l'équipe : chacun sécurise et teste sa tranche | 7 déc | 🟠 | `docs/technical-report/10-evaluation-securite.md`, `docs/reports/ports-tls-2026-11-25.md`, Semgrep et Trivy en CI ; `docs/reports/tests-securite-infra-2026-12-02.md` ; modèle STRIDE (PR #238) et ADR-0015 (PR #239) en relecture ; tests offensifs de l'axe sécurité à finir (#27) |
| 6 | Performance (benchmarks + analyse) | Infra | Dev Messagerie (charge), Flex (optimisation) | 7 déc | 🟠 | `docs/reports/charge-k6-2026-12-02.md`, `infra/loadtest/` `docs/technical-report/11-evaluation-optimisation-performances.md` (rédigé, à relire) ; reste : optimisation appliquée et mesurée avant/après (#26) |
| 7 | Operations (monitoring + runbooks) | Infra | Flex (runbooks, plan d'urgence) ; chaque dev : dashboard et alertes de sa tranche | 4 déc (monitoring), 7 déc (runbooks) | 🟠 | `docs/technical-report/12-monitoring-evaluation-operationnelle.md`, `infra/observability/`, `infra/backup/`, `docs/reports/backup-restore-test.md` ; exercice de restauration **partiel** réalisé le 2026-12-03 (une personne, un essai ; `docs/reports/exercice-restauration-2026-12-03.md` ; runbook complet à dérouler, #46) ; sauvegarde hors hôte (#42) et destinataire des alertes à faire ; chapitre 12 en brouillon (synthèse et runbooks API, Cloud SQL, déploiement, démonstration, 2026-12-04) |
| 8 | Data and AI | Dev Appels (qualité, PoC IA) | Dev Messagerie (analyse d'usage), Infra (métriques, `netem`) | 7 déc | 🟠 | `docs/reports/call-quality-netem.md`, `scripts/analyze_call_quality.py` ; protocole prêt, campagne de mesure et évaluation du PoC non exécutées d'après le rapport (#25) ; analyse d'usage (#28) non démarrée |
| 9 | Report (rapport technique final) | Dev Messagerie (assemblage) | chacun écrit son chapitre | 8 déc | 🟠 | `docs/technical-report/` : chapitres 9 et 11 rédigés (à relire), les 11 autres marqués « à écrire » |
| 10 | Demonstration | Flex | toute l'équipe répète | 9-10 déc | 🔴 | — |

Livrables possédés : Flex 4 · Infra 2 · Dev Messagerie 2 · Dev Appels 1 (+ coturn). Les 6 axes d'investigation sont répartis entre les 4 membres dans [`planning.md`](planning.md).
