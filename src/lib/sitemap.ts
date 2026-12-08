import type { MetadataRoute } from "next";
import { eventPath } from "./event-page";
import type { Event } from "./types";

/**
 * The agenda and the calendars, dated by the build (their lists change every day), then every event page of the build,
 * undated: the build date would be wrong for a page that did not change. `origin` is production, even on previews.
 */
export function sitemapEntries(events: Event[], origin: string, generatedAt: string): MetadataRoute.Sitemap {
  return [
    { url: `${origin}/`, lastModified: generatedAt },
    { url: `${origin}/calendriers`, lastModified: generatedAt },
    ...events.map((e) => ({ url: `${origin}${eventPath(e)}` })),
  ];
}
