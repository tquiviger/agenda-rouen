import { isSpreadOut } from "./continuity";
import { addDays, daysBetween } from "./dates";
import { comparable, sentences, squash } from "./hook";
import { showsWhole } from "./images";
import { isOverAt } from "./over";
import { searchText } from "./text";
import { SECTORS, type Category, type Event, type Place, type Sector, type Session } from "./types";

/** Hero + carousel; the rest of a tab goes to a list section. */
export const FEATURED_COUNT = 13;

export type Tab = "today" | "weekend" | "upcoming" | "ongoing" | "saved";

/** Period tabs; "saved" (Mes sorties) is added by the page, its label shows the count. */
export const TABS: { value: Exclude<Tab, "saved">; label: string }[] = [
  { value: "today", label: "Aujourd'hui" },
  { value: "weekend", label: "Week-end" },
  { value: "upcoming", label: "À venir" },
  { value: "ongoing", label: "En cours" },
];

export interface Filters {
  category: Category | null;
  query: string;
  /** Only events known to be free; unknown ones are left out. */
  free: boolean;
  /** Only events with a place in this sector (see `inSector`); events without sector are left out. */
  sector: Sector | null;
}

/** No filter: what a visitor sees on arrival. */
export const NO_FILTERS: Filters = { category: null, query: "", free: false, sector: null };

export interface Section {
  id: string;
  title: string;
  events: Event[];
  /** Events that started earlier are shown under this day (see `effectiveDay`). */
  from: string;
  /** Lists several days: its rows go under a heading per day (see `dayGroups`). */
  byDay: boolean;
}

export interface TabContent {
  /** First is the hero, the others the carousel. */
  featured: Event[];
  featuredFrom: string;
  sections: Section[];
  total: number;
}

const unique = <T,>(values: T[]) => [...new Set(values)];
export const endOf = (e: Event) => e.date_end ?? e.date_start;
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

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

/** Duration rule, used for events whose source gives no continuity flag. */
export const isLongRunning = (e: Event) => isSpreadOut(e.date_start, endOf(e));

/** The build's continuity flag (events listing several sessions), else the duration rule. */
export const isContinuous = (e: Event) => e.continuous ?? isLongRunning(e);

type WithSessionDays = Event & { sessions: Session[] };

/** An event with sessions: shown at the days of its sessions rather than over its whole date range. */
export const hasSessionDays = (e: Event): e is WithSessionDays => e.continuous === false && !!e.sessions?.length;

const sessionsOn = (e: Event, day: string) => e.sessions?.filter((s) => s.date === day) ?? [];

/** Flagged continuous by the build from its sessions, and today is among the days they cover. */
const hasTodayStatus = (e: Event, today: string): e is WithSessionDays =>
  e.continuous === true && !!e.sessions?.length && !!e.sessions_until && today <= e.sessions_until && isOngoing(e, today);

/** Continuous and already started: what the "En cours" tab lists. */
export const isOngoing = (e: Event, today: string) => isContinuous(e) && e.date_start <= today;

/** What is left of an event at `time` on `today`, null once over. Without `time` (the prerendered page), nothing is over. */
function remaining(e: Event, today: string, time: string): Event | null {
  if (!time) return e;
  if (hasSessionDays(e)) {
    if (!e.sessions.some((s) => s.date === today && isOverAt(s, time))) return e;
    const sessions = e.sessions.filter((s) => s.date !== today || !isOverAt(s, time));
    return sessions.length ? { ...e, sessions } : null;
  }
  if (e.date_start !== today || endOf(e) !== today) return e;
  // An event with a single session (no continuity flag) keeps it; merged with another source, its time may differ.
  const slot = e.sessions?.find((s) => s.date === today) ?? { start: e.time, end: "" };
  return isOverAt(slot, time) ? null : e;
}

/**
 * The event `id` as it stands at `time` on `today` (for a detail left open), null when unknown or over. With `sector`,
 * an event with sessions keeps those held there, as its row does; all of them when none is.
 */
export function eventAt(events: Event[], id: string, today: string, time: string, sector: Sector | null = null): Event | null {
  const e = events.find((x) => x.id === id);
  const notOver = e && remaining(e, today, time);
  return notOver ? (inSector(notOver, sector) ?? notOver) : null;
}

/**
 * Over at `time` on `today`: its last day past, nothing left of it today (the rule of `eventAt`), or, for an event with
 * sessions, no session left from today on (past `sessions_until` they are unknown, so it is not over).
 */
export function isEventOver(e: Event, today: string, time: string): boolean {
  const left = endOf(e) >= today && remaining(e, today, time);
  if (!left) return true;
  if (!hasSessionDays(left) || (left.sessions_until && endOf(left) > left.sessions_until)) return false;
  return !left.sessions.some((s) => s.date >= today);
}

/**
 * What is left of an event in `sector`, null when nothing. An event with sessions keeps only the sessions held
 * there, so its rows and lists follow the first of them in their period (time, place, "+N dates").
 */
function inSector(e: Event, sector: Sector | null): Event | null {
  if (!sector) return e;
  if (!hasSessionDays(e)) return eventSectors(e, "", MAX_DAY).has(sector) ? e : null;
  const sessions = e.sessions.filter((s) => sessionPlace(e, s).sector === sector);
  if (sessions.length === e.sessions.length) return e;
  return sessions.length ? { ...e, sessions } : null;
}

const MAX_DAY = "9999-12-31";

/**
 * Sectors an event is listed under for days `from` to `to`: those of its sessions on these days for an event with
 * sessions; else its own and those of its sessions held elsewhere, whatever their day.
 */
function eventSectors(e: Event, from: string, to: string): Set<Sector | undefined> {
  if (hasSessionDays(e)) {
    return new Set(e.sessions.filter((s) => s.date >= from && s.date <= to).map((s) => sessionPlace(e, s).sector));
  }
  return new Set([e.sector, ...(e.sessions ?? []).map((s) => sessionPlace(e, s).sector)]);
}

const sessionPlaces = (e: Event) => unique(e.sessions?.map((s) => s.location ?? "") ?? []).join(" ");

interface SearchParts {
  head: string;
  places: string;
  tail: string;
}

// By event object of the build: normalized once, not on every keystroke.
const searchParts = new WeakMap<Event, SearchParts>();

/** `shown` is `original` trimmed of sessions (over, or in another sector): only its session places are read from it. */
function matchesSearch(original: Event, shown: Event, query: string): boolean {
  let parts = searchParts.get(original);
  if (!parts) {
    parts = {
      head: searchText(`${original.title} ${original.location}`),
      places: searchText(sessionPlaces(original)),
      tail: searchText(`${original.description} ${original.summary ?? ""}`),
    };
    searchParts.set(original, parts);
  }
  const places = shown === original ? parts.places : searchText(sessionPlaces(shown));
  return [parts.head, places, parts.tail].filter(Boolean).join(" ").includes(query);
}

/**
 * Not ended yet, and matching the sector, the category, the free filter and the search query. With `time` ("HH:MM",
 * Paris), today's events and sessions already over are left out (see `remaining`).
 */
export function visibleEvents(events: Event[], filters: Filters, today: string, time = ""): Event[] {
  const query = searchText(filters.query);
  return events.flatMap((e) => {
    const notOver = remaining(e, today, time);
    const shown = notOver && inSector(notOver, filters.sector);
    if (!shown || endOf(shown) < today) return [];
    if (filters.category && shown.category !== filters.category) return [];
    if (filters.free && shown.free !== true) return [];
    return !query || matchesSearch(e, shown, query) ? [shown] : [];
  });
}

export const overlaps = (e: Event, from: string, to: string) => e.date_start <= to && endOf(e) >= from;

/** The day an event shows up under in a list starting on `from`: its first session day from then on, else max(start, from). */
export function effectiveDay(e: Event, from: string): string {
  if (hasSessionDays(e)) {
    const next = e.sessions.find((s) => s.date >= from);
    if (next) return next.date;
  }
  return e.date_start < from ? from : e.date_start;
}

/** "HH:MM" shown for an event on a given day: its first session that day, else its own time if single-day, else "". */
export function timeOn(e: Event, day: string): string {
  if (hasSessionDays(e)) return e.sessions.find((s) => s.date === day)?.start ?? "";
  return endOf(e) === e.date_start ? e.time : "";
}

const mainPlace = ({ location, address, lat, lng, sector }: Event): Place => ({ location, address, lat, lng, sector });

/** Where a session takes place: its own place in a series over several places, else the event's. */
export const sessionPlace = (e: Event, s: Session): Place =>
  s.location === undefined
    ? mainPlace(e)
    : { location: s.location, address: s.address ?? "", lat: s.lat, lng: s.lng, sector: s.sector };

/** Place shown for an event on a given day: that of its first session that day, else its own. */
export function placeOn(e: Event, day: string): Place {
  const session = hasSessionDays(e) ? e.sessions.find((s) => s.date === day) : undefined;
  return session ? sessionPlace(e, session) : mainPlace(e);
}

export interface Position {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;

/** Haversine distance in km. */
export function distanceKm(a: Position, b: Position): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Km as the crow flies from `origin` to the place of an event's row in a list starting on `from`; null without position. */
export function rowDistance(e: Event, from: string, origin: Position): number | null {
  const { lat, lng } = placeOn(e, effectiveDay(e, from));
  return lat === undefined || lng === undefined ? null : distanceKm(origin, { lat, lng });
}

/** "+2 dates": other session days from today on, counting days rather than sessions. "" when there are none. */
export function formatMoreDates(e: Event, today: string, day: string): string {
  if (!hasSessionDays(e)) return "";
  const otherDays = new Set(e.sessions.filter((s) => s.date >= today && s.date !== day).map((s) => s.date)).size;
  if (otherDays === 0) return "";
  return otherDays === 1 ? "+1 date" : `+${otherDays} dates`;
}

/** "15h00 · +2 dates" for a card shown under `day`; "" when there is neither. */
export function formatTimeAndMoreDates(e: Event, today: string, day: string): string {
  const time = timeOn(e, day);
  return [time && formatTime(time), formatMoreDates(e, today, day)].filter(Boolean).join(" · ");
}

/** List order from `from`: next day, then time (untimed last), then title. */
export function byDate(from: string) {
  // Events without sessions keep sorting by their own time, displayed or not.
  const sortTime = (e: Event, day: string) => (hasSessionDays(e) ? timeOn(e, day) : e.time) || "99";
  return (a: Event, b: Event) => {
    const dayA = effectiveDay(a, from);
    const dayB = effectiveDay(b, from);
    return dayA.localeCompare(dayB) || sortTime(a, dayA).localeCompare(sortTime(b, dayB)) || a.title.localeCompare(b.title, "fr");
  };
}

const byEndDate = (a: Event, b: Event) => endOf(a).localeCompare(endOf(b)) || a.title.localeCompare(b.title, "fr");

/** First day of "À venir": the Monday after the current week. */
export const upcomingFrom = (today: string) => addDays(sundayOf(today), 1);

/** What "À venir" shows: events with a session after this week, others starting after it (continuous ones included). */
export function upcomingEvents(events: Event[], filters: Filters, today: string, time = ""): Event[] {
  const from = upcomingFrom(today);
  return visibleEvents(events, filters, today, time)
    .filter((e) => (hasSessionDays(e) ? e.sessions.some((s) => s.date >= from) : e.date_start >= from))
    .sort(byDate(from));
}

/** Days an event is listed on in "À venir": each of its session days from then on, else its effective day. */
function upcomingDays(e: Event, from: string): string[] {
  if (!hasSessionDays(e)) return [effectiveDay(e, from)];
  return e.sessions.filter((s) => s.date >= from).map((s) => s.date);
}

/** Mondays of the "À venir" week sections an event is listed in. */
const upcomingMondays = (e: Event, from: string) => new Set(upcomingDays(e, from).map(mondayOf));

/** For the "following weeks" teaser: how many events "À venir" holds, and its last listed day. */
export function upcomingSummary(
  events: Event[],
  filters: Filters,
  today: string,
  time = "",
): { count: number; lastDay: string | null } {
  const from = upcomingFrom(today);
  const list = upcomingEvents(events, filters, today, time);
  const lastDay = list.flatMap((e) => upcomingDays(e, from)).sort().at(-1) ?? null;
  return { count: list.length, lastDay };
}

/**
 * Listed for a day range: events with sessions on one of their session days, continuous ones on
 * their opening day (once open, they live in "En cours"), others when they overlap it.
 */
function listedIn(e: Event, from: string, to: string): boolean {
  if (hasSessionDays(e)) return e.sessions.some((s) => s.date >= from && s.date <= to);
  if (isContinuous(e)) return e.date_start >= from && e.date_start <= to;
  return overlaps(e, from, to);
}

/** Categories that make a weak cover (recurring classes, misc). */
const LOW_KEY_CATEGORIES = new Set<Category>(["ateliers", "autre"]);
/** Categories of a night out. */
const LIVELY_CATEGORIES = new Set<Category>(["musique", "spectacles", "festival", "vie-nocturne"]);
/** JDS descriptions stop at 200 characters; OpenAgenda's long ones go past this. */
const LONG_DESCRIPTION_CHARS = 300;

/** Each criterion of `interestScore` outweighs having something to read, which only breaks near-ties. */
const STRONG = 2;
const WEAK = 1;

/**
 * How much an event is worth featuring, shown under `day`; only comparisons between scores mean something. The number
 * of sources is left out: it mostly flags library agendas. So is the hook: the build picks the events to write one for
 * (`featuredIds`) before any is attached, and the page must pick the same ones.
 */
export function interestScore(e: Event, day: string): number {
  let score = 0;
  if (startOn(e, day) >= EVENING_START) score += STRONG;
  if (LIVELY_CATEGORIES.has(e.category)) score += STRONG;
  if (LOW_KEY_CATEGORIES.has(e.category)) score -= STRONG;
  if (e.image_id) score += STRONG;
  if (e.description.length >= LONG_DESCRIPTION_CHARS) score += WEAK;
  return score;
}

/** Sources flag these in the title ("COMPLET | Atelier…", "ANNULÉ - Concert…", "Reporté"), as whole words. */
const UNAVAILABLE = /(^|[^\p{L}])(complet|annul[ée]e?|report[ée]e?)(?![\p{L}])/iu;

/**
 * Individual help and drop-in services, on `comparable` text. Not "accompagnement" alone: guided visits and concerts
 * use it.
 */
const NOT_FEATURED =
  /\b((rendez vous|accompagnement|seances?|lecture|aide)( \w+){0,2} individuel(le)?s?|permanences?|rendez vous numeriques?|aux (devoirs|revisions)|ecrivains? publics?)\b/;

/**
 * Can be the hero or in the carousel; otherwise it is only listed. The title and the description's first sentence are
 * read: further on, long descriptions mention a "permanence billetterie" or "places individuelles". A line break ends
 * that sentence too: sources put a heading or a practical line without a full stop.
 */
export const isFeaturable = (e: Event): boolean => {
  const firstLine = e.description.split("\n").find((line) => line.trim()) ?? "";
  return !NOT_FEATURED.test(comparable(`${e.title} ${sentences(squash(firstLine))[0] ?? ""}`));
};

/** What the hero can show: its own image (the category placeholder never counts), and available. */
const isCover = (e: Event) => !!e.image_id && !UNAVAILABLE.test(e.title);

interface Featuring {
  /** The hero, then the carousel in list order. */
  featured: Event[];
  /** The others, in list order. */
  rest: Event[];
}

/**
 * Splits `list`, in display order from `from`, into its featured events and the rest. Equal scores go to the first in
 * list order (in En cours, the one ending first). The carousel and the rest keep list order. Without any cover, the
 * best scored events are featured in list order.
 */
function featuring(
  list: Event[],
  from: string,
  { count = FEATURED_COUNT, preferred }: { count?: number; preferred?: (e: Event) => boolean } = {},
): Featuring {
  const ranked = list
    .map((e, index) => ({ e, index, score: interestScore(e, effectiveDay(e, from)) }))
    .filter(({ e }) => isFeaturable(e))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  // Tried in turn, the first one some event passes picks the hero. A low-key event open today stays behind a
  // headline exhibition closed today: its score alone could not, as `preferred` wins over any score. A landscape
  // image fills the hero frame, so it wins over `preferred` too; a poster leads only when no tier has a landscape one.
  const coverTiers = preferred
    ? [(e: Event) => preferred(e) && isCover(e) && !LOW_KEY_CATEGORIES.has(e.category), isCover]
    : [isCover];
  const heroTiers = [...coverTiers.map((tier) => (e: Event) => tier(e) && !showsWhole(e)), ...coverTiers];
  const hero = heroTiers.map((tier) => ranked.find(({ e }) => tier(e))).find(Boolean);
  const carousel = ranked
    .filter((r) => r !== hero)
    .slice(0, hero ? count - 1 : count)
    .sort((a, b) => a.index - b.index);
  const featured = [...(hero ? [hero] : []), ...carousel].map(({ e }) => e);
  const picked = new Set(featured);
  return { featured, rest: list.filter((e) => !picked.has(e)) };
}

/** Saved events ("Mes sorties") not over yet, by date. Ids missing from `events` are ignored. */
export function savedEvents(events: Event[], ids: ReadonlySet<string>, filters: Filters, today: string, time = ""): Event[] {
  return visibleEvents(events.filter((e) => ids.has(e.id)), filters, today, time).sort(byDate(today));
}

/** Sectors the tab would list something in, the other filters applied (`filters.sector` is ignored): the sector chips offered. */
export function tabSectors(
  events: Event[],
  tab: Tab,
  filters: Filters,
  today: string,
  time = "",
  options: TabOptions = {},
): Sector[] {
  const content = buildTab(events, tab, { ...filters, sector: null }, today, time, options);
  // Days whose sessions list an event in the tab: Aujourd'hui (except with Ce soir) and Week-end also list the rest of the week.
  const day = (tab === "upcoming" && options.day) || (tab === "today" && options.evening && today);
  const [from, to] = day
    ? [day, day]
    : tab === "upcoming"
      ? [upcomingFrom(today), MAX_DAY]
      : tab === "saved"
        ? ["", MAX_DAY]
        : [today, sundayOf(today)];
  const found = new Set(
    [...content.featured, ...content.sections.flatMap((s) => s.events)].flatMap((e) => [...eventSectors(e, from, to)]),
  );
  return SECTORS.filter((sector) => found.has(sector));
}

export interface TabOptions {
  /** Ids saved in "Mes sorties". */
  savedIds?: ReadonlySet<string>;
  /** "À venir" only: the day picked in its strip (see `dayStrip`), shown instead of the weeks. */
  day?: string | null;
  /** Aujourd'hui only: "Ce soir", what starts from `EVENING_START` on (see `eveningEvents`). */
  evening?: boolean;
}

/** `time` is now in Paris ("HH:MM"): what is already over today is left out. */
export function buildTab(
  events: Event[],
  tab: Tab,
  filters: Filters,
  today: string,
  time = "",
  { savedIds = new Set(), day = null, evening = false }: TabOptions = {},
): TabContent {
  if (tab === "saved") {
    const list = savedEvents(events, savedIds, filters, today, time);
    const sections = list.length ? [{ id: "saved", title: "Mes sorties", events: list, from: today, byDay: true }] : [];
    return { featured: [], featuredFrom: today, sections, total: list.length };
  }

  const visible = visibleEvents(events, filters, today, time);
  const sunday = sundayOf(today);

  if (tab === "ongoing") {
    const list = visible.filter((e) => isOngoing(e, today)).sort(byEndDate);
    return withOverflow(list, today, [], "Toutes les expositions et événements en cours", {
      preferred: (e) => hasTodayStatus(e, today) && sessionsOn(e, today).length > 0,
    });
  }

  if (tab === "upcoming" && day) {
    // Aujourd'hui's rules for that day; what is over is still judged at `today` and `time`.
    return withOverflow(listedOn(visible, day).sort(byDate(day)), day, [], "Aussi ce jour-là");
  }

  if (tab === "upcoming") {
    const from = upcomingFrom(today);
    const list = upcomingEvents(events, filters, today, time);
    const [first] = featuring(list, from, { count: 1 }).featured;
    const heroWeek = first && mondayOf(effectiveDay(first, from));
    const byWeek = new Map<string, Event[]>();
    for (const e of list) {
      for (const monday of upcomingMondays(e, from)) {
        if (e.id === first?.id && monday === heroWeek) continue;
        byWeek.set(monday, [...(byWeek.get(monday) ?? []), e]);
      }
    }
    const sections = [...byWeek.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monday, weekEvents]) => ({
        id: `week-${monday}`,
        title: `Semaine du ${formatShortDate(monday, today)}`,
        events: [...weekEvents].sort(byDate(monday)),
        from: monday,
        byDay: true,
      }));
    return { featured: first ? [first] : [], featuredFrom: from, sections, total: list.length };
  }

  if (tab === "today" && evening) {
    return withOverflow(eveningEvents(visible, today).sort(byDate(today)), today, [], "Aussi ce soir");
  }

  const { from, to } = tab === "today" ? { from: today, to: today } : weekendRange(today);
  const list = visible.filter((e) => listedIn(e, from, to)).sort(byDate(from));
  const inTab = new Set(list);
  const restOfWeek = visible.filter((e) => !inTab.has(e) && listedIn(e, today, sunday)).sort(byDate(today));
  const later = restOfWeek.length
    ? [
        {
          id: REST_OF_WEEK,
          title: tab === "today" ? "Plus tard cette semaine" : "Cette semaine",
          events: restOfWeek,
          from: today,
          byDay: true,
        },
      ]
    : [];
  // The weekend overflow spans Saturday and Sunday, but only Sunday once it is Sunday.
  return withOverflow(list, from, later, tab === "today" ? "Aussi aujourd'hui" : "Aussi ce week-end", { byDay: from !== to });
}

/** "HH:MM" of an event's first session on `day`, else its time when single-day; "" when unknown. */
function startOn(e: Event, day: string): string {
  // As in `remaining`: a merged event's own time may differ from its session's.
  return e.sessions?.find((s) => s.date === day)?.start ?? timeOn(e, day);
}

/** "HH:MM" from which a session counts as "Ce soir". */
const EVENING_START = "18:00";

/**
 * Today's events starting from `EVENING_START` on; untimed and continuous ones are left out, even when open late. An
 * event with sessions keeps only today's evening ones, so its row shows the first of them (time, place).
 */
function eveningEvents(visible: Event[], today: string): Event[] {
  return visible.flatMap((e) => {
    if (isContinuous(e) || !listedIn(e, today, today)) return [];
    if (!hasSessionDays(e)) return startOn(e, today) >= EVENING_START ? [e] : [];
    const sessions = e.sessions.filter((s) => s.date !== today || s.start >= EVENING_START);
    if (!sessions.some((s) => s.date === today)) return [];
    return [sessions.length === e.sessions.length ? e : { ...e, sessions }];
  });
}

/** Section of Aujourd'hui and Week-end listing the other days of the week. */
const REST_OF_WEEK = "week";

/** What the day view of `day` lists among `visible` events: the rules of Aujourd'hui. */
const listedOn = (visible: Event[], day: string) => visible.filter((e) => listedIn(e, day, day));

export interface StripDay {
  day: string;
  /** Events its day view lists with the filters: 0 dims the day. */
  count: number;
}

/** The days "À venir" lets the visitor pick: after `today` (it has its tab) and up to `windowEnd`, the window's last day. */
export interface StripBounds {
  today: string;
  windowEnd: string;
}

export const inStrip = (day: string, { today, windowEnd }: StripBounds) => day > today && day <= windowEnd;

/** The days of the strip (see `StripBounds`), with what each lists. */
export function dayStrip(events: Event[], filters: Filters, today: string, time: string, windowEnd: string): StripDay[] {
  const visible = visibleEvents(events, filters, today, time);
  const days: StripDay[] = [];
  for (let day = addDays(today, 1); day <= windowEnd; day = addDays(day, 1)) {
    days.push({ day, count: listedOn(visible, day).length });
  }
  return days;
}

/** Where to go from an empty `day`: the nearest strip days before and after it that list something. */
export function nearestDays(strip: StripDay[], day: string): { before: StripDay | null; after: StripDay | null } {
  const listing = strip.filter((d) => d.count > 0);
  return { before: listing.findLast((d) => d.day < day) ?? null, after: listing.find((d) => d.day > day) ?? null };
}

/** `list` in display order from `from`: its featured events (see `featuring`), the others in a section before `sections`. */
function withOverflow(
  list: Event[],
  from: string,
  sections: Section[],
  overflowTitle: string,
  { byDay = false, preferred }: { byDay?: boolean; preferred?: (e: Event) => boolean } = {},
): TabContent {
  const { featured, rest } = featuring(list, from, { preferred });
  return {
    featured,
    featuredFrom: from,
    sections: rest.length ? [{ id: "more", title: overflowTitle, events: rest, from, byDay }, ...sections] : sections,
    total: list.length,
  };
}

export interface MapPoint {
  lat: number;
  lng: number;
  /** Place name of the first event there. */
  location: string;
  /** In list order; `when` is the kicker of the event's row, `location` its place (several places may share a position). */
  events: { event: Event; when: string; location: string }[];
}

/** Identifies a map point: its position. */
export const mapPointKey = ({ lat, lng }: { lat: number; lng: number }) => `${lat},${lng}`;

/**
 * What the map of a tab shows: one point per distinct position, each event at the place of its row (the session it
 * shows, else its own place), and how many events have no position. An event listed several times counts once, at
 * its first row. The Aujourd'hui map leaves out "Plus tard cette semaine": only today's events.
 */
export function mapPoints(content: TabContent, tab: Tab, today: string): { points: MapPoint[]; unlocated: number } {
  const sections = tab === "today" ? content.sections.filter((s) => s.id !== REST_OF_WEEK) : content.sections;
  const rows = [
    ...content.featured.map((event) => ({ event, from: content.featuredFrom })),
    ...sections.flatMap((section) => section.events.map((event) => ({ event, from: section.from }))),
  ];
  const seen = new Set<string>();
  const points = new Map<string, MapPoint>();
  let unlocated = 0;
  for (const { event, from } of rows) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    const { lat, lng, location } = placeOn(event, effectiveDay(event, from));
    if (lat === undefined || lng === undefined) {
      unlocated++;
      continue;
    }
    const key = mapPointKey({ lat, lng });
    const point = points.get(key) ?? { lat, lng, location, events: [] };
    point.events.push({ event, when: formatKicker(event, today, from), location });
    points.set(key, point);
  }
  return { points: [...points.values()], unlocated };
}

/**
 * "Près de moi": each section by distance to `origin`, nearest first, events without position last in their usual
 * order. A section of several days, Mes sorties included, is sorted within each day (docs/specs/12-carte-secteurs.md,
 * "Près de moi"). The featured events are untouched.
 */
export function sortByDistance(content: TabContent, origin: Position): TabContent {
  const sortSection = (section: Section): Section => {
    const rows = section.events.map((event, index) => ({
      event,
      index,
      day: section.byDay ? effectiveDay(event, section.from) : "",
      km: rowDistance(event, section.from, origin) ?? Infinity,
    }));
    // Infinity - Infinity is NaN: the index breaks ties, including between events without position.
    rows.sort((a, b) => a.day.localeCompare(b.day) || (a.km === b.km ? 0 : a.km - b.km) || a.index - b.index);
    return { ...section, events: rows.map((row) => row.event) };
  };
  return { ...content, sections: content.sections.map(sortSection) };
}

export interface DayGroup {
  /** Null in a section of a single day: its title gives the day. */
  day: string | null;
  /** "Mercredi 9", "" without `day`. */
  title: string;
  events: Event[];
}

/** A section's rows by the day they show (see `effectiveDay`), days in order, rows in the section's order within each. */
export function dayGroups(section: Section, today: string): DayGroup[] {
  if (!section.events.length) return [];
  if (!section.byDay) return [{ day: null, title: "", events: section.events }];
  // Not Map.groupBy: Safari before 17.4 lacks it.
  const byDay = new Map<string, Event[]>();
  for (const e of section.events) {
    const day = effectiveDay(e, section.from);
    byDay.set(day, [...(byDay.get(day) ?? []), e]);
  }
  return [...byDay.keys()].sort().map((day) => ({ day, title: formatDayHeading(day, today), events: byDay.get(day)! }));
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
const LONG_DATE_YEAR = dateFormat({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const DAY_SHORT = dateFormat({ weekday: "short", day: "numeric", month: "short" });
const DAY_SHORT_YEAR = dateFormat({ weekday: "short", day: "numeric", month: "short", year: "numeric" });
const WEEKDAY = dateFormat({ weekday: "long" });
const DOW = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

/** "15h00": the card and detail time format (see `formatHour` for opening hours). */
const formatTime = (time: string) => time.replace(":", "h");
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const sameYear = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4);

/** "12 déc." or "12 déc. 2027". */
export function formatShortDate(day: string, today: string): string {
  return (sameYear(day, today) ? SHORT_DATE : SHORT_DATE_YEAR).format(toDate(day));
}

/** Intl writes "1 janv.", French "1er janv.". */
const firstOfMonth = (date: string) => date.replace(/^1(?!\d)/, "1er");

/** "Mercredi 9" in the current month, else "Lundi 4 janv." or "Vendredi 1er janv. 2027". */
export function formatDayHeading(day: string, today: string): string {
  const date = day.slice(0, 7) === today.slice(0, 7) ? dayOfMonth(day) : formatShortDate(day, today);
  return `${capitalize(WEEKDAY.format(toDate(day)))} ${firstOfMonth(date)}`;
}

/** "dimanche 20 décembre" or "samedi 2 janvier 2027". */
export function formatDayLong(day: string, today: string): string {
  return (sameYear(day, today) ? LONG_DATE : LONG_DATE_YEAR).format(toDate(day));
}

/** "mer. 16 déc." or "sam. 2 janv. 2027". */
const formatDayShort = (day: string, today: string) =>
  (sameYear(day, today) ? DAY_SHORT : DAY_SHORT_YEAR).format(toDate(day));

export const dayOfWeek = (day: string) => DOW[weekday(day)];
export const dayOfMonth = (day: string) => String(toDate(day).getUTCDate());

const LAST_DAYS = "Derniers jours";
const isEndingSoon = (e: Event, today: string) => daysBetween(today, endOf(e)) <= 3;

/** "Derniers jours" when a long-running event ends within 3 days, else "Jusqu'au 31 déc.". */
export function formatUntil(e: Event, today: string): string {
  if (isEndingSoon(e, today)) return LAST_DAYS;
  return `Jusqu'au ${formatShortDate(endOf(e), today)}`;
}

/** "350 m" under a kilometre (to 10 m), "2,4 km" under 10 km, "18 km" beyond. */
export function formatDistance(km: number): string {
  const metres = Math.max(10, Math.round(km * 100) * 10);
  if (metres < 1000) return `${metres} m`;
  if (km < 9.95) return `${String(Math.round(km * 10) / 10).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}

/** "13h30", "9h". */
function formatHour(time: string): string {
  const [hours, minutes] = time.split(":");
  return `${Number(hours)}h${minutes === "00" ? "" : minutes}`;
}

/**
 * Today's status of an ongoing continuous event with sessions: "Ouvert aujourd'hui de 13h30 à 17h30".
 * "" for other events, which keep "Jusqu'au…" (see `formatUntil`).
 */
export function formatTodayStatus(e: Event, today: string): string {
  if (!hasTodayStatus(e, today)) return "";
  const lastDays = isEndingSoon(e, today);
  return [openingToday(e, today, lastDays), lastDays && LAST_DAYS].filter(Boolean).join(" · ");
}

/** Same-day ranges: overlapping ones merged, repeats dropped. Overnight or open-ended sessions merge only with their exact repeats. */
function openingRanges(sessions: Session[]): Session[] {
  const sameDay = (s: Session) => !!s.end && s.end >= s.start;
  const ranges: Session[] = [];
  for (const s of [...sessions].sort((a, b) => a.start.localeCompare(b.start))) {
    const last = ranges.at(-1);
    if (last && last.start === s.start && last.end === s.end) continue;
    if (last && sameDay(last) && sameDay(s) && s.start <= last.end) {
      if (s.end > last.end) ranges[ranges.length - 1] = { ...last, end: s.end };
      continue;
    }
    ranges.push(s);
  }
  return ranges;
}

function openingToday(e: WithSessionDays, today: string, lastDays: boolean): string {
  const rangesToday = openingRanges(sessionsOn(e, today));
  if (!rangesToday.length) {
    const next = e.sessions.find((s) => s.date > today);
    if (next) return `Fermé aujourd'hui · prochaine ouverture ${formatDayShort(next.date, today)}`;
    // No session left in the window, yet it runs after it (e.g. closed until after the holidays).
    if (endOf(e) > today && !lastDays) return `Fermé aujourd'hui · jusqu'au ${formatShortDate(endOf(e), today)}`;
    return "Fermé aujourd'hui";
  }
  if (rangesToday.length === 1) {
    const { start, end } = rangesToday[0];
    if (start === "00:00" && end === "23:59") return "Ouvert aujourd'hui toute la journée";
    return end ? `Ouvert aujourd'hui de ${formatHour(start)} à ${formatHour(end)}` : `Ouvert aujourd'hui dès ${formatHour(start)}`;
  }
  const ranges = rangesToday.map((s) => (s.end ? `${formatHour(s.start)}–${formatHour(s.end)}` : `dès ${formatHour(s.start)}`));
  return `Ouvert aujourd'hui · ${ranges.join(", ")}`;
}

/** Session days the detail view lists before "et N autres dates". */
export const NEXT_DATES_SHOWN = 6;

/**
 * Next session days of an event with sessions, from today on: "sam. 12 déc. · 15h00, 17h00",
 * then "et 2 autres dates" past `NEXT_DATES_SHOWN`, or "et d'autres dates jusqu'au…" when it runs past
 * the days its sessions cover. When the days shown take place in several places, each day's times are
 * followed by their place: "mar. 15 déc. · 14h00, Bibliothèque Parment". Empty for other events.
 */
export function formatNextDates(e: Event, today: string): { dates: string[]; more: string } {
  if (!hasSessionDays(e)) return { dates: [], more: "" };
  const upcomingDays = unique(e.sessions.filter((s) => s.date >= today).map((s) => s.date)).sort();
  const shownDays = new Set(upcomingDays.slice(0, NEXT_DATES_SHOWN));
  const next = e.sessions.filter((s) => shownDays.has(s.date));
  const severalPlaces = unique(next.map((s) => sessionPlace(e, s).location)).length > 1;
  const startsByDay = new Map<string, Map<string, Set<string>>>();
  for (const s of next) {
    const byPlace = startsByDay.get(s.date) ?? new Map<string, Set<string>>();
    const place = severalPlaces ? sessionPlace(e, s).location : "";
    byPlace.set(place, (byPlace.get(place) ?? new Set()).add(s.start));
    startsByDay.set(s.date, byPlace);
  }
  const dates = [...startsByDay.keys()].sort().map((day) => {
    const slots = [...startsByDay.get(day)!].map(([place, starts]) =>
      [...[...starts].filter(Boolean).sort().map(formatTime), place].filter(Boolean).join(", "),
    );
    return [formatDayShort(day, today), ...slots.filter(Boolean)].join(" · ");
  });
  // Past `sessions_until` the sessions are unknown, so the count would be wrong.
  if (e.sessions_until && endOf(e) > e.sessions_until) {
    return { dates, more: `et d'autres dates jusqu'au ${formatShortDate(endOf(e), today)}` };
  }
  const others = upcomingDays.length - dates.length;
  const more = others === 0 ? "" : others === 1 ? "et 1 autre date" : `et ${others} autres dates`;
  return { dates, more };
}

/** Kicker of an ongoing event's card: today's status when it has sessions, else "Jusqu'au…". */
const formatOngoing = (e: Event, today: string) => formatTodayStatus(e, today) || formatUntil(e, today);

/** "4 janv.", with the year from this month next year on, where "4 déc." would read as past. */
function formatEndShort(end: string, today: string): string {
  const nextYearSameMonth = `${Number(today.slice(0, 4)) + 1}${today.slice(4, 7)}`;
  return firstOfMonth((end.slice(0, 7) >= nextYearSameMonth ? SHORT_DATE_YEAR : SHORT_DATE).format(toDate(end)));
}

/** Row column of an event without a start time. */
export const ALL_DAY = "Journée";

export interface RowWhen {
  /** "jusqu'au" above `main` for an event running past the row's day, else "". */
  lead: string;
  /** Left column: "20h30", `ALL_DAY`, or the end date ("4 janv.", the year only when needed: the column is narrow). */
  main: string;
  /** Before the place: "+2 dates", "Ouvert aujourd'hui de 10h à 18h", "Derniers jours", or "". */
  status: string;
}

/** What a list row shows of when an event happens, for the row under `day`. */
export function rowWhen(e: Event, today: string, day: string): RowWhen {
  const ongoing = isOngoing(e, today);
  if (ongoing || (!hasSessionDays(e) && endOf(e) > day)) {
    // The column gives the end date: of `formatOngoing`, only today's status or "Derniers jours" is left to say.
    const status = ongoing ? formatTodayStatus(e, today) || (isEndingSoon(e, today) ? LAST_DAYS : "") : "";
    return { lead: "jusqu'au", main: formatEndShort(endOf(e), today), status };
  }
  const time = timeOn(e, day);
  return { lead: "", main: time ? formatTime(time) : ALL_DAY, status: formatMoreDates(e, today, day) };
}

/**
 * Short label above titles: "Aujourd'hui · 18h00", "Sam 12 · 20h00", "Mer 16 déc.", "Jusqu'au 30 déc.",
 * "Ouvert aujourd'hui de 10h à 18h" (see `formatOngoing`).
 * `from` is the first day of the list the event is shown in (Saturday in the weekend tab).
 */
export function formatKicker(e: Event, today: string, from: string = today): string {
  if (isOngoing(e, today)) return formatOngoing(e, today);
  const day = effectiveDay(e, from);
  let label: string;
  if (day === today) label = "Aujourd'hui";
  else if (day === addDays(today, 1)) label = "Demain";
  else if (day <= sundayOf(today)) label = `${dayOfWeek(day)} ${dayOfMonth(day)}`;
  else label = `${dayOfWeek(day)} ${formatShortDate(day, today)}`;
  return [label, formatTimeAndMoreDates(e, today, day)].filter(Boolean).join(" · ");
}

/** Full human description of when an event happens, for the detail view. */
export function formatWhen(e: Event, today: string): string {
  const end = endOf(e);
  if (end === e.date_start) {
    const day = capitalize(formatDayLong(e.date_start, today));
    return e.time ? `${day} à ${formatTime(e.time)}` : day;
  }
  if (e.date_start < today) return `Jusqu'au ${formatShortDate(end, today)}`;
  return `Du ${formatShortDate(e.date_start, today)} au ${formatShortDate(end, today)}`;
}

/**
 * Where else `filters` find events, with their count: each period tab as a visitor lands on it (whole, without a picked
 * day or Ce soir), in tab order. Counts are not deduplicated across tabs that overlap. `shown`, the ids a narrowed
 * current view lists, cites the current tab too when it holds matches missing from them: a picked day is no part of
 * whole À venir (the strip starts tomorrow, the weeks next Monday), so comparing counts would not do.
 */
export function otherTabMatches(
  events: Event[],
  tab: Tab,
  filters: Filters,
  today: string,
  time = "",
  shown: ReadonlySet<string> | null = null,
): { tab: Exclude<Tab, "saved">; count: number }[] {
  return TABS.flatMap((t) => {
    if (t.value === tab && !shown) return [];
    const content = buildTab(events, t.value, filters, today, time);
    if (!content.total) return [];
    // The rest of the week is not counted in Aujourd'hui (`total`), nor is it a match missing from Ce soir.
    const own = [...content.featured, ...content.sections.filter((s) => s.id !== REST_OF_WEEK).flatMap((s) => s.events)];
    if (t.value === tab && own.every((e) => shown?.has(e.id))) return [];
    return [{ tab: t.value, count: content.total }];
  });
}
