import { normalize } from "./merge";
import type { MergedEvent } from "./types";

/** JDS gives one stock photo per section to events without their own; 3 unrelated titles rule out a shared poster. */
export const MIN_GENERIC_IMAGE_TITLES = 3;

/**
 * Source images shared by events with different titles. Takes merged events, so the dates of one event or series
 * count once, and titles that differ only by accents, case, punctuation or year count once.
 */
export function genericImages(events: MergedEvent[]): Set<string> {
  const titles = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.image_url) continue;
    if (!titles.has(e.image_url)) titles.set(e.image_url, new Set());
    titles.get(e.image_url)?.add(normalize(e.title));
  }
  return new Set([...titles].filter(([, t]) => t.size >= MIN_GENERIC_IMAGE_TITLES).map(([url]) => url));
}
