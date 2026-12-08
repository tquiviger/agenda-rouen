import type { Category, Event, EventsFile, SourceCounts } from "../lib/types";
import { categorize, type Classifier } from "./classify";
import { parisToday } from "../lib/dates";
import { genericImages, MIN_GENERIC_IMAGE_TITLES } from "./generic-images";
import { MAX_FAILED_GEOCODING_PERCENT, placesToGeocode, withGeocodedPlaces, type Geocoder } from "./geocode";
import type { ImageCopier } from "./images";
import { withHooks, type HookWriter } from "./hooks";
import { mergeEvents } from "./merge";
import type { BaselineFetcher, MergedEvent, RawEvent, Source } from "./types";

const WINDOW_DAYS = 30;

/** Below this, something is broken upstream: better to keep yesterday's deployment online. */
export const MIN_EVENTS = 50;

/**
 * Above this share, the cause is systemic (network, sharp) rather than a host blocking us:
 * better to keep yesterday's deployment than publish a site without images.
 */
const MAX_FAILED_IMAGE_RATIO = 0.5;

/** A larger drop of one source since production usually means part of its page or API changed. */
export const MAX_SOURCE_DROP_PERCENT = 50;
/** Under this production count, ordinary day-to-day variation exceeds the percentage limit. */
export const MIN_BASELINE_COUNT = 20;

export class PipelineError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Pipeline failed:\n- ${problems.join("\n- ")}`);
  }
}

export interface PipelineOptions {
  baseline?: BaselineFetcher;
  /** Turns source drops into warnings, for a legitimate drop (ALLOW_SOURCE_DROP). */
  allowSourceDrop?: boolean;
  /** Gives places without position (JDS) one from their address; by default none is geocoded. */
  geocode?: Geocoder;
  /** Writes the hooks of featured events (see withHooks); without it, only production's are reused. */
  hookWriter?: HookWriter | null;
}

export interface PipelineResult {
  file: EventsFile;
  skipped: string[];
}

/**
 * Scrape, classify, merge, geocode, drop generic images, copy images and write hooks. Throws PipelineError if any
 * enabled source fails or yields nothing, drops by more than MAX_SOURCE_DROP_PERCENT since production, if most
 * images cannot be copied, or if the geocoding service fails on more than MAX_FAILED_GEOCODING_PERCENT of the addresses. Hooks never fail it.
 */
export async function runPipeline(
  sources: Source[],
  classifier: Classifier | null,
  copyImages: ImageCopier,
  now: Date = new Date(),
  { baseline = async () => null, allowSourceDrop = false, geocode = noGeocoding, hookWriter = null }: PipelineOptions = {},
): Promise<PipelineResult> {
  if (allowSourceDrop) {
    console.warn("WARNING: ALLOW_SOURCE_DROP is on, source drops will not fail the build. Remove it after this build.");
  }
  const window = { today: parisToday(now), days: WINDOW_DAYS };
  const enabled = sources.filter((s) => s.enabled);
  const skipped = sources.filter((s) => !s.enabled).map((s) => s.name);

  const problems: string[] = [];
  const counts: SourceCounts = {};
  const raw: RawEvent[] = [];

  const [results, previous] = await Promise.all([
    Promise.allSettled(enabled.map((s) => s.scrape(window))),
    baseline().catch((err: unknown) => {
      console.warn(`Production counts unavailable (${String(err)}): source volume guard skipped, published hooks not reused`);
      return null;
    }),
  ]);
  results.forEach((result, i) => {
    const name = enabled[i].name;
    if (result.status === "rejected") {
      problems.push(`${name}: ${String(result.reason)}`);
    } else if (result.value.length === 0) {
      problems.push(`${name}: 0 events (site layout or API changed?)`);
    } else {
      counts[name] = result.value.length;
      raw.push(...result.value);
    }
  });
  const drops = previous?.sources ? sourceDrops(previous.sources, counts) : [];
  if (allowSourceDrop) {
    if (drops.length) console.warn("ALLOW_SOURCE_DROP set, publishing despite:", drops);
  } else {
    problems.push(...drops);
  }
  if (problems.length) throw new PipelineError(problems);

  const categories = await categorize(raw, classifier);
  const merged = withoutGenericImages(raw, categories);
  if (merged.length < MIN_EVENTS) {
    throw new PipelineError([`only ${merged.length} events after merge (minimum ${MIN_EVENTS})`]);
  }
  const located = await withLocalImages(await withPlaces(merged, geocode), copyImages);
  // After images: whether an event can be the hero depends on its image.
  const events = await withHooks(located, hookWriter, previous?.hooks ?? new Map(), window.today);
  const withPosition = events.filter((e) => e.lat !== undefined).length;
  const withoutSector = events.filter((e) => !e.sector).length;
  console.log(`Places: ${withPosition}/${events.length} events with a position, ${withoutSector} without sector`);

  return {
    file: { generated_at: now.toISOString(), sources: counts, events },
    skipped,
  };
}

function sourceDrops(previous: SourceCounts, counts: SourceCounts): string[] {
  const unchecked = Object.keys(counts).filter((name) => previous[name] === undefined);
  if (unchecked.length) console.log(`Volume guard: no production count for ${unchecked.join(", ")}`);
  const small = Object.keys(counts).filter((name) => previous[name] < MIN_BASELINE_COUNT);
  if (small.length) {
    console.log(`Volume guard: under ${MIN_BASELINE_COUNT} events in production, not checked: ${small.join(", ")}`);
  }

  return Object.entries(counts).flatMap(([name, count]) => {
    const before = previous[name];
    // Integer maths throughout: in floats, 1 - 0.4 is not 0.6.
    if (before === undefined || before < MIN_BASELINE_COUNT) return [];
    if ((before - count) * 100 <= before * MAX_SOURCE_DROP_PERCENT) return [];
    // Rounded up so a failing drop never reads as within the limit.
    const drop = Math.ceil(((before - count) * 100) / before);
    return [
      `${name}: ${count} events, down ${drop}% from ${before} in production (limit ${MAX_SOURCE_DROP_PERCENT}%). ` +
        "Set ALLOW_SOURCE_DROP=1 to publish anyway.",
    ];
  });
}

const noGeocoding: Geocoder = async () => ({ places: new Map(), venues: new Map(), notFound: [], failures: [], total: 0 });

/** Places without position are geocoded by address, then venue name; those not found stay without position. */
async function withPlaces(merged: MergedEvent[], geocode: Geocoder): Promise<MergedEvent[]> {
  const toGeocode = placesToGeocode(merged);
  if (!toGeocode.length) return merged;
  const { places, venues, notFound, failures, total } = await geocode(toGeocode);
  if (failures.length * 100 > total * MAX_FAILED_GEOCODING_PERCENT) {
    throw new PipelineError([
      `${failures.length}/${total} addresses could not be geocoded (limit ${MAX_FAILED_GEOCODING_PERCENT}%), first: ${failures[0]}`,
    ]);
  }
  if (failures.length) console.warn(`Geocoding: ${failures.length} failed (left without position):`, failures);
  if (notFound.length) console.warn(`Geocoding: ${notFound.length} addresses not found (left without position):`, notFound);
  return withGeocodedPlaces(merged, places, venues);
}

/** Events whose image could not be copied get "", so the UI shows its placeholder. */
async function withLocalImages(merged: MergedEvent[], copyImages: ImageCopier): Promise<Event[]> {
  const urls = [...new Set(merged.map((e) => e.image_url).filter(Boolean))];
  const { ids, failures } = await copyImages(urls);
  if (failures.length > urls.length * MAX_FAILED_IMAGE_RATIO) {
    throw new PipelineError([`${failures.length}/${urls.length} images could not be copied, first: ${failures[0]}`]);
  }
  if (failures.length) console.warn(`Images: ${failures.length} not copied (placeholder shown):`, failures);
  return merged.map(({ image_url, ...event }) => ({ ...event, image_id: ids.get(image_url) ?? "" }));
}

/**
 * Merges again without the generic images, so an event falls back on another entry's own image (an OpenAgenda copy,
 * another date of its series) or the placeholder. Images take no part in grouping or ids, so nothing else changes.
 * Before the copy, so stock photos are not downloaded, and before hooks, which pick covers among events with an image.
 */
function withoutGenericImages(raw: RawEvent[], categories: Map<RawEvent, Category | null>): MergedEvent[] {
  const merged = mergeEvents(raw, categories);
  const generic = genericImages(merged);
  const hadGeneric = new Set(merged.filter((e) => generic.has(e.image_url)).map((e) => e.id));
  // Mutated in place: `categories` is keyed by these objects.
  for (const e of raw) if (generic.has(e.image_url)) e.image_url = "";
  const remerged = generic.size ? mergeEvents(raw, categories) : merged;
  const placeholders = remerged.filter((e) => hadGeneric.has(e.id) && !e.image_url).length;
  console.log(
    `Generic images: ${generic.size} dropped (shared by ${MIN_GENERIC_IMAGE_TITLES}+ titles), ` +
      `${placeholders} events left with the placeholder`,
  );
  return remerged;
}
