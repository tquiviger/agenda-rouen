/**
 * The search text is never sent to Vercel Web Analytics; the other filters stay, so tabs and categories show as pages.
 * A URL that cannot be read drops the event (null) rather than risk sending the search.
 */
export function withoutSearchText<T extends { url: string }>(event: T, origin: string | undefined = globalThis.location?.origin): T | null {
  let url: URL;
  try {
    url = new URL(event.url, origin);
  } catch {
    return null;
  }
  // Deleting re-encodes the whole query ("%20" becomes "+"): only rewrite URLs that carry a search.
  if (!url.searchParams.has("q")) return event;
  url.searchParams.delete("q");
  return { ...event, url: url.href };
}
