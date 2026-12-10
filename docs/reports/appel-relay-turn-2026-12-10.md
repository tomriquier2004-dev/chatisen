# Rapport : appel réel relayé par TURN entre deux réseaux (10 décembre 2026)

> Issue #117 · FR-09, FR-10, NFR-03, NFR-04 · ADR : [`0009`](../adr/0009-webrtc-p2p-coturn.md), [`0019`](../adr/0019-coturn-vm-dediee.md) · Tests du service TURN : [`tests-turn-2026-12-02.md`](tests-turn-2026-12-02.md) · Configuration : [`infra/coturn/`](../../infra/coturn/)

## Objectif

Prouver qu'un appel audio et un appel vidéo de ChatISEN, passés en production entre deux réseaux différents, empruntent le relais TURN de la VM dédiée `chatisen-turn`. La preuve attendue est la paire de candidats sélectionnée de type `relay`, lue dans `chrome://webrtc-internals`, sur un appel d'au moins une minute. Le rapport du 2 décembre testait le service TURN avec `turnutils_uclient`, pas un appel du navigateur.

## Méthode

- **Quand** : jeudi 10 décembre 2026, entre 9 h 35 et 9 h 59 (heure de Paris), après le déploiement de #272 (correctif de la collecte `getStats()`, #271).
- **Qui** : Théo et Mathys, chacun avec son compte, dans leur conversation privée, sur https://dc-ops.isen.fedyna.fr.
- **Réseaux** : Théo sur le partage de connexion 4G d'un téléphone ; Mathys sur le wifi de l'école (« wifisen »). Les adresses IP ne sont pas consignées (dépôt public).
- **Navigateurs** : Chrome 158.0.8127.107 (Stable, 64 bits) sur deux ordinateurs portables.
- **Aucun forçage** : la configuration lue dans `webrtc-internals` ne contient que `iceServers` (STUN, TURN en UDP et TURN en TCP sur le port 3478), sans `iceTransportPolicy: "relay"`. Le navigateur a choisi le relais lui-même.
- **Lecture** : tableau « ICE candidate grid » de `chrome://webrtc-internals` (paire à l'état `succeeded`) et tables de statistiques (`transport`, `local-candidate`, `remote-candidate`) ; captures de l'écran d'appel avec le minuteur.

## Résultats

| Appel | Durée | État | Candidat local (Théo) | Candidat distant (Mathys) | Protocole vers TURN | RTT | Son / image |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Vidéo, 9 h 35 (premier essai) | 32 s relevées (capture prise trop tôt) | `connected` (ICE et DTLS) | `relay` | `relay` | UDP | 71 ms | image et son reçus des deux côtés ; VP8 480p, Opus |
| Audio, 9 h 37 (premier essai) | 45 s relevées (capture prise trop tôt) | `connected` | `relay` | `relay` | UDP | 79 ms | son des deux côtés |
| Audio, 9 h 55 | 1 min 05 s (minuteur) | `connected` | `relay` | `relay` | UDP | 69 ms | son des deux côtés ; 33 requêtes STUN de contrôle sur 33 réussies |
| Vidéo, 9 h 57 | 1 min 33 s (minuteur) | ICE `completed`, connexion `connected` | `relay` | `relay` | UDP | 62 ms | image et son des deux côtés ; environ 15,3 Mo envoyés et 6,7 Mo reçus en 1 min 19 s (9 h 57 min 30 s à 9 h 58 min 49 s) |

Constats sur l'appel vidéo de 9 h 35 (relevé texte complet de `webrtc-internals`) :

- **Une seule paire a abouti** : `relay` (UDP) côté Théo vers `relay` côté Mathys, avec 15 requêtes STUN de contrôle sur 15 réussies et environ 5,6 Mo envoyés pour 9,7 Mo reçus en 32 s.
- **Les chemins directs n'ont reçu aucune réponse** : les paires entre les candidats `host` de Théo et les candidats `host` et `srflx` de Mathys sont restées `in-progress` (4 à 6 requêtes, 0 réponse) ou `failed`. Le relais était donc nécessaire entre ces deux réseaux, et pas seulement choisi.
- **Le TURN en TCP est aussi alloué** : un candidat `relay` de protocole TCP a été obtenu, mais sa paire n'a pas été retenue (`waiting`).
- **Adresses reçues de l'autre participant** : le navigateur de Théo a reçu les candidats `host` (adresses privées, dont celle d'une carte réseau virtuelle) et `srflx` (adresse publique) de Mathys. Cela confirme par la mesure la menace T25 du [chapitre 10](../technical-report/10-evaluation-securite.md) : l'autre participant d'un appel voit les adresses de l'appelant.

## Complément du 2026-12-10, 14 h 58 : adresse de relais corrigée

Après la fusion de la PR #328, un nouvel appel relevé par Théo dans `webrtc-internals` (14 h 58, heure de Paris) a une paire sélectionnée `relay` des deux côtés, dont les deux adresses sont l'IP publique de la VM TURN (non recopiée ici) : `203.0.113.10` n'apparaît plus. La configuration corrigée est donc active sur la VM TURN. Limites : un seul appel ; l'opération faite sur la VM (mise à jour du fichier, recréation du conteneur) n'est pas tracée dans le dépôt. La limite ci-dessous sur l'adresse de relais décrit l'état du matin.

## Limites et points à connaître

- **Adresse de relais annoncée par coturn incorrecte.** Les candidats `relay` portent l'adresse `203.0.113.10`, une adresse de documentation (RFC 5737), et non l'IP publique de la VM TURN. Cause : `infra/coturn/turnserver.conf` contient encore la ligne d'exemple `external-ip=203.0.113.10/172.30.0.10`, qui s'ajoute à `--external-ip` passée par Compose. Conséquence probable, non mesurée : un pair qui ne passe pas lui-même par ce coturn ne peut pas joindre l'adresse de relais annoncée, donc les appels ne réussissent en relais que lorsque **les deux** navigateurs relaient par ce même serveur (cas observé ici). Les chemins directs sans réponse s'expliquent sans doute par le filtrage du réseau mobile, mais le défaut de configuration empêchait aussi les paires mixtes `relay`/`srflx`. Correctif proposé à part (#327), à relire par l'infra.
- Un seul couple de réseaux (4G et wifi de l'école), deux appels par type, pas de mesure sous charge ni d'appel de plus de deux minutes.
- Le relais forcé (`iceTransportPolicy: "relay"`) n'a pas été nécessaire : le relais est apparu sans forçage.
- La collecte `getStats()` en production (lignes dans `call_quality_samples` toutes les 5 s, #271) n'a pas été vérifiée en base pendant ces appels.
- Les captures d'écran sont jointes à l'issue #117, pas au dépôt : elles montrent les participants et des adresses IP.
