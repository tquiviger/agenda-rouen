# CLAUDE.md

Personal project. Leopia engineering guidelines do not apply here.

## Commands

```bash
npm install
npm run data        # run the pipeline live, writes data/events.json and public/img (needs network; GEMINI_API_KEY from .env)
npm run dev         # dev server, requires data/events.json and public/img
npm run build       # data + next build (what Vercel runs)
npm test            # Vitest
npm run typecheck
npm run lint
```

## Architecture

Everything runs on Vercel, no database, no storage. Vercel Cron calls `/api/cron/refresh` daily, which POSTs the production Deploy Hook. The build runs `scripts/build-data.ts` (scrape, classify, merge, copy images) and writes `data/events.json` and `public/img/` (both gitignored). The page `src/app/page.tsx` is statically rendered from that file.

Failing the build is the error-handling strategy: `runPipeline` throws `PipelineError` if any enabled source throws or returns 0 events, if Gemini fails, if fewer than `MIN_EVENTS` remain, or if more than half of the images cannot be copied (`MAX_FAILED_IMAGE_RATIO`). Vercel then keeps the previous deployment. Do not swallow source or LLM errors. The only tolerated degradations, all logged as warnings in the build output: up to 3 failed JDS day pages (`MAX_FAILED_DAYS`), items the LLM leaves unclassified (they become "autre"), and images that cannot be copied (the event shows the placeholder).

## Pipeline (`src/pipeline/`)

- `sources/`: each exports a `Source` (`name`, `enabled`, `scrape(window)`). Window is 30 days from today in Europe/Paris.
  - `openagenda.ts`: 3 agendas via the public v2 JSON API, cursor pagination with `after[]`. Image URL is `image.base + image.filename`. Reads every timing inside the window as a session (date, start, end, Paris time; `end_date` only when the end falls on another day), records the window end as `sessions_until`, and sets the `continuous` flag for events listing several timings (rule in `src/lib/continuity.ts`). No timing in the window: no sessions, old date-range behaviour. A single timing: sessions kept, no flag.
  - `jds.ts`: one HTML page per day, parsed with cheerio; up to 3 failed day pages are tolerated. "Jusqu'au X" means already running, so the start is set to the day before the page day (a placeholder). Month names in URLs must be unaccented (`decembre`): accented URLs return an empty page with a 200. Date formats: `Le DD/MM/YYYY`, `DD/MM/YYYY → DD/MM/YYYY`, `Du … au …`, `Jusqu'au DD/MM/YYYY`. A leading "Description :" label is stripped from descriptions.
- `classify.ts`: source overrides, then static raw-category mapping (null drops the event), then the LLM for unknown categories and for events without a category (by title, batches of 100).
- `gemini.ts`: `@google/genai`, items sent and answered by index (`{"0": …}`), retries only on 429/5xx/network, 60 s timeout. Default model `gemini-3.5-flash-lite` (newer flash models were overloaded); `GEMINI_MODEL` overrides it.
- `merge.ts`: dedup by normalized title (accents, punctuation, years ignored), then same single day, a single day that is a session day of a non-continuous entry, or overlapping ranges sharing a start or an end, the last two with compatible locations. A group is dropped only if all its entries have a dropped category. Merges urls/sources/images, keeps the earliest start and the latest end, and takes sessions, `sessions_until` and `continuous` from the entry that has them (OpenAgenda). Entries with sessions start the groups, and a group that has one is joined only by matching it directly (no chaining two productions through a city-only entry). When the kept entry is a single-day card for a session day, the event takes its text only: id, place and time come from the entry with sessions. The id (used as ICS UID) hashes title + end day + location, so it stays stable while JDS placeholder starts move and JDS session cards come and go.
- Series, the second merge step (`groupSeries`): merged events with a description, sharing normalized title and the first 10 normalized words of their description, become one event with sessions (`continuous: false`), wherever each date takes place. Only single-day, non-continuous events and events with sessions join a series; without a description nothing groups (JDS often gives only the city). Sessions are the union (an announcement without sessions gives one session on its day, `start` its time or "", `end` ""; an untimed day is dropped when the same day has a timed session); links, place and time come from the first date, text, category and image from the richest. A session held elsewhere than the event's place carries its own `location` and `address` (kept off the others to spare page weight); two sessions at the same day and time in two places are both kept.
- Id policy (the id is the ICS UID; comment on `seriesId`): it must not change between builds because the window moves, a date joins or leaves, or another source wins the text. Events outside series keep `eventId`. A series takes the id of its event with sessions over several days, else hashes title + start of description (never the place: the first date's place changes as dates leave the window). A series that drops to one date takes that date's own id again (no state between builds). ICS: events with sessions export the next session with UID `id-<day>` (a session without time as its whole day); other events use `id`.
- `images.ts`: downloads each source image (8 in parallel, one attempt, 20 s timeout, unlike sources) and encodes it with sharp as AVIF and WebP, 320 and 1200 px wide, never enlarged (sources top out at 700 px), with the settings the Next.js optimizer used. Files go to `public/img/<id>-<width>.<format>`; the id hashes the source URL with the widths, formats and encoder settings, and the event's `image_id` field holds it. An image replaced at the same source URL is not picked up while that URL stays in use. Encoded images are kept in `.next/cache/event-images/`, which Vercel restores between builds and `next build` leaves in place, so only new images are downloaded; entries no longer used are pruned. Names are built in `src/lib/images.ts`, shared with the UI.

Shared types (`Event`, `EventsFile`, `Category`, `CATEGORIES`) live in `src/lib/types.ts`. Date helpers shared by pipeline and UI live in `src/lib/dates.ts`; all dates are `YYYY-MM-DD` strings, never `Date` objects in local time. The continuity rule (`LONG_RUNNING_DAYS`, 8 session days or 60% coverage) lives in `src/lib/continuity.ts`, used by the pipeline to compute the flag and by the UI as the duration fallback.

## Frontend

- Design: dark "magazine" (`Magazine.tsx`). Tabs Aujourd'hui / Week-end / À venir / En cours, each with a hero, a carousel and list sections; category chips and search apply to every tab.
- `src/lib/agenda.ts`: pure tab-building/filtering/formatting logic, unit-tested. `buildTab()` returns `featured` (hero + carousel) and `sections`. "En cours" lists continuous events (`isContinuous`: the build flag, else the duration rule); those flagged continuous with sessions show today's status instead of "Jusqu'au…" (`formatTodayStatus`: open today with its hours, or closed with the next opening, plus "Derniers jours"); past `sessions_until` (stale build) they fall back to "Jusqu'au…". The hero is picked first among strong cover candidates open today. An event with sessions (`continuous === false`) is listed once per list on its first session day in the list's period, with the session time, "+N dates" and the place of that session (`placeOn`). Search also matches session places. "À venir" starts next Monday and is grouped by week; each week section is its own list (its `from` is that Monday), so an event with sessions repeats in every week where it has one, except the hero's own week. `withHeroFirst()` picks the cover (image, not sold out, not ateliers/autre).
- `useToday(buildDay)`: the page is prerendered at build, so "today" is the build day during hydration and the real Paris day afterwards. Never compute today during render without it (hydration mismatch).
- Styling: Tailwind 4, dark only. Tokens in `globals.css` (`bg-bg`, `bg-surface`, `text-ink`, `text-ink-2/3`, `border-line`, `bg-accent` lime, `text-accent-ink`). Archivo variable font: the `headline` utility is the condensed uppercase display style (width axis), `label-caps` the small uppercase labels.
- Event detail is a native `<dialog>` (`EventModal`). The place shown (header and map link) is that of the next session day (`placeOn`). An event with sessions lists its next 6 session days with their times (`formatNextDates`), each followed by its place when those sessions are in several places, then "et N autres dates", or "et d'autres dates jusqu'au…" when it ends after `sessions_until`. The calendar export (`src/lib/ics.ts`) writes its next session not yet ended, at that session's place, with its real start and end (`end_date`, else next day when the end is before the start, 2 h when no end) and a UID of event id + session day, so each exported session is its own calendar entry. Once all its sessions have ended, it exports the rest of its range from today. Other events keep a 2 h slot (single day with a time) or an all-day range, with the event id as UID.
- No image is loaded from a third-party host and the Next.js optimizer is off (`images.unoptimized`). `EventImage` renders a `<picture>` (AVIF source, WebP `<img>`) from the copied files; each caller passes the `sizes` its box needs. The hero (the LCP) is preloaded from `<head>` with `react-dom`'s `preload`. `/img/*` is served `immutable`, and the service worker leaves it to the HTTP cache.

## Conventions

- Source tests use real HTML/JSON captured from the sites (`sources/__fixtures__/`). When a site changes, capture a new fixture from the live page.
- `src/pipeline/test-helpers.ts` provides `rawEvent()` for tests.
- npm is the package manager (`package-lock.json`).
