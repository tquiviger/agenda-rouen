# Agenda Rouen

Agrégateur des sorties à Rouen et dans sa métropole : il réunit chaque jour les agendas publics locaux en un seul agenda.

## Language

**Événement** :
Ce que le site publie : une sortie à une date ou sur une période, issue d'une ou plusieurs sources.
_Avoid_ : activité, sortie (au sens de donnée)

**Source** :
Un agenda public d'où proviennent les événements, par exemple un agenda OpenAgenda ou JDS.
_Avoid_ : flux, provider

**Séance** :
Un créneau daté d'un événement, avec une heure de début et une heure de fin quand la source les donne.
_Avoid_ : occurrence, timing, horaire

**Événement continu** :
Un événement ouvert de façon quasi continue sur une période, comme une exposition avec ses horaires d'ouverture.
_Avoid_ : expo (comme type de donnée), événement long

**Événement à séances** :
Un événement non continu qui a plusieurs séances.
_Avoid_ : événement récurrent

**Série** :
Des annonces distinctes qu'une source publie, une par date, pour un même événement, par exemple un atelier repris chaque semaine dans plusieurs bibliothèques. Le site présente une série comme un seul événement à séances.
_Avoid_ : doublon, récurrence

**Fiche** :
Le détail d'un événement tel que le site l'affiche, dans une fenêtre ouverte depuis sa carte ou sur sa page événement.
_Avoid_ : modale, popup, page détail (pour le site)

**Page événement** :
La page du site consacrée à un seul événement, à une adresse propre, qui présente sa fiche. C'est elle que le visiteur partage et que les moteurs de recherche indexent.
_Avoid_ : page détail (réservé aux sources), permalien, fiche (pour la page)

**Page détail** :
La page qu'une source consacre à un seul événement, distincte de ses listes par jour.
_Avoid_ : fiche (pour la source), page événement

**Résumé** :
Le texte court qu'une source donne pour un événement à côté de sa description longue (OpenAgenda). Dans le code : *summary*.
_Avoid_ : accroche, chapeau

**Fenêtre** :
La période de 30 jours, à partir du jour du build, que couvre chaque mise à jour du site.
_Avoid_ : horizon, période de scraping

**Sortie gardée** :
Un événement que le visiteur a marqué d'une étoile pour le retrouver dans « Mes sorties ». La liste reste dans son navigateur. Dans le code : *saved*.
_Avoid_ : favori, kept

**Calendrier de catégorie** :
Le fichier `.ics` des événements d'une catégorie, mis à jour à chaque build, auquel le visiteur s'abonne depuis son agenda. Dans le code : *feed*.
_Avoid_ : flux, export (réservé à l'ajout d'un événement ou de « Mes sorties »)

**Flux RSS** :
Le fichier `/rss.xml` des événements des 7 jours qui suivent le build, mis à jour à chaque build, que le visiteur suit dans un lecteur RSS. Seul emploi admis de « flux ». Dans le code : *rss* (*feed* désigne le calendrier de catégorie).
_Avoid_ : fil, newsletter

**Accroche** :
La phrase de 15 mots au plus, tirée de la description, que le site affiche sous le titre d'un événement mis en avant (en tête d'onglet ou dans le carrousel). Dans le code : *hook*.
_Avoid_ : résumé, teaser, chapeau

**Tarif** :
Le texte que la source donne sur le prix d'un événement (« De 7€ à 38€ », « Gratuit, sur inscription »), affiché tel quel dans la fiche. Le site n'en lit pas les montants. Dans le code : *price*.
_Avoid_ : prix (comme champ), conditions

**Réservation** :
Le moyen de réserver ou de s'inscrire que donne la source : un lien, un téléphone, un e-mail. Dans le code : *booking*.
_Avoid_ : billetterie (seule), inscription (comme champ)

**Lieu** :
L'endroit où se tient un événement ou une de ses séances : un nom, une adresse et, quand on la connaît, une position sur la carte.
_Avoid_ : salle, venue, location

**Secteur** :
La partie du territoire où se trouve un lieu, parmi quatre : Rouen rive droite, Rouen rive gauche, Métropole (les 70 autres communes de la Métropole Rouen Normandie) et Hors métropole.
_Avoid_ : quartier, zone, rive (seule)
