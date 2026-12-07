# Spec #4 : lire les pages détail JDS

Ticket : #4. Vocabulaire : voir `GLOSSARY.md` (Événement, Source, Fiche, Page détail, Série, Événement continu, Fenêtre).

## Problème

Les listes JDS par jour donnent peu d'informations. Un visiteur voit "Rouen" comme seul lieu d'une exposition, sans savoir dans quel musée elle se tient. Il ne connaît pas l'heure d'un concert JDS. Une exposition "Jusqu'au 17 janvier" semble avoir commencé hier : elle n'apparaît pas toujours dans "En cours", où elle a sa place.

Mesure du 7 décembre 2026, sur 381 événements : 51 ont "Rouen" pour seul lieu, dont 47 viennent de JDS seul. Les 186 événements issus de JDS seul n'ont ni heure ni adresse. 14 événements JDS "Jusqu'au" ont un début provisoire, la veille du build.

## Solution

Au build, le site lit la page détail JDS de chaque événement. Elle contient un bloc de données structurées (JSON-LD schema.org `Event`) qui donne la vraie date de début, la date de fin, l'heure quand elle est connue, le lieu avec son adresse, une image de 1200 px et le statut de l'événement.

Le visiteur voit le vrai lieu et l'adresse, l'heure des événements d'un jour, la vraie date de début des expositions, et une image plus nette. Un événement annulé ou reporté sans nouvelle date n'est plus publié.

Constats sur deux pages réelles du 7 décembre 2026 :

- "Art nouveau, art déco en Seine-Maritime" : liste "Jusqu'au 17/01/2027", lieu "Rouen". La page détail donne un début au 13 octobre 2026, le lieu "Tour des Archives de Rouen", la rue, le code postal et la ville.
- "Cinéclub de décembre à la Maison Pour Tous" : la page détail donne `2026-12-08T20:00:00+01:00`, le lieu "Maison Pour Tous" et son adresse à Sotteville-lès-Rouen.

## User stories

1. En tant que visiteur, je veux voir le nom du lieu d'un événement JDS, pour savoir où aller sans ouvrir le site JDS.
2. En tant que visiteur, je veux voir l'adresse d'un événement JDS dans sa fiche, pour m'y rendre.
3. En tant que visiteur, je veux que le lien vers la carte d'un événement JDS pointe vers son lieu et non vers le centre de Rouen.
4. En tant que visiteur, je veux voir l'heure d'un événement JDS d'un jour sur sa ligne, pour savoir si j'ai le temps d'y aller.
5. En tant que visiteur, je veux que les événements JDS d'un jour soient triés par heure avec les autres, pour lire la journée dans l'ordre.
6. En tant que visiteur, je veux que l'ajout au calendrier d'un événement JDS d'un jour reprenne son heure, pour l'avoir dans mon agenda sans retouche.
7. En tant que visiteur, je veux qu'une exposition JDS déjà ouverte apparaisse dans "En cours", pour la trouver avec les autres expositions.
8. En tant que visiteur, je veux voir la vraie date de début d'une exposition JDS dans sa fiche, pour savoir depuis quand elle est ouverte.
9. En tant que visiteur, je veux ne pas voir un événement JDS annulé, pour ne pas me déplacer pour rien.
10. En tant que visiteur, je veux ne pas voir un événement JDS reporté sans nouvelle date, pour ne pas me fier à une date fausse.
11. En tant que visiteur, je veux voir un événement JDS reporté à une nouvelle date, à cette nouvelle date.
12. En tant que visiteur, je veux une image nette pour un événement JDS mis en avant, et non une vignette agrandie.
13. En tant que visiteur, je veux ne voir qu'une carte quand JDS et OpenAgenda publient le même événement, maintenant que le lieu JDS est précis.
14. En tant que visiteur, je veux qu'une série dont une date vient de JDS montre l'heure et le lieu de cette date.
15. En tant que visiteur, je veux que l'ajout au calendrier d'un événement JDS déjà exporté le mette à jour au lieu de le dupliquer, même quand son lieu devient précis.
16. En tant que mainteneur, je veux qu'une page détail en échec ne bloque pas le build, pour qu'un incident ponctuel sur JDS ne prive pas le site de sa mise à jour.
17. En tant que mainteneur, je veux que le build échoue si beaucoup de pages détail échouent, pour détecter un changement du site JDS.
18. En tant que mainteneur, je veux lire dans la sortie du build combien de pages détail ont échoué et combien d'événements annulés ou reportés ont été écartés.
19. En tant que mainteneur, je veux que la lecture de la page détail soit testée sur des pages réelles, pour voir tout de suite quand JDS change de format.
20. En tant que mainteneur, je veux que l'identifiant d'un événement JDS ne dépende pas du succès de sa page détail, pour qu'il ne change pas d'un build à l'autre.

## Décisions d'implémentation

### Lecture des pages détail

- La source JDS lit d'abord les listes par jour, comme aujourd'hui, et dédoublonne les cartes par lien. Elle lit ensuite la page détail de chaque événement restant : environ 216 requêtes, avec la même concurrence de 5 et les mêmes relances que les listes. Une page répond en 0,3 s environ : le build s'allonge d'environ 15 s.
- La page détail est lue par son bloc JSON-LD de type `Event`. Le bloc est un tableau : on prend son premier élément de type `Event`. Le reste de la page n'est pas lu.
- La lecture d'une page détail est une fonction pure, qui reçoit le HTML et rend les champs trouvés. Un champ absent ou illisible garde la valeur de la liste.

### Champs repris de la page détail

- **Dates** : `startDate` et `endDate` remplacent les dates de la liste. Le début provisoire "Jusqu'au" disparaît quand la page détail répond. Sans `endDate`, la fin de la liste reste.
- **Heure** : quand `startDate` porte une heure, elle devient l'heure de l'événement (heure de Paris, telle qu'écrite avant le décalage), seulement si l'événement tient sur un jour. Pour un événement sur une période, l'heure du premier jour ne dit rien des autres jours.
- **Lieu** : le nom du lieu de schema.org mêle le lieu et la rue ("Tour des Archives de Rouen" puis la rue après un saut de ligne, ou "Maison Pour Tous , 2 Rue…"). Le lieu est la partie avant le premier saut de ligne, sinon avant la première virgule suivie d'un numéro. Le reste est la rue.
- **Adresse** : la rue, le code postal et la ville, comme pour OpenAgenda. Le lieu suit la convention OpenAgenda : le nom du lieu seul, la ville est dans l'adresse.
- **Image** : l'image du JSON-LD (1200 × 630) remplace la vignette de la liste (260 × 260). La copie locale des images en tire ses variantes, comme pour les autres sources. Les images génériques de rubrique JDS restent comme aujourd'hui.
- **Statut** : `EventCancelled` et `EventPostponed` écartent l'événement. `EventRescheduled` garde l'événement, à ses nouvelles dates. Les autres statuts ne changent rien. La détection par mots-clés du titre ("COMPLET", "ANNULÉ", "Reporté") reste, car elle couvre OpenAgenda et les événements complets.
- La description de la liste reste. La page détail donne le texte complet, avec des entités HTML : hors périmètre.

### Échecs

- Une page détail est en échec quand la requête échoue après relances, répond hors 2xx, ou ne contient pas de bloc `Event` lisible. L'événement garde alors les données de la liste.
- Les échecs sont comptés et listés dans un avertissement de la sortie du build, comme les pages de liste ignorées.
- Au-delà de 10 % de pages détail en échec, la source JDS échoue, et donc le build : c'est le signe d'un changement du site, pas d'un incident ponctuel. Le seuil est une constante nommée.
- Le nombre d'événements écartés pour statut annulé ou reporté est écrit dans la sortie du build.
- CLAUDE.md liste cette nouvelle dégradation tolérée à côté des pages de liste en échec.

### Identifiant

- L'identifiant (UID de l'export calendrier) d'un événement JDS est calculé comme aujourd'hui (titre, jour de fin, lieu), mais avec le lieu de la liste et non celui de la page détail.
- Ainsi, le passage de "Rouen" à "Tour des Archives de Rouen" ne change pas l'identifiant à la mise en service. Une page détail en échec un jour ne le change pas non plus. Les événements JDS gardent leurs identifiants actuels.
- Le jour de fin de l'identifiant reste celui de la liste. Il ne change que si JDS publie une autre date de fin, ce qui change déjà l'identifiant aujourd'hui.
- La politique d'identifiant de CLAUDE.md et du code de la fusion est mise à jour en ce sens.

### Fusion entre sources

- La fusion ne change pas de règles. Elle reçoit des cartes JDS avec une vraie date de début, un lieu précis et une adresse.
- Effets attendus : les expositions JDS partagent maintenant leur date de début avec OpenAgenda et fusionnent mieux. Dans une série, une date JDS avec adresse n'est plus traitée comme un lieu vague : elle peut donner le lieu et l'heure de sa séance.
- Risque : deux lieux précis écrits différemment par JDS et OpenAgenda peuvent ne plus correspondre, alors que "Rouen" correspondait à tout lieu de Rouen. La mesure de l'implémentation le vérifie (voir Décisions de test).

## Décisions de test

- Un bon test passe par une interface publique et vérifie un comportement visible : l'événement produit par la lecture d'une source, l'événement produit par la fusion, ce qu'un onglet affiche. Il ne vérifie pas un détail interne.
- Trois points de test, tous existants :
  1. **Lecture JDS.** Deux pages détail réelles capturées en fixture : l'exposition "Art nouveau, art déco en Seine-Maritime" (début réel, lieu et rue séparés par un saut de ligne, ville dans l'adresse) et "Cinéclub de décembre" (heure, lieu et rue séparés par une virgule). On vérifie les dates, l'heure, le lieu, l'adresse et l'image. Le statut annulé, reporté ou reprogrammé est testé sur une fixture réelle dont seul le statut est modifié dans le test. La page sans bloc `Event` rend un échec. La combinaison liste et page détail est testée avec une requête simulée : champs repris, repli sur la liste en cas d'échec, échec de la source au-delà du seuil.
  2. **Fusion.** L'identifiant d'un événement JDS ne change pas entre une carte avec le lieu de la liste et la même carte avec le lieu de la page détail. Une exposition JDS avec sa vraie date de début fusionne avec la même exposition OpenAgenda.
  3. **Construction des onglets.** Une exposition JDS à sa vraie date de début figure dans "En cours". Un événement JDS d'un jour affiche son heure.
- Les modèles sont les tests existants : fixture JDS réelle de la liste, fusion avec événements construits par l'aide de test, construction d'onglets à date fixe.
- Mesure dans la PR d'implémentation, avec `npm run data` avant et après : nombre d'événements avec "Rouen" pour seul lieu (moins de 10 attendus), événements JDS d'un jour sans heure, événements fusionnés JDS et OpenAgenda (11 au 7 décembre 2026, le nombre ne doit pas baisser), pages détail en échec, événements écartés, durée du build.
- Les composants d'interface ne sont pas testés unitairement. Le rendu se vérifie en revue sur la preview Vercel.

## Hors périmètre

- La description complète de la page détail.
- Les séances des événements JDS sur une période : la page détail n'en donne pas.
- L'écartement des images génériques de rubrique JDS (par exemple l'image "expositions" commune à plusieurs expositions).
- Un cache des pages détail entre deux builds : le site n'a pas de stockage.
- Un badge "Annulé" ou "Reporté" sur les événements : ils sont écartés.

## Décisions du grill

Décisions prises seul, sans réponse de l'auteur, chacune avec sa raison.

1. **Lire toutes les pages détail, à chaque build.** Le site n'a pas de stockage pour un cache, et 216 requêtes à concurrence 5 coûtent environ 15 s.
2. **Ne lire que le JSON-LD.** C'est le format le plus stable de la page, celui que JDS publie pour les moteurs de recherche.
3. **L'image du JSON-LD telle quelle (1200 × 630).** La variante aux proportions d'origine existe (suffixe `-1200-0`), mais l'obtenir impose de réécrire l'URL selon une convention non documentée de JDS. Le besoin "vignette pour les listes, HD pour l'événement mis en avant" est déjà couvert par la copie locale des images, qui produit une variante 320 px et une variante 1200 px.
4. **Annulé et reporté sans date : écartés, pas signalés.** Un événement qui n'aura pas lieu à ces dates n'est pas une sortie. Un badge demanderait un nouveau champ et un nouvel affichage pour un cas rare.
5. **La détection par mots-clés reste.** `eventStatus` ne couvre ni OpenAgenda ni les événements complets.
6. **L'heure seulement pour un événement d'un jour.** L'affichage n'en montre déjà pas d'autre, et l'export calendrier d'une période ne doit pas commencer à l'heure du premier jour.
7. **Lieu au format OpenAgenda (nom seul, ville dans l'adresse).** La fusion compare le lieu et l'adresse ensemble : le même format des deux côtés lui donne les meilleures chances.
8. **Identifiant fondé sur le lieu de la liste.** Avec le lieu de la page détail, l'identifiant changerait à la mise en service, puis à chaque échec ponctuel d'une page détail, et l'export calendrier dupliquerait l'événement. Le lieu de la liste est toujours connu.
9. **Seuil d'échec de 10 % des pages détail.** Une page en échec est tolérée comme le demande le ticket. Un taux élevé signale un changement du site : la stratégie du projet est alors de garder le déploiement précédent.
10. **Aucune règle de fusion modifiée.** Le risque de lieux précis qui ne correspondent plus est mesuré à l'implémentation, avant de changer une règle sans données.
11. **Termes "Fiche" et "Page détail" ajoutés au glossaire.** Le ticket parlait de "fiches détail JDS", alors que "fiche" désigne déjà le détail d'un événement sur le site.
12. **Pas d'ADR** : aucun choix difficile à défaire.

## Notes

- Question restante : la mesure de "Rouen" seul ne porte que sur un jour de données. Recommandation : la refaire dans la PR d'implémentation sur une exécution complète de `npm run data`.
- Question restante : si la mesure montre des doublons JDS et OpenAgenda causés par des noms de lieux écrits différemment, faut-il assouplir la correspondance des lieux ? Recommandation : ouvrir un ticket séparé avec les cas mesurés, plutôt que l'élargir dans ce ticket.
