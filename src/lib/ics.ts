import { addDays, parisOffset, parisToday } from "./dates";
import { hasSessionDays } from "./agenda";
import type { Event } from "./types";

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
      return { start, finish: new Date(start.getTime() + DEFAULT_DURATION_HOURS * 3_600_000) };
    }
    const endDay = endDate ?? (endTime < startTime ? addDays(day, 1) : day);
    return { start, finish: new Date(`${endDay}T${endTime}:00${parisOffset(endDay, endTime)}`) };
  } catch {
    // Intl "longOffset" throws a RangeError on Safari < 15.4.
    return null;
  }
}

interface Export {
  uid: string;
  dates: string[];
}

const timedDates = (slot: Slot) => [`DTSTART:${compactUtc(slot.start)}`, `DTEND:${compactUtc(slot.finish)}`];
const allDayDates = (first: string, last: string) => [
  `DTSTART;VALUE=DATE:${compactDate(first)}`,
  `DTEND;VALUE=DATE:${compactDate(addDays(last, 1))}`,
];

/**
 * One date: its slot, else the whole day. Calendars replace an entry with the same UID, so each date
 * gets its own, the same whether it is a session or a single-day event (a series down to one date).
 */
const dateExport = (id: string, day: string, slot: Slot | null): Export =>
  slot
    ? { uid: `${id}-${compactUtc(slot.start)}`, dates: timedDates(slot) }
    : { uid: `${id}-${compactDate(day)}`, dates: allDayDates(day, day) };

/** The first session that has not ended at `now`; relies on sessions being sorted, as the pipeline writes them. */
function nextSessionExport(event: Event, now: Date): Export | null {
  if (!hasSessionDays(event)) return null;
  const today = parisToday(now);
  for (const s of event.sessions) {
    if (!s.start) {
      if (s.date >= today) return dateExport(event.id, s.date, null);
      continue;
    }
    const slot = timedSlot(s.date, s.start, s.end, s.end_date);
    if (slot && slot.finish > now) return dateExport(event.id, s.date, slot);
  }
  return null;
}

/** An event with sessions whose sessions have all ended keeps only the rest of its range; others keep their whole range. */
function rangeStart(event: Event, now: Date): string {
  const today = parisToday(now);
  const end = event.date_end ?? event.date_start;
  return hasSessionDays(event) && event.date_start < today && today <= end ? today : event.date_start;
}

/**
 * Events with sessions export their next session (a session without time on its whole day); single-day
 * events with a valid time get a 2-hour slot. Slots are written in UTC so no VTIMEZONE block is needed.
 * Everything else is an all-day event (DTEND is exclusive).
 */
export function buildIcs(event: Event, now: Date = new Date()): string {
  const end = event.date_end ?? event.date_start;
  const { uid, dates } =
    nextSessionExport(event, now) ??
    (end === event.date_start
      ? dateExport(event.id, event.date_start, event.time ? timedSlot(event.date_start, event.time) : null)
      : { uid: event.id, dates: allDayDates(rangeStart(event, now), end) });

  const location = [event.location, event.address].filter(Boolean).join(", ");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Agenda Rouen//FR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${uid}@agenda-rouen`,
    `DTSTAMP:${compactUtc(now)}`,
    ...dates,
    `SUMMARY:${escapeText(event.title)}`,
    location && `LOCATION:${escapeText(location)}`,
    event.description && `DESCRIPTION:${escapeText(event.description)}`,
    event.urls[0] && `URL:${event.urls[0]}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean) as string[];

  return lines.map(fold).join("\r\n") + "\r\n";
}
