# Rapport technique final

Les 13 sections suivent les 13 étapes du travail d'ingénierie du briefing. Les chapitres sont créés vides dès la phase 0 et remplis **à la fin de chaque phase** (voir « Definition of Done » dans `CONTRIBUTING.md`).

## Répartition de la rédaction (proposition du 2026-12-03, issue #232)

**À valider par l'équipe** : tant qu'elle ne l'a pas fait, cette table n'engage personne. Un rédacteur et un **relecteur d'un autre domaine** par chapitre ; les documents sources existent déjà dans le dépôt, il s'agit surtout de les assembler, de les relier aux mesures (`docs/reports/`) et d'énoncer les limites.

| § | Chapitre | État | Rédacteur | Relecteur | Sources déjà dans le dépôt |
| --- | --- | --- | --- | --- | --- |
| 1 | [Analyse et spécification des exigences](01-analyse-specification-exigences.md) | rendu le 10 déc. ; relecture non consignée | Tom | Théo | `docs/requirements/requirements.md`, `docs/prof-qa.md`, `docs/DELIVERABLES.md` |
| 2 | [Contraintes fonctionnelles et non fonctionnelles](02-contraintes-fonctionnelles-non-fonctionnelles.md) | rendu le 10 déc. ; relecture non consignée | Tom | Mathys | NFR-01 à NFR-07, consignes C1 à C7 de `docs/prof-qa.md`, `docs/risks.md` |
| 3 | [Recherche technique et architecturale](03-recherche-technique-architecturale.md) | rendu le 10 déc. ; relecture non consignée | Mathys | Tom | ADR-0004, 0008, 0009, 0017, 0019, 0023, 0024 ; `../architecture.md` § 6, 7 et 13 ; `docs/reports/call-quality-netem.md` |
| 4 | [Comparaison des solutions possibles](04-comparaison-des-solutions.md) | rendu le 10 déc. ; relecture non consignée | Tom | Sha | sections « Options considérées » des ADR ; `docs/reports/bundle-preact-vs-react.md` |
| 5 | [Conception et documentation de l'architecture](05-conception-architecture.md) | rendu le 10 déc. ; relecture non consignée | Théo | Mathys | `docs/architecture.md`, `docs/diagrams/`, `docs/api/` (OpenAPI et AsyncAPI), ADR-0023 |
| 6 | [Sélection et justification des technologies](06-selection-justification-technologies.md) | rendu le 10 déc. ; relecture non consignée | Mathys | Théo | ADR-0002, 0003, 0005, 0006, 0007, 0014, 0017, 0018, 0020, 0022, 0024 |
| 7 | [Implémentation et intégration](07-implementation-integration.md) | rendu le 10 déc. ; relecture non consignée | Mathys (appels), Théo (messagerie) | Tom | `apps/`, `packages/shared`, `docs/api/`, historique des PR |
| 8 | [Tests automatisés et validation](08-tests-automatises-validation.md) | rendu le 10 déc. ; relecture non consignée | Théo | Mathys | `docs/reports/e2e-messagerie.md`, `docs/reports/backup-restore-test.md`, `ci.yml`, `e2e.yml`, `infra.yml` |
| 9 | [Infrastructure et déploiement](09-infrastructure-deploiement.md) | rendu le 10 déc. ; relecture non consignée | Sha | Tom | `infra/`, ADR-0012, 0016 à 0019, 0022, 0025 |
| 10 | [Évaluation de sécurité](10-evaluation-securite.md) | rendu le 10 déc. ; modèle de menaces relu par les quatre domaines ; tests d'autorisation et scan dynamique non faits (#27) | Tom, avec Théo | Sha | `docs/reports/tests-securite-infra-2026-12-02.md`, `tests-turn-2026-12-02.md`, ADR-0015, 0020, 0021 |
| 11 | [Évaluation et optimisation des performances](11-evaluation-optimisation-performances.md) | rendu le 10 déc. ; relecture non consignée | Sha | Théo | `docs/reports/charge-k6-2026-12-02.md`, `infra/loadtest/` |
| 12 | [Monitoring et évaluation opérationnelle](12-monitoring-evaluation-operationnelle.md) | rendu le 10 déc. ; relecture non consignée ; analyse d'usage (#28) faite ; PoC de détection (#25 et #29) non évalué, écrit comme limite | Théo | Tom | `infra/observability/`, `docs/reports/exercice-restauration-2026-12-03.md`, `docs/reports/call-quality-netem.md`, `scripts/analyze_call_quality.py` |
| 13 | [Documentation technique et démonstration](13-documentation-demonstration.md) | rendu le 10 déc. ; relecture non consignée ; démonstration non répétée | Tom | Sha | `README.md`, `infra/README.md`, `CONTRIBUTING.md`, scénario de démonstration (§ 4 du chapitre) |

**État réel au 2026-12-10 (version rendue)** : les 13 chapitres sont rédigés. La relecture croisée prévue le 7 décembre **n'est consignée pour aucun chapitre** : elle n'est donc pas attestée, et c'est une limite du rapport. Seul le modèle de menaces du chapitre 10 a une relecture consignée, domaine par domaine. Restent écrits comme limites : les tests d'autorisation systématiques et le scan dynamique (chapitre 10, #27), l'évaluation du PoC de détection d'anomalies (chapitre 12, #25 et #29) et la démonstration non répétée (chapitre 13).

**Charge de relecture le 7 décembre** : Tom 4 (3, 7, 9, 12), Théo 3 (1, 6, 11), Mathys 3 (2, 5, 8), Sha 3 (4, 10, 13). Un relecteur n'est jamais le rédacteur ; Sha, déjà chargé par le déploiement, a le moins de chapitres techniques à relire.

**Calendrier** : brouillons le **6 décembre**, relecture croisée le **7**, version finale le **8**, répétition de la démonstration les 9 et 10, soutenance le **11**.

**Règles d'écriture** (celles de `AGENTS.md`) : chaque affirmation de performance, de fiabilité ou de sécurité renvoie à une mesure ou à un test de `docs/reports/`, avec sa méthode et ses **limites** ; ce qui n'a pas été mesuré est écrit comme tel ; chaque chapitre reprend les points de son squelette (« Ce que ce chapitre doit établir »). Les chapitres 3, 4 et 6 s'appuient sur les ADR au lieu de les recopier : un renvoi plus une synthèse comparative.

Langue, format et longueur : à confirmer avec l'encadrant (`docs/prof-qa.md`, question 7).
