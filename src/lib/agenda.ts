import { addDays } from "./dates";
import type { Category, Event } from "./types";

/** Events lasting longer than this (expos, weekly classes) are listed apart from the day-by-day agenda. */
export const LONG_RUNNING_DAYS = 7;

export type DateFilter = "all" | "today" | "tomorrow" | "weekend" | "week";

export const DATE_FILTERS: { value: DateFilter; label: string }[] = [
  { value: "all", label: "Tout" },
  { value: "today", label: "Aujourd'hui" },
  { value: "tomorrow", label: "Demain" },
  { value: "weekend", label: "Ce week-end" },
  { value: "week", label: "7 jours" },
];

export interface Filters {
  date: DateFilter;
  category: Category | null;
  query: string;
}

export interface DayGroup {
  day: string;
  events: Event[];
}

const endOf = (e: Event) => e.date_end ?? e.date_start;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** 0 = Sunday ... 6 = Saturday */
function weekday(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

/** Inclusive [from, to] range for a date filter; `to` is null for an open range. */
export function dateRange(filter: DateFilter, today: string): { from: string; to: string | null } {
  switch (filter) {
    case "all":
      return { from: today, to: null };
    case "today":
      return { from: today, to: today };
    case "tomorrow": {
      const tomorrow = addDays(today, 1);
      return { from: tomorrow, to: tomorrow };
    }
    case "week":
      return { from: today, to: addDays(today, 6) };
    case "weekend": {
      const dow = weekday(today);
      if (dow === 6) return { from: today, to: addDays(today, 1) };
      if (dow === 0) return { from: today, to: today };
      const saturday = addDays(today, 6 - dow);
      return { from: saturday, to: addDays(saturday, 1) };
    }
  }
}

export function isLongRunning(e: Event): boolean {
  return daysBetween(e.date_start, endOf(e)) > LONG_RUNNING_DAYS;
}

/** Lowercase, accents stripped: "Théâtre" matches "theatre". */
export function normalizeText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

function matchesQuery(e: Event, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  return normalizeText(`${e.title} ${e.location} ${e.description}`).includes(normalizedQuery);
}

/** Events overlapping the date filter and matching the query, ignoring the category filter. */
export function filterByDateAndQuery(events: Event[], filters: Omit<Filters, "category">, today: string): Event[] {
  const { from, to } = dateRange(filters.date, today);
  const query = normalizeText(filters.query);
  return events.filter(
    (e) => endOf(e) >= from && (to === null || e.date_start <= to) && matchesQuery(e, query),
  );
}

export function countByCategory(events: Event[]): Partial<Record<Category, number>> {
  const counts: Partial<Record<Category, number>> = {};
  for (const e of events) counts[e.category] = (counts[e.category] ?? 0) + 1;
  return counts;
}

const byTimeThenTitle = (a: Event, b: Event) =>
  (a.time || "99").localeCompare(b.time || "99") || a.title.localeCompare(b.title, "fr");

/**
 * Splits filtered events into a day-by-day agenda and a list of long-running events.
 * Events that started before the range are listed on its first day.
 */
export function buildAgenda(
  events: Event[],
  filters: Filters,
  today: string,
): { days: DayGroup[]; longRunning: Event[]; total: number } {
  const { from } = dateRange(filters.date, today);
  const visible = filterByDateAndQuery(events, filters, today).filter(
    (e) => !filters.category || e.category === filters.category,
  );

  const longRunning = visible
    .filter(isLongRunning)
    .sort((a, b) => endOf(a).localeCompare(endOf(b)) || a.title.localeCompare(b.title, "fr"));

  const byDay = new Map<string, Event[]>();
  for (const e of visible) {
    if (isLongRunning(e)) continue;
    const day = e.date_start < from ? from : e.date_start;
    byDay.set(day, [...(byDay.get(day) ?? []), e]);
  }
  const days = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, dayEvents]) => ({ day, events: dayEvents.sort(byTimeThenTitle) }));

  return { days, longRunning, total: visible.length };
}

/** Keeps whole days until `limit` events are reached, cutting the last day if needed. */
export function limitDays(days: DayGroup[], limit: number): { days: DayGroup[]; hidden: number } {
  const result: DayGroup[] = [];
  let shown = 0;
  let total = 0;
  for (const group of days) {
    total += group.events.length;
    if (shown >= limit) continue;
    const events = group.events.slice(0, limit - shown);
    shown += events.length;
    result.push({ day: group.day, events });
  }
  return { days: result, hidden: total - shown };
}

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" });

const DAY_HEADING = dateFormat({ weekday: "long", day: "numeric", month: "long" });
const DAY_HEADING_YEAR = dateFormat({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const SHORT_DATE = dateFormat({ day: "numeric", month: "short" });
const SHORT_DATE_YEAR = dateFormat({ day: "numeric", month: "short", year: "numeric" });
const LONG_DATE = dateFormat({ weekday: "long", day: "numeric", month: "long" });

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const sameYear = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4);

/** "Aujourd'hui", "Demain", "Samedi 12 décembre" (with the year if not the current one). */
export function formatDayHeading(day: string, today: string): string {
  if (day === today) return "Aujourd'hui";
  if (day === addDays(today, 1)) return "Demain";
  return capitalize((sameYear(day, today) ? DAY_HEADING : DAY_HEADING_YEAR).format(toDate(day)));
}

/** "12 déc." or "12 déc. 2027". */
export function formatShortDate(day: string, today: string): string {
  return (sameYear(day, today) ? SHORT_DATE : SHORT_DATE_YEAR).format(toDate(day));
}

/** Full human description of when an event happens, for the detail view. */
export function formatWhen(e: Event, today: string): string {
  const end = endOf(e);
  if (end === e.date_start) {
    const day = capitalize(LONG_DATE.format(toDate(e.date_start)));
    const withYear = sameYear(e.date_start, today) ? day : `${day} ${e.date_start.slice(0, 4)}`;
    return e.time ? `${withYear} à ${e.time.replace(":", "h")}` : withYear;
  }
  // Already running (JDS "Jusqu'au" events carry the build day as a placeholder start).
  if (e.date_start <= today) return `Jusqu'au ${formatShortDate(end, today)}`;
  return `Du ${formatShortDate(e.date_start, today)} au ${formatShortDate(end, today)}`;
}

/** "Derniers jours" when a long-running event ends within 3 days, else "Jusqu'au 31 déc.". */
export function formatUntil(e: Event, today: string): string {
  const end = endOf(e);
  if (daysBetween(today, end) <= 3) return "Derniers jours";
  return `Jusqu'au ${formatShortDate(end, today)}`;
}
