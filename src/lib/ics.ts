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

/** A timed session's slot, or the day of a session without time. */
type NextSession = { slot: Slot; day?: undefined } | { slot?: undefined; day: string };

/** The first session that has not ended at `now`; relies on sessions being sorted, as the pipeline writes them. */
function nextSession(event: Event, now: Date): NextSession | null {
  if (!hasSessionDays(event)) return null;
  const today = parisToday(now);
  for (const s of event.sessions) {
    if (!s.start) {
      if (s.date >= today) return { day: s.date };
      continue;
    }
    const slot = timedSlot(s.date, s.start, s.end, s.end_date);
    if (slot && slot.finish > now) return { slot };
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
  const session = nextSession(event, now);
  const slot = session ? session.slot : event.time && end === event.date_start ? timedSlot(event.date_start, event.time) : null;
  // Calendars replace an entry with the same UID: each exported session needs its own.
  const uid = session?.slot
    ? `${event.id}-${compactUtc(session.slot.start)}`
    : session?.day
      ? `${event.id}-${compactDate(session.day)}`
      : event.id;
  const dates = slot
    ? [`DTSTART:${compactUtc(slot.start)}`, `DTEND:${compactUtc(slot.finish)}`]
    : [
        `DTSTART;VALUE=DATE:${compactDate(session?.day ?? rangeStart(event, now))}`,
        `DTEND;VALUE=DATE:${compactDate(addDays(session?.day ?? end, 1))}`,
      ];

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
