# 3. Recherche technique et architecturale

Ce chapitre compare les réponses possibles aux contraintes de temps réel, de communication audio/vidéo, de montée en charge et de disponibilité. La description détaillée des composants et de leurs interfaces reste au [chapitre 5](05-conception-architecture.md) ; l'objectif ici est de justifier les approches et d'en exposer les compromis.

## 3.1. Échanges temps réel et concurrence

Un échange périodique par HTTP (polling) est simple à déployer, mais multiplie les requêtes et ajoute au délai de détection un intervalle d'attente. Les Server-Sent Events (SSE) conviennent à un flux serveur-vers-client, mais les réponses du client nécessitent des requêtes HTTP séparées. WebSocket fournit un canal bidirectionnel persistant, au prix d'une gestion spécifique des accusés, de la reconnexion et de la diffusion entre instances.

Le projet utilise Socket.IO pour les événements de messagerie et la signalisation. Ses accusés permettent au client de détecter un délai ou un refus applicatif ; sa reconnexion simplifie le rétablissement du canal. Ils ne garantissent cependant ni la persistance d'un événement ni sa lecture par le destinataire : la base et la synchronisation applicative restent nécessaires (ADR-0004).

La concurrence est traitée au niveau métier. Pour un message, le client fournit un identifiant idempotent ; le serveur attribue un numéro de séquence dans une transaction PostgreSQL (ADR-0008). Deux envois concurrents dans une même conversation sont sérialisés par le verrouillage de sa ligne. Cette approche protège l'ordre et évite les doublons, mais son coût sous forte contention n'est pas isolé par les mesures de charge disponibles.

## 3.2. Audio/vidéo et réseaux dégradés

Faire transiter tous les médias par l'API simplifierait le routage, mais augmenterait sa consommation réseau et en ferait un goulot d'étranglement. Le pair-à-pair WebRTC évite ce relais systématique : les navigateurs négocient une connexion média chiffrée, tandis que le serveur ne transporte que les messages de signalisation (SDP et candidats ICE).

~~~mermaid
flowchart LR
    A["Navigateur A"] <-->|"Signalisation Socket.IO"| API["API Fastify"]
    API <-->|"Signalisation Socket.IO"| B["Navigateur B"]
    A <-->|"Média WebRTC chiffré"| B
    A -.->|"Relais de secours"| TURN["coturn"]
    TURN -.-> B
~~~

Trois options ont été étudiées (ADR-0009) :

- **P2P sans TURN** : infrastructure réduite, mais certains NAT et pare-feu empêchent la connexion directe.
- **P2P avec TURN de secours** : le navigateur tente les chemins directs puis utilise un relais ; c'est le compromis retenu pour les appels 1-1.
- **SFU** : les participants envoient leurs médias à un serveur spécialisé, mieux adapté aux conférences, mais qui ajoute une infrastructure et un coût réseau.

STUN aide ICE à découvrir les adresses observées depuis l'extérieur ; TURN relaie le média lorsqu'aucun chemin direct ne fonctionne. Le média reste protégé par DTLS-SRTP, y compris via le relais. En revanche, la configuration actuelle n'active pas TURN/TLS sur 5349 : un réseau qui bloque les transports disponibles peut donc empêcher l'appel. Le périmètre actuel est limité au 1-1 ; le maillage P2P complet croît comme n(n-1)/2 connexions pour n participants et ne constitue pas une base adaptée aux conférences de groupe.

## 3.3. Montée en charge et architecture distribuée

Un monolithe modulaire garde REST, Socket.IO et les règles métier dans un même service. Des microservices isoleraient davantage les domaines et leurs déploiements, mais multiplieraient les communications réseau, la supervision et les pannes partielles à gérer. Pour la taille et le périmètre actuels, le découpage en modules est plus simple à exploiter ; la séparation en services reste une évolution possible si des mesures identifient un besoin.

L'API peut être répliquée derrière un répartiteur à condition de partager l'état nécessaire : PostgreSQL pour les données durables et Redis pour l'adaptateur Socket.IO et la limitation de débit. Des tests lancent deux instances d'API sur le même Redis et vérifient la propagation des rooms. Cette preuve valide un mécanisme, pas une capacité de production : une seule instance d'API est actuellement utilisée en production et la haute disponibilité n'est pas démontrée.

PostgreSQL reste le point de coordination pour les transactions et l'ordre des messages. Cloud SQL éloigne la base de la VM applicative, mais l'instance déployée est zonale, sans haute disponibilité ; le pool de connexions et la latence vers la base limitent donc la capacité. Le trafic média P2P ne charge pas l'API de la même façon que les événements, mais les appels relayés consomment la bande passante de la VM TURN.

## 3.4. Comportement en cas de panne

| Défaillance | Comportement attendu ou observé | Limite |
| --- | --- | --- |
| API indisponible | Les routes REST et la signalisation Socket.IO ne répondent plus ; les clients tentent de se reconnecter. | Un nouvel appel ne peut pas être négocié. Un média P2P déjà établi peut continuer tant que son chemin réseau reste actif, sans garantie de contrôle ou de terminaison côté serveur. |
| PostgreSQL indisponible | Les opérations qui nécessitent la persistance et l'autorisation échouent ; la sonde de disponibilité de l'API échoue. | Envoi de messages, création et mise à jour des appels ne sont plus assurés. Cloud SQL n'est pas configuré en haute disponibilité. |
| Redis indisponible | Le limiteur de débit utilise un repli en mémoire et la vérification de disponibilité borne l'attente du ping Redis. | La diffusion inter-instance et l'état partagé ne peuvent plus être considérés comme fiables ; le repli local ne remplace pas l'adaptateur Redis. |
| coturn indisponible | Les chemins directs peuvent encore fonctionner. | Les appels qui nécessitent un candidat relay échouent ; il n'existe pas de seconde instance TURN de secours. |
| Réseau client dégradé | ICE essaie plusieurs candidats ; TURN peut fournir un chemin relais lorsque le direct échoue. | Le changement de réseau pendant un appel n'est pas récupéré par un redémarrage ICE : une connexion passée à failed termine l'appel. |

Le redémarrage de l'API a également un effet sur les minuteries d'appel. Le correctif recoverAfterRestart() reprend les délais de sonnerie et de grâce à partir de l'état en base ; trois tests d'intégration couvrent cette reprise. Le comportement n'a pas été vérifié en production et un appel périmé dont les deux participants semblent encore connectés n'est pas détecté.

## 3.5. Sécurité et observation

Les événements temps réel sont authentifiés, les droits sur une conversation sont revérifiés côté serveur et les événements de signalisation sont limités en débit. Les identifiants TURN sont éphémères ; le secret partagé reste côté serveur (ADR-0007, ADR-0009). Pour l'exploitation, Prometheus collecte des métriques de l'API et de coturn, et Grafana permet de les consulter ; Prometheus reste privé selon la proposition de l'ADR-0024. La collecte de qualité WebRTC est implémentée, mais la validation par un appel réel et la campagne réseau contrôlée restent à effectuer (rapport **call-quality-netem.md**).

**Bilan.** Les choix actuels privilégient un canal de signalisation commun, le média P2P avec TURN de secours et un monolithe modulaire réplicable. Ils répondent au périmètre 1-1, mais ne constituent pas une preuve de haute disponibilité, de montée en charge en production ni de qualité sous dégradation réseau.
