# CLAUDE.md

Personal project. Leopia engineering guidelines do not apply here.

## Commands

```bash
npm install
npm run data        # run the pipeline live, writes data/events.json (needs network; GEMINI_API_KEY from .env)
npm run dev         # dev server, requires data/events.json
npm run build       # data + next build (what Vercel runs)
npm test            # Vitest
npm run typecheck
npm run lint
```

## Architecture

Everything runs on Vercel, no database, no storage. Vercel Cron calls `/api/cron/refresh` daily, which POSTs the production Deploy Hook. The build runs `scripts/build-data.ts` (scrape, classify, merge) and writes `data/events.json` (gitignored). The page `src/app/page.tsx` is statically rendered from that file.

Failing the build is the error-handling strategy: `runPipeline` throws `PipelineError` if any enabled source throws or returns 0 events, if Gemini fails, or if fewer than `MIN_EVENTS` remain. Vercel then keeps the previous deployment. Do not swallow source or LLM errors. The only tolerated degradations, all logged as warnings in the build output: up to 3 failed JDS day pages (`MAX_FAILED_DAYS`), and items the LLM leaves unclassified (they become "autre").

## Pipeline (`src/pipeline/`)

- `sources/`: each exports a `Source` (`name`, `enabled`, `scrape(window)`). Window is 30 days from today in Europe/Paris.
  - `openagenda.ts`: 3 agendas via the public v2 JSON API, cursor pagination with `after[]`. Image URL is `image.base + image.filename`. Reads every timing inside the window as a session (date, start, end, Paris time) and sets the `continuous` flag for events listing several timings (rule in `src/lib/continuity.ts`). No timing in the window: no sessions, old date-range behaviour. A single timing: sessions kept, no flag.
  - `jds.ts`: one HTML page per day, parsed with cheerio; up to 3 failed day pages are tolerated. "Jusqu'au X" means already running, so the start is set to the day before the page day (a placeholder). Month names in URLs must be unaccented (`decembre`): accented URLs return an empty page with a 200. Date formats: `Le DD/MM/YYYY`, `DD/MM/YYYY → DD/MM/YYYY`, `Du … au …`, `Jusqu'au DD/MM/YYYY`.
- `classify.ts`: source overrides, then static raw-category mapping (null drops the event), then the LLM for unknown categories and for events without a category (by title, batches of 100).
- `gemini.ts`: `@google/genai`, items sent and answered by index (`{"0": …}`), retries only on 429/5xx/network, 60 s timeout. Default model `gemini-3.5-flash-lite` (newer flash models were overloaded); `GEMINI_MODEL` overrides it.
- `merge.ts`: dedup by normalized title (accents, punctuation, years ignored), then same single day, or overlapping ranges sharing a start or an end with compatible locations. A group is dropped only if all its entries have a dropped category. Merges urls/sources/images, keeps the earliest start and the latest end, and takes sessions and `continuous` from the entry that has them (OpenAgenda). The id (used as ICS UID) hashes title + end day + location, so it stays stable while JDS placeholder starts move.

Shared types (`Event`, `EventsFile`, `Category`, `CATEGORIES`) live in `src/lib/types.ts`. Date helpers shared by pipeline and UI live in `src/lib/dates.ts`; all dates are `YYYY-MM-DD` strings, never `Date` objects in local time. The continuity rule (`LONG_RUNNING_DAYS`, 8 session days or 60% coverage) lives in `src/lib/continuity.ts`, used by the pipeline to compute the flag and by the UI as the duration fallback.

## Frontend

- Design: dark "magazine" (`Magazine.tsx`). Tabs Aujourd'hui / Week-end / À venir / En cours, each with a hero, a carousel and list sections; category chips and search apply to every tab.
- `src/lib/agenda.ts`: pure tab-building/filtering/formatting logic, unit-tested. `buildTab()` returns `featured` (hero + carousel) and `sections`. "En cours" lists continuous events (`isContinuous`: the build flag, else the duration rule). An event with sessions (`continuous === false`) is listed once per list on its first session day in the list's period, with the session time and "+N dates". "À venir" starts next Monday and is grouped by week. `withHeroFirst()` picks the cover (image, not sold out, not ateliers/autre).
- `useToday(buildDay)`: the page is prerendered at build, so "today" is the build day during hydration and the real Paris day afterwards. Never compute today during render without it (hydration mismatch).
- Styling: Tailwind 4, dark only. Tokens in `globals.css` (`bg-bg`, `bg-surface`, `text-ink`, `text-ink-2/3`, `border-line`, `bg-accent` lime, `text-accent-ink`). Archivo variable font: the `headline` utility is the condensed uppercase display style (width axis), `label-caps` the small uppercase labels.
- Event detail is a native `<dialog>` (`EventModal`).
- Remote images use plain `<img>` to spare the Vercel optimizer quota, except the hero (the LCP), which goes through next/image when its host is in `src/lib/image-hosts.ts` (also feeds `images.remotePatterns`). List rows use `thumb_url`.

## Conventions

- Source tests use real HTML/JSON captured from the sites (`sources/__fixtures__/`). When a site changes, capture a new fixture from the live page.
- `src/pipeline/test-helpers.ts` provides `rawEvent()` for tests.
- npm is the package manager (`package-lock.json`).
