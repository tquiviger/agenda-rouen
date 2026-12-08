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

function shorten(text: string): string {
  if (text.length <= DETAILS_MAX_CHARS) return text;
  const cut = text.slice(0, DETAILS_MAX_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Link prefilling a Google Calendar entry with what the .ics export writes (`eventExports`), at `time` on `today`
 * in Paris as `useNow` gives them; without `time` (prerendered page) nothing today counts as over.
 */
export function googleCalendarUrl(event: Event, { today, time }: { today: string; time: string }): string {
  const clock = time || "00:00";
  const now = new Date(`${today}T${clock}:00${parisOffset(today, clock)}`);
  const [{ dates, place }] = eventExports(event, now);
  const params = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates: googleDates(dates) });
  if ("slot" in dates) params.set("ctz", "Europe/Paris");
  const location = placeText(place);
  if (location) params.set("location", location);
  const details = [event.description && shorten(event.description), event.urls[0]].filter(Boolean).join("\n\n");
  if (details) params.set("details", details);
  return `https://calendar.google.com/calendar/render?${params}`;
}
