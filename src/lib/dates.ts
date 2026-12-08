/** Today's date in Europe/Paris as YYYY-MM-DD. Builds run in UTC, so `new Date()` alone is off around midnight. */
export function parisToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(now);
}

const PARIS_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Now in Europe/Paris to the minute, as "YYYY-MM-DDTHH:MM". */
export function parisNow(now: Date = new Date()): string {
  return `${parisToday(now)}T${PARIS_TIME.format(now)}`;
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Days the window spans from the build day (see GLOSSARY.md). */
export const WINDOW_DAYS = 30;

/** Last day covered by a window that starts on `today` and spans `days` days. */
export const windowLastDay = (window: { today: string; days: number }) => addDays(window.today, window.days - 1);

/** "24/03/2026" -> "2026-03-24", or null if malformed. */
export function parseFrDate(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return isValidIsoDate(iso) ? iso : null;
}

/** Accepts "YYYY-MM-DD..." (ISO date or datetime) and returns the date part, or null. */
export function isoDatePart(value: string | null | undefined): string | null {
  if (!value) return null;
  const iso = value.slice(0, 10);
  return isValidIsoDate(iso) ? iso : null;
}

export function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

function offsetAt(instant: Date): string {
  const name = new Intl.DateTimeFormat("en", { timeZone: "Europe/Paris", timeZoneName: "longOffset" })
    .formatToParts(instant)
    .find((p) => p.type === "timeZoneName")?.value;
  return name?.replace("GMT", "") || "+00:00";
}

/**
 * Europe/Paris UTC offset ("+01:00" or "+02:00") in effect at a local wall-clock time, which matters
 * on the two daylight-saving change days. A time skipped by the spring change gets the winter offset.
 */
export function parisOffset(isoDate: string, time = "12:00"): string {
  for (const candidate of ["+02:00", "+01:00"]) {
    if (offsetAt(new Date(`${isoDate}T${time}:00${candidate}`)) === candidate) return candidate;
  }
  return "+01:00";
}
