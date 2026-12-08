import { endOf, hasSessionDays, sessionPlace } from "./agenda";
import { addDays, parisOffset } from "./dates";
import { eventPath } from "./event-page";
import { imagePath } from "./images";
import type { Event, Place, Session } from "./types";

/** schema.org `Event` as Google reads it for event rich results. */
export interface EventData {
  "@context": "https://schema.org";
  "@type": "Event";
  name: string;
  description?: string;
  url: string;
  image?: string;
  startDate: string;
  endDate?: string;
  eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode";
  location: PlaceData;
  isAccessibleForFree?: true;
  offers?: { "@type": "Offer"; price: 0; priceCurrency: "EUR"; url: string };
}

interface PlaceData {
  "@type": "Place";
  name?: string;
  address: PostalAddressData;
}

interface PostalAddressData {
  "@type": "PostalAddress";
  streetAddress?: string;
  postalCode?: string;
  addressLocality?: string;
  addressCountry: "FR";
}

/** In range: "25:00" would make `parisOffset` throw and fail the build. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Read as in src/pipeline/places.ts: "76 000" is 76000. */
const POSTAL_CODE = /\b(\d{2}) ?(\d{3})\b/g;
const STARTS_WITH_POSTAL_CODE = /^\d{2} ?\d{3}\b/;
/** "BP 40123", "CS 70012", "Cedex 40123": mailbox numbers that look like postal codes. */
const MAILBOX = /^(bp|cs|cedex)\b/i;
const MAILBOX_BEFORE = /\b(bp|cs|cedex)\s*$/i;

/** Accents, case and punctuation ignored. */
const normalize = (text: string): string =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "2026-12-12T20:00:00+01:00" with a time, else the day alone. */
function dateTime(day: string, time: string): string {
  return TIME.test(time) ? `${day}T${time}:00${parisOffset(day, time)}` : day;
}

type Dates = Pick<EventData, "startDate" | "endDate">;

/**
 * A session's dates: its end the next day when it ends before it starts, without `end_date`; no end without a time,
 * nor when it ends at its start that day (unknown end, as in ics.ts).
 */
function sessionDates({ date, start, end, end_date }: Session): Dates {
  if (!TIME.test(start)) return { startDate: date, endDate: end_date ?? date };
  if (!TIME.test(end) || (!end_date && end === start)) return { startDate: dateTime(date, start) };
  return { startDate: dateTime(date, start), endDate: dateTime(sessionEndDay({ date, start, end, end_date }), end) };
}

const sessionEndDay = ({ date, start, end, end_date }: Session): string =>
  end_date ?? (TIME.test(start) && TIME.test(end) && end < start ? addDays(date, 1) : date);

/**
 * Without sessions by day: a one-day event at its session that day, whatever its own time (as `isOverAt` reads it: a
 * merged event's time may come from another source), else at its time; a longer one, its days alone.
 */
function eventDates(e: Event): Dates {
  const last = endOf(e);
  if (last !== e.date_start) return { startDate: e.date_start, endDate: last };
  const session = e.sessions?.find((s) => s.date === e.date_start);
  return sessionDates(session ?? { date: e.date_start, start: e.time, end: "" });
}

/** The postal code: the last one followed by a commune name, never a BP, CS or Cedex number. */
function postalCodeMatch(address: string): RegExpExecArray | undefined {
  const codes = [...address.matchAll(POSTAL_CODE)].filter((m) => !MAILBOX_BEFORE.test(address.slice(0, m.index)));
  const named = codes.filter((m) => /^[\s,]*\p{L}/u.test(address.slice(m.index + m[0].length)));
  return named.at(-1) ?? codes.at(-1);
}

/** Address text read as postal fields: the postal code, the commune after it, the street before it (or after it). */
function postalAddress(written: string): PostalAddressData {
  const address = written.replace(/\s+/g, " ").trim();
  const last = postalCodeMatch(address);
  if (!last) return { "@type": "PostalAddress", streetAddress: address, addressCountry: "FR" };
  const postalCode = last[1] + last[2];
  const [localityPart, ...after] = address
    .slice(last.index + last[0].length)
    .replace(/^[\s,]+/, "")
    .split(",");
  const locality = localityPart
    .split("(")[0]
    .replace(/\s+cedex(\s+\d+)?\s*$/i, "")
    .trim();
  const isStreet = (part: string) =>
    part &&
    !STARTS_WITH_POSTAL_CODE.test(part) &&
    !MAILBOX.test(part) &&
    !["france", normalize(locality)].includes(normalize(part));
  // OpenAgenda writes "185, rue Eau-de-Robec, Rouen, 76000, Rouen", and organizers "2167 rue X 76520 LA NEUVILLE, …":
  // the commune and the postal codes written around the street are dropped.
  const segments = address
    .slice(0, last.index)
    .split(",")
    .map((part) => part.replace(/ \d{2} ?\d{3} \D.*$/, "").trim())
    .filter(isStreet);
  // "76000 Rouen, 12 rue Jeanne d'Arc": nothing before the code, the street follows the commune.
  if (!segments.length) segments.push(...after.map((part) => part.trim()).filter(isStreet));
  const street = segments
    .join(", ")
    .replace(/\s+(\d{2}) ?(\d{3})$/, (written, a: string, b: string) => (a + b === postalCode ? "" : written))
    .replace(new RegExp(`\\s+${escapeRegExp(locality)}$`, "i"), "");
  return {
    "@type": "PostalAddress",
    ...(street && { streetAddress: street }),
    postalCode,
    ...(locality && { addressLocality: locality }),
    addressCountry: "FR",
  };
}

/** The place's name only when it says more than its address: a JDS card often names just the commune. */
function placeData({ location, address }: Place): PlaceData {
  const postal = postalAddress(address);
  const name = normalize(location);
  const repeats =
    !name || [address, postal.streetAddress, postal.addressLocality].some((text) => normalize(text ?? "") === name);
  return { "@type": "Place", ...(!repeats && { name: location }), address: postal };
}

/**
 * JSON-LD of an event page, computed on `buildDay`: one schema.org `Event` per session from that day for an event with
 * sessions, one otherwise. A place without address gives none, since Google requires one. `origin` is the site's.
 */
export function eventStructuredData(e: Event, buildDay: string, origin: string): EventData[] {
  const slots: [Dates, Place][] = hasSessionDays(e)
    ? e.sessions.filter((s) => sessionEndDay(s) >= buildDay).map((s) => [sessionDates(s), sessionPlace(e, s)])
    : [[eventDates(e), e]];
  const url = `${origin}${eventPath(e)}`;
  return slots
    .filter(([, place]) => place.address.trim())
    .map(([dates, place]) => ({
      "@context": "https://schema.org",
      "@type": "Event",
      name: e.title,
      ...(e.description && { description: e.description }),
      url,
      ...(e.image_id && { image: `${origin}${imagePath(e.image_id, 1200, "webp")}` }),
      ...dates,
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: placeData(place),
      // The price of other events is unknown: no offer rather than a made-up one.
      ...(e.free === true && {
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: 0, priceCurrency: "EUR", url },
      }),
    }));
}

/** Text of a `<script type="application/ld+json">`: "<" escaped, so a title holding "</script>" cannot close it. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
