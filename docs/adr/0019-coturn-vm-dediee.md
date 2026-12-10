# ADR-0019 : coturn sur une VM dédiée

- **Statut** : proposé — relu par Infra (Sha) le 2026-12-10 ; reste la validation de l'encadrant et la preuve d'un appel relayé (#117)
- **Date** : 2026-11-25
- **Auteur (domaine)** : Mathys (appels)
- **Relecteurs demandés** : Sha (infra), Tom (Project Owner)
- **Exigences concernées** : FR-09, FR-10, NFR-03, NFR-04, NFR-07
- **Issue** : #117

## Contexte

Le retour d'expérience de l'équipe demande que coturn ne partage pas la VM du reverse proxy et de l'API. Un serveur TURN reçoit du trafic UDP arbitraire, doit exposer une plage de ports relais et nécessite une IP publique stable. Le déploiement sur la VM applicative élargirait le domaine d'impact d'une compromission et couplerait la disponibilité média à celle du point d'entrée HTTP.

L'ADR-0016 garde Caddy sur le port TCP 443 et n'ouvre pas TURN/TLS sur 443. Le réseau de démonstration n'a pas encore été caractérisé. L'issue #117 demande une VM dédiée, une IP statique et un déploiement reproductible.

La réponse de l'encadrant dans `docs/prof-qa.md` mentionne un free tier Oracle Cloud dont l'inscription était en attente. L'hébergement retenu est depuis Google Cloud ([ADR-0012](0012-deploiement-et-hebergement.md)) et la VM TURN dédiée a été créée par Terraform ; le budget reste le crédit d'essai.

## Décision proposée

1. Héberger coturn sur une **VM distincte** de l'API/Caddy, avec une IP publique statique dédiée.
2. Exposer uniquement UDP/TCP 3478 et UDP 49152-49252 pour les allocations TURN. Ne pas exposer 443 à coturn ; ne pas activer TLS 5349 pour le premier jalon.
3. Activer `use-auth-secret`, `fingerprint`, `no-cli`, `no-loopback-peers`, `no-multicast-peers`, des quotas par utilisateur et globaux, une limite de bande passante et le filtrage des plages privées / link-local / métadonnées cloud.
4. Stocker le secret TURN dans un fichier dédié `.turn_shared_secret`, ignoré par Git et monté dans le conteneur comme secret Compose (`/run/secrets/turn_shared_secret`). Un entrypoint lit ce fichier et écrit la configuration coturn contenant `static-auth-secret` dans `/run/coturn`, un `tmpfs` en mémoire. Le secret ne doit apparaître ni dans les arguments du processus, ni dans les variables d'environnement du conteneur, ni dans les logs. Fournir à l'API le même secret via son gestionnaire de secrets.
5. Publier les métriques coturn sur TCP 9641 sans exposition Internet. En J1 (une VM), l'hôte ne publie le port que sur `127.0.0.1` et Prometheus utilise le réseau Docker partagé. Dans la vue cible (VM TURN distincte), le port doit être lié à l'IP privée de la VM TURN (`TURN_METRICS_BIND_IP`) et le pare-feu VPC doit limiter TCP 9641 à la VM web qui héberge Prometheus. Prometheus utilise une cible file-SD (`infra/observability/targets/coturn.yml`) : `coturn:9641` en J1, `<IP_PRIVEE_VM_TURN>:9641` en cible.
6. Épingler l'image de base `coturn/coturn:4.6.2`. Les fichiers `infra/coturn/` définissent la configuration, le secret monté et l'entrypoint Compose ; ils attendent une IP publique et une adresse privée fixes.
7. Mesurer le coût de la VM, du disque, de l'IP et du trafic sortant avant mise en service. Arrêter la VM hors des campagnes de test si le fournisseur le permet.

## Mise en œuvre (2026-12-02)

VM `chatisen-turn` (`e2-small`, passée à `e2-medium` après le gel du 2026-12-03, voir chapitre 9) créée par Terraform (PR #186) avec une IP statique dédiée ; coturn déployé avec `infra/coturn/` (PR #203 pour les correctifs) ; STUN, relais UDP et TCP, refus des identifiants invalides, quotas et pairs privés testés ([rapport](../reports/tests-turn-2026-12-02.md)). Le TLS (5349) n'est pas activé, comme prévu. Écart avec la décision 2 : seul le tcp 9641 n'a pas de règle dédiée (couvert par `default-allow-internal`).

## Conséquences et limites

- Une VM séparée augmente le coût et ajoute un composant réseau à superviser, mais isole le relais média et permet une règle de pare-feu dédiée.
- Les flux TURN ne sont pas protégés par TLS sur 5349 ; les médias restent chiffrés par DTLS-SRTP. Sur un réseau qui bloque UDP, le relais peut être indisponible : ce risque doit être mesuré depuis le réseau de démonstration.
- Le réseau Docker de coturn fixe l'adresse privée du conteneur à `172.30.0.10` et configure la traduction `IP publique / IP privée`. Vérifier l'absence de conflit avec le sous-réseau VPC avant le déploiement.
- Le secret n'est pas fourni en argument de commande : `docker inspect` ne révèle que le chemin du secret monté, pas sa valeur. La configuration générée contenant le secret vit dans le `tmpfs` du conteneur et disparaît à son arrêt.
- À la rédaction (2026-11-25), le code du dépôt ne constituait pas une preuve de déploiement ; le déploiement et ses tests sont décrits dans « Mise en œuvre » ci-dessus.

## Relectures et preuves avant acceptation

- [ ] Sha confirme la topologie, les ports, le sous-réseau Docker, les règles de pare-feu et le coût.
- [ ] L'encadrant confirme le fournisseur cloud, l'IP dédiée et le budget / free tier.
- [ ] Déployer coturn sur une VM vierge en suivant `infra/coturn/README.md`.
- [ ] Vérifier les ports depuis un réseau externe et relever les candidats `relay` dans `getStats()`.
- [x] Prouver le rejet d'identifiants expirés et forgés.
- [ ] Vérifier la cible Prometheus coturn et tester l'alerte `CoturnUnavailable`.

## Relecture infra (Sha, 2026-12-10)

Topologie, ports et sous-réseau confirmés ; le coût n'a pas été relevé. Constaté sur la VM en service : conteneur `chatisen-coturn` sain, écoute sur 3478 en UDP et TCP, métriques 9641 liées à l'adresse privée de la VM seulement, cible Prometheus `coturn` à `up`, et le journal refuse les pairs en plages privées. Le rejet des identifiants invalides est prouvé par [`tests-turn-2026-12-02.md`](../reports/tests-turn-2026-12-02.md). **Pas encore prouvés** : un appel relayé (candidat `relay`) entre deux réseaux (#117), l'alerte `CoturnUnavailable`, un déploiement sur VM vierge, et l'accord de l'encadrant sur le fournisseur.
