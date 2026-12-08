import { addDays, parisNow, parisOffset } from "./dates";
import { compactDate, eventExports, placeText, type ExportDates } from "./ics";
import type { Event } from "./types";

const DETAILS_MAX_CHARS = 300;

/** Paris wall-clock time, read with `ctz`: no UTC conversion to get wrong around DST. */
const parisLocal = (date: Date) => `${parisNow(date).replace(/[-:]/g, "")}00`;

/** All-day ranges end on the day after, as in the .ics export. */
const googleDates = (dates: ExportDates) =>
  "slot" in dates
    ? `${parisLocal(dates.slot.start)}/${parisLocal(dates.slot.finish)}`
    : `${compactDate(dates.first)}/${compactDate(addDays(dates.last, 1))}`;

/**
 * The `useNow` clock as an instant, for the link rendered before any click (render must not read the device clock).
 * Without `time` the start of `today`; when the offset cannot be read (Safari < 15.4), the start of `today` in UTC
 * (1 or 2 am in Paris). Either way next to nothing today is over yet. The click handler replaces that link with one built at the real instant.
 */
export function clockInstant({ today, time }: { today: string; time: string }): Date {
  const clock = time || "00:00";
  try {
    return new Date(`${today}T${clock}:00${parisOffset(today, clock)}`);
  } catch {
    return new Date(`${today}T00:00:00Z`);
  }
}

/** Cut on code points, so an emoji is never split. */
function shorten(text: string): string {
  const chars = Array.from(text);
  if (chars.length <= DETAILS_MAX_CHARS) return text;
  const cut = chars.slice(0, DETAILS_MAX_CHARS).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Google shows `details` as HTML. */
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Link prefilling a Google Calendar entry with what the .ics export writes at `now` (`eventExports`). */
export function googleCalendarUrl(event: Event, now: Date = new Date()): string {
  const [{ dates, place }] = eventExports(event, now);
  const params = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates: googleDates(dates) });
  if ("slot" in dates) params.set("ctz", "Europe/Paris");
  const location = placeText(place);
  if (location) params.set("location", location);
  const details = [event.description && escapeHtml(shorten(event.description)), event.urls[0]].filter(Boolean).join("\n\n");
  if (details) params.set("details", details);
  return `https://calendar.google.com/calendar/render?${params}`;
}
