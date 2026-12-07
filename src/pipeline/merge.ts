import { createHash } from "node:crypto";
import type { Category, Event } from "../lib/types";
import { SOURCE_CATEGORY_OVERRIDES } from "./classify";
import type { RawEvent } from "./types";

/**
 * Dedups events across sources, merging their URLs and sources. Single-day events match on
 * normalized title + day; multi-day ones on title + end date, because some sources only give an end
 * (JDS "Jusqu'au …") and their start is then a placeholder. The earliest known start is kept.
 * The kept entry is the one from an overridden source if any, else the richest description.
 */
export function mergeEvents(raw: RawEvent[], categories: Map<RawEvent, Category | null>): Event[] {
  const priority = (e: RawEvent) => (e.source in SOURCE_CATEGORY_OVERRIDES ? 0 : 1);
  const sorted = [...raw].sort(
    (a, b) => priority(a) - priority(b) || b.description.length - a.description.length,
  );

  const byKey = new Map<string, Event | null>();
  for (const e of sorted) {
    const key = dedupKey(e);
    const existing = byKey.get(key);

    if (existing === null) continue; // dropped category, duplicates are dropped too
    if (existing) {
      if (e.url && !existing.urls.includes(e.url)) existing.urls.push(e.url);
      if (!existing.sources.includes(e.source)) existing.sources.push(e.source);
      if (e.date_start < existing.date_start) existing.date_start = e.date_start;
      if (!existing.image_url && e.image_url) {
        existing.image_url = e.image_url;
        existing.thumb_url = e.thumb_url;
      }
      continue;
    }

    const category = categories.get(e);
    if (category === null) {
      byKey.set(key, null);
      continue;
    }

    byKey.set(key, {
      id: eventId(e),
      title: e.title,
      description: e.description,
      date_start: e.date_start,
      date_end: e.date_end,
      time: e.time,
      location: e.location,
      address: e.address,
      category: category ?? "autre",
      urls: e.url ? [e.url] : [],
      image_url: e.image_url,
      thumb_url: e.thumb_url,
      sources: [e.source],
    });
  }

  return [...byKey.values()]
    .filter((e): e is Event => e !== null)
    .sort((a, b) => a.date_start.localeCompare(b.date_start) || a.title.localeCompare(b.title, "fr"));
}

/** "Marché de Noël de Rouen 2026" and "Marche de noel de Rouen" match: accents, punctuation and years are ignored. */
function normalize(title: string): string {
  return title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\b20\d{2}\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const isMultiDay = (e: RawEvent) => !!e.date_end && e.date_end !== e.date_start;

function dedupKey(e: RawEvent): string {
  return isMultiDay(e) ? `${normalize(e.title)}|until ${e.date_end}` : `${normalize(e.title)}|${e.date_start}`;
}

/** Stable across daily builds, which is what calendar exports rely on (ICS UID). */
function eventId(e: RawEvent): string {
  const raw = `${dedupKey(e)}|${e.location.toLowerCase().trim()}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}
