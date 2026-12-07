import type { Event, EventsFile } from "../lib/types";
import { categorize, type Classifier } from "./classify";
import { parisToday } from "../lib/dates";
import type { ImageCopier } from "./images";
import { mergeEvents } from "./merge";
import type { MergedEvent, RawEvent, Source } from "./types";

const WINDOW_DAYS = 30;

/** Below this, something is broken upstream: better to keep yesterday's deployment online. */
export const MIN_EVENTS = 50;

/**
 * Above this share, the cause is systemic (network, sharp) rather than a host blocking us:
 * better to keep yesterday's deployment than publish a site without images.
 */
const MAX_FAILED_IMAGE_RATIO = 0.5;

export class PipelineError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Pipeline failed:\n- ${problems.join("\n- ")}`);
  }
}

export interface PipelineResult {
  file: EventsFile;
  skipped: string[];
}

/**
 * Scrape, classify, merge and copy images. Throws PipelineError if any enabled source fails or yields
 * nothing, or if most images cannot be copied.
 */
export async function runPipeline(
  sources: Source[],
  classifier: Classifier | null,
  copyImages: ImageCopier,
  now: Date = new Date(),
): Promise<PipelineResult> {
  const window = { today: parisToday(now), days: WINDOW_DAYS };
  const enabled = sources.filter((s) => s.enabled);
  const skipped = sources.filter((s) => !s.enabled).map((s) => s.name);

  const problems: string[] = [];
  const counts: Record<string, number> = {};
  const raw: RawEvent[] = [];

  const results = await Promise.allSettled(enabled.map((s) => s.scrape(window)));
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
  if (problems.length) throw new PipelineError(problems);

  const categories = await categorize(raw, classifier);
  const merged = mergeEvents(raw, categories);
  if (merged.length < MIN_EVENTS) {
    throw new PipelineError([`only ${merged.length} events after merge (minimum ${MIN_EVENTS})`]);
  }
  const events = await withLocalImages(merged, copyImages);

  return {
    file: { generated_at: now.toISOString(), sources: counts, events },
    skipped,
  };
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
