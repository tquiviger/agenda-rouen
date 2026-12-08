# CLAUDE.md

Personal project. Leopia engineering guidelines do not apply here.

Keep this file short: only what an agent would get wrong without it. Details belong in the code, its tests and `docs/specs/`.

## Commands

```bash
npm run data        # live pipeline, writes data/events.json, public/events.json, public/img (needs GEMINI_API_KEY)
npm run dev         # needs the output of npm run data
npm run build       # data + next build (what Vercel runs)
npm test && npm run typecheck && npm run lint
```

Worktree setup: `scripts/worktree-setup.sh` (run from a new worktree: links `.env`, copies the generated data, `npm ci`).

`npm run data` and every Vercel build call Gemini (free tier, requests counted per day): run it only when needed.

## Architecture

Static Next.js site on Vercel, no database. A daily cron redeploys; the build runs the pipeline (`src/pipeline/`: scrape, classify, merge, geocode, images, hooks) and prerenders the page from `data/events.json`. The production `/events.json` is the only state between builds (volume baseline, reused hooks).

## Rules

- Failing the build is the error-handling strategy (`PipelineError`): Vercel keeps the previous deployment. Never swallow source or classification errors.
- The event id (ICS UID, page slug, saved events key) must stay stable between builds. Read the comment on `seriesId` before touching ids. Series ids and the merge's kept entry read a source's summary: a source that replaces it with a longer `description` keeps it in `summary`.
- Dates are `YYYY-MM-DD` strings (`src/lib/dates.ts`), never local `Date` objects.
- Never compute today or now during render: use `useNow` (the page is prerendered, hydration mismatch otherwise).
- Canonical, Open Graph and feed URLs use `productionOrigin()`, previews included.
- No image from a third-party host; the service worker (`public/sw.js`) must be checked when adding a route.
- The category placeholder (`src/lib/placeholder.ts`) never counts as an image: cover choice keeps requiring `image_id`.
- Source tests use real captured fixtures (`__fixtures__/`); recapture when a site changes.
