# Design System — ChatISEN

> **Version** : 1.5 (page d'accueil de l'espace connecté, § 2.8) ; 1.4 : présence, frappe et accusé « Vu » ; 1.3 : scène d'appel, barre rétractable, recherche, notifications (mesures : `docs/reports/interface-web-2026-12-03.md`)  
> **Plateforme cible** : Ordinateur (Desktop-first, écrans $\ge 1024\text{px}$) ; affichage adapté aux téléphones (§ 4.1)  
> **Identité** : Jeune, communautaire, dynamique et sans friction.

---

## 1. Principes directeurs

1. **Communication, sans friction** : L'interface s'efface au profit de l'échange. La hiérarchie visuelle guide immédiatement l'œil vers les conversations actives et les actions essentielles.
2. **Respiration et clarté (Densité très aérée)** : Des marges généreuses, des séparations nettes et une absence de surcharge cognitive.
3. **Le jaune comme signature, jamais comme bruit** : Le doré `#F4C842` incarne l'identité ISEN et signale les actions principales ou les repères d'identité. Il n'est jamais utilisé comme couleur de fond massive.
4. **Sobriété structurée** : Des cartes et boutons aux contours nets (`1px`), des rayons de bordure modérés (`8px` à `12px`) et des ombres quasi inexistantes.
5. **Séparation stricte des contextes** : L'application n'expose que l'expérience utilisateur (Messagerie, Contacts, Profil, Appels). L'observabilité reste dans Grafana, hors de l'application (voir § 5.5).

---

## 2. Couleurs & Tokens

Deux thèmes, **Clair** et **Sombre**, partagent les mêmes composants : seules les variables CSS changent (§ 2.4). Par défaut, l'interface suit le réglage du système (`prefers-color-scheme`) ; l'utilisateur peut forcer l'un ou l'autre (§ 2.5).

### 2.1 Palette Principale & Surfaces

| Token CSS | Rôle | Valeur (Clair) | Aperçu / Usage |
| :--- | :--- | :--- | :--- |
| `--color-brand-primary` | Jaune principal (Doré) | `#F4C842` | Boutons d'action principaux (CTA), logo, repères actifs |
| `--color-brand-hover` | Jaune principal (Survol) | `#E5B832` | État `:hover` des actions principales |
| `--color-brand-soft` | Crème (Accent doux) | `#FDF6DC` | Sélection légère, surbrillance douce, badges d'identité |
| `--color-brand-ink` | Texte sur jaune | `#18181B` | Contraste élevé ($\text{AAA}$) sur fond `#F4C842` |
| `--color-bg-canvas` | Gris chaud (Fond général) | `#F6F5F2` | Arrière-plan global de l'application et de la sidebar |
| `--color-bg-surface` | Blanc (Surfaces) | `#FFFFFF` | Zone de conversation, cartes, modales, panneaux |
| `--color-bg-subtle` | Surface secondaire | `#EFECE6` | États de survol neutres, champs de saisie |

### 2.2 Typographie & Bordures

| Token CSS | Rôle | Valeur (Clair) | Usage |
| :--- | :--- | :--- | :--- |
| `--color-text-primary` | Charbon (Texte principal) | `#18181B` | Titres, corps de messages, libellés actifs |
| `--color-text-secondary` | Texte secondaire | `#52525B` | Aperçus de messages, métadonnées, sous-titres |
| `--color-text-muted` | Texte discret | `#8E8E98` | Placeholders, icônes et états inactifs. **Pas pour du texte lisible** : contraste < 4,5 (mesure axe), utiliser `--color-text-secondary` pour les horodatages |
| `--color-border-subtle` | Bordure discrète | `#E4E2DC` | Séparateurs de panneaux, contours de cartes |
| `--color-border-strong` | Bordure active | `#D0CDC4` | Contours d'inputs au focus neutre, boutons secondaires |

### 2.3 Palette Secondaire & Sémantique (Utilisée avec modération)

Utilisée exclusivement pour les statuts de présence, la qualité d'appel, l'état des services techniques et la différenciation sobre des avatars.

| Token CSS | Rôle | Valeur | Usage |
| :--- | :--- | :--- | :--- |
| `--color-status-success` | Vert Émeraude | `#16A34A` | En ligne, qualité d'appel excellente, service opérationnel |
| `--color-status-success-bg` | Fond succès doux | `#DCFCE7` | Pastilles de statut positif |
| `--color-status-warning` | Ambre | `#D97706` | Qualité d'appel moyenne, alerte modérée, latence dégradée |
| `--color-status-warning-bg` | Fond alerte doux | `#FEF3C7` | Pastilles d'avertissement |
| `--color-status-danger` | Corail / Rouge | `#DC2626` | Raccrocher, suppression, qualité faible, service hors-ligne |
| `--color-status-danger-bg` | Fond danger doux | `#FEE2E2` | Pastilles d'erreur critique |
| `--color-status-info` | Bleu Ardoise | `#2563EB` | Étiquettes techniques, liens Grafana |
| `--color-status-info-bg` | Fond info doux | `#DBEAFE` | Étiquettes techniques |

### 2.4 Thème Sombre

```css
[data-theme="dark"] {
  --color-bg-canvas: #121214;
  --color-bg-surface: #1A1A1E;
  --color-bg-subtle: #242429;
  --color-text-primary: #F4F4F5;
  --color-text-secondary: #A1A1AA;
  --color-text-muted: #71717A;
  --color-border-subtle: #27272A;
  --color-brand-soft: rgba(244, 200, 66, 0.14);
}
```

Le jaune de marque, les couleurs sémantiques et `--color-border-strong` gardent leur valeur claire.

### 2.5 Choix du thème

* **Trois options** : `Système` (par défaut), `Clair`, `Sombre`, présentées en sélecteur segmenté (groupe de boutons radio, texte `Caption`, option active sur fond `--color-brand-soft`).
* **Emplacement** : pied de la sidebar dans l'espace connecté ; coin supérieur droit sur l'écran de connexion.
* **Mémorisation** : un thème forcé est enregistré dans le navigateur (`localStorage`, clé `chatisen.theme`) ; revenir à `Système` efface ce choix. Sans stockage disponible (navigation privée), le choix vaut pour la session.
* **Application** : le thème actif est posé sur `<html data-theme>` avant le premier rendu (`apps/web/src/lib/theme.ts`).

### 2.6 Logo et ambiance

* **Logo** (`apps/web/src/ui/Logo.tsx`, `apps/web/public/favicon.svg`) : carré doré `#F4C842` aux coins arrondis, tracé `#18181B` de `4px`. Un « C » ouvert à droite qui est aussi une bulle (queue en bas à gauche), avec une onde de voix et un point dans son ouverture : messagerie et appels en un seul signe. Couleurs lues depuis les tokens dans l'application ; codées en dur dans le favicon. Le logo est décoratif : le nom « ChatISEN » est toujours écrit à côté (`Wordmark`, « ISEN » en gras).
* **Ambiance des écrans d'accueil** (connexion, aucune conversation ouverte) : halo doré `--color-brand-glow` en dégradé radial et trame de points `--color-pattern` (pas de `22px`). Le jaune reste un halo, jamais un aplat.
* **Ombre douce** `--shadow-float` : réservée aux éléments qui flottent (carte de connexion, modales, zone de saisie, aperçu illustratif). Les panneaux et listes gardent la bordure `1px`.
* **Mouvement** `--motion-fast` (`160ms`) pour les survols et le focus ; apparition des messages et de l'aperçu de connexion seulement si `prefers-reduced-motion` ne le refuse pas.

| Token CSS | Clair | Sombre |
| :--- | :--- | :--- |
| `--color-brand-glow` | `rgba(244, 200, 66, 0.35)` | `rgba(244, 200, 66, 0.16)` |
| `--color-pattern` | `rgba(24, 24, 27, 0.07)` | `rgba(255, 255, 255, 0.05)` |
| `--shadow-float` | ombre légère | ombre plus dense |

### 2.7 Page de connexion

* **Grand écran** : présentation à gauche (logo, promesse « Discutez, appelez, avancez ensemble. », quatre fonctionnalités, aperçu illustratif de messages et d'un appel), carte du formulaire à droite.
* **Écran moyen** (< `1024px`) : présentation au-dessus, sans l'aperçu. **Téléphone** (§ 4.1) : carte seule, avec le logo.
* L'aperçu est décoratif (`aria-hidden`) et ne contient que des noms fictifs.

### 2.8 Page d'accueil (espace connecté)

* **Quand** : à la connexion et au rechargement, aucune conversation n'est ouverte : la zone principale affiche l'accueil (`apps/web/src/features/home/`). Elle revient dès qu'aucune conversation n'est ouverte, avec l'entrée `Accueil` de la sidebar ou le logo (§ 5.1).
* **Contenu**, dans cet ordre : date du jour, salutation au prénom (« Bonjour » ou « Bonsoir » dès 18 h, heure locale) et phrase des non-lus ; actions `Ouvrir la messagerie` (principale, jaune ; sur ordinateur, ouvre la conversation la plus récente) et `Nouvelle conversation` (secondaire) ; trois chiffres (`Non lus`, `Conversations`, `En ligne`, pastille dorée à côté des non-lus s'il y en a) ; carte `Reprendre` (4 conversations les plus récentes, mêmes lignes que la sidebar) ; carte `En ligne maintenant` (contacts en ligne, un clic ouvre la conversation privée s'il y en a une) ; rappel des appels audio et vidéo sur fond `--color-brand-soft`.
* **Données** : uniquement celles déjà chargées par la liste et la présence (aucun appel d'API en plus).
* **Ambiance** : celle des écrans d'accueil (§ 2.6), halo en haut à gauche ; cartes à bordure `1px`, rayon `12px`, sans ombre.
* **Disposition** : largeur max. `960px` ; sous `1024px`, les cartes passent l'une sous l'autre. **Téléphone** (§ 4.1) : l'accueil occupe tout l'écran, sans la sidebar ; `Ouvrir la messagerie` affiche la liste.
* **Mouvement** : apparition échelonnée des blocs (`240ms`), seulement si `prefers-reduced-motion` ne la refuse pas.

---

## 3. Typographie

La famille typographique unique est **Geist** (accompagnée de **Geist Mono** pour les identifiants techniques).

| Style | Famille | Taille | Hauteur de ligne | Graisse | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `Display / H1` | Geist | `22px` (`1.375rem`) | `28px` | `600` (SemiBold) | Titres de vues principales |
| `Heading / H2` | Geist | `16px` (`1rem`) | `24px` | `600` (SemiBold) | Nom de la conversation active, titres de modales |
| `Section Label` | Geist | `11px` (`0.6875rem`) | `16px` | `600` (SemiBold) | Catégories sidebar (`PRIVÉES`, `GROUPES`), uppercase, tracking `+0.06em` |
| `Body / Message` | Geist | `14.5px` (`0.906rem`) | `22px` | `400` (Regular) | Corps des messages et contenus courants |
| `UI / Control` | Geist | `13.5px` (`0.844rem`) | `20px` | `500` (Medium) | Boutons, éléments de liste, onglets |
| `Caption / Meta` | Geist | `12px` (`0.75rem`) | `16px` | `400` (Regular) | Horodatages, rôles, indications de statut |
| `Code / Log` | Geist Mono | `12px` (`0.75rem`) | `18px` | `400` (Regular) | `requestId`, identifiants de session |

---

## 4. Espacements, Densité & Structure

* **Unité de base** : Grille de `4px`.
* **Marges internes des panneaux** : `24px` à `32px` dans les zones principales pour garantir une respiration visuelle constante.
* **Espacement entre groupes de messages** : `20px` entre deux interlocuteurs différents ; `4px` entre deux messages consécutifs du même auteur.
* **Rayons de bordure** :
  * Boutons, champs de saisie, éléments de liste : `8px`
  * Cartes, modales, conteneurs vidéo : `12px`
  * Badges de non-lus et statuts : `9999px` (pilule)
* **Bordures** : `1px solid var(--color-border-subtle)` privilégiée sur les ombres portées.

### 4.1 Petits écrans (téléphone)

* **Seuil** : `767px` de large ou moins (`@media (max-width: 767px)`, même valeur côté script dans `Shell.tsx`).
* **Une seule colonne** : la liste des conversations **ou** la conversation ouverte, jamais les deux. Un bouton `Retour aux conversations` (icône chevron) ramène à la liste ; il est masqué au-delà du seuil.
* **Arrivée sur l'accueil** (§ 2.8) : une vue à la fois, l'accueil, la liste ou la conversation ouverte. Aucune conversation n'est ouverte automatiquement au chargement, sur téléphone comme sur ordinateur. `Retour aux conversations` ramène à la liste ; l'entrée `Accueil` de la liste ramène à l'accueil.
* **Marges** : `16px` au lieu de `32px` ; les actions d'en-tête (`Appel vocal`, `Appel vidéo`, `Membres`) et le bouton `Envoyer` passent en icône seule, leur libellé reste lu par les lecteurs d'écran.
* **Cibles tactiles** : `44px` minimum (éléments de liste `56px`). Les zones basses respectent `env(safe-area-inset-bottom)`.

### 4.2 Icônes

* SVG inline (`apps/web/src/ui/icons.tsx`), trait `2px`, couleur héritée du texte, aucune bibliothèque d'icônes.
* Toujours décoratives (`aria-hidden`) : le bouton qui les porte garde un nom accessible.

---

## 5. Composants Clés & Règles Métiers

### 5.1 Navigation & Sidebar Rétractable
* **Largeur déployée** : `296px`.
* **Largeur rétractée** : `76px` (affiche uniquement les icônes de navigation, l'avatar unique de chaque conversation et le badge numérique de non-lus). Bouton `Réduire / Déployer la barre latérale` à côté du logo ; choix mémorisé dans le navigateur (`localStorage`, clé `chatisen.sidebar`). Les textes restent dans le DOM, masqués visuellement, pour les lecteurs d'écran. Sans effet sur téléphone (§ 4.1).
* **Accueil** : le logo et l'entrée `Accueil` (icône maison, sous le bouton de création) ramènent à la page d'accueil (§ 2.8) ; l'entrée porte le repère actif quand l'accueil est affiché.
* **Recherche** : champ `Rechercher…` sous le bouton de création, filtre les deux sections par titre, sans tenir compte des majuscules ni des accents ; `Échap` l'efface.
* **Bouton d'action unique** : `+ Créer une conversation` placé en tête de sidebar (fond `#F4C842`, texte `#18181B`). Ouvre une modale proposant explicitement le choix entre **Conversation privée** et **Groupe**.

### 5.2 Liste des Conversations & Notifications
* **Catégorisation stricte** : Deux sections distinctes et repliables : **Privées** et **Groupes**.
* **Avatars de groupe** : **Aucun avatar empilé.** Chaque groupe possède un avatar carré aux coins arrondis (`10px`) affichant soit une icône thématique sobre, soit les initiales du groupe sur un fond pastel cohérent.
* **Avatars à initiales** (`apps/web/src/ui/Avatar.tsx`) : rond pour une personne, carré `10px` pour un groupe. Le fond est tiré, de façon stable à partir de l'identifiant, parmi les fonds doux de la palette sémantique (§ 2.3 : `*-bg`) et le jaune de marque ; le texte reste `--color-brand-ink` dans les deux thèmes. Même personne, même couleur partout (liste, en-tête, messages).
* **Conversation ouverte** : fond `--color-brand-soft` et repère doré de `3px` à gauche. **Non-lus** : titre en gras et aperçu en texte principal.
* **Ligne de conversation** : avatar, titre, heure du dernier message (`HH:MM` aujourd'hui, `Hier`, sinon `JJ/MM`), aperçu sur une ligne et badge de non-lus.
* **Présence** : pastille verte (`--color-status-success`, détourée de `--color-bg-surface`) en bas à droite de l'avatar d'une conversation privée quand l'autre personne est connectée. Décorative : l'état est aussi donné en texte (« , en ligne » masqué visuellement dans la liste, sous-titre `En ligne` dans l'en-tête). Seule la présence des contacts est visible (membres d'une conversation commune).
* **Frappe dans la liste** : l'aperçu devient `En train d'écrire…` (privée) ou `Prénom écrit…` (groupe), en italique et texte principal.
* **Pied de sidebar** : profil (avatar, nom affiché, `@nom_utilisateur`), bouton `Se déconnecter` (icône) et choix du thème (§ 2.5).
* **Hors de l'onglet** : le titre de l'onglet porte le total des non-lus (`(3) ChatISEN`, plafonné à `99+`). Une notification du navigateur est envoyée pour un message reçu quand l'onglet est caché, seulement si l'utilisateur l'a autorisée par le bouton cloche du pied de sidebar (jamais de demande d'autorisation au chargement). Une notification par conversation (la suivante remplace la précédente).
* **Notifications** : Uniquement représentées par un **badge numérique de messages non lus** (pilule dorée `#F4C842` ou sombre sobre avec compteur). Aucune pastille animée ni bannière intrusive.

### 5.3 Flux de Messages (Sans bulles massives)
* Les messages adoptent une présentation éditoriale épurée, alignée à gauche, sans bulles colorées massives :
  * **Avatar** (`36px`) + **Nom d'affichage** + **Horodatage discret** sur la ligne d'en-tête.
  * **Corps du texte** directement sur la surface blanche (`--color-bg-surface`), limité à une largeur maximale de `72ch` pour un confort de lecture optimal.
  * Survol d'un message : fond `--color-bg-canvas` discret.
  * Liens `http(s)` cliquables (soulignés en doré, ouverts dans un nouvel onglet avec `rel="noopener noreferrer nofollow"`) ; aucun autre schéma n'est transformé en lien.
  * Chargement : squelettes (blocs qui respirent) au lieu d'un texte, dans la liste des conversations et le fil.
  * Les messages de l'utilisateur courant sont distingués par un léger repère latéral doré (`2px solid #F4C842`) ou une mention `Vous` discrète, conservant une harmonie visuelle totale.
  * États de livraison discrets (ex. : *Envoi…* puis horodatage confirmé via `seq` serveur).
  * **Accusé `Vu`** (conversation privée) : en `Caption` secondaire, sous **mon dernier message** seulement, quand l'autre membre l'a lu. Pas d'accusé par message ni dans les groupes (trop bruyant).
  * **Séparateurs de jour** : `Aujourd'hui`, `Hier`, le jour de la semaine dans les 7 derniers jours, sinon la date complète ; libellé `Caption` centré sur un filet `--color-border-subtle`.
* **En-tête de conversation** : avatar, titre, sous-titre (`N membres`, `En ligne` ou `Conversation privée`) et actions à droite.
* **Indicateur de frappe** : ligne `Caption` italique entre le fil et la zone de saisie (« Bob est en train d'écrire… », « Bob et Claire sont… », « Plusieurs personnes sont… »), à hauteur réservée pour ne pas faire sauter la mise en page ; annoncée poliment aux lecteurs d'écran (`aria-live="polite"`). Elle s'efface à l'envoi, après 4 s sans frappe, ou au bout de 6 s sans nouvelle.
* **Zone de saisie** : une carte (champ et bouton `Envoyer`) au rayon `12px` avec `--shadow-float` ; elle s'agrandit avec le texte jusqu'à environ 6 lignes (`160px`), puis défile ; `Entrée` envoie, `Maj+Entrée` va à la ligne (rappel en `Caption` sous la carte, masqué sur téléphone) ; contour doré et halo au focus.

### 5.4 Interface d'Appel (Remplacement de la conversation)
* **Scène** : panneau sombre dans les deux thèmes (fond `#141417`, halo doré), au-dessus de l'application floutée ; plein écran sur téléphone. Grand avatar (`112px`) du correspondant : deux ondes dorées pendant la sonnerie, anneau vert une fois connecté. Chrono dans une pastille avec point vert.
* **Boutons ronds** de `56px`, icône et libellé visible dessous (nom accessible identique) : `Accepter` (vert, pulsation), `Refuser` / `Raccrocher` / `Annuler l'appel` (rouge), micro et caméra (gris translucide, blanc quand coupés).
* Lorsqu'un appel audio ou vidéo est actif, **la zone de conversation est intégralement remplacée** par la scène d'appel.
* **Indicateur de qualité** : Un badge simple et lisible en haut de l'écran traduit l'état de la connexion WebRTC sans aucune donnée technique (pas de RTT, jitter ou perte de paquets exposés) :
  * `● Qualité : Excellente` (Vert)
  * `● Qualité : Correcte` (Ambre)
  * `● Qualité : Instable` (Rouge)
* **Barre de contrôles** : Centrée en bas de scène, regroupant 4 actions sobres (partage d'écran : pas encore implémenté) :
  1. **Microphone** (Activer / Couper)
  2. **Caméra** (Activer / Couper)
  3. **Partage d'écran** (Démarrer / Arrêter)
  4. **Raccrocher** (Bouton rouge `#DC2626` mettant fin à l'appel et restaurant la conversation)

### 5.5 Espace Administration — Hors périmètre actuel
* L'observabilité passe par **Grafana**, servi derrière Caddy sur `/grafana` avec un accès protégé (voir `docs/architecture.md` § 8.1 et § 10.1). L'application ne contient pas d'espace d'administration.
* Un espace d'administration dans l'application relève du contrôle d'accès avancé (extension, risque R5) et exposerait conversations et logs (NFR-04). Avant de le réintégrer : un ADR, des exigences SEC-xx et une issue dédiée.
