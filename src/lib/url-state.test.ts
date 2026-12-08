import { describe, expect, it } from "vitest";
import { dayRollover, DEFAULT_URL_STATE, historyUpdate, parseUrlState, urlSearch, type UrlState } from "./url-state";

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

  it("carries Ce soir with Aujourd'hui only", () => {
    const tonight = { ...DEFAULT_URL_STATE, evening: true, free: true };
    expect(urlSearch(tonight)).toBe("?free=1&soir=1");
    expect(parseUrlState("?free=1&soir=1")).toEqual(tonight);
    expect(parseUrlState("?jour=2026-12-09&soir=1", DAYS).evening).toBe(true);
    expect(parseUrlState("?soir=oui").evening).toBe(false);
    expect(parseUrlState("?tab=weekend&soir=1")).toEqual({ ...DEFAULT_URL_STATE, tab: "weekend" });
    expect(parseUrlState("?jour=2026-12-20&soir=1", DAYS).evening).toBe(false);
    expect(urlSearch({ ...DEFAULT_URL_STATE, tab: "weekend", evening: true })).toBe("?tab=weekend");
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

  describe("at each midnight, the page keeps what its picked day now reads as", () => {
    let state: UrlState;
    let url: string;
    const open = (next: UrlState) => {
      state = next;
      url = urlSearch(next);
    };
    // What the page does when `today` changes: commit the rollover, then bring the URL to the state.
    const newDay = (today: string) => {
      const bounds = { ...DAYS, today };
      const rolled = dayRollover(state.tab, state.day, bounds);
      if (rolled) state = { ...state, ...rolled };
      const update = historyUpdate(url, state, bounds);
      url = update?.search ?? url;
      return { tab: state.tab, day: state.day, url, mode: update?.mode ?? null };
    };

    it("tomorrow becomes Aujourd'hui once, with a replace; later midnights change nothing", () => {
      open({ ...DEFAULT_URL_STATE, tab: "upcoming", day: "2026-12-10" });
      expect(newDay("2026-12-09")).toEqual({ tab: "upcoming", day: "2026-12-10", url: "?jour=2026-12-10", mode: null });
      expect(newDay("2026-12-10")).toEqual({ tab: "today", day: null, url: "", mode: "replace" });
      expect(newDay("2026-12-11")).toEqual({ tab: "today", day: null, url: "", mode: null });
      expect(newDay("2026-12-12")).toEqual({ tab: "today", day: null, url: "", mode: null });
    });

    it("keeps Aujourd'hui with a filter changed after the rollover", () => {
      open({ ...DEFAULT_URL_STATE, tab: "upcoming", day: "2026-12-10" });
      newDay("2026-12-10");
      open({ ...state, category: "musique" });
      expect(newDay("2026-12-11")).toEqual({ tab: "today", day: null, url: "?cat=musique", mode: null });
    });

    it("turns a day already past (a page asleep over two midnights) into the weeks, once", () => {
      open({ ...DEFAULT_URL_STATE, tab: "upcoming", day: "2026-12-10" });
      expect(newDay("2026-12-11")).toEqual({ tab: "upcoming", day: null, url: "?tab=upcoming", mode: "replace" });
      expect(newDay("2026-12-12")).toEqual({ tab: "upcoming", day: null, url: "?tab=upcoming", mode: null });
    });

    it("leaves other tabs and the weeks alone", () => {
      const past = { ...DAYS, today: "2026-12-11" };
      expect(dayRollover("weekend", "2026-12-10", past)).toBeNull();
      expect(dayRollover("upcoming", null, past)).toBeNull();
    });
  });
});
