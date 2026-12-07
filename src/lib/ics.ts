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

/**
 * Single-day events with a time get a 2-hour slot, written in UTC so no VTIMEZONE block is needed.
 * Everything else is an all-day event (DTEND is exclusive).
 */
export function buildIcs(event: Event, now: Date = new Date()): string {
  const end = event.date_end ?? event.date_start;
  const timed = event.time && end === event.date_start;

  let dates: string[];
  if (timed) {
    const start = new Date(`${event.date_start}T${event.time}:00${parisOffset(event.date_start)}`);
    const finish = new Date(start.getTime() + DEFAULT_DURATION_HOURS * 3_600_000);
    dates = [`DTSTART:${compactUtc(start)}`, `DTEND:${compactUtc(finish)}`];
  } else {
    dates = [
      `DTSTART;VALUE=DATE:${compactDate(event.date_start)}`,
      `DTEND;VALUE=DATE:${compactDate(addDays(end, 1))}`,
    ];
  }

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
