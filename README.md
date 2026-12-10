# ChatISEN

Plateforme de communication temps réel : **messagerie**, **appels voix** et **visioconférence**.

> Projet académique DevOps 2026-2027 (ISENA5 Software Engineering).
> « ChatISEN » est un nom de projet, **pas** un service officiel de l'ISEN.

**Défi :** construire une plateforme de communication temps réel fiable, sécurisée et scalable, et **justifier chaque décision d'ingénierie majeure**.

## État

Le **Core** est développé et déployé sur Google Cloud : authentification, messagerie privée et de groupe en temps réel avec historique et reprise après coupure, appels voix et vidéo 1-1 (WebRTC, relais coturn). Les extensions conférences de groupe, partage de fichiers et partage d'écran sont **suspendues et non développées** ([`docs/planning.md`](docs/planning.md), [chapitre 1 du rapport](docs/technical-report/01-analyse-specification-exigences.md)). L'état de chaque livrable, avec sa preuve, est dans [`docs/DELIVERABLES.md`](docs/DELIVERABLES.md) ; ce qui n'est pas démontré y est dit.

| Livrable | Où |
| --- | --- |
| Planning jusqu'à la soutenance (11 déc.) | [`docs/planning.md`](docs/planning.md) |
| Suivi des 10 livrables | [`docs/DELIVERABLES.md`](docs/DELIVERABLES.md) |
| Exigences numérotées | [`docs/requirements/requirements.md`](docs/requirements/requirements.md) |
| Architecture cible | [`docs/architecture.md`](docs/architecture.md) |
| Design system (UI) | [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) |
| Décisions d'architecture | [`docs/adr/`](docs/adr/) |
| Rapport final (13 sections) | [`docs/technical-report/`](docs/technical-report/) |
| Rapports de mesure | [`docs/reports/`](docs/reports/) |
| Équipe, rôles, règles de décision | [`docs/team.md`](docs/team.md) |
| Questions / réponses de l'encadrant | [`docs/prof-qa.md`](docs/prof-qa.md) |
| Registre des risques | [`docs/risks.md`](docs/risks.md) |
| Historique des versions | [`CHANGELOG.md`](CHANGELOG.md) |

## Structure du dépôt

```
apps/web          Client (Preact + TypeScript + Vite), tests E2E Playwright
apps/api          API REST (Fastify) + Socket.IO, PostgreSQL, Redis
packages/shared   Contrats partagés (schémas TypeBox des routes et des événements)
infra/            Docker, Compose, coturn, Terraform, supervision, CI/CD, sauvegardes
docs/             Spécification, ADR, interfaces (OpenAPI, AsyncAPI), rapport, rapports de mesure
```

## Lancer en local

Prérequis : Node ≥ 22, pnpm (version fixée par `packageManager` dans `package.json` : `corepack enable`, ou préfixer les commandes par `npx pnpm@10.34.9` si corepack n'est pas disponible) et Docker (Docker Desktop sous Windows / macOS).

```bash
pnpm install
pnpm db:up     # PostgreSQL 16 et Redis 7 en conteneurs (infra/compose/compose.dev.yml), ports liés à 127.0.0.1
pnpm dev
```

`pnpm dev` démarre ensemble l'API (http://127.0.0.1:3000, rechargée à chaque modification, migrations appliquées au démarrage) et le client (http://127.0.0.1:5173). Ouvrir **http://127.0.0.1:5173** : le client relaie `/api` et `/socket.io` vers l'API et affiche l'écran de connexion. `Ctrl+C` arrête les deux ; `pnpm db:down` arrête les conteneurs (les données restent dans le volume `pg-dev-data`).

Les tests de l'API utilisent la même base (une base jetable par fichier de test) : lancer `pnpm db:up` avant `pnpm test`. Vérifications : voir [`CONTRIBUTING.md`](CONTRIBUTING.md#vérifications-locales).

Seuls Preact avec Vite et TypeScript avec Fastify ont été actés dès la phase 0 ; le statut de chaque autre choix (le plus souvent « proposé ») est dans son ADR, dans `docs/adr/`.

## Règles de décision

- Le propriétaire d'un domaine décide dans son domaine.
- Désaccord entre deux domaines : le Project Owner arbitre.
- Si le Project Owner est partie prenante, les deux autres membres tranchent à la majorité.

Voir [`CONTRIBUTING.md`](CONTRIBUTING.md) pour le workflow Git, les conventions et la définition de « fini ».
