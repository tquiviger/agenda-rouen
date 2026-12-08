# Agenda Rouen

Agrégateur d'événements culturels et sportifs à Rouen et ses environs. Les événements sont scrapés, classés par catégorie (règles statiques, puis Gemini en secours) et dédoublonnés, puis affichés dans une PWA Next.js.

Le site, "Rouen/Sorties", a un design de magazine en mode sombre. Quatre onglets : Aujourd'hui, Week-end, À venir (les semaines suivantes, groupées par semaine) et En cours (expositions et événements de plus d'une semaine). En tête d'À venir, une bande de jours, de demain au dernier jour de la fenêtre, affiche un jour précis comme Aujourd'hui ; son adresse (`?jour=2026-12-20`) se partage. Chaque onglet met un événement en avant, puis propose un carrousel et des listes. Un score d'intérêt calculé sur la page (début en soirée, concert ou spectacle, image, description longue ; ateliers en retrait) choisit l'événement en avant et le carrousel. L'événement en avant a de préférence une image horizontale (dans En cours, après la préférence pour un événement ouvert le jour même). Dans l'événement en avant et dans la fiche, une image que le cadre rognerait de plus de 8 % en largeur ou en hauteur s'affiche en entier, sur un fond flouté tiré d'elle-même. Le carrousel et les listes la recadrent. Les aides individuelles et les permanences restent dans les listes. Les filtres par catégorie, par secteur (Rouen rive droite, Rouen rive gauche, Métropole, Hors métropole) et la recherche (insensible aux accents) s'appliquent à tous les onglets. Dans Aujourd'hui, la puce "Ce soir" ne garde que les séances qui commencent à 18h ou après, sans les événements sans heure ni les événements continus ; son adresse est `?soir=1`. Le bouton "Carte" affiche les événements de l'onglet sur une carte (MapLibre GL JS, fond sombre OpenFreeMap, sans clé), chargée seulement à l'ouverture. Le bouton "Près de moi" demande la position du visiteur au clic, puis trie chaque liste par distance et affiche la distance de chaque événement ; la position reste dans la page, sans être gardée ni envoyée. La fiche d'un événement permet l'ajout au calendrier (.ics), l'itinéraire et le partage.

## Architecture

```
Vercel Cron (04:00 UTC)
  └─> GET /api/cron/refresh ──> Deploy Hook (production)
                                   └─> build Vercel
                                         1. npm run data   scrape + classification -> data/events.json
                                                           copie publique       -> public/events.json
                                                           copie des images     -> public/img
                                         2. next build     page statique avec les données intégrées
```

Tout est sur Vercel. Pas de base de données, pas de stockage, pas d'API dynamique : les données sont publiées en fichier statique.

## Données ouvertes

Les données du dernier build sont publiées à `/events.json`, en accès libre (CORS ouvert). Le fichier est remplacé à chaque build, une fois par jour. Il est mis en cache 5 minutes dans le navigateur.

| Champ | Contenu |
|-------|---------|
| `generated_at` | Date du build (ISO 8601, UTC) |
| `sources` | Nombre d'événements bruts par source, avant dédoublonnage |
| `events` | Événements dédoublonnés et classés (type `Event` de `src/lib/types.ts`) |

Les dates sont au format `YYYY-MM-DD`, les heures en heure de Paris.

L'image d'un événement se trouve à `https://agenda-rouen.vercel.app/img/<image_id>-<largeur>.<format>`, avec une largeur de `320` ou `1200` et un format `avif` ou `webp`. Un `image_id` vide signifie que l'événement n'a pas d'image. `image_ratio` donne le rapport largeur / hauteur de l'image (2 décimales) ; il est absent sans image ou quand il n'a pas pu être lu.

Les images sont téléchargées au build et servies par le site, jamais par les sites sources. Chacune est encodée en AVIF et en WebP, en 320, 640 et 1200 px de large. Les images déjà encodées sont conservées dans `.next/cache`, que Vercel restaure d'un build à l'autre : seules les nouvelles images sont téléchargées. Une image impossible à copier est remplacée par le visuel par défaut.

Les lieux JDS sont géocodés au build par le service de géocodage de la Géoplateforme IGN, à partir de leur adresse. Les réponses retenues sont conservées dans `.next/cache` : seules les nouvelles adresses sont demandées. Une adresse sans rue donne la commune, donc le secteur, sans position. Une adresse introuvable laisse le lieu sans position.

Le build échoue si une source renvoie 0 événement, si une source plante, si une source baisse de plus de 50 % par rapport à la production, si Gemini échoue, si le total passe sous 50 événements, si plus de la moitié des images ne peuvent pas être copiées ou si le service de géocodage échoue sur plus de 10 % des adresses. Dans ce cas, Vercel garde le déploiement précédent en ligne. La baisse se mesure sur le champ `sources` du `/events.json` de production, lu au début de chaque build (preview et local compris). Si ce fichier est injoignable, illisible ou vide, par exemple au premier déploiement, le contrôle est ignoré avec un avertissement. Une source absente de ce fichier, ou sous 20 événements dans ce fichier, n'est pas contrôlée : le journal du build la nomme. Pour une baisse légitime, les builds lancés par le Deploy Hook ne prennent pas de variable propre au build. Il faut donc ajouter `ALLOW_SOURCE_DROP=1` dans les variables d'environnement du projet Vercel (Production), redéployer, puis retirer la variable. Tant qu'elle est présente, chaque build l'indique par un avertissement dans son journal. Vercel envoie un mail en cas d'échec de build. La page affiche la date de dernière mise à jour.

## Calendriers

Chaque catégorie, sauf "autre", a un calendrier auquel s'abonner : `/calendriers/<catégorie>.ics`, sans accent (`musique.ics`, `cinema.ics`). Il contient les événements du build, une entrée par séance pour les événements à séances, et il est remplacé à chaque build. La page `/calendriers`, liée depuis le pied de page, donne pour chacun un lien `webcal://` (Apple Calendrier, Outlook sur ordinateur) et l'adresse `https://` à coller dans Google Agenda ("À partir de l'URL") ou Outlook sur le web ("S'abonner à partir du web").

## Flux RSS

`/rss.xml` liste les événements des 7 jours qui suivent le build, un élément par événement, lié à sa page. Il est remplacé à chaque build et lié depuis le pied de page et l'en-tête HTML de chaque page.

## Sources

| Source | Méthode |
|--------|---------|
| OpenAgenda Métropole (UID 11362982) | API JSON v2, sans clé |
| OpenAgenda Bibliothèques (UID 8049538) | API JSON v2, sans clé |
| jds.fr | HTML, une page par jour sur 30 jours |

L'agenda OpenAgenda Ville de Rouen (UID 11174431) n'est plus scrapé : l'agenda Métropole l'agrège entièrement.

Sources abandonnées : rouenonest.fr (les calendriers Google n'ont plus d'événements à venir depuis l'été 2026), shotgun.live (protection anti-bot).

## Développement

Prérequis : Node 24 à 26.

```bash
npm install
cp .env.example .env    # renseigner GEMINI_API_KEY
npm run data            # scrape les sources, écrit data/events.json, public/events.json et public/img (environ 1 min la première fois)
npm run dev             # http://localhost:3000
```

Sans `GEMINI_API_KEY` en local, les événements sans catégorie connue sont classés "autre", et seules les accroches déjà publiées en production sont reprises. Sur Vercel, la clé est obligatoire.

| Commande | Rôle |
|----------|------|
| `npm run data` | Lance le pipeline, écrit `data/events.json` et sa copie publique `public/events.json`, copie les images dans `public/img` |
| `npm run dev` | Serveur de dev (nécessite `data/events.json`) |
| `npm run build` | `data` puis `next build`, c'est ce que lance Vercel |
| `npm test` | Tests Vitest du pipeline |
| `npm run typecheck` | Vérification TypeScript |
| `npm run lint` | ESLint |

## Variables d'environnement

| Variable | Où | Rôle |
|----------|----|------|
| `GEMINI_API_KEY` | local, Vercel | Classification des événements sans catégorie connue, accroches des événements mis en avant |
| `GEMINI_MODEL` | optionnel | Modèle Gemini (défaut `gemini-3.5-flash-lite`) |
| `CRON_SECRET` | Vercel | Secret envoyé par Vercel Cron, vérifié par `/api/cron/refresh` |
| `DEPLOY_HOOK_URL` | Vercel | Deploy Hook de la branche de production |
| `VERCEL_PROJECT_PRODUCTION_URL` | Vercel (fournie) | Domaine de production, d'où le build lit les compteurs de la veille et qui préfixe l'URL de l'image de partage, les liens d'abonnement aux calendriers et ceux du flux RSS, aussi sur les previews (défaut `agenda-rouen.vercel.app`) |
| `ALLOW_SOURCE_DROP` | optionnel | `1` ou `true` publie malgré une baisse de plus de 50 % d'une source, à retirer après le build |

## Mise en place sur Vercel

1. Importer le repo dans Vercel (framework Next.js, racine du repo).
2. Settings > Git > Deploy Hooks : créer un hook sur `main`, copier l'URL.
3. Settings > Environment Variables (Production) : `GEMINI_API_KEY`, `CRON_SECRET` (chaîne aléatoire, par exemple `openssl rand -hex 32`), `DEPLOY_HOOK_URL`.
4. Onglet Analytics : activer Web Analytics (sans cookie). Sans cela, le script de mesure répond 404 et aucune visite n'est comptée.
5. Déployer. Le cron défini dans `vercel.json` apparaît dans Settings > Cron Jobs, avec un bouton pour le lancer à la main.

Vercel ne déploie que `main` (`git.deploymentEnabled` dans `vercel.json`) : aucune autre branche ne crée de déploiement, donc aucune preview. Chaque build appelle Gemini et compte dans la limite quotidienne de déploiements du plan gratuit.

## Structure

```
scripts/build-data.ts         point d'entrée du pipeline (npm run data)
src/pipeline/
  sources/                    un fichier par source, avec tests et fixtures HTML réelles
  classify.ts                 mapping statique + appel LLM
  gemini.ts                   client Gemini (retries, timeout)
  merge.ts                    dédoublonnage entre sources, fusion des URLs et sources
  places.ts                   secteur d'un lieu (code commune INSEE, code postal)
  geocode.ts                  géocodage des adresses sans position (Géoplateforme IGN), cache entre builds
  images.ts                   copie et encodage des images (sharp), cache entre builds
  run.ts                      orchestration et garde-fous
  baseline.ts                 compteurs par source de la production, pour le garde-fou de volume
src/app/page.tsx              page statique, lit data/events.json au build
src/app/api/cron/refresh/     route appelée par Vercel Cron
src/lib/agenda.ts             onglets, filtres, regroupement par semaine, formats de date (testé)
src/lib/ics.ts                export calendrier (testé)
src/components/               UI (Tailwind 4, Archivo, mode sombre)
```
