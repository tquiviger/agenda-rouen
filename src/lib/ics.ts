import { addDays, parisOffset, parisToday } from "./dates";
import { hasSessionDays, sessionPlace } from "./agenda";
import { OVER_AFTER_MINUTES } from "./over";
import type { Event, Place, Session } from "./types";
import { webUrl } from "./web-url";

const DEFAULT_DURATION_HOURS = 2;

export const compactDate = (iso: string) => iso.replaceAll("-", "");
const compactUtc = (date: Date) => date.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

/** A lone CR or another control character would let scraped text start a new property in some clients. */
function escapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
}

/** RFC 5545 lines are limited to 75 octets; continuation lines start with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  for (const char of line) {
    const limit = parts.length === 0 ? 75 : 74;
    if (new TextEncoder().encode(current + char).length > limit) {
      parts.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const TIME = /^\d{2}:\d{2}$/;

interface Slot {
  start: Date;
  finish: Date;
  /** First instant the slot counts as over; keep in step with `isOverAt`, which the page applies to the minute. */
  over: Date;
}

/**
 * A timed slot in Paris time, or null if it can't be resolved (bad format, old browser).
 * Without `endDate`, an end earlier than the start falls on the next day; no usable end means the default duration.
 */
function timedSlot(day: string, startTime: string, endTime = "", endDate?: string): Slot | null {
  if (!TIME.test(startTime)) return null;
  try {
    const start = new Date(`${day}T${startTime}:00${parisOffset(day, startTime)}`);
    if (!TIME.test(endTime) || (!endDate && endTime === startTime)) {
      const finish = new Date(start.getTime() + DEFAULT_DURATION_HOURS * 3_600_000);
      const nextDay = addDays(day, 1);
      const midnight = new Date(`${nextDay}T00:00:00${parisOffset(nextDay, "00:00")}`);
      const afterStart = new Date(start.getTime() + (OVER_AFTER_MINUTES + 1) * 60_000);
      return { start, finish, over: afterStart < midnight ? afterStart : midnight };
    }
    const endDay = endDate ?? (endTime < startTime ? addDays(day, 1) : day);
    const finish = new Date(`${endDay}T${endTime}:00${parisOffset(endDay, endTime)}`);
    return { start, finish, over: finish };
  } catch {
    // Intl "longOffset" throws a RangeError on Safari < 15.4.
    return null;
  }
}

/** A timed slot, or whole days from `first` to `last` included. */
export type ExportDates = { slot: Slot } | { first: string; last: string };

/** What a calendar entry holds for an event: shared by the .ics export and the Google Calendar link. */
export interface Export {
  uid: string;
  dates: ExportDates;
  place: Place;
}

/** A session: its slot, else its whole day, under its UID from `sessionUids`. */
const sessionExport = (event: Event, session: Session, uid: string, slot: Slot | null): Export => ({
  uid,
  dates: slot ? { slot } : { first: session.date, last: session.date },
  place: sessionPlace(event, session),
});

/**
 * UID of each session, in order. Calendars replace an entry with the same UID. `id-<day>` alone on its day, without
 * the time so a changed time updates the entry; on a day with several, `id-<day>-<HHMM>` so a session
 * added earlier that day leaves the others' UIDs alone (untimed ones keep `id-<day>`), then `-n` for the n-th session
 * sharing that key (same time in two places).
 */
function sessionUids(event: Event, sessions: Session[]): string[] {
  const perDay = new Map<string, number>();
  for (const s of sessions) perDay.set(s.date, (perDay.get(s.date) ?? 0) + 1);
  const seen = new Map<string, number>();
  return sessions.map((s) => {
    const day = `${event.id}-${compactDate(s.date)}`;
    const key = perDay.get(s.date)! > 1 && s.start ? `${day}-${s.start.replace(":", "")}` : day;
    const rank = (seen.get(key) ?? 0) + 1;
    seen.set(key, rank);
    return rank > 1 ? `${key}-${rank}` : key;
  });
}

/** Sessions not over at `now` (the rule the page applies, see `isOverAt`), in order; the pipeline writes them sorted. */
function remainingSessionExports(event: Event, now: Date): Export[] {
  if (!hasSessionDays(event)) return [];
  const today = parisToday(now);
  const uids = sessionUids(event, event.sessions);
  return event.sessions.flatMap((s, i) => {
    if (!s.start) return s.date >= today ? [sessionExport(event, s, uids[i], null)] : [];
    const slot = timedSlot(s.date, s.start, s.end, s.end_date);
    return slot && now < slot.over ? [sessionExport(event, s, uids[i], slot)] : [];
  });
}

/** An event with sessions whose sessions have all ended keeps only the rest of its range; others keep their whole range. */
function rangeStart(event: Event, now: Date): string {
  const today = parisToday(now);
  const end = event.date_end ?? event.date_start;
  return hasSessionDays(event) && event.date_start < today && today <= end ? today : event.date_start;
}

/**
 * Events with sessions export their next session at its place (a session without time on its whole day), or every
 * remaining one with `allSessions`; single-day events with a valid time get a 2-hour slot. Everything else is an
 * all-day event.
 */
export function eventExports(event: Event, now: Date, allSessions = false): Export[] {
  const sessions = remainingSessionExports(event, now);
  if (sessions.length) return sessions.slice(0, allSessions ? undefined : 1);
  const end = event.date_end ?? event.date_start;
  const slot = event.time && end === event.date_start ? timedSlot(event.date_start, event.time) : null;
  return [{ uid: event.id, dates: slot ? { slot } : { first: rangeStart(event, now), last: end }, place: event }];
}

/** Slots are written in UTC so no VTIMEZONE block is needed; DTEND of an all-day event is exclusive. */
const icsDates = (dates: ExportDates) =>
  "slot" in dates
    ? [`DTSTART:${compactUtc(dates.slot.start)}`, `DTEND:${compactUtc(dates.slot.finish)}`]
    : [`DTSTART;VALUE=DATE:${compactDate(dates.first)}`, `DTEND;VALUE=DATE:${compactDate(addDays(dates.last, 1))}`];

export const placeText = (place: Place) => [place.location, place.address].filter(Boolean).join(", ");

function vevents(event: Event, now: Date, allSessions: boolean): string[] {
  const url = webUrl(event.urls[0] ?? "");
  return eventExports(event, now, allSessions).flatMap(({ uid, dates, place }) => {
    const location = placeText(place);
    return [
      "BEGIN:VEVENT",
      `UID:${uid}@agenda-rouen`,
      `DTSTAMP:${compactUtc(now)}`,
      ...icsDates(dates),
      `SUMMARY:${escapeText(event.title)}`,
      location && `LOCATION:${escapeText(location)}`,
      event.description && `DESCRIPTION:${escapeText(event.description)}`,
      url && `URL:${url}`,
      "END:VEVENT",
    ].filter(Boolean) as string[];
  });
}

function calendar(entries: string[], properties: string[] = []): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Agenda Rouen//FR",
    "CALSCALE:GREGORIAN",
    ...properties,
    ...entries,
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** One event: its next session for an event with sessions. */
export const buildIcs = (event: Event, now: Date = new Date()): string => calendar(vevents(event, now, false));

/** Several events in one calendar ("Mes sorties"): every remaining session of events with sessions, each its own entry. */
export const buildCalendar = (events: Event[], now: Date = new Date()): string =>
  calendar(events.flatMap((e) => vevents(e, now, true)));

/** Subscribers poll it; the site is rebuilt once a day. */
const SUBSCRIPTION_REFRESH = "PT12H";

/** A calendar people subscribe to: `buildCalendar`'s entries, under a name, with a refresh hint. */
export const buildSubscription = (events: Event[], now: Date, name: string): string =>
  calendar(
    events.flatMap((e) => vevents(e, now, true)),
    [
      // Some Outlook versions want it on a published calendar.
      "METHOD:PUBLISH",
      `X-WR-CALNAME:${escapeText(name)}`,
      "X-WR-TIMEZONE:Europe/Paris",
      `REFRESH-INTERVAL;VALUE=DURATION:${SUBSCRIPTION_REFRESH}`,
      `X-PUBLISHED-TTL:${SUBSCRIPTION_REFRESH}`,
    ],
  );
