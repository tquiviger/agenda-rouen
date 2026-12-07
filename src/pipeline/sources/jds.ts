import * as cheerio from "cheerio";
import { addDays, parseFrDate } from "../../lib/dates";
import { fetchWithRetry } from "../http";
import type { DateWindow, RawEvent, Source } from "../types";

const BASE_DAY_URL = "https://www.jds.fr/rouen/agenda/agenda-du-jour";
const CONCURRENCY = 5;
const MAX_FAILED_DAYS = 3;

const FR_WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
// Unaccented on purpose: "décembre" URLs return an empty agenda with a 200.
const FR_MONTHS = [
  "janvier", "fevrier", "mars", "avril", "mai", "juin",
  "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
];

export const jdsSource: Source = {
  name: "jds",
  enabled: true,
  scrape: scrapeJds,
};

/** 2026-03-21 -> .../samedi-21-mars-2026-21-3-2026_JPJ */
export function dayUrl(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDate();
  const month = d.getUTCMonth();
  const year = d.getUTCFullYear();
  const weekday = FR_WEEKDAYS[d.getUTCDay()];
  return `${BASE_DAY_URL}/${weekday}-${day}-${FR_MONTHS[month]}-${year}-${day}-${month + 1}-${year}_JPJ`;
}

async function scrapeJds(window: DateWindow): Promise<RawEvent[]> {
  const days = Array.from({ length: window.days }, (_, i) => addDays(window.today, i));
  const failures: string[] = [];
  const perDay = await mapWithConcurrency(days, CONCURRENCY, (day) =>
    fetchDay(day).catch((err: unknown) => {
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
  return events;
}

async function fetchDay(day: string): Promise<RawEvent[]> {
  const res = await fetchWithRetry(dayUrl(day));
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
