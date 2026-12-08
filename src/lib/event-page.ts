import { effectiveDay, formatMoreDates, formatWhen, hasSessionDays, placeOn, timeOn } from "./agenda";
import { slugify } from "./download";
import type { Event } from "./types";

export const EVENT_PAGES_DIR = "evenements";

const MAX_DESCRIPTION_LENGTH = 160;

/** Last segment of the event page path: title words then id, so the path stays unique when titles repeat. */
export function eventSlug(e: Event): string {
  return [slugify(e.title), e.id].filter(Boolean).join("-");
}

/**
 * Path of an event page, "/evenements/<title>-<id>". The one place that builds it: share, sitemap, RSS and audience
 * measurement go through it. It changes when the id or the title does (see the id policy in CLAUDE.md).
 */
export const eventPath = (e: Event): string => `/${EVENT_PAGES_DIR}/${eventSlug(e)}`;

/** The event published at `/evenements/<slug>`, null when none (a title or an id that changed). */
export function findEventBySlug(events: Event[], slug: string): Event | null {
  return events.find((e) => eventSlug(e) === slug) ?? null;
}

/** "Samedi 12 décembre à 20h00 (+2 dates)": the next session for an event with sessions, else `formatWhen`. */
function when(e: Event, day: string): string {
  if (!hasSessionDays(e)) return formatWhen(e, day);
  const next = effectiveDay(e, day);
  const single = formatWhen({ ...e, date_start: next, date_end: null, time: timeOn(e, next) }, day);
  const more = formatMoreDates(e, day, next);
  return more ? `${single} (${more})` : single;
}

/**
 * Meta and Open Graph description: date and place on `day` (the build day), then the start of the description, cut at
 * a word, 160 characters at most in all.
 */
export function pageDescription(e: Event, day: string): string {
  const { location, address } = placeOn(e, effectiveDay(e, day));
  const head = `${[when(e, day), location || address].filter(Boolean).join(", ")}.`;
  const text = e.description.trim();
  if (!text) return head;
  const room = MAX_DESCRIPTION_LENGTH - head.length - 1;
  if (text.length <= room) return `${head} ${text}`;
  const cut = text.slice(0, room);
  const atWord = cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:.–-]+$/, "");
  return atWord ? `${head} ${atWord}…` : head;
}
