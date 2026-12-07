import { createHash } from "node:crypto";
import type { Category, Event } from "../lib/types";
import { SOURCE_CATEGORY_OVERRIDES } from "./classify";
import type { RawEvent } from "./types";

/**
 * Dedups events across sources by normalized title + start date, merging their URLs and sources.
 * The kept entry is the one from an overridden source if any, else the richest description.
 */
export function mergeEvents(raw: RawEvent[], categories: Map<RawEvent, Category | null>): Event[] {
  const priority = (e: RawEvent) => (e.source in SOURCE_CATEGORY_OVERRIDES ? 0 : 1);
  const sorted = [...raw].sort(
    (a, b) => priority(a) - priority(b) || b.description.length - a.description.length,
  );

  const byKey = new Map<string, Event | null>();
  for (const e of sorted) {
    const key = `${normalize(e.title)}|${e.date_start}`;
    const existing = byKey.get(key);

    if (existing === null) continue; // dropped category, duplicates are dropped too
    if (existing) {
      if (e.url && !existing.urls.includes(e.url)) existing.urls.push(e.url);
      if (!existing.sources.includes(e.source)) existing.sources.push(e.source);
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

function normalize(title: string): string {
  return title.toLowerCase().trim().replace(/\s+/g, " ");
}

function eventId(e: RawEvent): string {
  const raw = `${normalize(e.title)}|${e.date_start}|${e.location.toLowerCase().trim()}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}
