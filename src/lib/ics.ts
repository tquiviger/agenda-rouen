import { addDays, parisOffset, parisToday } from "./dates";
import { hasSessionDays, sessionPlace } from "./agenda";
import { OVER_AFTER_MINUTES } from "./over";
import type { Event, Place, Session } from "./types";

const DEFAULT_DURATION_HOURS = 2;

const compactDate = (iso: string) => iso.replaceAll("-", "");
const compactUtc = (date: Date) => date.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

function escapeText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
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

interface Export {
  uid: string;
  dates: string[];
  place: Place;
}

const timedDates = (slot: Slot) => [`DTSTART:${compactUtc(slot.start)}`, `DTEND:${compactUtc(slot.finish)}`];
const allDayDates = (first: string, last: string) => [
  `DTSTART;VALUE=DATE:${compactDate(first)}`,
  `DTEND;VALUE=DATE:${compactDate(addDays(last, 1))}`,
];

/**
 * A session: its slot, else its whole day. Calendars replace an entry with the same UID, so each
 * session day gets its own, built without the time so a changed time updates the entry.
 */
const sessionExport = (event: Event, session: Session, slot: Slot | null): Export => ({
  uid: `${event.id}-${compactDate(session.date)}`,
  dates: slot ? timedDates(slot) : allDayDates(session.date, session.date),
  place: sessionPlace(event, session),
});

/** Sessions not over at `now` (the rule the page applies, see `isOverAt`), in order; the pipeline writes them sorted. */
function remainingSessionExports(event: Event, now: Date): Export[] {
  if (!hasSessionDays(event)) return [];
  const today = parisToday(now);
  return event.sessions.flatMap((s) => {
    if (!s.start) return s.date >= today ? [sessionExport(event, s, null)] : [];
    const slot = timedSlot(s.date, s.start, s.end, s.end_date);
    return slot && now < slot.over ? [sessionExport(event, s, slot)] : [];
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
 * remaining one with `allSessions`; single-day events with a valid time get a 2-hour slot. Slots are written in UTC
 * so no VTIMEZONE block is needed. Everything else is an all-day event (DTEND is exclusive).
 */
function vevents(event: Event, now: Date, allSessions: boolean): string[] {
  const sessions = remainingSessionExports(event, now);
  const end = event.date_end ?? event.date_start;
  const slot = event.time && end === event.date_start ? timedSlot(event.date_start, event.time) : null;
  const exports: Export[] = sessions.length
    ? sessions.slice(0, allSessions ? undefined : 1)
    : [{ uid: event.id, dates: slot ? timedDates(slot) : allDayDates(rangeStart(event, now), end), place: event }];

  return exports.flatMap(({ uid, dates, place }) => {
    const location = [place.location, place.address].filter(Boolean).join(", ");
    return [
      "BEGIN:VEVENT",
      `UID:${uid}@agenda-rouen`,
      `DTSTAMP:${compactUtc(now)}`,
      ...dates,
      `SUMMARY:${escapeText(event.title)}`,
      location && `LOCATION:${escapeText(location)}`,
      event.description && `DESCRIPTION:${escapeText(event.description)}`,
      event.urls[0] && `URL:${event.urls[0]}`,
      "END:VEVENT",
    ].filter(Boolean) as string[];
  });
}

function calendar(entries: string[]): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Agenda Rouen//FR", "CALSCALE:GREGORIAN", ...entries, "END:VCALENDAR"];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** One event: its next session for an event with sessions. */
export const buildIcs = (event: Event, now: Date = new Date()): string => calendar(vevents(event, now, false));

/** Several events in one calendar ("Mes sorties"): every remaining session of events with sessions, each its own entry. */
export const buildCalendar = (events: Event[], now: Date = new Date()): string =>
  calendar(events.flatMap((e) => vevents(e, now, true)));
