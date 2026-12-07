import type { EventsFile } from "../lib/types";
import { categorize, type Classifier } from "./classify";
import { parisToday } from "../lib/dates";
import { mergeEvents } from "./merge";
import type { RawEvent, Source } from "./types";

const WINDOW_DAYS = 30;

/** Below this, something is broken upstream: better to keep yesterday's deployment online. */
export const MIN_EVENTS = 50;

export class PipelineError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Pipeline failed:\n- ${problems.join("\n- ")}`);
  }
}

export interface PipelineResult {
  file: EventsFile;
  skipped: string[];
}

/** Scrape, classify and merge. Throws PipelineError if any enabled source fails or yields nothing. */
export async function runPipeline(
  sources: Source[],
  classifier: Classifier | null,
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
  const events = mergeEvents(raw, categories);
  if (events.length < MIN_EVENTS) {
    throw new PipelineError([`only ${events.length} events after merge (minimum ${MIN_EVENTS})`]);
  }

  return {
    file: { generated_at: now.toISOString(), sources: counts, events },
    skipped,
  };
}
