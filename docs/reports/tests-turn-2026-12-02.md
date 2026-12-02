# Rapport : tests de la VM TURN et de coturn (2 décembre 2026)

> Issues #117, #12 · NFR-03, NFR-04 · Livrable 3 (déploiement) et 5 (sécurité) · ADR : [`0019`](../adr/0019-coturn-vm-dediee.md) · Configuration : [`infra/coturn/`](../../infra/coturn/)

## Objectif

Prouver que le relais TURN de la VM dédiée `chatisen-turn` fonctionne de bout en bout (UDP et TCP), refuse les identifiants invalides, ne relaie pas vers les réseaux internes, applique ses quotas, et que les ports prévus au pare-feu sont bien ouverts et les autres fermés. Les appels vocaux et vidéo réels ont été essayés par l'équipe le même jour (déclaré, non enregistré).

## Méthode

- **Outil** : `turnutils_uclient` de l'image officielle `coturn/coturn:4.6.2`, lancée avec `docker run` depuis un poste hors de GCP, et depuis la VM web pour le TCP et pour une autre origine réseau.
- **Identifiants** : générés comme le fait l'API (`username` = expiration:nom, `credential` = base64 de HMAC-SHA1 du secret partagé), avec le secret lu **sur la VM TURN** sans jamais l'afficher. Durée de vie 10 minutes, jetables.
- **Adresses** : l'IP de la VM TURN n'est pas consignée (dépôt public), notée `<IP TURN>`.
- Les cas négatifs (identifiants faux, expirés, forgés, pairs internes) vérifient que les refus sont bien des refus de coturn, pas des pannes.

## Résultats

| # | Test | Résultat |
| --- | --- | --- |
| T1 | STUN en UDP 3478 depuis un poste hors GCP | ✅ réponse « Binding success » (88 octets) |
| T2 | Allocation UDP et échange entre deux clients par le relais (`-y`, 2 clients × 10 messages de 160 o) | ✅ 20 envoyés, 20 reçus, **0 perte**, délai aller-retour moyen 23,3 ms (19 à 63 ms), gigue moyenne 3,85 ms |
| T2bis | Même test depuis la VM web (autre origine) | ✅ 0 perte |
| T3 | Même test en **TCP** (`-t`) depuis la VM web | ✅ 20/20, 0 perte, délai moyen 1,8 ms |
| T4a | Mauvais mot de passe | ✅ refus (« Cannot complete Allocation ») |
| T4b | Identifiant expiré (-60 s) | ✅ refus |
| T4c | Identifiant forgé (HMAC faux) | ✅ refus |
| T5 | Pair en adresse privée (`10.x`, la VM web) et en boucle locale (`127.0.0.1`) | ✅ `error 403 (Forbidden IP)` dans les deux cas (plages `denied-peer-ip`) |
| T6 | UDP 49200 (dans la plage de relais) envoyé depuis la VM web vers l'IP publique de la VM TURN | ✅ 1 paquet reçu sur la VM TURN (`tcpdump`) |
| T6bis | UDP 49300 (hors plage), même méthode | ✅ 0 paquet reçu (bloqué par le pare-feu) |
| T7 | Quota (`user-quota=12`) : 16 clients simultanés avec le même compte | ✅ `error 486 (Allocation Quota Reached)` renvoyé (2 refus observés ; le nombre exact dépend de la façon dont l'outil répartit les clients) |
| T8a | Débit : 300 Ko/s par client (2,4 Mbit/s) | ✅ 0 perte, délai moyen 24 ms |
| T8b | Débit : 1 200 Ko/s par client (9,6 Mbit/s) | ⚠️ **19 % de perte**, délai moyen 72 ms |
| T9 | Métriques (Prometheus) après les tests | ✅ cible `coturn` « up », `turn_total_allocations` = 27, environ 16 Mo relayés |

## Scan des ports (balayage depuis l'intérieur de GCP)

Depuis la **VM TURN vers l'IP publique de la VM web** : seuls 80 et 443 répondent. Depuis la **VM web vers l'IP publique de la VM TURN** : seul 3478 (TCP) répond ; 22, 80, 443, 5349, 5432, 6379, 3000, 9090, **9641** (métriques) et les TCP de la plage 49152-49252 sont fermés ou filtrés. Détail dans le [rapport de sécurité](tests-securite-infra-2026-12-02.md).

## Limites et points à connaître

- **T8b** : la perte à 9,6 Mbit/s peut venir du plafond `max-bps=1000000` de coturn ou de la liaison montante du poste de test ; le test ne les distingue pas. Un appel vidéo (1 à 2,5 Mbit/s) reste dans la zone sans perte (T8a).
- **TCP 3478 depuis le réseau de l'auteur** : la connexion est refusée (RST) par un équipement du réseau local, qui répond de même pour des adresses sans lien avec nous (`1.1.1.1:3000`). Le TCP n'a donc pu être prouvé que depuis GCP. **L'UDP, lui, passe depuis ce réseau.** Pour la salle de démonstration, il faudra tester le réseau sur place.
- Ces tests ne prouvent pas un appel WebRTC réel relayé (candidat `relay` dans `chrome://webrtc-internals`) : les appels ont été essayés par l'équipe, sans relevé du type de candidat.
- Le déploiement a nécessité cinq corrections de la configuration d'origine (PR #192).
