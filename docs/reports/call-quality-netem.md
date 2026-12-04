# Rapport — analyse de qualité WebRTC et PoC de détection d'anomalies

- **État au 4 décembre 2026** : collecteur et détecteurs implémentés ; correctif du timer fusionné et déployé ; validation par appel réel et campagne réseau non réalisées.
- **Tickets** : #25 (mesure de qualité) et #29 (PoC de détection).
- **Dans le rapport technique** : chapitre 7 § 7 pour la collecte, chapitre 12 § 4 pour l'analyse du PoC.

## Objectif

Comparer les mesures WebRTC (RTT, gigue, pertes, débit et type de candidat ICE) sous plusieurs conditions réseau, puis comparer deux détecteurs : seuils fixes et lissage EWMA. Il s'agit d'un PoC statistique simple, pas d'un modèle d'apprentissage automatique entraîné. Les labels expérimentaux décrivent la dégradation réseau injectée, pas la qualité ressentie par les participants.

## Collecte et état du correctif

Le navigateur extrait les statistiques via `RTCPeerConnection.getStats()` toutes les 5 secondes lorsque l'appel est connecté. Les échantillons sont envoyés par lots à l'API, qui vérifie que l'utilisateur participe à l'appel avant de les enregistrer dans `call_quality_samples`.

Un défaut empêchait le timer périodique de démarrer dans Chromium : `setInterval` était appelé avec un mauvais receveur et levait « Illegal invocation ». La PR #272 (issue #271) corrige l'appel via `globalThis` et ajoute un test de non-régression. Elle a été fusionnée le 4 décembre 2026 à 11:15 UTC et déployée à 11:16 UTC. Ce correctif enlève le blocage identifié dans le code ; il ne prouve pas encore qu'un appel réel écrit des échantillons en base.

## Protocole à exécuter

Établir un appel audio puis vidéo entre deux navigateurs et vérifier que plusieurs échantillons sont enregistrés **avant** le raccrochage. Réaliser ensuite un essai témoin, puis des essais avec latence, gigue, perte de paquets et combinaison de ces dégradations. Une seule variable doit changer à la fois, chaque scénario doit être répété au moins trois fois et les deux extrémités doivent être testées séparément. Les conditions appliquées, les navigateurs et les interruptions observées doivent être consignés. La campagne doit être effectuée dans un environnement de test isolé.

Les échantillons exportés sont associés à un label indiquant si une dégradation a été appliquée. Le script `scripts/analyze_call_quality.py` valide les données, puis compare les détecteurs sur les mêmes échantillons.

## Méthodes comparées

- **Seuils fixes** : anomalie si RTT ≥ 150 ms, gigue ≥ 30 ms ou pertes ≥ 3 %.
- **EWMA** : mêmes seuils appliqués aux métriques lissées, avec alpha = 0,3 par défaut et un état séparé par appel.

Ces valeurs sont des paramètres initiaux de PoC, pas des SLO ni des garanties de qualité. Après collecte, l'analyse pourra comparer médiane et p95 du RTT, gigue et pertes moyens, part des candidats relay, précision, rappel, F1 et matrice de confusion. Les faux positifs et les cas d'échec devront être discutés.

## Résultats et limites au 4 décembre 2026

La campagne réseau n'a pas été exécutée et aucun jeu de données labellisé n'est disponible. L'arrivée périodique d'échantillons en base pendant un appel réel n'a pas non plus été confirmée. Il n'existe donc pas encore de médiane/p95, de part TURN ni de précision, rappel ou F1 à rapporter.

Les compteurs `getStats()` varient selon le navigateur, le codec et le type de flux. Le candidat ICE décrit le chemin sélectionné, mais ne suffit pas à expliquer une dégradation. L'EWMA peut retarder la détection au début d'un incident et prolonger une alerte après son arrêt ; ses paramètres devront être évalués sur les répétitions. Les résultats d'un petit banc d'essai ne seront pas généralisables à tous les réseaux, appareils et navigateurs.
