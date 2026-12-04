# ADR-0026 : SLI, SLO, budget d'erreur et alertes à taux de consommation multi-fenêtres (MWMBR)

- **Statut** : proposé
- **Date** : 2026-12-04
- **Auteur (domaine)** : Tom (Flex), exploitation
- **Relecteur (autre domaine)** : Mathys (exploitation, auteur des alertes de #188) et Sha (infra), à confirmer
- **Exigences concernées** : NFR-03, NFR-06
- **Issues** : #260 (règles et alertes) et #259 (métriques de l'API)
- **Origine** : cours SRE ISEN5 Ops J1 du professeur, qui demande d'appliquer les SLI/SLO/SLA et le cadre MWMBR à la stack d'observabilité

## Contexte

Le cours distingue trois niveaux : un **SLI** (ce que l'on mesure, une proportion d'événements bons), un **SLO** (l'objectif interne visé) et un **SLA** (l'engagement contractuel, avec pénalités). Le **budget d'erreur** vaut `100 % − SLO` sur une fenêtre de 30 jours. Le **taux de consommation** (*burn rate*) vaut `taux d'erreur / (1 − SLO)` : à 1, le budget est consommé exactement en 30 jours. Le cours déconseille d'alerter sur un seuil statique (instable sur de courtes périodes, beaucoup de faux positifs) et de se fier à la moyenne (une latence moyenne cache la queue de distribution), et demande de **ne jamais déclencher une page sur un pic brut, mais sur le taux de consommation du budget**.

État avant cette décision :

- aucune définition écrite de SLI ni de SLO ;
- **l'API n'exposait aucune métrique de requêtes** (ni compteur, ni latence) : un SLI de disponibilité ou de latence n'était pas calculable. `docs/architecture.md` § 10.1 le prévoyait sans que le code le fasse (traité par #259) ;
- trois alertes à **seuil statique** dans `infra/observability/alerts.yml` : `ApiUnavailable` (`up == 0` pendant 1 min), `CoturnUnavailable` (idem) et `CallNegotiationFailureRateHigh` (plus de 20 % d'échecs sur 5 min).

## Options considérées

1. **Conserver les seuils statiques** : simple, mais c'est précisément ce que le cours montre comme instable, et rien ne relie une alerte à un objectif de service.
2. **Un seul seuil de taux de consommation, sur une seule fenêtre** : moins de faux positifs, mais une fenêtre courte réagit à tout pic et une fenêtre longue continue d'alerter longtemps après la fin de l'incident.
3. **MWMBR (multi-window, multi-burn-rate)** : chaque alerte exige la fenêtre **longue** (la tendance) **et** la fenêtre **courte** (le problème est en cours), à trois niveaux de gravité. Plus de règles, mais des seuils qui ont un sens (part du budget consommée).
4. **Tableaux de bord seulement, sans alerte** : aucune détection automatique, donc un délai de détection non borné.

## Décision

**Option 3.** Détail :

### 1. SLI (proportions d'événements bons, mesurées à l'API, fenêtre glissante de 30 jours)

| SLI | Événement bon | Définition de l'événement mauvais |
| --- | --- | --- |
| `rest_availability` | requête HTTP de l'API qui ne répond pas par une 5xx | statut 5xx |
| `rest_latency` | requête HTTP de l'API traitée en moins de 500 ms | durée supérieure à 500 ms |
| `message_availability` | envoi de message (`message:send`) acquitté sans erreur interne | ack en erreur interne (`server_error`) |
| `message_latency` | envoi de message acquitté en moins de 500 ms | délai d'ack supérieur à 500 ms |

Exclus du dénominateur : `/metrics` et les sondes de santé (notre propre trafic), les URL inconnues (`unmatched`), et les refus **attendus** (4xx, `client_error` : validation, limite de débit, non-membre), qui sont le fonctionnement normal des protections et **ne consomment pas le budget**. Les latences se mesurent par seuil sur un histogramme (« 99 % des requêtes en moins de 500 ms »), **jamais par une moyenne**.

### 2. SLO proposés, ancrés sur les mesures du test de charge (`docs/reports/charge-k6-2026-12-02.md`)

| SLI | SLO | Budget d'erreur sur 30 jours (43 200 min) |
| --- | --- | --- |
| `rest_availability` | **99,5 %** | 0,5 %, soit 216 minutes d'indisponibilité équivalente |
| `rest_latency` (< 500 ms) | **99 %** | 1 % des requêtes |
| `message_availability` | **99,5 %** | 0,5 % |
| `message_latency` (< 500 ms) | **99 %** | 1 % |

**Pourquoi ces valeurs.** Profil réaliste d'une classe de 40 : p95 inférieur à 130 ms, p99 de 230 ms au pire, 0 % d'échec ; ack des messages p95 53 ms, p99 67 ms ; à 100 clients, p99 de 162 ms et maximum de 386 ms ; la lecture REST tient jusqu'à 300 requêtes/s avec un p99 de 362 ms. Un seuil de **500 ms** est donc au-dessus des queues mesurées sans être laxiste. **99,9 % est écarté** : 43 minutes par mois seraient consommées par un déploiement qui tourne mal ; l'architecture a une seule VM web, chaque déploiement recrée les conteneurs (brève coupure), la bascule du load balancer a coûté environ 38 s et la VM TURN s'est figée le 2026-12-03. Chaque « 9 » de plus exigerait de la redondance que le projet ne finance pas : le cours le note (courbe de coût exponentielle).

**SLA : aucun.** Il n'y a pas de client externe ni de pénalité contractuelle ; un SLA n'aurait aucun sens ici. Le cours demande qu'un SLO soit plus strict que le SLA correspondant : sans SLA, la règle ne s'applique pas, et nous ne feignons pas un engagement.

### 3. Politique de budget d'erreur

Plus de **20 %** du budget restant : on déploie normalement. **Budget épuisé** : gel des évolutions, seules les corrections de fiabilité sont déployées jusqu'au retour de la fenêtre glissante. Le périmètre du projet étant gelé le 4 décembre, cette politique est surtout **de principe** : il n'existera pas 30 jours de données avant la soutenance.

### 4. Alertes MWMBR

Les taux de consommation et les fenêtres sont ceux du cours (Workbook SRE de Google). Ils sont indépendants du SLO : seul le seuil de taux d'erreur change (`taux × (1 − SLO)`).

| Niveau | Fenêtre longue | Fenêtre courte | Taux | Budget consommé | Gravité | Seuil si SLO 99,5 % | Seuil si SLO 99 % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `Fast` | 1 h | 5 min | 14,4 | 2 % | page | 7,2 % | 14,4 % |
| `Medium` | 6 h | 30 min | 6 | 5 % | page | 3 % | 6 % |
| `Slow` | 3 j | 6 h | 1 | 10 % | ticket | 0,5 % | 1 % |

Cela fait 4 SLI × 3 niveaux = 12 alertes, calculées sur des règles d'enregistrement du taux d'erreur par fenêtre (`slo:<sli>:error_ratio_rate<fenêtre>`).

**Ajout propre au projet, absent du cours : un minimum de trafic** sur la fenêtre longue (100 requêtes, ou 20 envois de message). À faible trafic, un ratio n'est pas significatif : 2 échecs sur 20 requêtes donneraient 10 %. Sans trafic le ratio n'existe pas et aucune alerte ne part.

**Alertes conservées, avec leur raison** : `ApiUnavailable` et `CoturnUnavailable` restent, car un taux de consommation est indéfini sans trafic et que la mesure est faite **à l'API** : elle ne voit pas une API arrêtée. `CallNegotiationFailureRateHigh` reste en alerte d'avertissement : les appels sont trop rares pour un SLO en ratio, ce n'est pas une alerte de budget.

### 5. Reproductibilité

`infra/observability/slo/generate.py` calcule les fichiers `slo.rules.yml` et `tests/slo.test.yml` (aucune dépendance). La CI (`infra.yml`) relance le générateur, échoue si les fichiers commités diffèrent, vérifie la configuration avec `promtool check config` et joue **9 scénarios** avec `promtool test rules`. La rétention de Prometheus passe de 15 à **30 jours** pour couvrir la fenêtre du budget.

## Mesures

Les 9 scénarios de `promtool test rules` (8 h de fonctionnement normal, puis l'incident) montrent que :

- une **panne franche** de 6 minutes déclenche `Fast` (page) et `Slow` (ticket), pas encore `Medium` ; `Medium` part à 15 minutes ;
- **une minute de panne ne déclenche aucune alerte** ;
- **1 % d'erreurs pendant 4 jours** ouvre un ticket mais ne réveille personne ;
- l'alerte **s'éteint** dès la fin de l'incident, alors que la fenêtre longue reste haute (rôle de la fenêtre courte) ;
- à très faible trafic, 100 % d'échec ne déclenche pas de page (minimum de trafic) ;
- les refus attendus (`client_error`) ne consomment pas le budget.

Contrôle des tests eux-mêmes : j'ai cassé volontairement les règles dans une copie (seuil `Fast` relevé, seuil `Medium` relevé, fenêtre courte retirée, minimum de trafic retiré, refus attendus comptés comme erreurs) : **les cinq mutations sont détectées** par au moins un scénario. Une première version des tests ne détectait pas le retrait de la fenêtre courte ; le scénario d'extinction a été ajouté pour cela.

## Conséquences

**Bénéfices** : une alerte est reliée à un objectif de service et à une part de budget ; une page ne part plus sur un pic bref ; les seuils sont calculés et testés.

**Limites assumées** (à énoncer devant le professeur) :

- **Rien n'est mesuré en production tant que #259 et ces règles ne sont pas déployées** : l'API en production n'expose pas encore ces métriques, et l'observabilité n'est pas déployée par le workflow `Deploy` (redémarrage de Prometheus à la main). Les SLO ci-dessus sont des **propositions dérivées du test de charge, pas le résultat de 30 jours de mesure**.
- **Mesure à l'API, pas au point d'entrée.** Le cours recommande de mesurer à l'entrée (load balancer). Une requête refusée avant l'API (Caddy en panne, 413 de Caddy, réseau) n'apparaît pas ; une API arrêtée n'émet rien. Piste : les métriques de Caddy.
- **La VM est éteinte la nuit** par conception (planification à minuit) : aucune mesure n'existe pendant ces heures. Le SLO porte sur les **requêtes servies**, pas sur le temps d'ouverture du service.
- **Aucune notification.** Il n'y a pas d'Alertmanager ni de destinataire configuré : les alertes passent en `firing` dans Prometheus et Grafana, mais **personne n'est « paginé »**. Les gravités `page` et `ticket` préparent le routage, elles ne le font pas. Le MTTA du cours ne peut donc pas être mesuré.
- **Un 4xx est un événement bon.** Un défaut qui répondrait 400 ou 404 à tort ne consommerait pas le budget (la famille « erreur avalée » du cours). L'API répond par des statuts et un format d'erreur uniques, ce qui limite le risque, sans le supprimer.
- **Compteurs par processus** : ils repartent de zéro au redémarrage de l'API ; une seule instance aujourd'hui (ADR-0011 ouvert).
- **Le goulot « pool de 10 connexions »** relevé par le test de charge est l'exemple du mode de panne « épuisement du pool » du cours (remède : délai d'acquisition borné, dimensionnement par la loi de Little). Il reste une **hypothèse non testée** (axe optimisation, #26).

**À revoir si** : un destinataire d'alerte est configuré ; les métriques de Caddy sont ajoutées ; 30 jours de mesures montrent que le SLO est trop lâche ou trop strict ; l'API passe à plusieurs instances.

## À vérifier avant de passer à « accepté »

- [ ] #259 fusionnée et déployée ; règles chargées dans Prometheus (page « Rules ») après redémarrage de la supervision.
- [ ] Un SLI réel lu sur au moins 24 heures de trafic, comparé aux hypothèses ci-dessus.
- [ ] SLO validés par l'équipe (aucun n'a été discuté à plusieurs).
- [ ] Un destinataire d'alerte configuré, ou l'absence assumée par écrit.
- [ ] Relecture par un autre domaine.
