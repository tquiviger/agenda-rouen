import { USER_AGENT } from "./http";
import type { SourceCounts } from "../lib/types";
import type { PublishedHooks } from "./hooks";
import type { BaselineFetcher } from "./types";

const FALLBACK_PRODUCTION_URL = "https://agenda-rouen.vercel.app/events.json";
/** Short and without retries: an unreachable production only skips the guard, it must not slow the build. */
const TIMEOUT_MS = 5_000;

/** `domain` is VERCEL_PROJECT_PRODUCTION_URL (no scheme), set by Vercel on every build, previews included. */
export function productionEventsUrl(domain: string | undefined): string {
  return domain ? `https://${domain}/events.json` : FALLBACK_PRODUCTION_URL;
}

/**
 * Never throws: an unreachable or malformed file (first deploy, outage, format change) returns null,
 * so the build goes on without the guard rather than failing on a problem the sources do not have.
 * Unusable counts only null `sources`: the hooks are still reused.
 */
export function productionBaseline(url: string, fetchImpl: typeof fetch = fetch): BaselineFetcher {
  return async () => {
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { sources, events } = (await res.json()) as { sources?: unknown; events?: unknown };
      return { sources: counts(sources, url), hooks: publishedHooks(events) };
    } catch (err) {
      console.warn(`Production counts unavailable at ${url} (${String(err)}): source volume guard skipped, published hooks not reused`);
      return null;
    }
  };
}

function counts(sources: unknown, url: string): SourceCounts | null {
  const problem = !isCounts(sources) ? "no valid `sources` field" : !Object.keys(sources).length ? "empty `sources` field" : "";
  if (!problem) return sources as SourceCounts;
  console.warn(`Production counts unusable at ${url} (${problem}): source volume guard skipped`);
  return null;
}

/** Lenient: a malformed entry only costs its hook being written again. */
function publishedHooks(events: unknown): PublishedHooks {
  const hooks: PublishedHooks = new Map();
  if (!Array.isArray(events)) return hooks;
  for (const e of events as unknown[]) {
    const { id, hook, hook_key } = (e ?? {}) as { id?: unknown; hook?: unknown; hook_key?: unknown };
    if (typeof id === "string" && typeof hook === "string" && typeof hook_key === "string") {
      hooks.set(id, { hook, key: hook_key });
    }
  }
  return hooks;
}

function isCounts(value: unknown): value is SourceCounts {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)
  );
}

/** ALLOW_SOURCE_DROP: "1" or "true" in any case. A typo warns rather than silently keeping the guard on. */
export function allowSourceDrop(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase() ?? "";
  if (normalized === "1" || normalized === "true") return true;
  if (normalized) console.warn(`ALLOW_SOURCE_DROP=${JSON.stringify(value)} ignored: use 1 or true`);
  return false;
}
