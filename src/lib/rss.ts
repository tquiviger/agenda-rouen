import { effectiveDay, hasSessionDays, overlaps, timeOn } from "./agenda";
import { addDays, parisToday } from "./dates";
import { eventPath, pageDescription } from "./event-page";
import { CATEGORY_LABELS, type Event, type EventsFile } from "./types";

/** Days listed from the build day: the week to come. */
export const RSS_DAYS = 7;

export const RSS_PATH = "/rss.xml";

export const RSS_TITLE = "Rouen/Sorties · Cette semaine";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

/** Escaped text, without the control characters XML 1.0 forbids (scraped text may hold some). */
const escapeXml = (text: string): string =>
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** An event with sessions needs one in the span (not just its range overlapping it); any other, a day of its range. */
function inSpan(e: Event, from: string, to: string): boolean {
  if (hasSessionDays(e)) return e.sessions.some((s) => s.date >= from && s.date <= to);
  return overlaps(e, from, to);
}

function item(e: Event, today: string, origin: string): string {
  return [
    "<item>",
    `<title>${escapeXml(e.title)}</title>`,
    `<link>${escapeXml(origin + eventPath(e))}</link>`,
    `<description>${escapeXml(pageDescription(e, today))}</description>`,
    `<category>${escapeXml(CATEGORY_LABELS[e.category])}</category>`,
    // The id is the ICS UID, kept across builds: a reader shows an item as new only once.
    `<guid isPermaLink="false">${escapeXml(e.id)}</guid>`,
    "</item>",
  ].join("\n");
}

/**
 * RSS 2.0 feed of the events with a day in the RSS_DAYS days from the build day (`generated_at`, Paris), by next day
 * then time. Items have no pubDate: the build keeps no state, so it cannot know when an event first appeared, and a
 * reader dates an item from when it first sees its guid.
 */
export function buildRss(file: EventsFile, origin: string): string {
  const from = parisToday(new Date(file.generated_at));
  const to = addDays(from, RSS_DAYS - 1);
  const listed = file.events
    .filter((e) => inSpan(e, from, to))
    .map((e) => {
      const day = effectiveDay(e, from);
      return { e, key: `${day} ${timeOn(e, day)}` };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "<channel>",
    `<title>${escapeXml(RSS_TITLE)}</title>`,
    `<link>${escapeXml(origin)}/</link>`,
    `<description>Les sorties à Rouen et dans la métropole pour les ${RSS_DAYS} prochains jours, mises à jour chaque jour.</description>`,
    "<language>fr</language>",
    `<lastBuildDate>${new Date(file.generated_at).toUTCString()}</lastBuildDate>`,
    `<atom:link href="${escapeXml(origin + RSS_PATH)}" rel="self" type="application/rss+xml"/>`,
    ...listed.map(({ e }) => item(e, from, origin)),
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
}
