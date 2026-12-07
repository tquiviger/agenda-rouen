import { TABS, type Filters, type Tab } from "./agenda";
import { CATEGORIES, SECTORS, type Category, type Sector } from "./types";

/** How the tab is shown: its list, or its events on a map. */
export type View = "list" | "map";

/** What the URL carries: the tab, the filters and the view (`?tab=weekend&cat=musique&free=1&sector=rive-gauche&q=jazz&view=map`). */
export interface UrlState extends Filters {
  tab: Tab;
  view: View;
}

export const DEFAULT_URL_STATE: UrlState = { tab: "today", category: null, free: false, sector: null, query: "", view: "list" };

const TAB_VALUES: readonly string[] = [...TABS.map((t) => t.value), "saved" satisfies Tab];
const CATEGORY_VALUES: readonly string[] = CATEGORIES;
const SECTOR_VALUES: readonly string[] = SECTORS;
const isTab = (value: string): value is Tab => TAB_VALUES.includes(value);
const isCategory = (value: string): value is Category => CATEGORY_VALUES.includes(value);
const isSector = (value: string): value is Sector => SECTOR_VALUES.includes(value);

/** Unknown or invalid params fall back to the default. */
export function parseUrlState(search: string): UrlState {
  const params = new URLSearchParams(search);
  const tab = params.get("tab") ?? "";
  const category = params.get("cat") ?? "";
  const sector = params.get("sector") ?? "";
  return {
    tab: isTab(tab) ? tab : DEFAULT_URL_STATE.tab,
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
  if (state.tab !== DEFAULT_URL_STATE.tab) params.set("tab", state.tab);
  if (state.category) params.set("cat", state.category);
  if (state.free) params.set("free", "1");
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

/**
 * How to bring the URL (`current` search) to `next`: a new entry when the tab, a filter or the view changes, or a search starts
 * or is cleared, so Back returns to the previous filter; the same entry while the search text changes.
 */
export function historyUpdate(current: string, next: UrlState): HistoryUpdate | null {
  const search = urlSearch(next);
  if (search === current) return null;
  const inUrl = parseUrlState(current);
  const sameFilters =
    inUrl.tab === next.tab &&
    inUrl.category === next.category &&
    inUrl.free === next.free &&
    inUrl.sector === next.sector &&
    inUrl.view === next.view &&
    (inUrl.query === "") === (next.query.trim() === "");
  return { mode: sameFilters ? "replace" : "push", search };
}
