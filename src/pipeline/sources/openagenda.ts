import { isContinuousBySessions } from "../../lib/continuity";
import { addDays, isoDatePart, parisOffset, windowLastDay } from "../../lib/dates";
import { sentences } from "../../lib/hook";
import type { SourceName } from "../../lib/sources";
import type { Booking, Located, Session } from "../../lib/types";
import { webUrl } from "../../lib/web-url";
import { booking, priceText } from "../booking";
import { imageCredit } from "../credits";
import { detectFree } from "../free";
import { hasEnoughWords } from "../hooks";
import { fetchJson } from "../http";
import { markdownToText } from "../markdown";
import { locatedFields, roundCoordinate, sectorOf } from "../places";
import type { DateWindow, LabeledSource, RawEvent } from "../types";

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

export const AGENDAS = {
  openagenda_metropole: 11362982,
  openagenda_bibliotheques: 8049538,
} as const satisfies Partial<Record<SourceName, number>>;

type Multilingual = string | Record<string, string> | null | undefined;

export interface OaEvent {
  title?: Multilingual;
  /** Summary, 200 characters at most. */
  description?: Multilingual;
  /** Markdown, sent with `detailed=1`. */
  longDescription?: Multilingual;
  /** Free text on price and registration ("Gratuit, sur inscription"). */
  conditions?: Multilingual;
  firstTiming?: { begin?: string; end?: string } | null;
  lastTiming?: { begin?: string; end?: string } | null;
  timings?: { begin?: string; end?: string }[];
  location?: {
    name?: string;
    address?: string;
    postalCode?: string;
    city?: string;
    latitude?: number | null;
    longitude?: number | null;
    /** INSEE commune code. */
    insee?: string | null;
  } | null;
  image?: { base?: string; filename?: string } | null;
  imageCredits?: Multilingual;
  registration?: { type?: string; value?: string }[];
  links?: { link?: string }[];
  canonicalUrl?: string;
}

interface OaPage {
  events?: OaEvent[];
  /** Cursor for the next page, sent back as repeated after[] params. */
  sort?: (string | number)[];
}

export function openAgendaSources(): LabeledSource[] {
  return (Object.entries(AGENDAS) as [keyof typeof AGENDAS, number][]).map(([name, uid]) => ({
    name,
    enabled: true,
    scrape: (window) => scrapeAgenda(name, uid, window),
  }));
}

async function scrapeAgenda(name: string, uid: number, window: DateWindow): Promise<RawEvent[]> {
  const events: RawEvent[] = [];
  let after: (string | number)[] | undefined;
  const lastDay = windowLastDay(window);

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`https://openagenda.com/agendas/${uid}/events.v2.json`);
    url.searchParams.set("detailed", "1");
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("monolingual", "fr");
    url.searchParams.set("timings[gte]", `${window.today}T00:00:00${parisOffset(window.today, "00:00")}`);
    url.searchParams.set("timings[lte]", `${lastDay}T23:59:59${parisOffset(lastDay, "23:59")}`);
    for (const value of after ?? []) url.searchParams.append("after[]", String(value));

    const data = await fetchJson<OaPage>(url);
    const fetched = data.events ?? [];
    for (const raw of fetched) {
      const event = parseOpenAgendaEvent(raw, name, window);
      if (event) events.push(event);
    }

    if (fetched.length < PAGE_SIZE || !data.sort?.length) return events;
    after = data.sort;
  }
  throw new Error(`${name}: hit the ${MAX_PAGES}-page safety limit`);
}

export function parseOpenAgendaEvent(raw: OaEvent, source: string, window: DateWindow): RawEvent | null {
  const title = fr(raw.title).trim();
  const begin = raw.firstTiming?.begin ?? "";
  const dateStart = isoDatePart(begin);
  if (!title || !dateStart) return null;

  const loc = raw.location ?? {};
  const address = fullAddress(loc.address ?? "", loc.postalCode ?? "", loc.city ?? "");

  // `base` alone is a directory prefix ("https://img.openagenda.com/main/"), not an image.
  const image = raw.image;
  const imageUrl = image?.base && image.filename ? image.base + image.filename : "";
  const credit = imageUrl ? imageCredit(fr(raw.imageCredits)) : "";

  const dateEnd = lastDay(raw.lastTiming);
  const free = detectFree(fr(raw.conditions));
  const price = priceText(fr(raw.conditions));
  const booked = bookingOf(raw.registration ?? []);
  const summary = fr(raw.description).trim();
  const description = descriptionFrom(summary, fr(raw.longDescription));

  return {
    title,
    description,
    ...(description === summary ? {} : { summary }),
    date_start: dateStart,
    date_end: dateEnd,
    time: begin.includes("T") ? begin.split("T")[1].slice(0, 5) : "",
    location: loc.name ?? "",
    address,
    url: eventUrl(raw),
    image_url: imageUrl,
    ...(credit ? { image_credit: credit } : {}),
    source,
    raw_category: "",
    ...(free === null ? {} : { free }),
    ...(price ? { price } : {}),
    ...(booked ? { booking: booked } : {}),
    ...positionAndSector(loc),
    ...sessionFields(raw.timings ?? [], { start: dateStart, end: dateEnd ?? dateStart }, window),
  };
}

/** The summary, unless it is too short to write a hook from: then the long description, if any. */
function descriptionFrom(summary: string, longDescription: string): string {
  if (hasEnoughWords(summary)) return summary;
  const text = markdownToText(longDescription);
  return text ? excerpt(text) : summary;
}

/** "…" included. Every event's text is in the home page's payload. */
const MAX_TEXT_CHARS = 500;
/** A cut at a line or sentence end keeping less than this falls at a word instead: the text stays near 500. */
const MIN_CUT_CHARS = 400;

/** Prefers a line or sentence end, so the text rarely stops mid-sentence. */
function excerpt(text: string): string {
  const chars = [...text];
  if (chars.length <= MAX_TEXT_CHARS) return text;
  // Code points, so an emoji is never split.
  const head = chars.slice(0, MAX_TEXT_CHARS - 1).join("");
  const end = lastSentenceEnd(text, head);
  const cut = end >= MIN_CUT_CHARS ? head.slice(0, end) : /\s/u.test(text[head.length]) ? head : head.replace(/\s+\S*$/u, "");
  return `${cut.replace(/[\s,;:.!?…–-]+$/u, "")}…`;
}

/** Where the last line or sentence `head` holds in full ends, 0 when there is none. `head` starts `text`. */
function lastSentenceEnd(text: string, head: string): number {
  let last = Math.max(head.lastIndexOf("\n"), 0);
  let from = 0;
  for (const sentence of sentences(head)) {
    const end = head.indexOf(sentence, from) + sentence.length;
    from = end;
    // The end of `head` may cut "3.50" or "M. Dupont" after the dot.
    if (/[.!?…]$/u.test(sentence) && /\s/u.test(text[end] ?? "")) last = Math.max(last, end);
  }
  return last;
}

/** Position as entered by the organizer, sector from the commune and postal code: no extra request. */
function positionAndSector(loc: NonNullable<OaEvent["location"]>): Located {
  const { latitude: lat, longitude: lng } = loc;
  return locatedFields({
    ...(typeof lat === "number" && typeof lng === "number" ? { lat: roundCoordinate(lat), lng: roundCoordinate(lng) } : {}),
    sector: sectorOf(loc),
  });
}

type Timing = NonNullable<OaEvent["timings"]>[number];

/** A session ending the next morning (22:00 to 02:00) still belongs to the day it starts. */
function lastDay(timing: Timing | null | undefined): string | null {
  const beginDay = isoDatePart(timing?.begin);
  const endDay = isoDatePart(timing?.end);
  if (!endDay) return beginDay;
  const overnight = beginDay && endDay === addDays(beginDay, 1) && timing!.end!.slice(11, 16) <= timing!.begin!.slice(11, 16);
  return overnight ? beginDay : endDay;
}

/**
 * Sessions inside the window, plus the continuity flag for events that list several timings.
 * No session in the window: the event keeps the date-range behaviour (no fields at all).
 * A single timing, even over several days, is not an event with sessions: `continuous` stays unset
 * so the duration rule applies.
 */
function sessionFields(
  timings: Timing[],
  span: { start: string; end: string },
  window: DateWindow,
): { sessions?: Session[]; sessions_until?: string; continuous?: boolean } {
  const dated = timings.filter((t) => t.begin);
  const sessions = sessionsInWindow(dated, window);
  if (sessions.length === 0) return {};
  const known = { sessions, sessions_until: windowLastDay(window) };
  if (dated.length < 2) return known;
  return { ...known, continuous: isContinuousBySessions(span, sessions, window) };
}

/**
 * OpenAgenda timings carry the event's local offset, so their date and time parts are Paris time.
 * A missing end becomes "" (the UI and the calendar export fall back to a default duration).
 * A session that started the evening before the build day is dropped: it is over when visitors read the page.
 */
function sessionsInWindow(timings: Timing[], window: DateWindow): Session[] {
  const windowEnd = windowLastDay(window);
  return timings
    .map((t) => toSession(t.begin!, t.end))
    .filter((s) => s.date >= window.today && s.date <= windowEnd)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

function toSession(begin: string, end: string | undefined): Session {
  const session: Session = { date: begin.slice(0, 10), start: begin.slice(11, 16), end: end?.slice(11, 16) ?? "" };
  const endDay = isoDatePart(end);
  return endDay && endDay !== session.date ? { ...session, end_date: endDay } : session;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `address` often already ends with "76000 Rouen": append postal code and city only when the street
 * does not already end with them ("12 rue de Rouen" in Rouen keeps its city).
 */
export function fullAddress(street: string, postalCode: string, city: string): string {
  const tail = [postalCode, city].filter(Boolean).map(escapeRegExp).join("[\\s,]+");
  if (tail && new RegExp(`(^|[^\\p{L}\\p{N}])${tail}[\\s.,]*$`, "iu").test(street)) return street;
  return [street, postalCode, city].filter(Boolean).join(", ");
}

/** The first valid link, phone and e-mail of `registration`. */
function bookingOf(registration: NonNullable<OaEvent["registration"]>): Booking | undefined {
  const first = (type: string, key: keyof Booking) =>
    registration
      .filter((r) => r.type === type)
      .map((r) => booking({ [key]: r.value })?.[key])
      .find(Boolean);
  return booking({ url: first("link", "url"), phone: first("phone", "phone"), email: first("email", "email") });
}

function eventUrl(raw: OaEvent): string {
  const candidates = [raw.canonicalUrl, ...(raw.registration ?? []).filter((r) => r.type === "link").map((r) => r.value)];
  return [...candidates, ...(raw.links ?? []).map((l) => l.link)].map((v) => webUrl(v ?? "")).find(Boolean) ?? "";
}

function fr(value: Multilingual): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value.fr ?? "";
}
