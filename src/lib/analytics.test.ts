import { describe, expect, it } from "vitest";
import { withoutSearchText } from "./analytics";
import { DEFAULT_URL_STATE, urlSearch } from "./url-state";

const view = (url: string) => ({ type: "pageview" as const, url });

describe("withoutSearchText", () => {
  it("drops the search text and keeps the filters", () => {
    expect(withoutSearchText(view("https://agenda-rouen.vercel.app/?tab=weekend&cat=musique&free=1&sector=rive-gauche&q=jazz&view=map"))).toEqual(
      view("https://agenda-rouen.vercel.app/?tab=weekend&cat=musique&free=1&sector=rive-gauche&view=map"),
    );
  });

  it("drops the search text the agenda writes in the URL", () => {
    const search = urlSearch({ ...DEFAULT_URL_STATE, tab: "weekend", query: "concert jazz" });
    expect(withoutSearchText(view(`https://agenda-rouen.vercel.app/${search}`))?.url).toBe("https://agenda-rouen.vercel.app/?tab=weekend");
  });

  it("reads a relative URL against the site's origin", () => {
    expect(withoutSearchText(view("/?tab=weekend&q=jazz"), "https://agenda-rouen.vercel.app")).toEqual(
      view("https://agenda-rouen.vercel.app/?tab=weekend"),
    );
  });

  it("drops the event when the URL cannot be read, so the search text never leaves", () => {
    expect(withoutSearchText(view("https://[::1/?q=jazz"))).toBeNull();
  });

  it("leaves the bare page URL when the search was the only filter", () => {
    expect(withoutSearchText(view("https://agenda-rouen.vercel.app/?q=concert%20jazz"))).toEqual(view("https://agenda-rouen.vercel.app/"));
  });

  it("leaves a URL without search untouched", () => {
    const url = "https://agenda-rouen.vercel.app/?cat=cin%C3%A9ma&utm_source=a%20b";
    expect(withoutSearchText(view(url))).toEqual(view(url));
  });
});
