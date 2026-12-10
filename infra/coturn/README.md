# Déployer coturn sur une VM dédiée

Cette pile prépare coturn pour la vue cible où le relais TURN est isolé de la VM Caddy/API. Elle ne crée pas la VM, l'IP statique ni les règles de pare-feu cloud. En J1, coturn peut rester sur la VM applicative ; voir les différences de supervision ci-dessous.

## Pré-requis

- VM Linux dédiée avec Docker Engine + Compose v2 ; IPv4 publique statique et IPv4 privée.
- UDP/TCP 3478 et UDP 49152-49252 autorisés vers l'IP publique TURN.
- TCP 9641 autorisé uniquement depuis l'IP privée de la VM web (Prometheus). Ne jamais l'ouvrir à Internet.
- Vérifier que le sous-réseau Docker `172.30.0.0/24` ne chevauche aucun réseau VPC / VPN.
- Accord infra sur la topologie et le coût ; voir [ADR-0019](../../docs/adr/0019-coturn-vm-dediee.md).

## Réglage Docker obligatoire : désactiver `docker-proxy`

Par défaut, Docker lance un processus `docker-proxy` par port publié. Avec la plage relais, cela fait plus de 200 processus. À poser sur la VM TURN **avant** de démarrer la pile :

```bash
test ! -e /etc/docker/daemon.json   # sinon, ajouter la clé au fichier existant
echo '{ "userland-proxy": false }' | sudo tee /etc/docker/daemon.json
sudo dockerd --validate --config-file=/etc/docker/daemon.json
sudo systemctl restart docker       # coupe TURN quelques secondes
pgrep -c docker-proxy               # attendu : 0
```

Le trafic passe alors par les règles iptables de Docker. Ce réglage vit sur le disque de la VM : Terraform ne le pose pas, une VM recréée doit le recevoir à nouveau.

**Constat du 03/12/2026** (`e2-small`, 2 Go, sans swap) : 207 processus `docker-proxy` d'environ 5,4 Mo chacun (PSS), soit près de 1,1 Go. La VM s'est ensuite figée : lecture disque continue d'environ 150 Mo/s, SSH et serveur de métadonnées en échec, redémarrage forcé nécessaire. La saturation mémoire est la cause probable : lecture disque forte sans trafic réseau ni écriture. La lecture montait dès 10:15 UTC, avant la tâche `apt-daily` de 11:28 ; l'élément qui a fait basculer la machine n'est pas identifié (aucun historique mémoire sur la VM). Passer à `e2-medium` (4 Go) donnerait de la marge, pour un coût de VM plus élevé, sans supprimer ce gaspillage.

| Mesure sur la VM (`free -m`) | Avant | Après |
| --- | --- | --- |
| Processus `docker-proxy` | 207 | 0 |
| Mémoire disponible | 342 à 526 Mo | 1517 Mo |

Après le réglage : conteneur `healthy`, STUN 10/10 depuis un poste externe, relais `turnutils_uclient` 40/40 paquets sans perte (lancé depuis la VM vers son IP publique). **Limites** : mesures prises quelques minutes après un redémarrage, sans charge ni appel réel, et pas de recul sur la durée.

## Configuration et secret

```bash
cp .env.example .env
openssl rand -base64 48 | tr -d '\n' > .turn_shared_secret
chmod 600 .env
sudo chown root:65534 .turn_shared_secret   # lisible par l'utilisateur « nobody » du conteneur, pas par les autres
sudo chmod 640 .turn_shared_secret
```

Renseigner `TURN_REALM`, `TURN_EXTERNAL_IP` (IP publique statique), `TURN_INTERNAL_IP=172.30.0.10` (IP du conteneur TURN) et `TURN_METRICS_BIND_IP` (IP privée de la VM TURN ; garder `127.0.0.1` uniquement pour la vue J1 sur un seul hôte). Le chemin `TURN_SECRET_FILE=.turn_shared_secret` désigne le fichier secret local, ignoré par Git.

Fournir la même valeur à l'API via son gestionnaire de secrets sous `TURN_SHARED_SECRET`. Ne pas la placer dans le `.env` de coturn, dans une ligne de commande ou dans le dépôt.

Docker Compose monte le fichier comme secret dans `/run/secrets/turn_shared_secret`. L'entrypoint génère `/run/coturn/turnserver.conf` dans un `tmpfs` en mémoire, puis lance `turnserver` avec le seul chemin du fichier de configuration. La valeur du secret n'est donc pas visible dans les arguments de processus de `docker inspect` ; le fichier temporaire disparaît à l'arrêt du conteneur.

Le conteneur a l'adresse privée fixe `172.30.0.10`. `--external-ip=PUBLIC/172.30.0.10`, passé par Compose, permet à coturn d'annoncer l'adresse publique aux navigateurs malgré le NAT Docker. Le sous-réseau doit être libre. Ne pas mettre `external-ip` ni `realm` dans `turnserver.conf` : la valeur s'y ajouterait à celle de Compose. Jusqu'au 2026-12-10, la ligne d'exemple `203.0.113.10` y restait et coturn l'annonçait comme adresse de relais (issue #117).

Après une mise à jour de ce fichier sur la VM TURN, recréer le conteneur (`sudo docker compose --env-file .env -f compose.yml up -d --force-recreate`, coupure de quelques secondes) puis vérifier dans `chrome://webrtc-internals` que les candidats `relay` portent l'IP publique de la VM TURN.

## Démarrage et vérification

```bash
sudo bash deploy.sh
sudo docker compose --env-file .env -f compose.yml ps
sudo docker compose --env-file .env -f compose.yml logs --tail=100 coturn
curl --fail "http://$TURN_METRICS_BIND_IP:9641/metrics" | head
```

Le port de métriques est lié à `TURN_METRICS_BIND_IP`. En vue cible, cette variable doit contenir l'IP privée de la VM TURN, pas `127.0.0.1`, afin que Prometheus sur la VM web puisse joindre l'exporter.

## Cibles Prometheus

Copier `infra/observability/targets/coturn.yml.example` vers `infra/observability/targets/coturn.yml`.

- **J1, une VM** : conserver la cible `coturn:9641`, accessible par le réseau Docker `chatisen-observability`.
- **Vue cible, VM TURN séparée** : remplacer la cible par `<IP_PRIVEE_VM_TURN>:9641`. Le service Prometheus sur la VM web contacte alors l'adresse privée de l'hôte TURN, pas un alias Docker de l'autre machine.

Créer une règle de pare-feu VPC autorisant TCP 9641 depuis la seule VM web / son tag réseau. L'exporter ne doit être joignable ni depuis Internet ni depuis d'autres sources non nécessaires.

## Pare-feu

| Port | Protocole | Source / destination | Rôle |
| --- | --- | --- | --- |
| 3478 | UDP + TCP | Internet vers IP TURN | STUN/TURN |
| 49152-49252 | UDP | Internet vers IP TURN | allocations relais média |
| 9641 | TCP | VM web (Prometheus) vers IP privée TURN | Prometheus `/metrics`, réseau privé seulement |

Ne pas ouvrir TCP 5349 ou TCP/UDP 443 pour ce déploiement. Le média reste chiffré DTLS-SRTP ; le transport TURN n'est pas TLS.

## Vérification fonctionnelle externe

1. Depuis deux navigateurs sur deux réseaux distincts, établir un appel en forçant `iceTransportPolicy: "relay"` dans un environnement de test isolé.
2. Vérifier dans `RTCPeerConnection.getStats()` qu'une paire sélectionnée référence un candidat local `candidateType=relay` et que l'appel passe à `connected`.
3. Générer un identifiant TURN REST au format `expiration:userId` et son HMAC-SHA1 Base64 avec le secret partagé ; vérifier que l'identifiant expiré et un mot de passe forgé échouent à l'allocation.
4. Consigner la date, les deux réseaux, l'adresse du serveur, les versions, le type de candidat et les limites dans `docs/reports/`.

**État au 2026-12-10** : déployé sur la VM `chatisen-turn` ; service testé le 2026-12-02 ([`tests-turn-2026-12-02.md`](../../docs/reports/tests-turn-2026-12-02.md), étape 3) ; appel réel relayé entre deux réseaux observé le 2026-12-10, sans forçage ([`appel-relay-turn-2026-12-10.md`](../../docs/reports/appel-relay-turn-2026-12-10.md), étapes 1, 2 et 4).
