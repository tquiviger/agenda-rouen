import { inStrip, TABS, type Filters, type StripBounds, type Tab } from "./agenda";
import { isValidIsoDate } from "./dates";
import { CATEGORIES, SECTORS, type Category, type Sector } from "./types";

/** How the tab is shown: its list, or its events on a map. */
export type View = "list" | "map";

/**
 * What the URL carries: the tab, the day picked in "À venir", the filters and the view
 * (`?tab=weekend&cat=musique&free=1&sector=rive-gauche&q=jazz&view=map`, `?jour=2026-12-20`, `?soir=1`).
 */
export interface UrlState extends Filters {
  tab: Tab;
  /** Set only with the "upcoming" tab, which `jour` stands for in the URL. */
  day: string | null;
  /** "Ce soir" (`soir=1`): read and written with the "today" tab only. */
  evening: boolean;
  view: View;
}

export const DEFAULT_URL_STATE: UrlState = {
  tab: "today",
  day: null,
  evening: false,
  category: null,
  free: false,
  sector: null,
  query: "",
  view: "list",
};

const TAB_VALUES: readonly string[] = [...TABS.map((t) => t.value), "saved" satisfies Tab];
const CATEGORY_VALUES: readonly string[] = CATEGORIES;
const SECTOR_VALUES: readonly string[] = SECTORS;
const isTab = (value: string): value is Tab => TAB_VALUES.includes(value);
const isCategory = (value: string): value is Category => CATEGORY_VALUES.includes(value);
const isSector = (value: string): value is Sector => SECTOR_VALUES.includes(value);

/** The tab and day a `jour` link opens: a day out of the strip (an old link) opens the weeks, today its own tab. */
function dayLink(jour: string, bounds?: StripBounds): { tab: Tab; day: string | null } {
  if (jour === bounds?.today) return { tab: "today", day: null };
  return { tab: "upcoming", day: bounds && inStrip(jour, bounds) ? jour : null };
}

/**
 * The tab and day to keep once a new day leaves the picked day out of the strip: what its `jour` link opens (tomorrow
 * became today: Aujourd'hui; a past day: the weeks). Null when nothing changes, as on every later day.
 */
export function dayRollover(tab: Tab, day: string | null, bounds: StripBounds): { tab: Tab; day: null } | null {
  if (tab !== "upcoming" || !day || inStrip(day, bounds)) return null;
  return { tab: dayLink(day, bounds).tab, day: null };
}

/** Unknown or invalid params fall back to the default. Without `bounds`, no day can be opened. */
export function parseUrlState(search: string, bounds?: StripBounds): UrlState {
  const params = new URLSearchParams(search);
  const tab = params.get("tab") ?? "";
  const jour = params.get("jour") ?? "";
  const category = params.get("cat") ?? "";
  const sector = params.get("sector") ?? "";
  const place = isValidIsoDate(jour) ? dayLink(jour, bounds) : { tab: isTab(tab) ? tab : DEFAULT_URL_STATE.tab, day: null };
  return {
    ...place,
    evening: place.tab === "today" && params.get("soir") === "1",
    category: isCategory(category) ? category : null,
    free: params.get("free") === "1",
    sector: isSector(sector) ? sector : null,
    query: (params.get("q") ?? "").trim(),
    view: params.get("view") === "map" ? "map" : "list",
  };
}

/** The query string for `state`, "" for the default state so the plain URL stays clean. */
export function urlSearch(state: UrlState): string {
  const params = new URLSearchParams();
  if (state.day) params.set("jour", state.day);
  else if (state.tab !== DEFAULT_URL_STATE.tab) params.set("tab", state.tab);
  if (state.category) params.set("cat", state.category);
  if (state.free) params.set("free", "1");
  if (state.evening && state.tab === "today") params.set("soir", "1");
  if (state.sector) params.set("sector", state.sector);
  const query = state.query.trim();
  if (query) params.set("q", query);
  if (state.view !== DEFAULT_URL_STATE.view) params.set("view", state.view);
  const search = params.toString();
  return search ? `?${search}` : "";
}

export interface HistoryUpdate {
  mode: "push" | "replace";
  search: string;
}

/** The URL of `state` with any search text replaced by one placeholder: what a new history entry depends on. */
const entryKey = (state: UrlState) => urlSearch({ ...state, query: state.query.trim() ? "q" : "" });

/**
 * How to bring the URL (`current` search) to `next`: a new entry when the tab, the day, a filter or the view changes, or a
 * search starts or is cleared, so Back returns to the previous filter; the same entry while the search text changes.
 * `bounds` are those `next` was read with, so a day out of them is cleaned from the URL without a new entry.
 */
export function historyUpdate(current: string, next: UrlState, bounds?: StripBounds): HistoryUpdate | null {
  const search = urlSearch(next);
  if (search === current) return null;
  const sameEntry = entryKey(parseUrlState(current, bounds)) === entryKey(next);
  return { mode: sameEntry ? "replace" : "push", search };
}
