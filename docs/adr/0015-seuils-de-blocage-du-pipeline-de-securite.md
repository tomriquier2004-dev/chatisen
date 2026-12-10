# ADR-0015 : Seuils de blocage du pipeline de sécurité et politique d'exceptions

- **Statut** : proposé
- **Date** : 2026-12-03
- **Auteur (domaine)** : Tom (Flex, sécurité du pipeline)
- **Relecteur (autre domaine)** : Sha (infra), relu le 2026-12-10
- **Exigences concernées** : NFR-04, NFR-07
- **Issue** : #236 ; applique la politique à l'exception #181 (Caddy)
- **Remplace** : la mention « proposition de Tom en attendant l'ADR-0015 » de l'[ADR-0022](0022-registre-ghcr-et-deploiement-manuel-j1.md) § 3

## Contexte

Le pipeline bloque aujourd'hui sur deux scanners, avec des seuils appliqués depuis le 2026-11-26 (workflow `Images`, PR #143) mais jamais justifiés dans un ADR :

- **Trivy** (`.github/workflows/images.yml`) : après construction, chaque image (`api`, `web`, `postgres-backup`) est scannée avant publication dans GHCR. Seuils : sévérités `CRITICAL` et `HIGH`, avec `--ignore-unfixed`, code de sortie 1 en cas de faille, exceptions dans `.trivyignore`. La version du binaire est figée (`v0.76.2`, issue #209).
- **Semgrep** (`ci.yml`, job « Semgrep (SAST) », contrôle obligatoire de `main`) : `semgrep scan --config p/default --error`. Toute alerte du jeu `p/default` fait échouer le job : aucun filtre de sévérité n'est posé.

Contraintes : le dépôt est public et les images sont publiques (ADR-0022) ; l'équipe n'a pas le temps de trier des centaines d'alertes à quelques jours de la soutenance ; ce qui est noté est la **justification et la mesure** des choix (`AGENTS.md`).

Ce qui a été observé : le 2026-11-30, les images `api` et `postgres-backup` échouaient sur des failles `HIGH` de paquets Debian ayant un correctif (issue #177) ; trois classes de failles (paquets Debian, OpenSSL et busybox d'Alpine dans l'image de Caddy, `engine.io` et `ws` dans les dépendances Node) ont été corrigées par mise à jour (#178), sans rien ajouter à `.trivyignore`. Il reste une exception, CVE-2026-78661 (#181).

## Options considérées

1. **`CRITICAL` seul** : très peu de bruit, mais laisse passer les failles `HIGH` qui ont un correctif, donc évitables à coût nul. Les trois classes de failles de #177 étaient `HIGH`.
2. **`CRITICAL` et `HIGH`, y compris sans correctif** : la couverture maximale en apparence. La mesure ci-dessous montre qu'elle est **inutilisable** : le scan resterait rouge en permanence sur des failles qu'aucune action de l'équipe ne peut corriger.
3. **`CRITICAL` et `HIGH`, uniquement celles qui ont un correctif (`--ignore-unfixed`)** : bloque ce qui est corrigeable, laisse passer ce qui ne l'est pas. Contrepartie : les failles sans correctif deviennent invisibles dans le résultat du scan.
4. **Rapport sans blocage** : aucune friction, mais une image vulnérable serait publiée et déployée sans que personne l'ait décidé.
5. **Ajouter `MEDIUM`** : non mesuré ; l'équipe n'a pas le temps de les trier avant le 11 décembre.

## Décision

**Option 3** pour Trivy, et **tout blocage** pour Semgrep (`p/default`, `--error`), avec les règles suivantes.

1. **Seuils.** Trivy bloque sur `CRITICAL` et `HIGH` qui ont un correctif. Semgrep bloque sur toute alerte de `p/default`.
2. **Ordre de préférence pour corriger une faille**, du moins au plus coûteux en dette :
   1. **mettre à jour** la dépendance ou l'image de base (Dependabot, délai de 7 jours) ;
   2. **appliquer les correctifs du système** à la construction (`apt-get upgrade`, `apk upgrade`), en sachant que la construction dépend alors de l'état des dépôts à cet instant ;
   3. **retirer le composant inutile** de l'image (npm et corepack dans l'image de l'API, `gosu` dans l'image de sauvegarde) ;
   4. **seulement ensuite**, une exception.
3. **Politique d'exceptions.** Une exception est une ligne de `.trivyignore` précédée d'un commentaire qui donne : la justification (pourquoi la faille n'est pas exploitable chez nous), la date d'ajout, la **date de revue**, et le renvoi à une issue de suivi. La revue n'est jamais plus éloignée que **7 jours** ; elle retire la ligne si un correctif existe, sinon la prolonge **en l'écrivant**. Une exception n'est jamais ajoutée pour faire passer une PR sans que sa justification soit relue.
4. **Version du scanner choisie, pas subie** : `version:` explicite dans le workflow, la plus récente publiée depuis plus de 7 jours (issue #209).
5. **Publication** : l'image publiée est celle qui a été scannée ; si le scan échoue, rien n'est publié sur `main`.

## Mesures

Scan des trois images publiées pour le commit `7b80dc526ac3` de `main`, le **2026-12-03**, avec Trivy v0.76.2, `--scanners vuln`, sévérités `CRITICAL` et `HIGH`, sans `.trivyignore`, depuis le registre (`--image-src remote`).

| Image (condensat) | Avec `--ignore-unfixed` (le réglage retenu) | Sans `--ignore-unfixed` | Dont sans correctif |
| --- | --- | --- | --- |
| `api` (`sha256:e4ab5e98c7ae…`) | **0** CRITICAL, **0** HIGH | 1 CRITICAL, 24 HIGH (8 identifiants, 17 paquets) | 25 sur 25 |
| `web` (`sha256:77b3892a47ff…`) | 0 CRITICAL, **1** HIGH : CVE-2026-78661 (`x/net`, correctif 0.62.0), l'exception #181 | 0 CRITICAL, 2 HIGH | 1 (CVE-2026-116587, `go-jose` v3.0.5) |
| `postgres-backup` (`sha256:3a5530802f19…`) | **0** CRITICAL, **0** HIGH | 3 CRITICAL, 100 HIGH (36 identifiants) | 103 sur 103 |

Lecture :

- Avec le réglage retenu, `api` et `postgres-backup` passent et `web` ne présente que l'exception connue : le seuil est **atteignable**.
- Sans `--ignore-unfixed`, l'image de sauvegarde a 103 failles sans correctif (principalement la famille `libkrb5`, `libxml2` et `libsqlite3` de Debian 12.15) et l'image de l'API 25 : le scan serait rouge en permanence, sans levier d'action. C'est la raison du rejet de l'option 2.
- **Ce que `--ignore-unfixed` cache** : par exemple CVE-2026-116587 (`go-jose`, `HIGH`) dans le binaire de Caddy, et un `CRITICAL` (CVE-2023-45853, `zlib1g`) que Debian ne corrige pas.

## Conséquences

**Bénéfices** : un seuil que l'équipe peut tenir, des exceptions rares, datées et justifiées, un scan qui a déjà fait corriger trois classes de failles réelles en un jour.

**Limites assumées** (à énoncer devant le professeur) :

- **Les failles sans correctif ne sont pas surveillées.** 25 (`api`), 103 (`postgres-backup`) et 1 (`web`) au 2026-12-03 sont hors du résultat du scan. Un correctif publié plus tard ne sera vu qu'au prochain scan.
- **Le scan a lieu à la construction seulement.** Aucun scan planifié (`schedule`) : une image déjà publiée et déployée n'est pas réévaluée quand une nouvelle faille est connue. La mesure ci-dessus n'est qu'un état à une date.
- **Trivy ne bloque pas la fusion.** Les jobs d'images ne sont pas des contrôles obligatoires du ruleset (ils ne tournent que si certains chemins changent, un contrôle obligatoire attendrait indéfiniment sur les autres PR). Ils bloquent la **publication** sur `main` ; la fusion d'une PR rouge reste empêchée seulement par la relecture. Seul « Semgrep (SAST) » est obligatoire.
- **Semgrep : l'image du job était `semgrep/semgrep:latest`**, non épinglée. Corrigé le 2026-12-03 (PR #246) : `1.187.0` par condensat, même contenu que `latest` ce jour-là. Limite restante : Dependabot ne suit pas cette valeur (revue manuelle) et les règles de `p/default` sont téléchargées à chaque exécution, donc elles ne sont pas figées. Comme aucun filtre de sévérité n'est posé, une alerte mineure bloque autant qu'une grave.
- **Périmètre restreint** : le scan porte sur les vulnérabilités des images. Pas de scan des fichiers de configuration (Terraform, Compose) par Trivy ; `infra.yml` ne vérifie que la validité (shellcheck, `terraform validate`, `compose config`, `caddy validate`). Pas de scan de secrets en CI (gitleaks n'a été lancé qu'à la main, lors de la séance de tests du 2026-12-02). Pas de scan dynamique (OWASP ZAP : jamais lancé, suivi dans #27). Pas de SBOM.
- **Les exceptions n'expirent pas toutes seules.** La date de revue est un engagement humain. Trivy sait faire échouer une exception à une date donnée (syntaxe `exp:AAAA-MM-JJ` dans `.trivyignore`) ; **non essayé** ici, parce qu'une expiration pendant la semaine de la soutenance rendrait la CI rouge sans que personne l'ait voulu.

**À revoir si** : un scan planifié est ajouté ; un contrôle obligatoire peut couvrir les images (retrait du filtre de chemins) ; les failles sans correctif deviennent gênantes pour le professeur ; la politique d'expiration automatique est adoptée après la soutenance.

## Application à l'exception #181 (CVE-2026-78661, Caddy)

État au 2026-12-03 : Caddy **2.11.9** (publiée le 2026-11-05) reste la dernière version ; le correctif `golang.org/x/net` 0.62.0 est dans le `go.mod` de la branche principale de Caddy mais dans **aucune version publiée**. L'exception reste donc justifiée : notre `Caddyfile` n'utilise ni `templates` ni `browse`, aucun HTML fourni par un client n'est interprété (argument de non-exploitabilité **non testé** par une requête forgée).

Règle pour la revue du **2026-12-09** (faite le 2026-12-10, voir ci-dessous) : si une version de Caddy embarque `x/net` 0.62.0 ou plus, mettre à jour le condensat de l'image du client (`apps/web/Dockerfile`) et **retirer la ligne** ; sinon prolonger de 7 jours au plus et l'écrire dans le chapitre 10 du rapport.

**Revue du 2026-12-10** (un jour après la date prévue) : aucune version corrigée. Les releases et les tags de Caddy ont été relus par l'API GitHub : **2.11.9 (2026-11-05) reste la dernière**. Son `go.mod` référence `golang.org/x/net` v0.60.0 ; la branche principale référence v0.62.0 (dernier commit du 2026-12-02). Les trois images ont été scannées par Trivy dans le workflow `Images` du 2026-12-10 et le scan passe avec cette seule exception (cette revue n'a pas relancé Trivy en local). **Exception prolongée de 7 jours, jusqu'au 2026-12-17**, soit après la soutenance (suivi : #325). Décision prise par la règle ci-dessus, pas par une nouvelle analyse de l'exploitabilité, qui reste non testée par une requête forgée.

**Piste écartée pour l'instant** : construire Caddy avec `xcaddy` et `x/net` 0.62.0, ou à partir de la branche principale. Cela corrigerait la faille, mais ferait de l'équipe le mainteneur d'un binaire sur mesure (nouvelle surface de chaîne d'approvisionnement, mises à jour de sécurité à suivre à la main) : un ADR dédié serait nécessaire, et le gain porte sur une faille de déni de service que la configuration rend inatteignable.

## À vérifier avant de passer à « accepté »

- [x] Relecture par un autre domaine.
- [ ] `images.yml`, l'ADR-0022 et `architecture.md` renvoient à cet ADR (fait dans la PR qui le crée).
- [x] Épingler l'image Semgrep par condensat (PR #246, mergée le 2026-12-03).
- [x] Revue de l'exception #181 (faite le 2026-12-10 ; prolongée jusqu'au 2026-12-17, suivi dans #325) : résultat consigné dans #181, dans `.trivyignore` et dans le chapitre 10.
- [ ] Revue de l'exception #181 le 2026-12-09, résultat consigné dans #181 et dans le chapitre 10.

## Relecture infra (Sha, 2026-12-10)

Les seuils décrits correspondent au workflow `images.yml` (sévérités `CRITICAL,HIGH`, `ignore-unfixed: true`, `exit-code: 1`, `.trivyignore`) et la mesure du 2026-12-03 est cohérente avec la décision. **Reste avant « accepté »** : la revue de l'exception #181 prévue le 2026-12-09 n'est pas consignée ; Caddy 2.11.9 est toujours la dernière version au 2026-12-10, l'exception doit donc être prolongée de 7 jours au plus et écrite au chapitre 10 (à faire par Tom).
