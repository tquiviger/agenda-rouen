# Spec #2 : regrouper les séries

Ticket : #2. Vocabulaire : voir `GLOSSARY.md` (Événement, Source, Séance, Événement à séances, Série, Fenêtre).

## Problème

Certaines sources publient une annonce par date pour un même événement. Le site affiche chacune comme un événement distinct. Un visiteur qui parcourt "À venir" voit "Déclics" trois fois dans la même semaine, et doit ouvrir chaque fiche pour comprendre qu'il s'agit du même atelier.

Mesure du 7 décembre 2026, après #3 : 11 séries occupent 32 lignes. "Déclics : rendez-vous numériques individuels" apparaît 6 fois dans 5 bibliothèques, "Ateliers de conversation en français" 5 fois dans 3 bibliothèques, "Déclics : hacking au cinéma" 4 fois dans 4 bibliothèques. 8 de ces 11 séries changent de lieu d'une date à l'autre. Les 3 autres sont des ateliers JDS à Vascoeuil, publiés deux fois au même lieu.

## Solution

Le site reconnaît une série et la présente comme un seul événement à séances, avec le comportement livré par #3 : une ligne par liste, datée de la première date de la période avec son heure, la mention "+N dates", les prochaines dates dans la fiche et l'export de la prochaine date.

Quand la série change de lieu, chaque date garde son lieu. La ligne affiche le lieu de la date qu'elle montre. La fiche indique le lieu de chaque date. L'export calendrier utilise le lieu de la prochaine date.

Deux événements de même titre qui ne sont pas une série restent séparés, par exemple deux "Visite commentée" dans deux musées sur deux thèmes.

## User stories

1. En tant que visiteur, je veux qu'une série n'apparaisse qu'une fois dans l'onglet Aujourd'hui, Week-end ou dans la section "Cette semaine", pour que les listes restent lisibles.
2. En tant que visiteur, je veux qu'une série n'apparaisse qu'une fois par semaine dans "À venir", pour parcourir les semaines sans doublons.
3. En tant que visiteur, je veux voir une série dans chaque semaine de "À venir" où elle a une date, pour la retrouver quelle que soit la semaine que je regarde.
4. En tant que visiteur, je veux que la ligne d'une série affiche sa première date dans la période de la liste, avec son heure, pour lire la bonne date.
5. En tant que visiteur, je veux voir "+N dates" sur la ligne d'une série, pour savoir que je pourrai y aller une autre fois.
6. En tant que visiteur, je veux que la ligne d'une série affiche le lieu de la date montrée, pour ne pas me rendre dans la mauvaise bibliothèque.
7. En tant que visiteur, je veux voir dans la fiche les prochaines dates d'une série, pour choisir celle qui me convient.
8. En tant que visiteur, je veux voir le lieu de chaque date dans la fiche quand la série change de lieu, pour choisir la date la plus proche de chez moi.
9. En tant que visiteur, je veux que le lieu affiché en tête de fiche, et le lien vers la carte, soient ceux de la prochaine date, pour savoir où aller.
10. En tant que visiteur, je veux que l'ajout au calendrier d'une série crée la prochaine date, avec son heure et son lieu, pour l'avoir dans mon agenda sans retouche.
11. En tant que visiteur, je veux que l'ajout au calendrier d'une série sans heure crée la prochaine date sur la journée, et non toute la période de la série, pour ne pas bloquer des semaines dans mon agenda.
12. En tant que visiteur, je veux que la recherche d'un lieu trouve une série qui passe par ce lieu, même si ce n'est pas sa première date.
13. En tant que visiteur, je veux que deux événements homonymes dans des lieux différents, sur des sujets différents, restent séparés, pour ne pas perdre l'un des deux.
14. En tant que visiteur, je veux qu'une même série publiée par plusieurs sources ou plusieurs agendas ne soit comptée qu'une fois par date, pour que "+N dates" soit juste.
15. En tant que visiteur, je veux que l'ajout au calendrier d'une date déjà exportée la mette à jour au lieu de la dupliquer, même après une mise à jour du site.
16. En tant que visiteur, je veux que la description d'une série JDS ne commence pas par le libellé "Description :", pour lire directement le texte.

## Décisions d'implémentation

### Reconnaître une série

- Le regroupement en séries est une seconde étape de la fusion, après le dédoublonnage entre sources. Le dédoublonnage actuel ne change pas.
- Deux événements font partie de la même série quand :
  - leurs titres normalisés sont égaux (même normalisation que le dédoublonnage : accents, ponctuation et années ignorés) ;
  - leurs descriptions commencent par les mêmes 10 mots normalisés ;
  - chacun est ponctuel (un seul jour) ou à séances. Les événements continus et les événements sur une période sans séances ne forment pas de série.
- Deux événements sans description forment une série seulement s'ils sont au même lieu (nom du lieu normalisé égal).
- La lecture JDS retire le libellé "Description :" en tête de description. Sans ce retrait, deux annonces JDS d'une même série ne commencent pas par les mêmes mots.

### L'événement produit

- Une série devient un événement à séances : indicateur continu à faux, quel que soit son nombre de dates.
- Ses séances sont l'union des séances des annonces. Une annonce sans séances (JDS) donne une séance à sa date, avec son heure si elle en a une, sans heure de fin.
- Il commence à la première date et finit à la dernière.
- Le texte, la catégorie et l'image suivent la règle actuelle de la fusion (annonce la plus riche, première image disponible).
- Les liens sont ceux de l'annonce de la première date. Les pages des autres dates ne sont pas reprises : elles ont le même contenu.
- Une séance porte son lieu et son adresse seulement quand ils diffèrent de ceux de l'événement. L'événement porte le lieu de sa première date.
- L'identifiant (UID de l'export calendrier) ne dépend ni des dates ni du lieu de la première date : il est construit à partir du titre normalisé et du début de description (ou du lieu pour une série sans description). Il reste stable d'un build à l'autre, quand les dates passées sortent et que de nouvelles dates entrent dans la fenêtre.

### Affichage

- Les onglets, "+N dates" et la liste des prochaines dates de la fiche reprennent les règles de #3 sans changement.
- La ligne et la carte affichent le lieu de la première séance du jour montré.
- La fiche affiche en tête le lieu de la prochaine séance, et le lien vers la carte pointe vers ce lieu.
- Dans la liste des prochaines dates, quand l'événement a plusieurs lieux, chaque heure est suivie de son lieu : "mar. 15 déc. · 14h00, Bibliothèque Parment".
- La recherche porte aussi sur les lieux des séances.

### Export calendrier

- La prochaine séance est exportée avec son lieu.
- Une séance sans heure est exportée sur la journée de cette séance.

## Décisions de test

- Un bon test passe par une interface publique et vérifie un comportement visible : l'événement produit par la fusion, ce qu'un onglet affiche, le libellé d'une ligne, le contenu d'un export. Il ne vérifie pas un détail interne.
- Quatre points de test, tous existants :
  1. **Fusion.** Séries au même lieu et sur plusieurs lieux, homonymes séparés (titres égaux, descriptions différentes), annonces sans description, série dont une date est publiée par JDS et OpenAgenda, événement continu ou sur une période non regroupé, stabilité de l'identifiant quand la première date sort de la fenêtre. Les cas viennent des données du 7 décembre 2026 ("Déclics", "Ateliers de conversation en français", "Atelier machine à coudre", "Visite commentée").
  2. **Lecture JDS.** Le libellé "Description :" est retiré, sur une fixture réelle.
  3. **Construction des onglets et libellés.** Une ligne par liste pour une série, lieu de la date montrée, lieux dans les prochaines dates de la fiche, recherche par lieu d'une séance.
  4. **Export calendrier.** Lieu de la prochaine séance, journée entière pour une séance sans heure.
- Les modèles sont les tests existants : fusion avec événements construits par l'aide de test, fixture JDS réelle, construction d'onglets à date fixe, export à date fixe.
- Les composants d'interface ne sont pas testés unitairement. Le rendu se vérifie en revue sur la preview Vercel.

## Hors périmètre

- Les titres voisins mais différents ("À petits petons vers les histoires" et "À petits petons vers les histoires : tapis à histoires") restent deux séries.
- Un lien par date vers la page de la source.
- Les séances au-delà de la fenêtre : une série ne connaît que les annonces de la fenêtre.
- L'export de toutes les dates dans l'agenda (récurrence).

## Décisions du grill

Décisions prises seul, sans réponse de l'auteur, chacune avec sa raison.

1. **Une série devient un événement à séances**, plutôt qu'un concept parallèle "carte N dates". #3 a déjà les onglets, "+N dates", la fiche et l'export.
2. **Une série peut changer de lieu.** Le ticket demandait "même titre et même lieu", et de garder séparés les homonymes de lieux différents. Les données contredisent ce critère : 8 séries sur 11, dont les trois exemples du ticket, changent de lieu. Avec le seul critère du lieu, "Déclics" resterait sur 5 lignes.
3. **Critère : même titre et même début de description (10 mots).** Les annonces OpenAgenda d'une série ont la même description. Les extraits JDS sont tronqués à des longueurs variables, d'où le début et non le texte entier. Ce critère garde séparés "Visite commentée" (deux musées, deux thèmes) et "Concert pour le temps de Noël" (deux concerts différents).
4. **Sans description, le même lieu est exigé**, pour ne pas fusionner deux "Concert" homonymes de deux villes.
5. **Retrait du libellé "Description :" à la lecture JDS**, plutôt qu'une comparaison qui l'ignore : le libellé gêne aussi l'affichage.
6. **Une série n'est jamais continue.** Une source qui publie une annonce par date décrit des dates ponctuelles. La règle de continuité de #3 n'est pas appliquée.
7. **Seuls les événements ponctuels ou à séances entrent dans une série.** Les événements sur une période sans séances et les événements continus restent hors du regroupement.
8. **Chaque séance garde son lieu**, affiché sur la ligne, dans la fiche et dans l'export. Afficher "Plusieurs lieux" obligerait à ouvrir la fiche pour savoir où aller.
9. **Liens de la première date seulement**, pour éviter "Aussi sur openagenda.com" répété six fois.
10. **Identifiant fondé sur le titre et le début de description**, car la première et la dernière date changent chaque jour.
11. **Export d'une séance sans heure sur sa journée**, et non sur toute la période de la série.
12. **Pas d'ADR** : la règle de regroupement est facile à modifier.

## Notes

- Le regroupement est une étape de la fusion : la page reçoit des événements à séances ordinaires, avec un lieu par séance quand il change.
- Question restante : une série au même lieu dont les dates ont des descriptions qui commencent différemment (par exemple des visites à thème qui commencent par le thème) reste éclatée. Recommandation : garder ce comportement, qui évite de perdre la description d'une date.
- Question restante : la mesure ne couvre qu'un jour de données. Recommandation : vérifier sur la preview que le nombre de lignes de "À venir" baisse comme prévu (21 lignes de moins au 7 décembre 2026).
