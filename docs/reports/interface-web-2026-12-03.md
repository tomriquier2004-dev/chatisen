# Rapport : mesure de l'interface web avant / après la refonte graphique

> Issue #234 · PR #235 · FR-05, FR-06, FR-18 · Design system : [`docs/DESIGN_SYSTEM.md`](../DESIGN_SYSTEM.md) (version 1.2)

## Objectif

Vérifier que la refonte de l'interface (affichage téléphone, logo, page de connexion, écran d'appel, barre latérale rétractable, notifications) **n'a dégradé ni l'accessibilité ni les performances de chargement**, et le montrer par la mesure plutôt que par des captures.

## Versions comparées

| Version | Source |
| --- | --- |
| **Avant** | `main` au commit `7b80dc5` (release 0.9.0) |
| **Après** | branche `feat/messagerie-frontend-mobile` (PR #235), tous les commits de la refonte |

Les deux versions sont construites par `vite build` (build de production), puis servies par `vite preview`. La même API locale tourne derrière les deux (Fastify, PostgreSQL 16, Redis 7, `NODE_ENV=test`).

## Méthodologie

### Accessibilité : axe-core

- Outil : **axe-core 4.10.3**, injecté dans la page par Playwright (Chromium 1243, headless), règles `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` et `best-practice`.
- 9 écrans par version, atteints par un vrai parcours (comptes créés par l'inscription, conversation privée, message, appel vocal entre deux navigateurs) :
  connexion (clair, sombre), inscription (règles du mot de passe affichées), conversation (clair, sombre), modale « nouvelle conversation », appel entrant, appel en cours, liste des conversations sur téléphone (390 × 844).
- Attente de 700 ms avant chaque analyse, pour que les animations d'entrée soient finies (sinon axe mesure des contrastes intermédiaires).

### Chargement : Lighthouse

- Outil : **Lighthouse 12.6.1** (API Node), Chromium 1243 headless, page de connexion (`/`, seule page accessible sans session).
- Deux profils : **mobile** (profil par défaut : écran de téléphone, CPU ralenti ×4, réseau 4G lent simulé) et **desktop** (configuration `desktop-config` de Lighthouse).
- **3 exécutions** par profil et par version, Chrome relancé à chaque fois ; on retient la médiane.

### Poids du code envoyé au navigateur

Taille des fichiers JS et CSS produits par `vite build`, compressés par `gzip -9`.

## Résultats

### axe-core : violations par écran

| Écran | Avant | Après |
| --- | --- | --- |
| Connexion (clair) | 0 | 0 |
| Connexion (sombre) | 0 | 0 |
| Inscription | 0 | 0 |
| Conversation (clair) | 1 (`page-has-heading-one`, modérée) | 0 |
| Conversation (sombre) | 1 (`page-has-heading-one`, modérée) | 0 |
| Nouvelle conversation | 0 | 0 |
| Appel entrant | 1 (`color-contrast`, grave) | 0 |
| Appel en cours | 1 (`color-contrast`, grave) | 0 |
| Liste sur téléphone | 2 (`page-has-heading-one` modérée, `scrollable-region-focusable` grave) | 0 |
| **Total** | **6 violations, dont 3 graves** | **0** |

Une première mesure de la version « après » trouvait **3 nouvelles violations** introduites par la refonte, corrigées avant la mesure finale ci-dessus :

- `color-contrast` (grave) : l'heure dans la liste, les séparateurs de jour et le rappel clavier sous la zone de saisie utilisaient `--color-text-muted` (contraste 2,9 à 3,6 pour 4,5 attendu). Ils passent en `--color-text-secondary`.
- `list` (grave) : le séparateur de jour était un `<li role="separator">` dans la liste des messages. Il redevient un simple élément de liste.
- `page-has-heading-one` (modérée, déjà présente avant) : un titre `h1` « ChatISEN », masqué visuellement, est ajouté à l'espace connecté.

### Lighthouse : page de connexion (médiane de 3 exécutions)

| Indicateur | Mobile avant | Mobile après | Desktop avant | Desktop après |
| --- | --- | --- | --- | --- |
| Performance | 99 | 99 | 100 | 100 |
| Accessibilité | 100 | 100 | 100 | 100 |
| Bonnes pratiques | 96 | 96 | 96 | 96 |
| SEO | 82 | **91** | 82 | **91** |
| LCP | 1 803 ms | 1 803 ms | 363 ms | 403 ms |
| CLS | 0,018 | **0** | 0,011 | **0** |
| TBT | 0 ms | 0 ms | 0 ms | 0 ms |

Les 3 exécutions donnent la même valeur à 6 ms près pour le LCP, et la même valeur pour tous les scores.

- **SEO +9** : ajout de la balise `meta description`. Reste en échec : `robots-txt` (aucun `robots.txt` servi).
- **Bonnes pratiques 96** dans les deux versions : `errors-in-console`, présent avant comme après.
- **CLS à 0** : la page de connexion ne bouge plus pendant le chargement.
- **LCP desktop +40 ms** (363 → 403 ms) : le plus grand élément visible est désormais le titre de la présentation, peint après le chargement de la police Geist. La différence reste très en dessous du seuil « bon » de Lighthouse (2,5 s).

### Poids du build (gzip -9)

| Fichier | Avant | Après | Écart |
| --- | --- | --- | --- |
| JavaScript | 52,4 Ko | 57,9 Ko | +5,4 Ko (+10 %) |
| CSS | 4,3 Ko | 7,4 Ko | +3,2 Ko |
| **Total** | **56,7 Ko** | **65,3 Ko** | **+8,6 Ko** |

L'écart vient des nouveaux composants (logo, icônes SVG inline, écran d'appel, recherche, notifications) et des styles. **Aucune dépendance** n'a été ajoutée.

## Interprétation

- La refonte **améliore l'accessibilité mesurée** : de 6 violations axe (dont 3 graves) à 0 sur les 9 écrans parcourus. La mesure a aussi servi de garde-fou : elle a détecté 3 régressions de la refonte, corrigées avant la fusion.
- Le coût en chargement est faible : +8,6 Ko compressés et LCP inchangé sur mobile. La note de performance reste à 99-100.

## Limites

- **Chromium uniquement.** Ni Safari (iOS) ni Firefox n'ont été mesurés, alors que le rendu des `backdrop-filter`, `dvh` et `env(safe-area-inset-*)` y diffère.
- **axe-core ne couvre qu'environ un tiers des critères WCAG.** Il ne remplace pas un test au lecteur d'écran (NVDA, VoiceOver), ni un parcours au clavier seul, qui n'ont pas été faits.
- **Lighthouse ne mesure que la page de connexion.** Les écrans connectés demandent une session, et Lighthouse ne sait pas la créer seul. Il les juge donc par axe et non par Lighthouse.
- **Mesures locales** (serveur `vite preview` sur la même machine, réseau simulé par Lighthouse). Elles comparent deux versions entre elles et ne prédisent pas les temps réels en production derrière Caddy et le load balancer.
- Les notifications du navigateur et le titre d'onglet ont des tests unitaires (`lib/notify.test.ts`), mais la notification système n'a pas été testée en vrai : Chromium headless ne l'affiche pas.

## Reproduire

1. Construire chaque version : `pnpm --filter @chatisen/web exec vite build --outDir <dossier>`.
2. Les servir avec l'API locale : `VITE_API_PROXY_TARGET=http://127.0.0.1:<port API> pnpm --filter @chatisen/web exec vite preview --outDir <dossier> --port <port>`.
3. Dans un dossier hors du dépôt, installer les outils de mesure (ils ne sont pas des dépendances du projet) : `npm i lighthouse@12.6.1 axe-core@4.10.3`.
4. Lancer Lighthouse (API Node, 3 exécutions, profils mobile et `desktop-config`) et axe (injection de `axe.min.js` par Playwright sur les 9 écrans listés plus haut).
