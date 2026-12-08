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
 * The instant `useNow` gives, so both calendar exports pick the same session as the detail. Without `time` it is the
 * start of `today`: nothing today is over yet.
 */
export function clockInstant({ today, time }: { today: string; time: string }): Date {
  const clock = time || "00:00";
  try {
    return new Date(`${today}T${clock}:00${parisOffset(today, clock)}`);
  } catch {
    // Intl "longOffset" throws a RangeError on Safari < 15.4; this runs during render, so never throw.
    return new Date(`${today}T${clock}:00+01:00`);
  }
}

function shorten(text: string): string {
  if (text.length <= DETAILS_MAX_CHARS) return text;
  const cut = text.slice(0, DETAILS_MAX_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Link prefilling a Google Calendar entry with what the .ics export writes (`eventExports`) at `clock`. */
export function googleCalendarUrl(event: Event, clock: { today: string; time: string }): string {
  const [{ dates, place }] = eventExports(event, clockInstant(clock));
  const params = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates: googleDates(dates) });
  if ("slot" in dates) params.set("ctz", "Europe/Paris");
  const location = placeText(place);
  if (location) params.set("location", location);
  const details = [event.description && shorten(event.description), event.urls[0]].filter(Boolean).join("\n\n");
  if (details) params.set("details", details);
  return `https://calendar.google.com/calendar/render?${params}`;
}
