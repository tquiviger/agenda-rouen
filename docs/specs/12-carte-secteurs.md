# Spec #12 : carte, « près de moi » et filtre par secteur

Ticket : #12. Vocabulaire : voir `GLOSSARY.md` (Événement, Séance, Série, Lieu, Secteur, Fiche, Page détail, Sortie gardée).

## Problème

Le site dit quand ont lieu les sorties, pas où elles se situent les unes par rapport aux autres. Un visiteur de la rive gauche doit ouvrir chaque fiche pour savoir s'il devra traverser la Seine. Un visiteur en ville ne peut pas chercher ce qui se passe près de lui.

Mesure du 7 décembre 2026, sur 377 événements : environ 200 se tiennent à Rouen (159 rive droite, 41 rive gauche d'après le code postal), environ 35 dans le reste de la métropole et environ 65 hors de la métropole (Clères, Buchy, Montville…). L'agenda OpenAgenda de la Métropole publie aussi des communes voisines.

## Solution

Chaque lieu reçoit au build une position et un secteur. Le visiteur peut :

- filtrer les événements par secteur, dans tous les onglets, en plus des catégories, du filtre « Gratuit » et de la recherche ;
- voir les événements de l'onglet affiché sur une carte, filtres compris, et ouvrir leur fiche depuis la carte ;
- trier les événements par distance avec le bouton « Près de moi », après avoir accepté de partager sa position.

Faits établis pendant le grill :

- Les lieux OpenAgenda ont une latitude, une longitude, un code postal et un code commune INSEE (champs `latitude`, `longitude`, `postalCode`, `insee`, déjà présents dans la réponse v2).
- Le JSON-LD des pages détail JDS a un bloc `geo`, mais il n'est pas fiable. La "Tour des Archives de Rouen" (76100) et l'"Alliance Française" (76000) y ont la même position, `49.4412, 1.0912`, un point du centre de Rouen. La vraie position de la Tour des Archives, d'après la Base Adresse Nationale, est à 1,7 km, sur l'autre rive.
- La Base Adresse Nationale répond à l'adresse : `42 Rue Henri II Plantagenêt 76100 Rouen` donne la position du numéro, avec un score de 0,97, le code postal et le code commune. L'ancienne adresse `api-adresse.data.gouv.fr` est dépréciée (en-tête `Sunset` du 31 janvier 2026) et redirige vers le service de la Géoplateforme IGN, `data.geopf.fr/geocodage`. Le service est gratuit et sans clé, limité à 50 requêtes par seconde.
- La Métropole Rouen Normandie (EPCI 200023414) compte 71 communes, d'après `geo.api.gouv.fr`. À Rouen, le code postal 76000 couvre la rive droite et 76100 la rive gauche.
- Le serveur public d'OpenFreeMap sert des tuiles vectorielles et des styles (dont un style sombre) issus d'OpenStreetMap. Il est gratuit, sans clé, sans inscription, sans cookie et sans limite de vues annoncée. MapLibre GL JS ajoute l'attribution OpenStreetMap requise.
- MapLibre GL JS 6.21 est sous licence BSD-3-Clause. Son module pèse environ 300 Ko compressé, plus 150 Ko pour le worker.
- L'en-tête `Permissions-Policy` du site interdit aujourd'hui la géolocalisation (`geolocation=()`).
- Le service worker ignore déjà les requêtes vers d'autres origines : les tuiles ne sont pas mises en cache par le site.

## User stories

1. En tant que visiteur, je veux filtrer les événements par secteur, pour ne voir que ceux de mon côté de la Seine.
2. En tant que visiteur, je veux distinguer Rouen rive droite et Rouen rive gauche, parce que traverser la Seine compte dans mon choix.
3. En tant que visiteur, je veux un secteur "Métropole" pour les autres communes de la métropole, pour trouver les sorties accessibles en transports urbains.
4. En tant que visiteur, je veux un secteur "Hors métropole", pour écarter ou trouver les sorties plus lointaines.
5. En tant que visiteur, je veux que le filtre par secteur s'applique à tous les onglets, y compris "Mes sorties", comme les catégories.
6. En tant que visiteur, je veux combiner le secteur avec une catégorie, le filtre "Gratuit" et la recherche.
7. En tant que visiteur, je veux ne voir que les secteurs qui ont des événements dans l'onglet affiché, comme pour les catégories.
8. En tant que visiteur, je veux que le secteur choisi reste visible et retirable même s'il ne contient plus rien.
9. En tant que visiteur, je veux un message clair quand aucun événement ne correspond au secteur choisi.
10. En tant que visiteur, je veux partager un lien qui garde le secteur choisi, pour envoyer "les concerts de la rive gauche ce week-end".
11. En tant que visiteur, je veux que le bouton Retour annule le dernier changement de secteur ou de vue.
12. En tant que visiteur, je veux qu'un événement à séances dans plusieurs lieux apparaisse dans le secteur de chacun de ses lieux.
13. En tant que visiteur, je veux que la ligne d'un tel événement montre la séance du secteur choisi, avec son heure et son lieu.
14. En tant que visiteur, je veux passer de la liste à la carte des événements de l'onglet affiché.
15. En tant que visiteur, je veux que la carte reprenne les filtres actifs : secteur, catégorie, "Gratuit" et recherche.
16. En tant que visiteur, je veux voir aujourd'hui sur la carte les événements du jour, au lieu de leur séance du jour.
17. En tant que visiteur, je veux voir en un seul point les événements d'un même lieu, et la liste de ces événements quand je le touche.
18. En tant que visiteur, je veux ouvrir la fiche d'un événement depuis la carte.
19. En tant que visiteur, je veux que la carte s'ouvre cadrée sur les événements affichés.
20. En tant que visiteur, je veux savoir combien d'événements ne figurent pas sur la carte faute de position.
21. En tant que visiteur, je veux une carte sombre, assortie au reste du site.
22. En tant que visiteur, je veux partager un lien qui ouvre directement la carte.
23. En tant que visiteur, je veux que la page s'affiche aussi vite qu'avant : la carte ne se charge que si je l'ouvre.
24. En tant que visiteur, je veux que la liste reste utilisable si la carte ne se charge pas.
25. En tant que visiteur, je veux trier les événements par distance avec un bouton "Près de moi".
26. En tant que visiteur, je veux que le site ne me demande ma position que lorsque j'appuie sur ce bouton.
27. En tant que visiteur, je veux que ma position ne soit ni gardée, ni mise dans l'URL, ni envoyée à un serveur.
28. En tant que visiteur, je veux voir la distance de chaque événement sur sa ligne, une fois le tri activé.
29. En tant que visiteur, je veux que le tri par distance garde les sections par jour ou par semaine, pour ne pas mélanger ce soir et samedi.
30. En tant que visiteur, je veux que les événements sans position restent visibles, en fin de section.
31. En tant que visiteur, je veux voir ma position sur la carte quand le tri par distance est actif.
32. En tant que visiteur, je veux un message court si je refuse la géolocalisation ou si elle échoue, et retrouver la liste dans son ordre habituel.
33. En tant que visiteur, je veux pouvoir désactiver le tri par distance.
34. En tant que mainteneur, je veux que les positions OpenAgenda soient reprises telles quelles, sans requête supplémentaire.
35. En tant que mainteneur, je veux que les lieux JDS soient géocodés à partir de leur adresse, parce que la position du JSON-LD JDS n'est pas fiable.
36. En tant que mainteneur, je veux un cache des géocodages entre deux builds, pour ne pas interroger le service chaque jour pour les mêmes lieux.
37. En tant que mainteneur, je veux qu'une adresse introuvable ne bloque pas le build et soit comptée dans la sortie du build.
38. En tant que mainteneur, je veux que le build échoue si le service de géocodage est en panne pour beaucoup d'adresses, pour garder le déploiement précédent plutôt qu'une carte à moitié vide.
39. En tant que mainteneur, je veux que le secteur soit calculé au build, pour que le navigateur n'embarque pas la liste des communes.
40. En tant que mainteneur, je veux que le poids ajouté au fichier des événements reste de quelques kilo-octets compressés.
41. En tant que mainteneur, je veux que l'identifiant des événements ne change pas, pour ne pas dupliquer les exports calendrier.
42. En tant que mainteneur, je veux lire dans la sortie du build combien de lieux ont une position, combien viennent du cache, et combien d'événements n'ont pas de secteur.

## Décisions d'implémentation

### Modèle

- Un lieu porte, en plus de son nom et de son adresse, une latitude et une longitude (arrondies à 5 décimales, environ 1 m) et un secteur. Les trois sont optionnels : absents quand on ne les connaît pas.
- L'événement porte ces champs pour son lieu principal. Une séance qui a son propre lieu (#41) porte aussi les siens. Les séances sans lieu propre n'en portent pas, pour épargner le poids de la page.
- Le secteur est une valeur courte parmi quatre : `rive-droite`, `rive-gauche`, `metropole`, `hors-metropole`. Les mêmes valeurs servent dans l'URL.
- Poids estimé : environ 40 octets par lieu, soit 15 Ko de plus sur 251 Ko, environ 4 Ko de plus sur 55 Ko compressés. Le chiffre réel est mesuré dans la PR.

### Positions

- **OpenAgenda** : la lecture reprend `latitude`, `longitude`, `insee` et `postalCode` du lieu. Aucune requête en plus.
- **JDS** : la position du JSON-LD n'est pas lue. Après la fusion, chaque lieu sans position est géocodé avec son adresse (rue, code postal, ville) auprès du service de géocodage de la Géoplateforme, sur l'index des adresses.
- Une réponse est retenue si son score atteint 0,5 et si son type n'est pas `municipality`. Une réponse de type `municipality` ne donne pas de position (le centre de la commune tromperait la carte et le tri), mais donne la commune et le code postal pour le secteur. Le seuil est une constante nommée.
- Une requête par adresse distincte, à concurrence 5, avec les relances existantes (429, 5xx, réseau). Le service CSV par lot n'est pas utilisé : il y a une centaine d'adresses JDS distinctes, et le cache en ôte la plupart.
- Le géocodage est un module avec une requête injectée, comme la copie locale des images.

### Cache des géocodages

- Le cache est un fichier JSON dans le cache de build Next (`.next/cache`), que Vercel restaure avant chaque build, comme celui des images. Clé : l'adresse normalisée. Valeur : la position, le code commune et le code postal.
- Seules les réponses retenues y entrent. Une adresse introuvable est retentée au build suivant.
- Le cache est réduit aux adresses du build, pour ne pas grossir jour après jour.
- Un cache absent ou illisible vaut un cache vide.

### Échecs

- Une adresse introuvable ou sous le seuil laisse le lieu sans position. Le nombre de ces lieux est écrit dans un avertissement de la sortie du build, avec leurs adresses.
- Une panne du service (requête en échec après relances) sur plus de 10 % des adresses à géocoder fait échouer le build : la stratégie du projet est alors de garder le déploiement précédent. Le seuil est une constante nommée.
- CLAUDE.md liste la nouvelle dégradation tolérée (adresses introuvables) et le nouveau cas d'échec.

### Secteur

- Calculé au build, par une fonction pure, à partir du code commune INSEE et du code postal du lieu :
  - commune 76540 (Rouen) et code postal 76000 : `rive-droite` ;
  - commune 76540 et code postal 76100 : `rive-gauche` ;
  - une des 70 autres communes de la Métropole : `metropole` ;
  - toute autre commune : `hors-metropole`.
- Sources du code commune et du code postal : les champs du lieu OpenAgenda ; pour JDS, la réponse du géocodage.
- Sans commune connue, ou à Rouen sans code postal 76000 ou 76100, le lieu n'a pas de secteur. L'événement n'apparaît alors que sans filtre de secteur.
- La liste des 71 codes INSEE est une constante du code, tirée de `geo.api.gouv.fr` (EPCI 200023414). Elle change rarement : une mise à jour se fait à la main.

### Fusion

- Les règles de dédoublonnage ne changent pas. La position ne sert pas à rapprocher deux entrées.
- La position, la commune et le secteur suivent le lieu. Quand OpenAgenda et JDS donnent le même événement, la position d'OpenAgenda est gardée : c'est celle que l'organisateur a saisie.
- Une séance qui garde son propre lieu garde aussi sa position et son secteur.
- L'identifiant ne change pas : il ne dépend pas de la position.

### Filtre par secteur

- Un groupe de puces "Secteur" à choix unique, sous les catégories : Tous, Rouen rive droite, Rouen rive gauche, Métropole, Hors métropole.
- Comme pour les catégories, seuls les secteurs présents dans l'onglet (avec les autres filtres) sont proposés. Le secteur choisi reste affiché même vide.
- Un événement correspond à un secteur si son lieu, ou le lieu d'une de ses séances dans la période de la liste, est dans ce secteur.
- Pour un événement à séances, la ligne montre la première séance de la période dont le lieu est dans le secteur choisi.
- Le message vide nomme le secteur ("Rien rive gauche ce week-end").
- La logique vit dans la construction des onglets, avec les autres filtres.

### URL

- Deux paramètres de plus, cohérents avec #11 : `sector=<valeur>` et `view=map`. Une valeur inconnue revient à la valeur par défaut (aucun secteur, vue liste).
- Changer de secteur ou de vue ajoute une entrée d'historique, comme un changement de catégorie.
- Le tri par distance n'est pas dans l'URL : il dépend d'une position que le lien ne transmet pas.

### Vue carte

- Un bouton "Carte" / "Liste" dans la barre de filtres bascule l'onglet affiché entre la liste et la carte. L'onglet, les filtres et la recherche restent.
- La carte montre les événements de l'onglet après filtres (mis en avant et sections). Chaque événement est placé au lieu de sa ligne dans la liste : le lieu de la séance affichée pour un événement à séances, le lieu principal sinon.
- Une fonction pure de la construction des onglets rend les points de la carte : un point par position distincte, avec les événements qui s'y tiennent, et le nombre d'événements sans position.
- Les points proches sont regroupés aux faibles zooms (regroupement natif de MapLibre). Toucher un point ouvre la liste de ses événements (titre, heure). Toucher un titre ouvre la fiche existante.
- La carte s'ouvre cadrée sur les points dont le secteur n'est pas "Hors métropole" (sur tous s'il n'y en a pas), avec un zoom maximal de 15. Avec "Près de moi", elle cadre tous les points. Sans point, elle s'ouvre sur Rouen. Ses crédits se replient 5 s après leur affichage, le bouton "i" les rouvre.
- Sous la carte, une ligne indique "N événements sans position ne sont pas sur la carte" quand N est supérieur à zéro.
- Technique : MapLibre GL JS, style sombre du serveur public OpenFreeMap. Le module est chargé par un import dynamique à l'ouverture de la carte, côté client seulement. Le premier affichage de la page et son LCP ne changent pas.
- Si le style ou les tuiles ne se chargent pas, la carte affiche un message et le bouton "Liste" reste disponible.
- La compatibilité du worker de MapLibre avec le bundler de Next 16 est vérifiée en premier dans le ticket de la carte.

### Près de moi

- Un bouton "Près de moi" dans la barre de filtres. La géolocalisation n'est demandée qu'au clic : une seule lecture, précision normale, délai de 10 s, position de moins de 5 minutes acceptée.
- La position reste en mémoire dans la page. Elle n'est ni stockée, ni dans l'URL, ni envoyée.
- Actif, le tri classe chaque section par distance à vol d'oiseau, du plus proche au plus loin. Les sections, le héros et le carrousel ne changent pas. Chaque ligne affiche la distance ("350 m", "1,2 km", "18 km"). Les événements sans position viennent en fin de section, dans leur ordre habituel.
- Une section de plusieurs jours, Mes sorties comprise, est triée par distance dans chaque jour, sous l'intertitre du jour (#105). Ce soir ne se mélange donc jamais avec samedi. Les événements sans position viennent en fin de leur jour.
- Sur la carte, la position du visiteur est marquée.
- Refus ou échec : un message court près du bouton, le bouton redevient inactif, la liste garde son ordre.
- L'en-tête `Permissions-Policy` passe à `geolocation=(self)`.
- Le calcul de distance et le tri sont des fonctions pures de la construction des onglets.

## Décisions de test

- Un bon test passe par une interface publique et vérifie un comportement visible : l'événement lu d'une source, le lieu géocodé, l'événement fusionné, ce qu'un onglet ou la carte affiche. Il ne vérifie pas un détail interne.
- Points de test, du plus haut au plus bas :
  1. **Lecture OpenAgenda** (existant) : sur la fixture réelle, un lieu garde sa position, son code commune et son code postal.
  2. **Localisation des lieux** (nouveau module, requête et dossier de cache injectés) : un lieu OpenAgenda reçoit son secteur sans requête ; un lieu JDS reçoit position et secteur depuis une réponse réelle du service capturée en fixture ; une réponse `municipality` donne un secteur sans position ; une réponse sous le seuil laisse le lieu sans position ; un second passage lit le cache sans requête ; le cache est réduit aux adresses du build ; un cache illisible vaut un cache vide ; une panne au-delà du seuil fait échouer l'étape. Les quatre secteurs et les cas sans secteur (commune inconnue, Rouen sans code postal 76000 ou 76100) passent par ce module. La liste des communes compte 71 codes.
  3. **Fusion** (existant) : la position OpenAgenda l'emporte sur celle de JDS ; une séance avec son propre lieu garde sa position et son secteur ; l'identifiant ne dépend pas de la position.
  4. **Construction des onglets** (existant) : filtre par secteur seul et combiné ; secteurs proposés ; événement à séances dans deux secteurs, avec la séance affichée ; points de la carte (regroupement par position, lieu de la séance affichée, compte des événements sans position) ; tri par distance dans une section, événements sans position en fin ; format de la distance.
  5. **État de l'URL** (existant) : lecture et écriture de `sector` et `view`, valeurs inconnues, entrée d'historique au changement.
- Modèles : fixtures réelles des sources, tests de la copie locale des images (requête et dossier injectés), tests de fusion avec l'aide de test, construction d'onglets à date fixe, tests de l'état de l'URL.
- Les composants d'interface, dont la carte, ne sont pas testés unitairement. Le rendu se vérifie en revue sur la preview Vercel, sur mobile, y compris le refus de géolocalisation.
- Mesures dans les PR : part des événements avec position et avec secteur, par source ; adresses JDS introuvables ; poids du fichier des événements avant et après, brut et compressé ; JavaScript initial de la page avant et après (inchangé à quelques Ko près) ; durée du géocodage avec et sans cache.

## Hors périmètre

- Une carte par séance pour les événements à plusieurs lieux sur plusieurs jours : la carte d'un onglet place l'événement au lieu de sa ligne.
- Le géocodage par nom de lieu (index des points d'intérêt) pour les adresses JDS sans rue.
- L'usage de la position pour rapprocher les doublons à la fusion.
- Un filtre par rayon ("à moins de 2 km") et la distance en temps de trajet.
- Le partage de la position dans l'URL ou sa mémorisation.
- Un lien d'itinéraire depuis la fiche fondé sur la position.
- Un sous-découpage de la métropole (rive droite et rive gauche hors Rouen, pôles).
- L'hébergement de tuiles en propre.

## Décisions du grill

Décisions prises seul, sans réponse de l'auteur, chacune avec sa raison.

1. **Positions OpenAgenda reprises telles quelles.** Tous les lieux OpenAgenda en ont une, saisie par l'organisateur.
2. **Position JDS géocodée, JSON-LD ignoré.** Deux lieux distincts de la fixture partagent un point du centre de Rouen, dont l'un est sur l'autre rive. Une position fausse est pire qu'une absence.
3. **Géoplateforme IGN, pas `api-adresse.data.gouv.fr`.** L'ancienne adresse est dépréciée depuis janvier 2026 et redirige vers la nouvelle. Même base, gratuite, sans clé.
4. **Requêtes unitaires plutôt que le lot CSV.** Une centaine d'adresses, la plupart en cache : le lot ajouterait un envoi multipart sans gain mesurable.
5. **Cache dans `.next/cache`.** Le site n'a pas de stockage, et ce dossier est déjà restauré par Vercel pour les images. Réduit aux adresses du build.
6. **Pas de position pour une réponse `municipality`.** Le centre d'une commune fausserait la carte et le tri par distance, mais la commune suffit au secteur.
7. **Échec du build au-delà de 10 % de pannes du géocodage.** Même règle que les pages détail JDS. Les adresses introuvables, elles, sont tolérées.
8. **Quatre secteurs, dont "Hors métropole".** Environ 17 % des événements sont hors de la métropole : les ranger dans "Métropole" tromperait, les écarter retirerait des sorties publiées aujourd'hui.
9. **Rive par code postal, pas par géométrie de la Seine.** À Rouen, 76000 et 76100 suivent le fleuve. C'est exact, sans polygone, et connu même sans position.
10. **Rive seulement pour Rouen.** Le besoin vise la traversée de la Seine en ville. Découper les 70 autres communes ajouterait des puces pour peu d'événements.
11. **Secteur calculé au build par code INSEE.** Le code commune évite les variantes d'écriture ("Oissel" et "Oissel-sur-Seine"), et le navigateur n'embarque pas la liste.
12. **Une séance dans un autre lieu porte sa position et son secteur.** Sans cela, une série tenue dans plusieurs bibliothèques serait mal filtrée et mal placée.
13. **Puces à choix unique pour le secteur.** Même interaction que les catégories, même forme dans l'URL.
14. **Paramètres `sector` et `view`, pas de paramètre pour "Près de moi".** Un lien ne transmet pas la position de celui qui l'ouvre.
15. **Carte en bascule de vue, pas en sixième onglet.** Les cinq onglets tiennent tout juste à 360 px, et la carte vaut pour chaque période.
16. **MapLibre GL JS et OpenFreeMap.** Licences permissives, sans clé ni compte, style sombre disponible, usage sans limite annoncée. Écartés : les serveurs de tuiles d'OpenStreetMap (leur politique d'usage décourage les applications, tuiles raster claires), Leaflet avec CARTO (plus léger, mais licence des fonds CARTO restreinte), Stadia et MapTiler (compte et clé).
17. **Import dynamique de la carte.** MapLibre pèse 450 Ko compressés : il ne doit peser que sur le visiteur qui ouvre la carte.
18. **Tri par distance dans les sections.** Les sections portent le jour ou la semaine : les mélanger ferait passer un événement lointain de samedi avant un voisin de ce soir.
19. **Distance à vol d'oiseau.** Un calcul local, sans service d'itinéraire ni envoi de la position.
20. **Termes "Lieu" et "Secteur" ajoutés au glossaire.** "Secteur" était flou (quartier, rive, zone) ; "Lieu" porte maintenant une position.
21. **Pas d'ADR.** Projet personnel ; chaque choix se défait sans migration de données.

## Notes

- Question résolue : la part d'adresses JDS sans rue était de 57 % (41 sur 72, 7 décembre 2026). Le ticket #64 géocode ces lieux par leur nom. Le 8 décembre 2026, les événements JDS positionnés passent de 47 à 108 sur 197. Les autres lieux manquent à l'index de l'IGN.
- Question restante : OpenFreeMap n'offre aucune garantie de service. Recommandation : garder ce choix, la liste restant utilisable sans carte ; changer de fournisseur seulement après une panne constatée.
- Question restante : les libellés "Rouen rive droite" et "Rouen rive gauche" allongent la ligne de puces sur mobile. Recommandation : garder les libellés complets, la ligne défilant déjà horizontalement.
