# TODO

## Pipeline

- [ ] Ajouter le scraper Shotgun (bloqué par la protection anti-bot Vercel)
- [ ] Trouver une source pour remplacer rouenonest.fr (calendriers Google abandonnés)
- [ ] Dédoublonnage plus tolérant entre sources (titres légèrement différents pour un même événement)

## Frontend

- [ ] Corriger les 2 erreurs ESLint `react-hooks/set-state-in-effect` (ThemeProvider, EventModal)
- [ ] Ajouter `loading.tsx` (skeleton) et `error.tsx` (error boundary Next.js)
- [ ] Contraste dark mode : remonter `--muted` à `#8a8580` en dark pour respecter WCAG AA (4.5:1)
- [ ] Filtre catégorie : navigation clavier (flèches) + `role="radiogroup"`
- [ ] `aria-label` manquants sur EventCard (bouton), EventModal (fermer), SearchBar (effacer)
- [ ] Utiliser `next/image` pour optimisation auto (WebP, srcset, lazy load)
- [ ] Précacher `/icon` et `/apple-icon` dans le service worker

## Infra

- [ ] Ajouter un domaine custom sur Vercel
