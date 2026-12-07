import { addDays } from "./dates";
import type { Category, Event } from "./types";

/** Events lasting longer than this (expos, weekly classes) live in the "En cours" tab. */
export const LONG_RUNNING_DAYS = 7;

/** Hero + carousel; the rest of a tab goes to a list section. */
export const FEATURED_COUNT = 13;

export type Tab = "today" | "weekend" | "upcoming" | "ongoing";

export const TABS: { value: Tab; label: string }[] = [
  { value: "today", label: "Aujourd'hui" },
  { value: "weekend", label: "Week-end" },
  { value: "upcoming", label: "À venir" },
  { value: "ongoing", label: "En cours" },
];

export interface Filters {
  category: Category | null;
  query: string;
}

export interface Section {
  id: string;
  title: string;
  events: Event[];
}

export interface TabContent {
  /** First is the hero, the others the carousel. */
  featured: Event[];
  sections: Section[];
  total: number;
}

const endOf = (e: Event) => e.date_end ?? e.date_start;
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}

/** 0 = Sunday ... 6 = Saturday */
const weekday = (iso: string) => toDate(iso).getUTCDay();

export const mondayOf = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));
export const sundayOf = (iso: string) => addDays(mondayOf(iso), 6);

/** Inclusive range of the coming (or current) weekend. */
export function weekendRange(today: string): { from: string; to: string } {
  const dow = weekday(today);
  if (dow === 6) return { from: today, to: addDays(today, 1) };
  if (dow === 0) return { from: today, to: today };
  const saturday = addDays(today, 6 - dow);
  return { from: saturday, to: addDays(saturday, 1) };
}

export function isLongRunning(e: Event): boolean {
  return daysBetween(e.date_start, endOf(e)) > LONG_RUNNING_DAYS;
}

/** Lowercase, accents stripped: "Théâtre" matches "theatre". */
export function normalizeText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** Not ended yet, and matching the category and search query. */
export function visibleEvents(events: Event[], filters: Filters, today: string): Event[] {
  const query = normalizeText(filters.query);
  return events.filter(
    (e) =>
      endOf(e) >= today &&
      (!filters.category || e.category === filters.category) &&
      (!query || normalizeText(`${e.title} ${e.location} ${e.description}`).includes(query)),
  );
}

const overlaps = (e: Event, from: string, to: string) => e.date_start <= to && endOf(e) >= from;

/** The day an event shows up under, given it is not listed before `from`. */
export const effectiveDay = (e: Event, from: string) => (e.date_start < from ? from : e.date_start);

function byDate(from: string) {
  return (a: Event, b: Event) =>
    effectiveDay(a, from).localeCompare(effectiveDay(b, from)) ||
    (a.time || "99").localeCompare(b.time || "99") ||
    a.title.localeCompare(b.title, "fr");
}

const byEndDate = (a: Event, b: Event) => endOf(a).localeCompare(endOf(b)) || a.title.localeCompare(b.title, "fr");

/** Events strictly after the current week, which the "À venir" tab shows. */
export function upcomingEvents(events: Event[], filters: Filters, today: string): Event[] {
  const sunday = sundayOf(today);
  return visibleEvents(events, filters, today)
    .filter((e) => !isLongRunning(e) && e.date_start > sunday)
    .sort(byDate(today));
}

/** Categories that make a weak cover (recurring classes, misc). */
const LOW_KEY_CATEGORIES = new Set<Category>(["ateliers", "autre"]);

/** Sources flag these in the title ("COMPLET | Atelier…", "ANNULÉ - Concert…"). */
const UNAVAILABLE = /\b(complet|annul[ée])/i;

/**
 * Moves the best cover candidate first: available, with an image and a headline category;
 * else available with an image. Otherwise the order is kept.
 */
export function withHeroFirst(list: Event[]): Event[] {
  const candidate = (e: Event) => e.image_url && !UNAVAILABLE.test(e.title);
  const strong = list.findIndex((e) => candidate(e) && !LOW_KEY_CATEGORIES.has(e.category));
  const pick = strong >= 0 ? strong : list.findIndex(candidate);
  if (pick <= 0) return list;
  return [list[pick], ...list.slice(0, pick), ...list.slice(pick + 1)];
}

export function buildTab(events: Event[], tab: Tab, filters: Filters, today: string): TabContent {
  const visible = visibleEvents(events, filters, today);
  const short = visible.filter((e) => !isLongRunning(e));
  const sunday = sundayOf(today);

  if (tab === "ongoing") {
    const list = withHeroFirst(visible.filter(isLongRunning).sort(byEndDate));
    return withOverflow(list, [], "Toutes les expositions et événements en cours");
  }

  if (tab === "upcoming") {
    const list = upcomingEvents(events, filters, today);
    const [first, ...rest] = withHeroFirst(list);
    const byWeek = new Map<string, Event[]>();
    for (const e of rest) {
      const monday = mondayOf(e.date_start);
      byWeek.set(monday, [...(byWeek.get(monday) ?? []), e]);
    }
    const sections = [...byWeek.entries()].map(([monday, weekEvents]) => ({
      id: `week-${monday}`,
      title: `Semaine du ${formatShortDate(monday, today)}`,
      events: weekEvents,
    }));
    return { featured: first ? [first] : [], sections, total: list.length };
  }

  const { from, to } = tab === "today" ? { from: today, to: today } : weekendRange(today);
  const list = withHeroFirst(short.filter((e) => overlaps(e, from, to)).sort(byDate(from)));
  const inTab = new Set(list);
  const restOfWeek = short.filter((e) => !inTab.has(e) && overlaps(e, today, sunday)).sort(byDate(today));
  const later = restOfWeek.length
    ? [{ id: "week", title: tab === "today" ? "Plus tard cette semaine" : "Cette semaine", events: restOfWeek }]
    : [];
  return withOverflow(list, later, tab === "today" ? "Aussi aujourd'hui" : "Aussi ce week-end");
}

function withOverflow(list: Event[], sections: Section[], overflowTitle: string): TabContent {
  const overflow = list.slice(FEATURED_COUNT);
  return {
    featured: list.slice(0, FEATURED_COUNT),
    sections: overflow.length ? [{ id: "more", title: overflowTitle, events: overflow }, ...sections] : sections,
    total: list.length,
  };
}

/** Keeps whole sections until `limit` events are reached, cutting the last one if needed. */
export function limitSections(sections: Section[], limit: number): { sections: Section[]; hidden: number } {
  const result: Section[] = [];
  let shown = 0;
  let total = 0;
  for (const section of sections) {
    total += section.events.length;
    if (shown >= limit) continue;
    const events = section.events.slice(0, limit - shown);
    shown += events.length;
    result.push({ ...section, events });
  }
  return { sections: result, hidden: total - shown };
}

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" });

const SHORT_DATE = dateFormat({ day: "numeric", month: "short" });
const SHORT_DATE_YEAR = dateFormat({ day: "numeric", month: "short", year: "numeric" });
const LONG_DATE = dateFormat({ weekday: "long", day: "numeric", month: "long" });
const DOW = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const sameYear = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4);

/** "12 déc." or "12 déc. 2027". */
export function formatShortDate(day: string, today: string): string {
  return (sameYear(day, today) ? SHORT_DATE : SHORT_DATE_YEAR).format(toDate(day));
}

export const dayOfWeek = (day: string) => DOW[weekday(day)];
export const dayOfMonth = (day: string) => String(toDate(day).getUTCDate());

/** "Derniers jours" when a long-running event ends within 3 days, else "Jusqu'au 31 déc.". */
export function formatUntil(e: Event, today: string): string {
  const end = endOf(e);
  if (daysBetween(today, end) <= 3) return "Derniers jours";
  return `Jusqu'au ${formatShortDate(end, today)}`;
}

/** Short label above titles: "Aujourd'hui · 18h00", "Sam 12 · 20h00", "Mer 16 déc.", "Jusqu'au 30 déc.". */
export function formatKicker(e: Event, today: string): string {
  if (isLongRunning(e)) return formatUntil(e, today);
  const day = effectiveDay(e, today);
  let label: string;
  if (day === today) label = "Aujourd'hui";
  else if (day === addDays(today, 1)) label = "Demain";
  else if (day <= sundayOf(today)) label = `${dayOfWeek(day)} ${dayOfMonth(day)}`;
  else label = `${dayOfWeek(day)} ${formatShortDate(day, today)}`;
  const singleDay = endOf(e) === e.date_start;
  return e.time && singleDay ? `${label} · ${e.time.replace(":", "h")}` : label;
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
