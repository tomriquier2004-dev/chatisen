# 3. Recherche technique et architecturale

Ce chapitre compare les options techniques face aux besoins de temps réel, d'appels audio/vidéo, de montée en charge et de disponibilité. La description des composants et de leurs interfaces reste au [chapitre 5](05-conception-architecture.md).

## 3.1. Temps réel et concurrence

Le polling HTTP est simple, mais multiplie les requêtes et ajoute un délai lié à la fréquence d'interrogation. SSE convient aux notifications serveur-vers-client, mais les réponses nécessitent des requêtes HTTP séparées. WebSocket fournit un canal bidirectionnel ; il faut toutefois gérer les accusés, la reconnexion et la diffusion entre instances. ChatISEN utilise Socket.IO pour la messagerie et la signalisation : ses accusés signalent le traitement d'un événement, mais ne garantissent ni sa persistance ni sa lecture par le destinataire. La reprise s'appuie donc sur la synchronisation applicative et la base (ADR-0004).

La concurrence des messages est gérée dans PostgreSQL : un identifiant idempotent évite les doublons et un numéro de séquence est attribué dans une transaction. Les envois dans une même conversation sont sérialisés par verrouillage de sa ligne (ADR-0008). L'ordre est ainsi protégé, mais le coût de cette contention sous forte charge n'est pas isolé par les mesures disponibles.

## 3.2. Audio/vidéo et réseaux dégradés

Faire transiter les médias par l'API augmenterait sa consommation réseau et en ferait un goulot d'étranglement. Le choix WebRTC P2P sépare le média chiffré de la signalisation Socket.IO ; STUN aide à découvrir le chemin réseau et TURN relaie le média lorsqu'un chemin direct est impossible (ADR-0009).

~~~mermaid
flowchart LR
    A["Navigateur A"] <-->|"Signalisation Socket.IO"| API["API Fastify"]
    API <-->|"Signalisation Socket.IO"| B["Navigateur B"]
    A <-->|"Média WebRTC chiffré"| B
    A -.->|"Relais de secours"| TURN["coturn"]
    TURN -.-> B
~~~

Trois options se distinguent : P2P sans TURN, moins coûteux mais fragile derrière certains NAT ; P2P avec TURN de secours, retenu pour les appels 1-1 ; SFU, mieux adapté aux conférences mais plus coûteux et complexe à exploiter. Le périmètre actuel ne comprend pas les appels de groupe. Le maillage P2P complet croît comme n(n-1)/2 connexions pour n participants. Le média reste protégé par DTLS-SRTP, y compris via TURN, mais TURN/TLS sur 5349 n'est pas activé : certains réseaux restrictifs peuvent donc empêcher le relais.

## 3.3. Montée en charge

Un monolithe modulaire conserve REST, Socket.IO et les règles métier dans un même service. Des microservices isoleraient les déploiements, mais ajouteraient des communications réseau, de la supervision et des modes de panne. Pour le périmètre actuel, le découpage en modules réduit la complexité opérationnelle.

L'API peut être répliquée si l'état partagé est externalisé : PostgreSQL conserve les données et Redis sert notamment à l'adaptateur Socket.IO. Des tests vérifient la propagation des rooms entre deux instances API ; en production, une seule instance API est cependant utilisée. Cette preuve ne démontre donc pas une capacité de production multi-instance. Cloud SQL est déployé en instance zonale sans haute disponibilité ; le pool de connexions et la latence vers la base restent des limites à mesurer. Les appels P2P limitent le trafic média sur l'API, tandis que les appels relayés consomment la bande passante de la VM coturn.

## 3.4. Tolérance aux pannes

| Composant en panne | Effet et limite |
| --- | --- |
| API | REST et signalisation deviennent indisponibles ; aucun nouvel appel ne peut être négocié. Un média P2P déjà établi peut continuer tant que le chemin réseau tient, sans contrôle côté serveur. |
| PostgreSQL / Cloud SQL | Les opérations nécessitant persistance ou autorisation échouent ; la disponibilité applicative est affectée. L'instance Cloud SQL n'a pas de haute disponibilité. |
| Redis | Le limiteur utilise un repli en mémoire, mais la diffusion entre instances et l'état partagé ne sont plus garantis. |
| coturn | Les chemins directs peuvent continuer ; les appels qui nécessitent un candidat relay échouent. Il n'existe pas de seconde instance TURN. |
| Réseau client | ICE tente plusieurs candidats et TURN peut relayer le média. Sans redémarrage ICE, un changement de réseau conduisant à l'état failed termine l'appel. |

Les minuteries d'appel sont reprises après un redémarrage de l'API par recoverAfterRestart() ; trois tests d'intégration couvrent ce comportement. Il n'a pas été vérifié en production et un appel périmé dont les deux participants semblent encore connectés n'est pas détecté.

## 3.5. Sécurité et observation

Les événements temps réel sont authentifiés, les droits sur une conversation sont revérifiés côté serveur et les événements de signalisation sont limités en débit. Les identifiants TURN sont temporaires et le secret partagé reste côté serveur (ADR-0007, ADR-0009). Prometheus collecte des métriques de l'API et de coturn ; Grafana permet leur consultation, tandis que Prometheus reste privé selon la proposition de l'ADR-0024.

La collecte de qualité WebRTC est implémentée, mais l'écriture d'échantillons pendant un appel réel et la campagne réseau contrôlée n'ont pas encore été vérifiées (rapport [call-quality-netem.md](../reports/call-quality-netem.md)). Les choix actuels répondent au périmètre 1-1 ; ils ne démontrent pas à eux seuls la haute disponibilité, la montée en charge en production ni la qualité sous réseau dégradé.
