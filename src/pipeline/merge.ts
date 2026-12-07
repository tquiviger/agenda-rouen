import { createHash } from "node:crypto";
import type { Category } from "../lib/types";
import { SOURCE_CATEGORY_OVERRIDES } from "./classify";
import type { MergedEvent, RawEvent } from "./types";

/**
 * Dedups events across sources, merging their URLs and sources. Two entries are the same event when
 * their normalized titles are equal and either both are on the same single day, or their date ranges
 * overlap, share a start or an end, and their locations do not contradict each other (two
 * "Marché de Noël" ending the same day in Rouen and Elbeuf stay apart). A single-day entry also
 * matches a non-continuous entry whose sessions include that day, when locations are compatible.
 *
 * A group is dropped only if every entry in it has a dropped category. The kept entry is the first
 * non-dropped one from an overridden source, else the one with the richest description.
 */
export function mergeEvents(raw: RawEvent[], categories: Map<RawEvent, Category | null>): MergedEvent[] {
  const priority = (e: RawEvent) => (e.source in SOURCE_CATEGORY_OVERRIDES ? 0 : 1);
  const sorted = [...raw].sort(
    (a, b) => priority(a) - priority(b) || b.description.length - a.description.length,
  );

  const groupsByTitle = new Map<string, RawEvent[][]>();
  for (const e of sorted) {
    const title = normalize(e.title);
    const groups = groupsByTitle.get(title) ?? [];
    const group = groups.find((g) => g.some((other) => sameEvent(e, other)));
    if (group) group.push(e);
    else groups.push([e]);
    groupsByTitle.set(title, groups);
  }

  const events: MergedEvent[] = [];
  for (const group of [...groupsByTitle.values()].flat()) {
    const kept = group.find((e) => categories.get(e) !== null);
    if (!kept) continue;
    events.push(toEvent(kept, group, categories.get(kept) ?? "autre"));
  }
  return events.sort((a, b) => a.date_start.localeCompare(b.date_start) || a.title.localeCompare(b.title, "fr"));
}

function toEvent(kept: RawEvent, group: RawEvent[], category: Category): MergedEvent {
  const withImage = [kept, ...group].find((e) => e.image_url);
  // Only OpenAgenda lists sessions: its entry gives them, whichever entry is kept for the text.
  const withSessions = [kept, ...group].find((e) => e.sessions);
  const dateStart = group.reduce((min, e) => (e.date_start < min ? e.date_start : min), kept.date_start);
  // The entry kept for its text may cover fewer days than another source (e.g. remaining sessions).
  const lastEnd = group.reduce((max, e) => (endOf(e) > max ? endOf(e) : max), endOf(kept));
  return {
    // A JDS card for one session day must not change the id (ICS UID) of the event with sessions.
    id: eventId(withSessions ?? kept),
    title: kept.title,
    description: kept.description,
    date_start: dateStart,
    date_end: lastEnd === dateStart ? kept.date_end : lastEnd,
    time: kept.time,
    location: kept.location,
    address: kept.address,
    category,
    urls: unique([kept, ...group].map((e) => e.url).filter(Boolean)),
    image_url: withImage?.image_url ?? "",
    sources: unique([kept, ...group].map((e) => e.source)),
    ...(withSessions ? { sessions: withSessions.sessions, continuous: withSessions.continuous } : {}),
  };
}

const unique = <T,>(values: T[]) => [...new Set(values)];
const endOf = (e: RawEvent) => e.date_end ?? e.date_start;
const isSingleDay = (e: RawEvent) => endOf(e) === e.date_start;

function sameEvent(a: RawEvent, b: RawEvent): boolean {
  if (isSingleDay(a) && isSingleDay(b)) return a.date_start === b.date_start;
  if (isSessionDayOf(a, b) || isSessionDayOf(b, a)) return locationsCompatible(a, b);
  const overlap = a.date_start <= endOf(b) && b.date_start <= endOf(a);
  const sharedBound = a.date_start === b.date_start || endOf(a) === endOf(b);
  return overlap && sharedBound && locationsCompatible(a, b);
}

/** Only events with sessions in the glossary sense: a continuous event's sessions are opening days. */
const isSessionDayOf = (single: RawEvent, other: RawEvent) =>
  isSingleDay(single) && other.continuous === false && !!other.sessions?.some((s) => s.date === single.date_start);

/**
 * Words of 4+ characters from the venue and address, so a JDS card that only says "Rouen" matches an
 * OpenAgenda venue whose address is in Rouen, while Rouen and Elbeuf stay apart.
 */
function placeWords(e: RawEvent): Set<string> {
  return new Set(normalize(`${e.location} ${e.address}`).split(" ").filter((w) => w.length >= 4));
}

function locationsCompatible(a: RawEvent, b: RawEvent): boolean {
  const wordsA = placeWords(a);
  const wordsB = placeWords(b);
  if (wordsA.size === 0 || wordsB.size === 0) return true;
  return [...wordsA].some((w) => wordsB.has(w));
}

/** "Marché de Noël de Rouen 2026" and "Marche de noel de Rouen" match: accents, punctuation and years are ignored. */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\b20\d{2}\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Stable across daily builds (calendar exports use it as ICS UID). Built from the end day, which every
 * source agrees on, not the start, which is a placeholder for JDS "Jusqu'au" events.
 */
function eventId(e: RawEvent): string {
  const raw = `${normalize(e.title)}|${endOf(e)}|${normalize(e.location)}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}
