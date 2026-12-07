import { addDays, isoDatePart, parisOffset } from "../../lib/dates";
import { fetchJson } from "../http";
import { LONG_RUNNING_DAYS } from "../../lib/agenda";
import type { Session } from "../../lib/types";
import type { DateWindow, RawEvent, Source } from "../types";

/** A spread-out event is continuous (an exhibition with opening hours) with this many session days in the window. */
export const CONTINUOUS_MIN_DAYS = 8;
/** ...or when its session days cover this share of its days inside the window (exhibitions in their last days). */
export const CONTINUOUS_MIN_COVERAGE = 0.6;

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

export const AGENDAS = {
  openagenda_metropole: 11362982,
  openagenda_rouen: 11174431,
  openagenda_bibliotheques: 8049538,
} as const;

type Multilingual = string | Record<string, string> | null | undefined;

interface OaEvent {
  title?: Multilingual;
  description?: Multilingual;
  firstTiming?: { begin?: string; end?: string } | null;
  lastTiming?: { begin?: string; end?: string } | null;
  timings?: { begin?: string; end?: string }[];
  location?: { name?: string; address?: string; postalCode?: string; city?: string } | null;
  image?: { base?: string; filename?: string; variants?: { type?: string; filename?: string }[] } | null;
  registration?: { type?: string; value?: string }[];
  links?: { link?: string }[];
  canonicalUrl?: string;
}

interface OaPage {
  events?: OaEvent[];
  /** Cursor for the next page, sent back as repeated after[] params. */
  sort?: (string | number)[];
}

export function openAgendaSources(): Source[] {
  return Object.entries(AGENDAS).map(([name, uid]) => ({
    name,
    enabled: true,
    scrape: (window) => scrapeAgenda(name, uid, window),
  }));
}

async function scrapeAgenda(name: string, uid: number, window: DateWindow): Promise<RawEvent[]> {
  const events: RawEvent[] = [];
  let after: (string | number)[] | undefined;
  const lastDay = addDays(window.today, window.days - 1);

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
  const thumb = image?.variants?.find((v) => v.type === "thumbnail")?.filename;
  const thumbUrl = imageUrl && thumb ? image!.base + thumb : imageUrl;

  return {
    title,
    description: fr(raw.description).trim(),
    date_start: dateStart,
    date_end: isoDatePart(raw.lastTiming?.end),
    time: begin.includes("T") ? begin.split("T")[1].slice(0, 5) : "",
    location: loc.name ?? "",
    address,
    url: eventUrl(raw),
    image_url: imageUrl,
    thumb_url: thumbUrl,
    source,
    raw_category: "",
    // Without timings the event keeps the date-range behaviour (no sessions, no continuity flag).
    ...(raw.timings?.length ? sessionsAndContinuity(raw, dateStart, isoDatePart(raw.lastTiming?.end), window) : {}),
  };
}

function sessionsAndContinuity(
  raw: OaEvent,
  dateStart: string,
  dateEnd: string | null,
  window: DateWindow,
): { sessions: Session[]; continuous: boolean } {
  const sessions = sessionsInWindow(raw, window);
  const end = dateEnd ?? dateStart;
  const sessionDays = new Set(sessions.map((s) => s.date)).size;
  // Days of the event that fall inside the window.
  const lastDay = addDays(window.today, window.days - 1);
  const daysInWindow = daysBetween(dateStart > window.today ? dateStart : window.today, end < lastDay ? end : lastDay) + 1;
  const spreadOut = daysBetween(dateStart, end) > LONG_RUNNING_DAYS;
  const continuous =
    spreadOut && (sessionDays >= CONTINUOUS_MIN_DAYS || (daysInWindow > 0 && sessionDays / daysInWindow >= CONTINUOUS_MIN_COVERAGE));
  return { sessions, continuous };
}

const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** OpenAgenda timings carry the event's local offset, so their date and time parts are Paris time. */
function sessionsInWindow(raw: OaEvent, window: DateWindow): Session[] {
  const lastDay = addDays(window.today, window.days - 1);
  return (raw.timings ?? [])
    .filter((t) => t.begin && t.end)
    .map((t) => ({ date: t.begin!.slice(0, 10), start: t.begin!.slice(11, 16), end: t.end!.slice(11, 16) }))
    .filter((s) => s.date >= window.today && s.date <= lastDay)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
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

function eventUrl(raw: OaEvent): string {
  if (raw.canonicalUrl) return raw.canonicalUrl;
  const isWeb = (v: string | undefined): v is string => !!v && !v.startsWith("mailto:");
  const reg = raw.registration?.find((r) => r.type === "link" && isWeb(r.value));
  return reg?.value ?? raw.links?.map((l) => l.link).find(isWeb) ?? "";
}

function fr(value: Multilingual): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value.fr ?? "";
}
