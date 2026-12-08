/** The search text is never sent to Vercel Web Analytics; the other filters stay, so tabs and categories show as pages. */
export function withoutSearchText<T extends { url: string }>(event: T): T {
  const url = new URL(event.url);
  // Deleting re-encodes the whole query ("%20" becomes "+"): only rewrite URLs that carry a search.
  if (!url.searchParams.has("q")) return event;
  url.searchParams.delete("q");
  return { ...event, url: url.href };
}
