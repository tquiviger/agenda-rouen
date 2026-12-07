import { addDays, isoDatePart, parisOffset } from "../../lib/dates";
import { fetchJson } from "../http";
import type { DateWindow, RawEvent, Source } from "../types";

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
    url.searchParams.set("timings[gte]", `${window.today}T00:00:00${parisOffset(window.today)}`);
    url.searchParams.set("timings[lte]", `${lastDay}T23:59:59${parisOffset(lastDay)}`);
    for (const value of after ?? []) url.searchParams.append("after[]", String(value));

    const data = await fetchJson<OaPage>(url);
    const fetched = data.events ?? [];
    for (const raw of fetched) {
      const event = parseOpenAgendaEvent(raw, name);
      if (event) events.push(event);
    }

    if (fetched.length < PAGE_SIZE || !data.sort?.length) return events;
    after = data.sort;
  }
  throw new Error(`${name}: hit the ${MAX_PAGES}-page safety limit`);
}

export function parseOpenAgendaEvent(raw: OaEvent, source: string): RawEvent | null {
  const title = fr(raw.title).trim();
  const begin = raw.firstTiming?.begin ?? "";
  const dateStart = isoDatePart(begin);
  if (!title || !dateStart) return null;

  const loc = raw.location ?? {};
  // `address` often already ends with "76000 Rouen": only append the parts it lacks.
  const street = loc.address ?? "";
  const address = [street, ...[loc.postalCode, loc.city].filter((part) => part && !street.includes(part))]
    .filter(Boolean)
    .join(", ");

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
  };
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
