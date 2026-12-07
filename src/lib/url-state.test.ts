import { describe, expect, it } from "vitest";
import { DEFAULT_URL_STATE, historyUpdate, parseUrlState, urlSearch } from "./url-state";

describe("URL state", () => {
  it("round-trips tab, category, free, sector and search", () => {
    const state = { tab: "weekend", category: "musique", free: true, sector: "rive-gauche", query: "jazz", view: "list" } as const;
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
});
