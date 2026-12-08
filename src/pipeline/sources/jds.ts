import * as cheerio from "cheerio";
import { addDays, parseFrDate } from "../../lib/dates";
import { booking } from "../booking";
import { imageCredit } from "../credits";
import { detectFree } from "../free";
import { discard, fetchWithRetry } from "../http";
import { priceText } from "../price";
import type { DateWindow, LabeledSource, RawEvent } from "../types";

const BASE_DAY_URL = "https://www.jds.fr/rouen/agenda/agenda-du-jour";
const CONCURRENCY = 5;
const MAX_FAILED_DAYS = 3;
/** Above this share of failed detail pages, the site has changed rather than hiccuped. */
const MAX_FAILED_DETAIL_RATIO = 0.1;
/** Rescheduled events stay: their detail page gives the new dates. */
const DROPPED_STATUSES = new Set(["EventCancelled", "EventPostponed"]);
/** Single pages without JSON-LD are tolerated; most pages losing it means JDS changed its markup. */
const MAX_DETAIL_WITHOUT_EVENT_RATIO = 0.5;

/** Detail pages are many: a slow JDS must not stretch the build by minutes. */
const DETAIL_TIMEOUT_MS = 10_000;
const DETAIL_RETRIES = 1;
/** Past it, the cards left keep their day-list data. */
const DETAIL_BUDGET_MS = 60_000;

type FetchPage = (url: string) => Promise<Response>;

interface JdsOptions {
  /** Defaults to the day-page fetcher. */
  fetchDetailPage?: FetchPage;
  detailBudgetMs?: number;
}

const FR_WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
// Unaccented on purpose: "décembre" URLs return an empty agenda with a 200.
const FR_MONTHS = [
  "janvier", "fevrier", "mars", "avril", "mai", "juin",
  "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
];

export function createJdsSource(fetchPage: FetchPage, options: JdsOptions = {}): LabeledSource {
  const details = { fetchPage: options.fetchDetailPage ?? fetchPage, budgetMs: options.detailBudgetMs ?? DETAIL_BUDGET_MS };
  return { name: "jds", enabled: true, scrape: (window) => scrapeJds(window, fetchPage, details) };
}

export const jdsSource: LabeledSource = createJdsSource((url) => fetchWithRetry(url), {
  fetchDetailPage: (url) => fetchWithRetry(url, { retries: DETAIL_RETRIES, timeoutMs: DETAIL_TIMEOUT_MS }),
});

/** 2026-03-21 -> .../samedi-21-mars-2026-21-3-2026_JPJ */
export function dayUrl(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDate();
  const month = d.getUTCMonth();
  const year = d.getUTCFullYear();
  const weekday = FR_WEEKDAYS[d.getUTCDay()];
  return `${BASE_DAY_URL}/${weekday}-${day}-${FR_MONTHS[month]}-${year}-${day}-${month + 1}-${year}_JPJ`;
}

async function scrapeJds(
  window: DateWindow,
  fetchPage: FetchPage,
  details: { fetchPage: FetchPage; budgetMs: number },
): Promise<RawEvent[]> {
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
  const listed: Listed[] = [];
  perDay.forEach((events, i) => {
    for (const event of events) {
      if (seen.has(event.url)) continue;
      seen.add(event.url);
      listed.push({ event, day: days[i] });
    }
  });
  return completeWithDetailPages(listed, window, details.fetchPage, details.budgetMs);
}

/** A day-list card and the day page it was first read on. */
interface Listed {
  event: RawEvent;
  day: string;
}

async function completeWithDetailPages(
  listed: Listed[],
  window: DateWindow,
  fetchPage: FetchPage,
  budgetMs: number,
): Promise<RawEvent[]> {
  const deadline = Date.now() + budgetMs;
  let outOfTime = 0;
  const failures: string[] = [];
  const gone: string[] = [];
  const withoutEvent: string[] = [];
  const wrongDates: string[] = [];
  const dropped: string[] = [];
  const completed = await mapWithConcurrency(listed, CONCURRENCY, async ({ event, day }): Promise<RawEvent | null> => {
    if (Date.now() >= deadline) {
      outOfTime++;
      return event;
    }
    let page: DetailPage;
    try {
      page = await fetchDetail(event.url, fetchPage);
    } catch (err) {
      failures.push(`${event.url}: ${String(err)}`);
      return event;
    }
    if (page === "gone" || page === "without-event") {
      (page === "gone" ? gone : withoutEvent).push(event.url);
      return event;
    }
    const { status, ...fields } = page;
    if (status && DROPPED_STATUSES.has(status)) {
      dropped.push(`${status}: ${event.url}`);
      return null;
    }
    const { completed, datesRejected } = applyDetail(event, day, fields, {
      window,
      rescheduled: status === "EventRescheduled",
    });
    if (datesRejected) wrongDates.push(event.url);
    return completed;
  });
  if (failures.length > listed.length * MAX_FAILED_DETAIL_RATIO) {
    throw new Error(`${failures.length}/${listed.length} detail pages failed, e.g. ${failures[0]}`);
  }
  if (withoutEvent.length > listed.length * MAX_DETAIL_WITHOUT_EVENT_RATIO) {
    throw new Error(`${withoutEvent.length}/${listed.length} detail pages have no Event JSON-LD, e.g. ${withoutEvent[0]}`);
  }
  if (failures.length) console.warn(`JDS: kept the day-list data of ${failures.length} detail page(s):`, failures);
  const missing = [...gone, ...withoutEvent];
  if (missing.length) {
    console.warn(`JDS: kept the day-list data of ${missing.length} detail page(s) gone or without an Event:`, missing);
  }
  if (outOfTime) console.warn(`JDS: detail time budget spent, ${outOfTime} card(s) keep their day-list data`);
  if (wrongDates.length) {
    console.warn(`JDS: kept the day-list dates of ${wrongDates.length} detail page(s) whose dates miss the listed day:`, wrongDates);
  }
  if (dropped.length) console.log(`JDS: dropped ${dropped.length} cancelled or postponed event(s):`, dropped);
  return completed.filter((e): e is RawEvent => e !== null);
}

/** A gone page (404, 410) or one page without an event says nothing of the site's health. */
type DetailPage = JdsDetail | "gone" | "without-event";

/** Throws on network errors, timeouts and other HTTP errors: those count toward `MAX_FAILED_DETAIL_RATIO`. */
async function fetchDetail(url: string, fetchPage: FetchPage): Promise<DetailPage> {
  const res = await fetchPage(url);
  if (!res.ok) await discard(res);
  if (res.status === 404 || res.status === 410) return "gone";
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseDetailPage(await res.text(), url) ?? "without-event";
}

/**
 * Detail dates replace the list ones only when they still cover the day the card was listed on and do
 * not end before they start; otherwise the card keeps its list dates and time. A rescheduled event may
 * have moved off the listed day: its dates only need to meet the window.
 */
function applyDetail(
  listed: RawEvent,
  listedDay: string,
  detail: Omit<JdsDetail, "status">,
  { window, rescheduled }: { window: DateWindow; rescheduled: boolean },
): { completed: RawEvent; datesRejected: boolean } {
  const completed: RawEvent = {
    ...listed,
    ...detail,
    id_basis: { location: listed.location, end: listed.date_end ?? listed.date_start },
  };
  const end = completed.date_end ?? completed.date_start;
  const lastDay = addDays(window.today, window.days - 1);
  const datesRejected =
    completed.date_start > end ||
    (rescheduled
      ? completed.date_start > lastDay || end < window.today
      : listedDay < completed.date_start || listedDay > end);
  if (datesRejected) {
    Object.assign(completed, { date_start: listed.date_start, date_end: listed.date_end, time: listed.time });
  }
  // The first day's time says nothing of the other days.
  if (completed.date_end && completed.date_end !== completed.date_start) completed.time = listed.time;
  return { completed, datesRejected };
}

async function fetchDay(day: string, fetchPage: FetchPage): Promise<RawEvent[]> {
  const res = await fetchPage(dayUrl(day));
  if (!res.ok) await discard(res);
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
export type JdsDetail = Partial<Pick<RawEvent, "date_start" | "date_end" | "time" | "location" | "address" | "image_url" | "image_credit" | "free" | "price" | "booking">> & {
  /** schema.org `eventStatus` as a bare name ("EventCancelled"), only from the Event of the card's URL. */
  status?: string;
};

interface LdEvent {
  "@type"?: unknown;
  url?: string;
  startDate?: string;
  endDate?: string;
  location?: { name?: string; address?: { postalCode?: string; addressLocality?: string } };
  image?: string | { url?: string };
  eventStatus?: unknown;
}

const EVENT_STATUSES = ["EventScheduled", "EventCancelled", "EventPostponed", "EventRescheduled", "EventMovedOnline"];

/**
 * schema.org allows a URL, a CURIE ("schema:EventCancelled"), a bare name, an `{"@id"}` node or an array
 * of them (the first counts). Known names come back in their canonical case.
 */
function parseEventStatus(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const raw = typeof first === "object" && first !== null ? (first as { "@id"?: unknown })["@id"] : first;
  if (typeof raw !== "string") return undefined;
  const name = raw.trim().replace(/\/+$/, "").split(/[/:]/).pop() ?? "";
  return EVENT_STATUSES.find((s) => s.toLowerCase() === name.toLowerCase()) ?? (name || undefined);
}

/** JDS writes the same link with or without "www", "https" or a trailing slash. */
const sameUrl = (a: string | undefined, b: string | undefined) =>
  !!a && !!b && normalizeUrl(a) === normalizeUrl(b);
const normalizeUrl = (url: string) =>
  url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");

/**
 * Reads the schema.org `Event` of a detail page (its JSON-LD), preferring the one of `url`, the
 * "Tarifs" block (JSON-LD has `offers` only for ticketed events) and the booking link. Null when the page
 * has no readable `Event` block.
 */
export function parseDetailPage(html: string, url?: string): JdsDetail | null {
  const $ = cheerio.load(html);
  const events = $('script[type="application/ld+json"]')
    .toArray()
    .flatMap((script) => {
      try {
        return ldItems(JSON.parse($(script).text()));
      } catch {
        return [];
      }
    })
    .filter(isLdEvent);
  const own = events.find((e) => sameUrl(e.url, url));
  const ld = own ?? events[0];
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
    const { venue, street } = splitPlaceName(decodeEntities(place.name));
    if (venue) detail.location = venue;
    const locality = decodeEntities(place.address?.addressLocality ?? "");
    const town = [place.address?.postalCode, locality].filter(Boolean).join(" ");
    const address = [street, town].filter(Boolean).join(", ");
    if (address) detail.address = address;
  }

  const image = typeof ld.image === "string" ? ld.image : ld.image?.url;
  if (image) detail.image_url = image;
  // The JSON-LD image is another file of the visual the credit sits under, not always the same media id
  // (1149800 for 1149801). Without it the card keeps its list image, which the credit may not be about.
  const credit = imageCredit($(".image.detail .copyright").first().text());
  // The credit is about the page's own visual: never with another event's image.
  if (image && credit && ld === own) detail.image_credit = credit;
  // Another event's status must not drop or move the card.
  const status = own && parseEventStatus(own.eventStatus);
  if (status) detail.status = status;

  const tarifs = $(".tarifs").first();
  tarifs.find("br").replaceWith("\n");
  // Paragraphs and list items would otherwise run together ("GratuitSur réservation").
  tarifs.find("p, li, div").append("\n");
  const free = detectFree(tarifs.text());
  if (free !== null) detail.free = free;
  const price = priceText(tarifs.text());
  if (price) detail.price = price;
  const bookingFields = booking({ url: bookingLinks($) });
  if (bookingFields) detail.booking = bookingFields;
  return detail;
}

/** Links of the "Inscription, billetterie ou réservation" block, its "Billetterie" ones first. */
function bookingLinks($: cheerio.CheerioAPI): string[] {
  const links = $("h3")
    .filter((_, h) => /^\s*inscription, billetterie ou r[ée]servation/i.test($(h).text()))
    .first()
    .next()
    .find("a[href]")
    .toArray()
    .map((a) => ({ href: $(a).attr("href") ?? "", ticketing: /^\s*billetterie\s*$/i.test($(a).text()) }));
  return [...links.filter((l) => l.ticketing), ...links.filter((l) => !l.ticketing)].map((l) => l.href);
}

/** schema.org `Event` or one of its subtypes (`ComedyEvent`, `MusicEvent`, `Festival`…), which JDS uses for shows. */
function isLdEvent(item: unknown): item is LdEvent {
  const type = (item as LdEvent | null)?.["@type"];
  return [type ?? []].flat().some((t) => typeof t === "string" && /Event$|^Festival$/.test(t));
}

/** A JSON-LD block is an item, an array of items, or a `@graph` of items. */
function ldItems(data: unknown): unknown[] {
  if (Array.isArray(data)) return data.flatMap(ldItems);
  const graph = (data as { "@graph"?: unknown } | null)?.["@graph"];
  return Array.isArray(graph) ? graph.flatMap(ldItems) : [data];
}

const STREET_WORDS =
  "rue|quai|place|avenue|av|boulevard|bd|all[ée]e|chemin|route|impasse|cours|square|esplanade|parvis";

/**
 * JDS writes the venue then its street in one name: after a line break, else after a comma followed by
 * a number or a street word ("Maison Pour Tous , 2 Rue…", "Le 106, Quai…").
 */
function splitPlaceName(name: string): { venue: string; street: string } {
  const separator = /\r?\n/.test(name) ? /\r?\n/ : new RegExp(`\\s*,\\s*(?=\\d|(?:${STREET_WORDS})\\b)`, "i");
  const cut = name.match(separator);
  if (cut?.index === undefined) return { venue: name.trim(), street: "" };
  return { venue: name.slice(0, cut.index).trim(), street: name.slice(cut.index + cut[0].length).trim() };
}

/** JSON-LD text on JDS is HTML-encoded ("Th&eacute;&acirc;tre"). */
const decodeEntities = (text: string) => cheerio.load(`<p>${text}</p>`)("p").text();

const PARIS_DATE_TIME = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-12-08T20:00:00+01:00" -> the Paris date and time; null when unreadable. */
function parseLdDate(value: string | undefined): { date: string; time: string } | null {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/);
  if (!match) return null;
  const [, date, time = "", offset] = match;
  // Without an offset, the time is Paris time as written.
  if (!time || !offset) return { date, time };
  const instant = new Date(value as string);
  if (Number.isNaN(instant.getTime())) return null;
  const parts = Object.fromEntries(PARIS_DATE_TIME.formatToParts(instant).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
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
