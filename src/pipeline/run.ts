import type { Event, EventsFile, SourceCounts } from "../lib/types";
import { categorize, type Classifier } from "./classify";
import { parisToday, WINDOW_DAYS } from "../lib/dates";
import { MIN_GENERIC_IMAGE_TITLES, withoutGenericImages } from "./generic-images";
import { MAX_FAILED_GEOCODING_PERCENT, placesToGeocode, withGeocodedPlaces, type Geocoder } from "./geocode";
import type { CopiedImage, ImageCopier } from "./images";
import { withHooks, type HookWriter } from "./hooks";
import { mergeEvents } from "./merge";
import type { BaselineFetcher, MergedEvent, RawEvent, Source } from "./types";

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
 * Scrape, drop generic images, classify, merge, geocode, copy images and write hooks. Throws PipelineError if any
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

  // Before merge, so the event takes another entry's image; before hooks, which pick covers among events with an image.
  const generic = withoutGenericImages(raw);
  console.log(
    `Generic images: ${generic.images} JDS image${generic.images === 1 ? "" : "s"} dropped ` +
      `(shared by ${MIN_GENERIC_IMAGE_TITLES}+ titles), from ${generic.cards} cards`,
  );
  const categories = await categorize(generic.raw, classifier);
  const merged = mergeEvents(generic.raw, categories);
  if (merged.length < MIN_EVENTS) {
    throw new PipelineError([`only ${merged.length} events after merge (minimum ${MIN_EVENTS})`]);
  }
  // Independent network steps: geocoding leaves image_url alone.
  const [geocoded, images] = await Promise.all([withPlaces(merged, geocode), localImages(merged, copyImages)]);
  const located = geocoded.map(({ image_url, image_credit, ...event }): Event => {
    const { id: image_id = "", ratio: image_ratio } = images.get(image_url) ?? {};
    // Without a copy the fiche shows the category placeholder, which credits no one.
    return {
      ...event,
      image_id,
      ...(image_ratio && { image_ratio }),
      ...(image_id && image_credit ? { image_credit } : {}),
    };
  });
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

/** Source URL → local copy; an event whose image could not be copied gets image_id "", so the UI shows its placeholder. */
async function localImages(merged: MergedEvent[], copyImages: ImageCopier): Promise<Map<string, CopiedImage>> {
  const urls = [...new Set(merged.map((e) => e.image_url).filter(Boolean))];
  const { images, failures } = await copyImages(urls);
  if (failures.length > urls.length * MAX_FAILED_IMAGE_RATIO) {
    throw new PipelineError([`${failures.length}/${urls.length} images could not be copied, first: ${failures[0]}`]);
  }
  if (failures.length) console.warn(`Images: ${failures.length} not copied (placeholder shown):`, failures);
  return images;
}
