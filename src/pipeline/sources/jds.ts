import * as cheerio from "cheerio";
import { addDays, parseFrDate } from "../../lib/dates";
import { fetchWithRetry } from "../http";
import type { DateWindow, RawEvent, Source } from "../types";

const BASE_DAY_URL = "https://www.jds.fr/rouen/agenda/agenda-du-jour";
const CONCURRENCY = 5;
const MAX_FAILED_DAYS = 3;
/** Above this share of failed detail pages, the site has changed rather than hiccuped. */
const MAX_FAILED_DETAIL_RATIO = 0.1;

type FetchPage = (url: string) => Promise<Response>;

const FR_WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
// Unaccented on purpose: "décembre" URLs return an empty agenda with a 200.
const FR_MONTHS = [
  "janvier", "fevrier", "mars", "avril", "mai", "juin",
  "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
];

export function createJdsSource(fetchPage: FetchPage): Source {
  return { name: "jds", enabled: true, scrape: (window) => scrapeJds(window, fetchPage) };
}

export const jdsSource: Source = createJdsSource(fetchWithRetry);

/** 2026-03-21 -> .../samedi-21-mars-2026-21-3-2026_JPJ */
export function dayUrl(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDate();
  const month = d.getUTCMonth();
  const year = d.getUTCFullYear();
  const weekday = FR_WEEKDAYS[d.getUTCDay()];
  return `${BASE_DAY_URL}/${weekday}-${day}-${FR_MONTHS[month]}-${year}-${day}-${month + 1}-${year}_JPJ`;
}

async function scrapeJds(window: DateWindow, fetchPage: FetchPage): Promise<RawEvent[]> {
  const days = Array.from({ length: window.days }, (_, i) => addDays(window.today, i));
  const failures: string[] = [];
  const perDay = await mapWithConcurrency(days, CONCURRENCY, (day) =>
    fetchDay(day, fetchPage).catch((err: unknown) => {
      failures.push(`${day}: ${String(err)}`);
      return [];
    }),
  );
  // A few broken day pages should not cost the whole source; many mean the site is down or changed.
  if (failures.length > MAX_FAILED_DAYS) {
    throw new Error(`${failures.length} day pages failed, e.g. ${failures[0]}`);
  }
  if (failures.length) console.warn(`JDS: skipped ${failures.length} day page(s):`, failures);

  // Multi-day events appear on every day page; the first (earliest) occurrence wins.
  const seen = new Set<string>();
  const events: RawEvent[] = [];
  for (const event of perDay.flat()) {
    if (seen.has(event.url)) continue;
    seen.add(event.url);
    events.push(event);
  }
  return completeWithDetailPages(events, fetchPage);
}

async function completeWithDetailPages(events: RawEvent[], fetchPage: FetchPage): Promise<RawEvent[]> {
  const failures: string[] = [];
  const completed = await mapWithConcurrency(events, CONCURRENCY, async (event) => {
    try {
      return applyDetail(event, await fetchDetail(event.url, fetchPage));
    } catch (err) {
      failures.push(`${event.url}: ${String(err)}`);
      return event;
    }
  });
  if (failures.length > events.length * MAX_FAILED_DETAIL_RATIO) {
    throw new Error(`${failures.length}/${events.length} detail pages failed, e.g. ${failures[0]}`);
  }
  if (failures.length) console.warn(`JDS: kept the day-list data of ${failures.length} detail page(s):`, failures);
  return completed;
}

async function fetchDetail(url: string, fetchPage: FetchPage): Promise<JdsDetail> {
  const res = await fetchPage(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const detail = parseDetailPage(await res.text());
  if (!detail) throw new Error("no Event JSON-LD");
  return detail;
}

function applyDetail(listed: RawEvent, detail: JdsDetail): RawEvent {
  const event: RawEvent = {
    ...listed,
    ...detail,
    id_basis: { location: listed.location, end: listed.date_end ?? listed.date_start },
  };
  // The first day's time says nothing of the other days.
  if (event.date_end && event.date_end !== event.date_start) event.time = listed.time;
  return event;
}

async function fetchDay(day: string, fetchPage: FetchPage): Promise<RawEvent[]> {
  const res = await fetchPage(dayUrl(day));
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`JDS ${day}: HTTP ${res.status}`);
  return parseDayPage(await res.text(), day);
}

export function parseDayPage(html: string, pageDay: string): RawEvent[] {
  const $ = cheerio.load(html);
  const events: RawEvent[] = [];

  $("ul.list-articles-v2 > li[data-view-id]").each((_, li) => {
    const card = $(li);
    const titleLink = card.find('.pave > a[href$="_A"]').first();
    const title = titleLink.text().trim();
    const url = titleLink.attr("href") ?? "";
    if (!title || !url) return;

    const dateText = card.find("i.bi-calendar").parent().text().trim();
    const dates = parseDateText(dateText, pageDay);
    if (!dates) return;

    // JDS list images are already 260x260.
    const imageUrl = card.find(".pave-image img").first().attr("src") ?? "";

    events.push({
      title,
      // Some cards open with a "Description :" label (non-breaking space before the colon).
      description: card.find(".description").first().text().trim().replace(/^Description\s*:\s*/i, ""),
      date_start: dates.start,
      date_end: dates.end,
      time: "",
      location: card.find(".lieu").first().text().trim(),
      address: "",
      url,
      image_url: imageUrl,
      source: "jds",
      raw_category: card.find(".rubriques a").first().text().trim(),
    });
  });

  return events;
}

/** Fields a detail page gives; an absent one keeps the day-list value. */
export type JdsDetail = Partial<Pick<RawEvent, "date_start" | "date_end" | "time" | "location" | "address" | "image_url">>;

interface LdEvent {
  "@type"?: string | string[];
  startDate?: string;
  endDate?: string;
  location?: { name?: string; address?: { postalCode?: string; addressLocality?: string } };
  image?: string | { url?: string };
}

/**
 * Reads the schema.org `Event` of a detail page (its JSON-LD, the only part read). Null when the page
 * has no readable `Event` block.
 */
export function parseDetailPage(html: string): JdsDetail | null {
  const $ = cheerio.load(html);
  const ld = $('script[type="application/ld+json"]')
    .toArray()
    .flatMap((script) => {
      try {
        const data: unknown = JSON.parse($(script).text());
        return Array.isArray(data) ? data : [data];
      } catch {
        return [];
      }
    })
    .find(isLdEvent);
  if (!ld) return null;

  const detail: JdsDetail = {};
  const start = parseLdDate(ld.startDate);
  if (start) {
    detail.date_start = start.date;
    if (start.time) detail.time = start.time;
  }
  const end = parseLdDate(ld.endDate);
  // Day lists write a one-day event without an end.
  if (end) detail.date_end = end.date === start?.date ? null : end.date;

  const place = ld.location;
  if (place?.name) {
    // The name holds the venue, then its street after a line break, else after a comma before the number.
    const separator = /\r?\n/.test(place.name) ? /\r?\n/ : /\s*,\s*(?=\d)/;
    const cut = place.name.match(separator);
    const venue = (cut ? place.name.slice(0, cut.index) : place.name).trim();
    const street = cut ? place.name.slice((cut.index ?? 0) + cut[0].length).trim() : "";
    if (venue) detail.location = venue;
    const town = [place.address?.postalCode, place.address?.addressLocality].filter(Boolean).join(" ");
    const address = [street, town].filter(Boolean).join(", ");
    if (address) detail.address = address;
  }

  const image = typeof ld.image === "string" ? ld.image : ld.image?.url;
  if (image) detail.image_url = image;
  return detail;
}

/** schema.org `Event` or one of its subtypes (`ComedyEvent`, `MusicEvent`, `Festival`…), which JDS uses for shows. */
function isLdEvent(item: unknown): item is LdEvent {
  const type = (item as LdEvent | null)?.["@type"];
  return [type ?? []].flat().some((t) => /Event$|^Festival$/.test(t));
}

/** "2026-12-08T20:00:00+01:00" -> the Paris date and time as written; null when unreadable. */
function parseLdDate(value: string | undefined): { date: string; time: string } | null {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
  return match ? { date: match[1], time: match[2] ?? "" } : null;
}

/**
 * Formats seen on JDS: "Le 24/03/2026", "08/12/2026 → 31/12/2026", "Du 18/03/2026 au 04/11/2026",
 * and "Jusqu'au 27/12/2026". JDS uses "Jusqu'au" only for events already running on the page day
 * (one starting that day shows "08/12/2026 → …"), so the start is set to the day before: unknown,
 * but in the past.
 */
export function parseDateText(
  text: string,
  pageDay: string,
): { start: string; end: string | null } | null {
  const dates = [...text.matchAll(/\d{2}\/\d{2}\/\d{4}/g)].map((m) => parseFrDate(m[0]));
  if (dates.some((d) => d === null) || dates.length === 0 || dates.length > 2) return null;
  const [first, second] = dates as string[];

  if (/jusqu/i.test(text)) return { start: addDays(pageDay, -1), end: first };
  if (second) return { start: first, end: second };
  return { start: first, end: null };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
