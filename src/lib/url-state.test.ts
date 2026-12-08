import { describe, expect, it } from "vitest";
import { DEFAULT_URL_STATE, historyUpdate, parseUrlState, shownTabAndDay, urlSearch } from "./url-state";

// Wednesday 9 December; the window ends on 7 January.
const DAYS = { today: "2026-12-09", windowEnd: "2027-01-07" };

describe("URL state", () => {
  it("round-trips tab, category, free, sector and search", () => {
    const state = { ...DEFAULT_URL_STATE, tab: "weekend", category: "musique", free: true, sector: "rive-gauche", query: "jazz" } as const;
    expect(urlSearch(state)).toBe("?tab=weekend&cat=musique&free=1&sector=rive-gauche&q=jazz");
    expect(parseUrlState("?tab=weekend&cat=musique&free=1&sector=rive-gauche&q=jazz")).toEqual(state);
  });

  it("leaves the default state out of the URL", () => {
    expect(urlSearch(DEFAULT_URL_STATE)).toBe("");
    expect(urlSearch({ ...DEFAULT_URL_STATE, query: "   " })).toBe("");
    expect(parseUrlState("")).toEqual(DEFAULT_URL_STATE);
  });

  it("ignores unknown or invalid values", () => {
    expect(parseUrlState("?tab=demain&cat=opera&free=yes&sector=rive&utm_source=x")).toEqual(DEFAULT_URL_STATE);
    expect(parseUrlState("?cat=sport&q=")).toEqual({ ...DEFAULT_URL_STATE, category: "sport" });
  });

  it("encodes accents and spaces, and trims the search", () => {
    const search = urlSearch({ ...DEFAULT_URL_STATE, category: "cinéma", query: " fête de la musique " });
    expect(search).toBe("?cat=cin%C3%A9ma&q=f%C3%AAte+de+la+musique");
    expect(parseUrlState(search)).toEqual({ ...DEFAULT_URL_STATE, category: "cinéma", query: "fête de la musique" });
  });

  it("restores the Mes sorties tab", () => {
    expect(parseUrlState("?tab=saved").tab).toBe("saved");
  });

  it("carries the map view, the list being the default", () => {
    expect(urlSearch({ ...DEFAULT_URL_STATE, tab: "weekend", view: "map" })).toBe("?tab=weekend&view=map");
    expect(parseUrlState("?tab=weekend&view=map")).toEqual({ ...DEFAULT_URL_STATE, tab: "weekend", view: "map" });
    expect(parseUrlState("?view=list").view).toBe("list");
    expect(parseUrlState("?view=carte").view).toBe("list");
  });

  it("opens a day picked in À venir from `jour`, which stands for the tab", () => {
    const state = { ...DEFAULT_URL_STATE, tab: "upcoming", day: "2026-12-20", category: "musique" } as const;
    expect(urlSearch(state)).toBe("?jour=2026-12-20&cat=musique");
    expect(parseUrlState("?jour=2026-12-20&cat=musique", DAYS)).toEqual(state);
    expect(parseUrlState("?jour=2027-01-07", DAYS).day).toBe("2027-01-07");
  });

  it("shows the weeks of À venir for a day out of the window, and Aujourd'hui for today", () => {
    const weeks = { ...DEFAULT_URL_STATE, tab: "upcoming" };
    expect(parseUrlState("?jour=2026-12-01", DAYS)).toEqual(weeks);
    expect(parseUrlState("?jour=2027-01-08", DAYS)).toEqual(weeks);
    expect(parseUrlState("?jour=2026-12-20")).toEqual(weeks);
    expect(parseUrlState("?jour=2026-12-09", DAYS)).toEqual(DEFAULT_URL_STATE);
    expect(parseUrlState("?tab=weekend&jour=2026-12-2", DAYS)).toEqual({ ...DEFAULT_URL_STATE, tab: "weekend" });
  });
});

describe("historyUpdate", () => {
  const weekend = { ...DEFAULT_URL_STATE, tab: "weekend" } as const;

  it("does nothing when the URL already shows the state", () => {
    expect(historyUpdate("?tab=weekend", weekend)).toBeNull();
    expect(historyUpdate("", DEFAULT_URL_STATE)).toBeNull();
  });

  it("adds a history entry when the sector changes", () => {
    expect(historyUpdate("?tab=weekend", { ...weekend, sector: "metropole" })).toEqual({
      mode: "push",
      search: "?tab=weekend&sector=metropole",
    });
    expect(historyUpdate("?sector=metropole&q=jazz", { ...DEFAULT_URL_STATE, query: "jazz" })).toEqual({
      mode: "push",
      search: "?q=jazz",
    });
  });

  it("adds a history entry when the view changes", () => {
    expect(historyUpdate("?tab=weekend&q=jazz", { ...weekend, query: "jazz", view: "map" })).toEqual({
      mode: "push",
      search: "?tab=weekend&q=jazz&view=map",
    });
    expect(historyUpdate("?view=map", DEFAULT_URL_STATE)).toEqual({ mode: "push", search: "" });
  });

  it("adds a history entry when the tab, category or free filter changes", () => {
    expect(historyUpdate("", weekend)).toEqual({ mode: "push", search: "?tab=weekend" });
    expect(historyUpdate("?tab=weekend", { ...weekend, category: "sport" })).toEqual({
      mode: "push",
      search: "?tab=weekend&cat=sport",
    });
    expect(historyUpdate("?free=1", DEFAULT_URL_STATE)).toEqual({ mode: "push", search: "" });
  });

  it("adds an entry when a search starts or is cleared, and replaces it while the text changes", () => {
    expect(historyUpdate("?tab=weekend", { ...weekend, query: "ja" })).toEqual({
      mode: "push",
      search: "?tab=weekend&q=ja",
    });
    expect(historyUpdate("?tab=weekend&q=ja", { ...weekend, query: "jazz" })).toEqual({
      mode: "replace",
      search: "?tab=weekend&q=jazz",
    });
    expect(historyUpdate("?tab=weekend&q=jazz", weekend)).toEqual({ mode: "push", search: "?tab=weekend" });
  });

  it("replaces a URL with invalid params by its clean form", () => {
    expect(historyUpdate("?tab=demain&utm_source=x", DEFAULT_URL_STATE)).toEqual({ mode: "replace", search: "" });
  });

  it("adds an entry when a day is picked, changed or left, and replaces a day out of the window", () => {
    const weeks = { ...DEFAULT_URL_STATE, tab: "upcoming" } as const;
    expect(historyUpdate("?tab=upcoming", { ...weeks, day: "2026-12-20" }, DAYS)).toEqual({ mode: "push", search: "?jour=2026-12-20" });
    expect(historyUpdate("?jour=2026-12-20", { ...weeks, day: "2026-12-21" }, DAYS)).toEqual({ mode: "push", search: "?jour=2026-12-21" });
    expect(historyUpdate("?jour=2026-12-20", weeks, DAYS)).toEqual({ mode: "push", search: "?tab=upcoming" });
    expect(historyUpdate("?jour=2026-12-01", weeks, DAYS)).toEqual({ mode: "replace", search: "?tab=upcoming" });
  });

  it("reads a picked day as its link: past midnight it shows what the URL opens, replacing the entry", () => {
    const shown = (day: string, today: string) => {
      const bounds = { ...DAYS, today };
      const state = { ...DEFAULT_URL_STATE, ...shownTabAndDay("upcoming", day, bounds) };
      return { state, update: historyUpdate(`?jour=${day}`, state, bounds) };
    };
    expect(shown("2026-12-10", "2026-12-09")).toEqual({ state: { ...DEFAULT_URL_STATE, tab: "upcoming", day: "2026-12-10" }, update: null });
    expect(shown("2026-12-10", "2026-12-10")).toEqual({ state: DEFAULT_URL_STATE, update: { mode: "replace", search: "" } });
    expect(shown("2026-12-10", "2026-12-11")).toEqual({
      state: { ...DEFAULT_URL_STATE, tab: "upcoming" },
      update: { mode: "replace", search: "?tab=upcoming" },
    });
    expect(shownTabAndDay("weekend", "2026-12-10", DAYS)).toEqual({ tab: "weekend", day: null });
    expect(shownTabAndDay("upcoming", null, DAYS)).toEqual({ tab: "upcoming", day: null });
  });
});
