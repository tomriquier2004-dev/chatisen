# Démonstration du PoC IA – Qualité des appels WebRTC

## 1. Objectif

Le PoC compare deux méthodes de détection des dégradations de qualité des appels WebRTC à partir de mesures réseau : RTT, jitter et perte de paquets.

- **Seuils fixes** : détection à partir de valeurs prédéfinies.
- **EWMA** : détection basée sur une moyenne mobile exponentielle.

## 2. Démonstration

Une simulation a été réalisée avec un jeu de données synthétiques de 8 échantillons : 4 normaux et 4 dégradés.

Les seuils utilisés sont :
- RTT : 150 ms ;
- Jitter : 30 ms ;
- Perte de paquets : 3 %.

## 3. Résultats

| Méthode | Précision | Rappel | F1-score |
|---|---:|---:|---:|
| Seuils fixes | 100 % | 100 % | 100 % |
| EWMA | 100 % | 75 % | 85,71 % |

La méthode à seuils fixes a détecté toutes les dégradations simulées. L'EWMA en a manqué une, illustrant son possible retard face à une dégradation brutale.

## 4. Conclusion et limites

Sur ce jeu de données synthétiques, les deux méthodes produisent les métriques attendues et permettent de comparer leur comportement sur les scénarios simulés. Ces résultats ne constituent pas une validation de leur efficacité sur des appels réels.

Une campagne de tests sur des appels WebRTC réels, avec des conditions réseau contrôlées, serait nécessaire pour valider les performances du dispositif.
