# Rapport — analyse de qualité WebRTC et PoC de détection d'anomalies

- **Statut au 4 décembre 2026** : collecteur et détecteurs implémentés ; correctif du démarrage périodique fusionné ; validation par capture réelle et campagne réseau non réalisées.
- **Tickets** : #25 (mesure qualité), #29 (PoC de détection)
- **Rapport associé** : chapitre 7, sections 5 et 7.

## Objectif

Comparer les mesures WebRTC (RTT, jitter, pertes, débit et type de candidat ICE) sous plusieurs conditions réseau, puis comparer deux détecteurs simples. L'analyse doit distinguer les connexions directes (host / srflx) des connexions relayées (relay).

Ce PoC compare des règles à seuil fixe et un lissage EWMA. Il ne s'agit pas d'un modèle d'apprentissage automatique entraîné. Aucun score ni résultat expérimental n'est présenté sans jeu de données réel.

## État de l'implémentation

Le navigateur extrait les statistiques via RTCPeerConnection.getStats(). Le collecteur échantillonne les métriques toutes les 5 secondes lorsque l'appel passe à l'état connected, regroupe les échantillons par lots de 6 (60 au maximum par requête) et envoie le reliquat au raccrochage. L'API vérifie que l'utilisateur authentifié participe à l'appel avant d'enregistrer les données dans call_quality_samples.

Un défaut empêchait le démarrage du timer dans Chromium : setInterval était appelé avec un mauvais receveur et levait « Illegal invocation ». Le correctif de la PR #272 (issue #271) appelle la fonction via globalThis et ajoute un test de non-régression. Ce correctif est présent dans apps/web/src/features/calls/quality.ts. Il lève le blocage identifié dans le code, mais ne prouve pas qu'un appel réel a écrit des échantillons en base : cette vérification reste à faire dans un navigateur avec deux participants.

## Protocole de collecte à exécuter

1. Préparer deux clients de test, une API avec les paramètres TURN configurés et une base migrée ; établir un appel audio puis vidéo 1-1.
2. Vérifier qu'au moins plusieurs lignes sont écrites dans call_quality_samples pendant l'appel, avant le raccrochage. Conserver l'heure, l'identifiant d'appel et le navigateur utilisés.
3. Réaliser une série témoin sans dégradation, puis modifier une seule variable réseau à la fois :
   - latence : **tc qdisc replace dev <interface> root netem delay 100ms** ;
   - jitter : **tc qdisc replace dev <interface> root netem delay 50ms 20ms** ;
   - perte : **tc qdisc replace dev <interface> root netem loss 2%** ;
   - combinaison : **tc qdisc replace dev <interface> root netem delay 100ms 20ms loss 2%**.
4. Appliquer la dégradation sur le chemin réseau d'un client, puis répéter sur l'autre extrémité pour vérifier les deux directions. Consigner l'interface, la machine, le sens et la configuration appliquée.
5. Répéter chaque scénario au moins trois fois avec une durée identique. Noter le navigateur, le système, le codec si disponible, les heures de début/fin et les interruptions observées.
6. Restaurer le réseau après chaque essai avec **tc qdisc del dev <interface> root**. Ces commandes nécessitent Linux et les privilèges nécessaires ; elles doivent être utilisées dans un environnement de test isolé, jamais sur une interface de production.
7. Exporter les échantillons et associer le label degraded au scénario réellement appliqué (0 pour le témoin, 1 pour un scénario dégradé). Ce label décrit l'injection réseau, pas la qualité ressentie.

## Format de données et détecteurs

Le CSV attendu par scripts/analyze_call_quality.py contient :

~~~csv
call_id,scenario,ts,rtt_ms,jitter_ms,packet_loss_pct,bitrate_kbps,candidate_type,degraded
~~~

Le script compare deux approches :
- **Seuils fixes** : anomalie si RTT ≥ 150 ms, jitter ≥ 30 ms ou pertes ≥ 3 %.
- **EWMA** : mêmes seuils appliqués aux métriques lissées, avec alpha = 0,3 par défaut et état séparé par appel.

Ces seuils sont des paramètres initiaux de PoC, pas des SLO ni des garanties de qualité. La précision, le rappel, le F1 et la matrice de confusion ne pourront être calculés qu'après la collecte d'un CSV labellisé. Les labels mesurent le scénario contrôlé ; ils ne remplacent pas une évaluation subjective par les participants.

Pour rejouer l'analyse et les tests du script :

~~~bash
python scripts/analyze_call_quality.py path/to/call-quality-netem.csv --output docs/reports/call-quality-analysis.json
python -m unittest discover -s scripts -p 'test_*.py'
~~~

## Résultats et limites au 4 décembre 2026

La campagne tc netem n'a pas été exécutée. Aucun jeu de données labellisé n'est disponible et aucune capture n'a encore confirmé l'écriture périodique d'échantillons pendant un appel réel. Il n'y a donc pas de médiane/p95, de part TURN, de précision, de rappel ni de F1 à rapporter.

Les compteurs de getStats() varient selon le navigateur, le codec et le type de flux. Le candidat ICE décrit le chemin sélectionné, mais ne suffit pas à identifier la cause d'une dégradation. Un EWMA peut retarder la détection au début d'un incident et prolonger une alerte après son arrêt ; alpha devra être évalué sur les répétitions. Les résultats d'un petit banc d'essai ne pourront pas être généralisés à tous les réseaux, appareils et navigateurs.
