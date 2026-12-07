import { addDays, parisOffset } from "./dates";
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

/** DTSTART/DTEND in UTC for a timed slot, or null if the time can't be resolved (bad format, old browser). */
function timedSlot(day: string, time: string): string[] | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  try {
    const start = new Date(`${day}T${time}:00${parisOffset(day, time)}`);
    const finish = new Date(start.getTime() + DEFAULT_DURATION_HOURS * 3_600_000);
    return [`DTSTART:${compactUtc(start)}`, `DTEND:${compactUtc(finish)}`];
  } catch {
    // Intl "longOffset" throws a RangeError on Safari < 15.4.
    return null;
  }
}

/**
 * Single-day events with a valid time get a 2-hour slot, written in UTC so no VTIMEZONE block is needed.
 * Everything else is an all-day event (DTEND is exclusive).
 */
export function buildIcs(event: Event, now: Date = new Date()): string {
  const end = event.date_end ?? event.date_start;
  const slot = event.time && end === event.date_start ? timedSlot(event.date_start, event.time) : null;
  const dates = slot ?? [
    `DTSTART;VALUE=DATE:${compactDate(event.date_start)}`,
    `DTEND;VALUE=DATE:${compactDate(addDays(end, 1))}`,
  ];

  const location = [event.location, event.address].filter(Boolean).join(", ");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Agenda Rouen//FR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${event.id}@agenda-rouen`,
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
