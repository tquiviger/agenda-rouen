# Spec #3 : lire les séances OpenAgenda

Ticket : #3. Vocabulaire : voir `GLOSSARY.md` (Événement, Source, Séance, Événement continu, Événement à séances, Fenêtre).

## Problème

Le site range dans "En cours" tout événement OpenAgenda dont les séances s'étalent sur plus de 7 jours, comme s'il était ouvert en continu. Un visiteur qui cherche quoi faire samedi ne voit pas "Sorcellerie" (2 séances) ou "Les Nuits Polaires" (4 séances) à leurs dates : ils sont noyés parmi les expositions de "En cours", sans heure.

À l'inverse, les vraies expositions s'affichent dans "En cours" même les jours où elles sont fermées, sans dire quand elles ouvrent. Enfin, les événements à plusieurs séances sur une courte période (par exemple 5 concerts sur 4 jours) s'affichent sans heure.

Mesure du 7 décembre 2026, sur 480 événements OpenAgenda : 89 ont plusieurs séances sur plus de 7 jours, dont environ 45 événements continus et 44 événements à séances. 34 autres ont plusieurs séances sur 7 jours ou moins.

## Solution

Le site lit toutes les séances des événements OpenAgenda dans la fenêtre, et distingue deux cas :

- **Événement à séances** : il apparaît dans les onglets aux jours de ses séances, une seule fois par liste, avec l'heure de sa première séance dans la période et la mention "+N dates" s'il en a d'autres. Sa fiche liste ses prochaines dates.
- **Événement continu** : il reste dans "En cours" et indique s'il est ouvert aujourd'hui, et à quelles heures, ou quand il rouvre.

## User stories

1. En tant que visiteur, je veux voir un événement à séances dans l'onglet Aujourd'hui quand il a une séance aujourd'hui, pour ne pas le manquer.
2. En tant que visiteur, je veux voir l'heure de la séance du jour sur la carte, pour savoir si j'ai le temps d'y aller.
3. En tant que visiteur, je veux voir un événement à séances dans l'onglet Week-end quand il a une séance samedi ou dimanche, pour organiser mon week-end.
4. En tant que visiteur, je veux qu'un événement à séances n'apparaisse qu'une fois par onglet, pour que les listes restent lisibles.
5. En tant que visiteur, je veux que la carte indique "+N dates" quand l'événement a d'autres jours de séance à venir, pour savoir que je pourrai y aller une autre fois.
6. En tant que visiteur, je veux que "+N dates" compte des jours et non des séances, pour ne pas croire qu'il y a plus de dates qu'en réalité.
7. En tant que visiteur, je veux voir un événement à séances dans chaque semaine de "À venir" où il a une séance, pour le retrouver quelle que soit la semaine que je regarde.
8. En tant que visiteur, je veux qu'un événement à séances soit daté, dans chaque liste, de sa première séance dans la période de cette liste, pour lire la bonne date.
9. En tant que visiteur, je veux voir dans la fiche les 6 prochaines dates d'un événement à séances avec leurs heures, pour choisir ma séance.
10. En tant que visiteur, je veux voir toutes les heures d'un jour qui a plusieurs séances, pour choisir mon créneau.
11. En tant que visiteur, je veux lire "et N autres dates" quand il en reste au-delà des 6 affichées, pour savoir que la liste continue.
12. En tant que visiteur, je veux que l'ajout au calendrier d'un événement à séances crée la prochaine séance, avec son heure de début et son heure de fin, pour l'avoir dans mon agenda sans retouche.
13. En tant que visiteur, je veux ne plus voir dans "En cours" un événement qui n'a que quelques séances ponctuelles, pour que "En cours" ne liste que ce qui est vraiment ouvert en continu.
14. En tant que visiteur, je veux qu'un événement continu indique "Ouvert aujourd'hui" avec ses horaires du jour, pour savoir quand y aller.
15. En tant que visiteur, je veux qu'un événement continu fermé aujourd'hui indique sa prochaine ouverture, pour ne pas me déplacer pour rien.
16. En tant que visiteur, je veux qu'un événement continu fermé aujourd'hui reste listé dans "En cours", pour que les cartes ne disparaissent pas d'un jour à l'autre.
17. En tant que visiteur, je veux que l'événement mis en avant dans "En cours" soit de préférence ouvert aujourd'hui, pour ne pas être invité dans un lieu fermé.
18. En tant que visiteur, je veux qu'une exposition reste dans "En cours" jusqu'à son dernier jour, même quand il lui reste peu de jours d'ouverture, pour voir la mention "Derniers jours".
19. En tant que visiteur, je veux voir l'heure de chaque séance d'un événement à séances sur une courte période (par exemple 5 concerts sur 4 jours), pour savoir quand y aller chaque jour.
20. En tant que visiteur, je veux ne voir qu'une seule carte quand JDS et OpenAgenda publient la même séance, pour ne pas voir de doublon.
21. En tant que visiteur, je veux que les filtres par catégorie et la recherche continuent de s'appliquer aux événements à séances et aux événements continus, pour retrouver ce qui m'intéresse.
22. En tant que mainteneur, je veux que la règle qui distingue événement continu et événement à séances soit écrite et testée sur des données réelles, pour pouvoir l'ajuster sans régression.
23. En tant que mainteneur, je veux qu'un événement OpenAgenda sans liste de séances garde le comportement actuel, pour que le build ne casse pas sur une donnée incomplète.
24. En tant que mainteneur, je veux que les séances hors de la fenêtre soient ignorées, pour que le poids de la page reste maîtrisé.
25. En tant que mainteneur, je veux que l'heure de fin des séances soit conservée, pour pouvoir masquer plus tard les séances déjà passées (#9).

## Décisions d'implémentation

### Modèle

- Un événement porte une liste de **séances** quand sa source les fournit : date, heure de début et heure de fin, en heure de Paris. Seules les séances de la fenêtre sont gardées (environ 1 260 au total aujourd'hui).
- Un événement porte un indicateur **continu**, calculé au build, car la règle dépend de la fenêtre.
- La date de début et la date de fin de l'événement gardent leur sens actuel : première et dernière séance, y compris hors fenêtre. "Jusqu'au…" reste donc juste.
- Les événements JDS n'ont pas de séances. Pour eux, la règle actuelle reste : un événement étalé sur plus de 7 jours est continu.

### Règle de continuité (source OpenAgenda)

Un événement est **continu** s'il s'étale sur plus de 7 jours **et** qu'au moins une de ces conditions est vraie :

- il a au moins 8 jours de séance dans la fenêtre ;
- ses jours de séance couvrent au moins 60 % de ses jours compris dans la fenêtre.

Tout autre événement qui a plusieurs séances est un **événement à séances**, quelle que soit sa durée. Les seuils (7 jours, 8 jours, 60 %) sont des constantes nommées. Un événement sans liste de séances garde le comportement actuel.

### Lecture de la source OpenAgenda

- La lecture d'un événement reçoit la fenêtre, lit la liste complète des séances, garde celles de la fenêtre et calcule l'indicateur continu.
- Une séance qui finit après minuit garde son heure de fin réelle (par exemple de 22h à 2h).

### Fusion entre sources

- Nouveau cas de correspondance : une entrée d'un seul jour correspond à un événement à séances de même titre normalisé si ce jour est l'un de ses jours de séance et que les lieux sont compatibles.
- L'événement fusionné garde les séances et l'indicateur continu de l'entrée OpenAgenda.

### Construction des onglets

- Le critère "événement long" de l'affichage est remplacé par l'indicateur continu.
- Un événement à séances figure dans une liste si l'un de ses jours de séance tombe dans la période de la liste. Il y figure une seule fois, daté de son premier jour de séance dans cette période, avec l'heure de la première séance de ce jour.
- "+N dates" compte les autres jours de séance de l'événement, à partir d'aujourd'hui, dans la fenêtre.
- Onglets Aujourd'hui et Week-end : une carte par onglet. La section "Plus tard cette semaine" (ou "Cette semaine") n'affiche pas un événement déjà présent dans l'onglet.
- Onglet "À venir" : un événement à séances apparaît dans chaque section hebdomadaire où il a une séance.
- Onglet "En cours" : uniquement les événements continus déjà commencés, toujours triés par date de fin. L'événement mis en avant est choisi d'abord parmi ceux ouverts aujourd'hui, avec les critères actuels (image, disponibilité, catégorie).

### Libellés

- Un événement continu avec séances affiche son statut du jour sur la ligne et dans la fiche :
  - "Ouvert aujourd'hui de 13h30 à 17h30" (plusieurs plages le même jour sont listées : "10h–12h, 14h–18h") ;
  - "Fermé aujourd'hui · prochaine ouverture mer. 9 déc." ;
  - "Fermé aujourd'hui" s'il n'a plus de séance dans la fenêtre.
- Un événement continu sans séances (JDS) garde "Jusqu'au…" et "Derniers jours".
- La fiche d'un événement à séances liste ses 6 prochains jours de séance, chacun avec toutes ses heures, puis "et N autres dates".

### Export calendrier

- Pour un événement avec séances, le fichier exporte la prochaine séance (la première dont la fin n'est pas passée), avec son heure de début et son heure de fin réelles. Sans heure de fin, la durée par défaut de 2 heures reste.

### Poids de la page

- Les séances alourdissent les données embarquées dans la page. L'augmentation est mesurée lors de l'implémentation. Si elle dépasse 20 %, seules les séances utiles à l'affichage (jour, heures) sont embarquées.

## Décisions de test

- Un bon test passe par une interface publique et vérifie un comportement visible : ce qu'un onglet affiche, le libellé d'une carte, l'événement produit par la lecture d'une source. Il ne vérifie pas un détail interne.
- Trois points de test, déjà existants :
  1. **Lecture d'un événement OpenAgenda.** Tests sur une fixture réelle capturée sur l'API, avec "Sorcellerie", "Les Nuits Polaires", "S'emparer du paysage", "Mirage" et "Concerts de Noël du conservatoire". On vérifie les séances limitées à la fenêtre, la règle de continuité, les bords de fenêtre et le repli sans séances.
  2. **Fusion entre sources.** Une carte JDS d'un jour fusionne avec un événement à séances quand ce jour est une séance, et pas sinon. Les séances survivent à la fusion.
  3. **Construction des onglets, libellés et export calendrier.** On vérifie une carte par liste, la date de la première séance de la période, l'heure, "+N dates", les sections hebdomadaires de "À venir", les statuts ouvert et fermé, les 6 dates de la fiche, la préférence d'événement mis en avant et l'export de la prochaine séance.
- Les modèles à suivre sont les tests existants de chacun de ces trois points : fixture OpenAgenda réelle, fusion avec événements construits par une aide de test, construction d'onglets à date fixe.
- Les composants d'interface ne sont pas testés unitairement. Le rendu se vérifie en revue sur la preview Vercel.

## Hors périmètre

- Les séances des événements JDS : leurs listes n'en exposent pas. À reprendre avec #4 (fiches détail JDS).
- Le regroupement d'entrées distinctes qui forment une série (par exemple "Déclics" publié 7 fois) : c'est #2.
- Masquer les séances déjà passées dans l'onglet Aujourd'hui : c'est #9, que l'heure de fin rend possible.
- L'export de toutes les séances dans l'agenda (récurrence).
- Les horaires d'ouverture des lieux pour les événements qui n'ont pas de séances.

## Notes

- La règle de continuité vient de mesures sur les données du 7 décembre 2026 : les événements à séances ont au plus 6 jours de séance dans la fenêtre, les événements continus au moins 10. Les bords de fenêtre (événements continus dans leurs derniers jours) sont couverts par la condition de 60 %.
- Pas d'ADR : la règle est facile à modifier.
- Question restante : une exposition qui ouvre pendant la fenêtre avec peu de jours d'ouverture dans la fenêtre (par exemple elle ouvre le 2 janvier) sera continue grâce à la condition de 60 %, et apparaîtra le jour de son ouverture comme aujourd'hui. Recommandation : garder ce comportement.
