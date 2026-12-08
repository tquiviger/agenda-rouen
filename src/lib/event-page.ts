import { effectiveDay, formatMoreDates, formatWhen, hasSessionDays, placeOn, timeOn } from "./agenda";
import { slugify } from "./download";
import type { Event } from "./types";

const MAX_DESCRIPTION_LENGTH = 160;

/** Last segment of the event page path: title words then id, so the path stays unique when titles repeat. */
export function eventSlug(e: Event): string {
  return [slugify(e.title), e.id].filter(Boolean).join("-");
}

/** Path of an event page, "/evenements/<title>-<id>": build every link to one here. It changes with the id or the title. */
export const eventPath = (e: Event): string => `/evenements/${eventSlug(e)}`;

/** The event published at `/evenements/<slug>`, null when none (a title or an id that changed). */
export function findEventBySlug(events: Event[], slug: string): Event | null {
  return events.find((e) => eventSlug(e) === slug) ?? null;
}

const EVENT_PAGE_PATH = /^\/evenements\/([^/]+)\/?$/;
// The ids `shortHash` makes in src/pipeline/merge.ts.
const EVENT_ID = /^[0-9a-f]{16}$/;

/**
 * The title words of an event page path, "l aitre saint maclou" for "/evenements/l-aitre-saint-maclou-<id>", to search the
 * agenda for an event whose page is gone. Null outside event pages and when no word is left.
 */
export function pathSearchWords(pathname: string): string | null {
  const slug = EVENT_PAGE_PATH.exec(pathname)?.[1];
  if (!slug) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    return null;
  }
  const words = decoded.split("-").filter(Boolean);
  if (EVENT_ID.test(words.at(-1) ?? "")) words.pop();
  return words.length > 0 ? words.join(" ") : null;
}

/** "Samedi 12 décembre à 20h00 (+2 dates)": the next session for an event with sessions, else `formatWhen`. */
function when(e: Event, day: string): string {
  if (!hasSessionDays(e)) return formatWhen(e, day);
  const next = effectiveDay(e, day);
  const single = formatWhen({ ...e, date_start: next, date_end: null, time: timeOn(e, next) }, day);
  const more = formatMoreDates(e, day, next);
  return more ? `${single} (${more})` : single;
}

/** `text` within `max` characters: whole, or cut at a word and ended by "…"; "" when not even a word fits. */
function cutAtWord(text: string, max: number): string {
  if (max <= 0) return "";
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  const atWord = space > 0 ? cut.slice(0, space).replace(/[\s,;:.–-]+$/, "") : "";
  return atWord ? `${atWord}…` : "";
}

/**
 * Meta and Open Graph description: date and place on `day` (the build day), then the start of the description, cut at
 * a word, 160 characters at most in all.
 */
export function pageDescription(e: Event, day: string): string {
  const { location, address } = placeOn(e, effectiveDay(e, day));
  const dateAndPlace = [when(e, day), location || address].filter(Boolean).join(", ");
  if (dateAndPlace.length + 1 > MAX_DESCRIPTION_LENGTH) return cutAtWord(dateAndPlace, MAX_DESCRIPTION_LENGTH);
  const head = `${dateAndPlace}.`;
  const rest = cutAtWord(e.description.trim(), MAX_DESCRIPTION_LENGTH - head.length - 1);
  return rest ? `${head} ${rest}` : head;
}
