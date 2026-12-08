# Spec #14 : une page par événement, avec données structurées et sitemap

Ticket : #14. Vocabulaire : voir `GLOSSARY.md` (Événement, Séance, Événement continu, Événement à séances, Série, Fiche, Page événement, Page détail, Accroche, Lieu).

## Problème

Un événement n'a pas d'adresse propre sur le site. Le bouton « Partager » de la fiche envoie le lien de la source (OpenAgenda ou JDS) : la personne qui le reçoit quitte le site. Les moteurs de recherche ne voient qu'une page d'accueil, qui change chaque jour. Une recherche « concert X Rouen » ne mène jamais au site.

Faits établis pendant le grill :

- Le build du 7 décembre 2026 publie 377 événements. Leurs identifiants sont uniques et font 16 caractères hexadécimaux. 198 ont des séances (31 au plus, 1 en médiane). Un seul n'a ni lieu ni adresse ; toutes les autres adresses contiennent un code postal.
- Les descriptions font 200 caractères au plus (130 en médiane), les titres 101 au plus (30 en médiane).
- L'identifiant est stable d'un build à l'autre, mais il peut changer (politique des identifiants de `CLAUDE.md`) : série réduite à une date, page détail JDS en échec le jour du build, autre entrée gagnante à la fusion. Le titre peut aussi changer sans que l'identifiant change, quand une autre source fournit le texte.
- La fiche du site existe déjà, dans une fenêtre `<dialog>`. Son bouton « Partager » partage `urls[0]`, le lien de la source, et n'apparaît que si ce lien existe.
- La page d'accueil est prérendue au build, sans heure. `useNow` donne le jour du build pendant l'hydratation, puis l'horloge réelle. Les séances finies du jour ne disparaissent qu'après l'hydratation.
- Next.js : avec `dynamicParams = false`, un paramètre absent de `generateStaticParams` renvoie une 404. Le projet n'active pas `cacheComponents`, donc cette option est disponible. `params` est une promesse. Le fichier `app/not-found` racine sert toutes les adresses inconnues ; le site n'en a pas aujourd'hui (page 404 anglaise par défaut).
- Google, résultats enrichis `Event` : `name`, `startDate` et `location` (un `Place` avec `address` de type `PostalAddress`) sont obligatoires. `description`, `endDate`, `image` (720 px de large au moins), `offers`, `eventStatus`, `organizer`, `performer` sont recommandés. Une date sans heure est acceptée. Un événement sur plusieurs jours a une date de début et une date de fin. Plusieurs représentations à des dates différentes : un `Event` par représentation. Les horaires d'ouverture ne sont pas des événements. Chaque événement doit avoir une page à lui.
- Google n'affiche aujourd'hui l'expérience « événements » que dans quelques pays (Australie, Brésil, Canada, Allemagne, Inde, Amérique latine, Espagne, Royaume-Uni, États-Unis). La France n'y est pas. Le balisage reste valide et la page reste indexée : le gain immédiat vient des pages elles-mêmes, de leur aperçu au partage et de leur titre dans les résultats ordinaires.
- Le service worker met en cache les navigations par chemin (réseau d'abord, cache hors ligne, sinon la page d'accueil). Il ne met pas en cache les réponses en erreur.
- L'adresse de production vient de `VERCEL_PROJECT_PRODUCTION_URL` (sans schéma), avec `agenda-rouen.vercel.app` en repli (`baseline.ts`). Vercel la fournit aussi aux previews. Le site n'a pas encore de `metadataBase`.
- Le JSON des événements pèse 250 Ko. Une page événement ne porte que son événement.

## Solution

Chaque événement publié a sa page événement, générée au build à l'adresse `/evenements/<titre>-<identifiant>`. Elle présente sa fiche dans le design du site, avec un lien vers l'agenda. Elle porte les données structurées schema.org `Event`, un titre et une description pour les moteurs de recherche, et un aperçu Open Graph avec l'image de l'événement.

« Partager », dans la fiche ouverte depuis l'agenda comme sur la page événement, envoie le lien de la page événement.

Un sitemap liste la page d'accueil et toutes les pages événement du build. `robots.txt` le signale.

Le lien d'un événement qui n'est plus publié mène à une page introuvable, en français, avec un statut 404. Elle propose de chercher les mots du titre dans l'agenda.

## User stories

1. En tant que visiteur, je veux partager le lien d'un événement qui ouvre ce même événement sur le site, pour que mon ami voie la date, le lieu et la description sans chercher.
2. En tant que visiteur, je veux que « Partager » utilise le partage natif de mon téléphone, avec le titre de l'événement, comme aujourd'hui.
3. En tant que visiteur sans partage natif, je veux que le lien soit copié et que le bouton le confirme, comme aujourd'hui.
4. En tant que visiteur, je veux pouvoir partager tout événement, même sans lien de source.
5. En tant que destinataire d'un lien, je veux voir l'image, le titre et la date de l'événement dans l'aperçu de ma messagerie.
6. En tant que destinataire d'un lien, je veux une page lisible sur mobile, dans le même style que l'agenda.
7. En tant que destinataire d'un lien, je veux voir les prochaines dates et heures de l'événement, et le lieu de la prochaine séance.
8. En tant que destinataire d'un lien, je veux les mêmes actions que dans la fiche : « Voir sur » la source, itinéraire, Google Agenda, fichier .ics, « Garder ».
9. En tant que destinataire d'un lien, je veux retrouver l'agenda complet depuis la page, par le logo et par un lien explicite.
10. En tant que visiteur qui ouvre une page événement le soir, je veux que les séances déjà finies aujourd'hui n'apparaissent plus comme prochaines dates.
11. En tant que visiteur qui ouvre une page dont l'événement est fini, je veux le savoir clairement, avec un lien vers l'agenda.
12. En tant que visiteur qui ouvre un ancien lien, je veux une page en français qui me dise que l'événement n'est plus à l'agenda, plutôt qu'une page d'erreur anglaise.
13. En tant que visiteur qui ouvre un ancien lien, je veux pouvoir chercher cet événement dans l'agenda en un clic, au cas où il serait publié sous une autre adresse.
14. En tant que visiteur qui garde un événement depuis sa page, je veux le retrouver dans « Mes sorties » de l'agenda.
15. En tant qu'internaute, je veux trouver un événement de Rouen dans un moteur de recherche par son titre.
16. En tant qu'internaute, je veux un titre de résultat qui nomme l'événement, et une description qui donne la date et le lieu.
17. En tant que moteur de recherche, je veux un sitemap qui ne liste que des pages existantes, pour ne pas explorer des liens morts.
18. En tant que moteur de recherche, je veux une adresse canonique par page, la même sur les previews et en production.
19. En tant que moteur de recherche, je veux qu'un événement retiré réponde 404, pour le sortir de l'index.
20. En tant que moteur de recherche, je veux des données `Event` complètes : nom, dates avec fuseau de Paris, lieu avec adresse postale, image, description, gratuité.
21. En tant que moteur de recherche, je veux un `Event` par séance pour un événement à séances, chacune avec son lieu.
22. En tant que mainteneur, je veux que les pages soient statiques et générées par le build quotidien, sans base de données ni rendu à la demande.
23. En tant que mainteneur, je veux une seule fonction qui donne l'adresse d'une page événement, réutilisable par le flux RSS (#18) et la mesure d'audience (#15).
24. En tant que mainteneur, je veux que la page événement et la fenêtre de l'agenda partagent le même composant de fiche, pour ne pas faire diverger les deux.
25. En tant que mainteneur, je veux vérifier les données structurées d'une page de preview avec le test des résultats enrichis de Google.

## Décisions d'implémentation

### Adresse

- Chemin : `/evenements/<slug>-<id>`. Le slug est le titre passé par la fonction `slugify` existante (minuscules, sans accents, tirets, 60 caractères au plus), sans tiret au début ni à la fin. Un titre vide de lettres et de chiffres donne `/evenements/<id>`.
- Une fonction partagée (module `src/lib`) donne le chemin d'un événement, et une autre l'adresse absolue du site : `https://` + `VERCEL_PROJECT_PRODUCTION_URL`, `https://agenda-rouen.vercel.app` en repli. Le flux RSS (#18) et la mesure d'audience (#15) les réutilisent. Le baseline du pipeline peut la reprendre plus tard ; ce n'est pas demandé ici.
- Une fonction inverse lit, dans un chemin `/evenements/…`, les mots du slug, sans l'identifiant, pour la page introuvable.

### Génération

- Route `evenements/[slug]` : `generateStaticParams` renvoie le slug de chaque événement du fichier de données, `dynamicParams = false`, rendu statique forcé. Les données sont lues une fois par build (lecture mise en mémoire), pas une fois par page.
- La page cherche l'événement dont le chemin correspond au slug. Une page n'existe que pour les événements du build : une adresse inconnue répond 404.
- Environ 380 pages par build. Le temps de build et le poids des pages se mesurent dans la PR.

### Page événement

- Même design que l'agenda (fond sombre, typographie, jetons). En-tête : le logo « Rouen/Sorties », lien vers `/`. Sous la fiche, un lien « Tout l'agenda ». Pied de page : sources et date de mise à jour, comme la page d'accueil (composant partagé).
- Le contenu de la fiche est extrait de la fenêtre en un composant partagé, rendu dans la fenêtre et sur la page. Sur la page, pas de bouton « Fermer » ; le titre est le `h1`.
- La page est prérendue au jour du build, sans heure. Elle passe par `useNow(jour du build)`, comme l'agenda : après l'hydratation, elle retire les séances finies du jour (même règle que `eventAt`) et calcule les prochaines dates et le lieu à partir du jour réel.
- Un événement fini à l'horloge du visiteur (dernier jour passé, ou séances et événement du jour finis selon `isOverAt`) affiche en tête « Cet événement est terminé. » avec un lien vers l'agenda. Le reste de la fiche reste affiché. Ce cas n'arrive que le soir même ou quand le build échoue plusieurs jours.
- « Garder » fonctionne sur la page avec le même stockage que l'agenda.

### Partager

- « Partager » envoie l'adresse de la page événement : origine de la page en cours + chemin de l'événement, pour que le bouton marche aussi sur une preview. Partage natif (titre et lien), sinon copie dans le presse-papiers, comme aujourd'hui.
- Le bouton s'affiche pour tous les événements, avec ou sans lien de source.
- Dans l'agenda, la fiche reste une fenêtre et ouvrir une carte ne change pas l'URL.

### Métadonnées

- `metadataBase` du layout : l'adresse du site. Le ticket #16 (image Open Graph du site) touche aussi le layout : la seconde PR à fusionner reprend ce qui existe.
- Titre : `<titre de l'événement> · Rouen/Sorties`.
- Description (balise `description` et Open Graph) : la date et le lieu au jour du build (formats existants de l'agenda, par exemple `formatWhen` et le lieu de `placeOn`), puis le début de la description, coupée à un mot, 160 caractères au total au plus.
- Adresse canonique absolue, sur l'adresse de production, previews comprises.
- Open Graph : type `website`, locale `fr_FR`, image de l'événement en WebP 1200 px quand elle existe. Sans image, l'image du site (#16) s'applique. Carte Twitter `summary_large_image`.

### Données structurées

Un script `application/ld+json`, calculé au build à partir du jour du build, par une fonction pure qui reçoit l'événement, le jour et l'adresse du site.

- Un événement à séances (séances par jour, `continuous === false`) donne un `Event` par séance du jour du build à la fin de la fenêtre, chacun avec le lieu de sa séance. Un autre événement donne un seul `Event`.
- `name` : le titre. `description` : la description. `url` : l'adresse de la page. `image` : l'adresse absolue de l'image WebP 1200 px, absente sans image. `eventAttendanceMode` : en présentiel.
- Dates : avec une heure connue, date et heure locales avec le décalage de Paris du jour (`parisOffset`), `endDate` avec l'heure de fin quand elle est connue (`end_date` d'une séance qui finit après minuit, sinon le lendemain quand la fin précède le début). Sans heure, dates seules. Un événement sur plusieurs jours sans séances par jour, dont les événements continus : `startDate` et `endDate` en dates seules.
- `location` : un `Place` avec le nom du lieu et une `PostalAddress` lue dans l'adresse texte : `postalCode` (5 chiffres, lus comme dans `places.ts`), `addressLocality` (la commune après le code postal), `streetAddress` (le texte avant le code postal), `addressCountry` `FR`. Une adresse sans code postal donne seulement `streetAddress`. Le nom du lieu ne répète pas l'adresse.
- Un événement sans adresse (ni la sienne, ni celle de sa séance) n'a pas de données structurées : Google les exige.
- `offers` seulement pour un événement gratuit (`free === true`) : prix 0, devise EUR, `isAccessibleForFree` vrai. Le prix des autres n'est pas connu.
- Pas d'`eventStatus` : les événements annulés ou reportés sont déjà retirés au build.

### Sitemap et robots

- `sitemap.xml` (route de métadonnées Next) : la page d'accueil, avec la date du build, puis toutes les pages événement, sans date de modification (la date du build changerait chaque jour sans changement réel). Il ne liste que les pages du build : aucun lien mort.
- `robots.txt` : tout autorisé sauf `/api/`, avec l'adresse du sitemap.

### Page introuvable

- Une page introuvable pour tout le site, en français, dans le design du site, avec un lien vers l'agenda. Statut 404.
- Sous `/evenements/`, elle dit que l'événement n'est plus à l'agenda ou a changé d'adresse, et propose « Chercher « <mots du slug> » dans l'agenda » vers `/?q=<mots>`. Les mots sont lus dans l'URL après l'hydratation, la page étant statique.
- Pas de redirection vers l'accueil : Google la traiterait comme une 404 déguisée.

### Service worker

- Inchangé. Une page événement visitée est mise en cache par chemin et s'ouvre hors ligne ; une page jamais visitée renvoie hors ligne à la page d'accueil. Une 404 n'est pas mise en cache.

## Décisions de test

- Un bon test passe par une interface publique et vérifie un résultat visible : un chemin, un objet de données structurées, une description, un événement fini ou non. Il ne vérifie pas un détail interne.
- Points de test, du plus haut au plus bas :
  1. **Page événement** (nouveau module pur, sans React ni accès aux fichiers) : chemin d'un événement (accents, ponctuation, titre long coupé sans tiret final, titre sans lettre) ; mots lus d'un chemin ; description des métadonnées (date, lieu, coupure à un mot, 160 caractères) ; données structurées sur des événements réels du fichier du 7 décembre 2026 réduits avec `rawEvent()` ou écrits à la main : un événement d'un jour avec heure (décalage +01:00 en hiver, +02:00 en été, jour du changement d'heure), sans heure, une séance après minuit, un événement continu, un événement à séances dans deux lieux (un `Event` par séance à partir du jour du build, chacun son lieu), une adresse `76100 Rouen` sans rue, une adresse vide (pas de données), un événement gratuit (offre à 0 EUR), un événement sans image.
  2. **Construction des onglets** (existant, `agenda.ts`) : la règle « événement terminé » au jour et à l'heure donnés, cohérente avec `eventAt` et `isOverAt`.
- Modèles : `ics.test.ts` et `google-calendar.test.ts` (mêmes questions de séances, d'heures et de décalage), `agenda.test.ts` à date fixe.
- Les composants, la route, le sitemap, `robots.txt` et la page introuvable ne sont pas testés unitairement. Ils se vérifient sur la preview Vercel : une page de chaque sorte (un jour, continu, à séances, sans image), le test des résultats enrichis de Google sur deux pages, l'aperçu d'un lien dans une messagerie, une adresse inconnue (statut 404), le sitemap.
- Mesures dans les PR : nombre de pages générées, durée de `next build` avant et après, poids HTML d'une page événement (brut et compressé), JavaScript initial de la page d'accueil (inchangé à quelques Ko près).

## Hors périmètre

- Ouvrir la page événement depuis une carte de l'agenda (lien réel au lieu de la fenêtre) et mettre la fiche ouverte dans l'URL.
- Une redirection d'un ancien lien vers la nouvelle adresse du même événement (identifiant ou titre changé).
- Des pages par catégorie, par lieu ou par jour.
- L'image Open Graph du site (#16), les abonnements .ics par catégorie (#17), le flux RSS (#18), la mesure d'audience (#15).
- `organizer`, `performer`, prix des événements payants : les sources ne les donnent pas de façon fiable.
- La conservation des pages d'événements passés.

## Décisions du grill

Décisions prises seul, sans réponse de l'auteur, chacune avec sa raison.

1. **Adresse `/evenements/<titre>-<id>`.** Lisible au partage et dans les résultats, unique grâce à l'identifiant. Un chemin d'identifiant seul serait plus stable mais muet ; le titre change rarement sans l'identifiant.
2. **Pas de redirection quand l'identifiant ou le titre change.** Elle demanderait de garder les anciens identifiants entre builds, donc un état que le site n'a pas. La recherche proposée par la page introuvable couvre ce cas.
3. **404 pour un événement retiré, pas de page « terminé » ni de redirection vers l'accueil.** Le site est statique et ne garde rien des builds précédents. Une 404 sort la page de l'index ; une redirection vers l'accueil serait une 404 déguisée.
4. **Page introuvable pour tout le site, avec recherche des mots du slug.** Le site affiche aujourd'hui la 404 anglaise de Next. Les mots du titre sont dans l'URL : chercher coûte un lien.
5. **`generateStaticParams` et `dynamicParams = false`.** Tout est connu au build ; aucune page n'est rendue à la demande, rien ne lit les données à l'exécution.
6. **Une page par événement du build, sans plafond.** Environ 380 pages légères, générées en quelques secondes.
7. **Composant de fiche partagé entre la fenêtre et la page.** Une seule fiche à faire évoluer, et une seule à instrumenter pour #15.
8. **La fiche de l'agenda reste une fenêtre, sans changement d'URL.** Le comportement actuel (Retour ferme la fiche, fiche hors de l'URL) reste ; le sitemap suffit aux moteurs.
9. **Dates recalculées après l'hydratation avec `useNow`.** Même règle que l'agenda : le prérendu montre le jour du build, l'horloge réelle retire les séances finies.
10. **Événement fini : bandeau et fiche gardée.** Le visiteur comprend, et garde le lien de la source.
11. **« Partager » envoie la page événement, pour tous les événements.** C'est le besoin du ticket ; le lien de la source reste dans « Voir sur ».
12. **Origine de la page en cours pour le partage, adresse de production pour le canonique.** Le partage marche sur une preview ; les moteurs n'indexent que la production.
13. **Un `Event` par séance pour un événement à séances.** Recommandation de Google pour plusieurs représentations ; chaque séance garde son lieu.
14. **Un seul `Event` daté du début à la fin pour un événement continu.** Ses horaires d'ouverture ne sont pas des événements au sens de Google.
15. **Adresse postale lue dans le texte de l'adresse.** Google exige une `PostalAddress` ; toutes les adresses publiées ont un code postal.
16. **Pas de données structurées sans adresse.** Un balisage incomplet ne sert à rien ; un seul événement est concerné.
17. **Offre seulement pour les événements gratuits.** Le prix des autres n'est pas connu ; inventer un prix tromperait.
18. **Titre `<titre> · Rouen/Sorties`, date et lieu dans la description.** Le titre reste stable ; la description, calculée au build, donne la prochaine date.
19. **Sitemap sans date de modification par événement.** La date du build serait fausse pour les pages inchangées.
20. **Service worker inchangé.** Sa mise en cache par chemin convient déjà aux pages événement.
21. **Fonctions d'adresse partagées dans `src/lib`.** #18 et #15 en ont besoin.
22. **Terme « Page événement » ajouté au glossaire, « Fiche » précisé.** « Page détail » est réservé aux sources ; la fiche s'affiche maintenant aussi sur une page.
23. **Pas d'ADR.** Projet personnel ; chaque choix se défait sans migration de données.

## Notes

- Question restante : Google n'affiche pas encore l'expérience « événements » en France. Recommandation : garder les données structurées, peu coûteuses et valides, et juger le ticket sur l'indexation et le partage.
- Question restante : sans lien depuis les cartes de l'agenda, les pages ne sont découvertes que par le sitemap et les partages. Recommandation : mesurer l'indexation dans la Search Console un mois, puis décider d'un lien réel sur les cartes.
- Limite connue : le jour où une page détail JDS échoue, un événement « Jusqu'au … » garde une date de début provisoire (la veille du jour de liste), reprise dans ses données structurées.
- Limite connue : un événement dont l'identifiant change publie une nouvelle adresse ; l'ancienne répond 404 jusqu'à ce que Google suive le sitemap.
