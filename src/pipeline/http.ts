const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = 3;
const BACKOFF_BASE_MS = 1500;
const TIMEOUT_MS = 30_000;

export const USER_AGENT = "AgendaRouen/1.0";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A response dropped unread keeps its connection busy until garbage collection: release it before moving on. */
export async function discard(res: Response): Promise<void> {
  await res.body?.cancel().catch(() => {});
}

/** GET with exponential backoff on timeouts, network errors, 429 and 5xx gateway errors. */
export async function fetchWithRetry(
  url: string | URL,
  { retries = MAX_RETRIES, timeoutMs = TIMEOUT_MS }: { retries?: number; timeoutMs?: number } = {},
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const isLast = attempt === retries;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (isLast) throw err;
      await sleep(BACKOFF_BASE_MS * 2 ** attempt);
      continue;
    }

    if (!RETRYABLE_STATUS.has(res.status) || isLast) return res;
    await discard(res);

    const retryAfter = Number(res.headers.get("Retry-After"));
    const wait = Number.isFinite(retryAfter) && retryAfter > 0
      ? Math.min(retryAfter * 1000, 30_000)
      : BACKOFF_BASE_MS * 2 ** attempt;
    await sleep(wait);
  }
}

export async function fetchJson<T>(url: string | URL): Promise<T> {
  const res = await fetchWithRetry(url);
  if (!res.ok) {
    await discard(res);
    throw new Error(`HTTP ${res.status} on ${String(url).slice(0, 120)}`);
  }
  return (await res.json()) as T;
}
