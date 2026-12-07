import { USER_AGENT } from "./http";
import type { BaselineFetcher } from "./run";

const FALLBACK_PRODUCTION_URL = "https://agenda-rouen.vercel.app/events.json";
/** Short and without retries: an unreachable production only skips the guard, it must not slow the build. */
const TIMEOUT_MS = 5_000;

/** Vercel sets VERCEL_PROJECT_PRODUCTION_URL (a domain, no scheme) on every build, previews included. */
export function productionEventsUrl(env: Record<string, string | undefined> = process.env): string {
  const domain = env.VERCEL_PROJECT_PRODUCTION_URL;
  return domain ? `https://${domain}/events.json` : FALLBACK_PRODUCTION_URL;
}

/**
 * Never throws: an unreachable or malformed file (first deploy, outage, format change) returns null,
 * so the build goes on without the guard rather than failing on a problem the sources do not have.
 */
export function productionBaseline(url: string, fetchImpl: typeof fetch = fetch): BaselineFetcher {
  return async () => {
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { sources } = (await res.json()) as { sources?: unknown };
      if (!isCounts(sources)) throw new Error("no valid `sources` field");
      return sources;
    } catch (err) {
      console.warn(`Production counts unavailable at ${url} (${String(err)}): source volume guard skipped`);
      return null;
    }
  };
}

function isCounts(value: unknown): value is Record<string, number> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)
  );
}
