import { describe, expect, it } from "vitest";
import { withoutSearchText } from "./analytics";

const view = (url: string) => ({ type: "pageview" as const, url });

describe("withoutSearchText", () => {
  it("drops the search text and keeps the filters", () => {
    expect(withoutSearchText(view("https://agenda-rouen.vercel.app/?tab=weekend&cat=musique&free=1&sector=rive-gauche&q=jazz&view=map"))).toEqual(
      view("https://agenda-rouen.vercel.app/?tab=weekend&cat=musique&free=1&sector=rive-gauche&view=map"),
    );
  });

  it("leaves the bare page URL when the search was the only filter", () => {
    expect(withoutSearchText(view("https://agenda-rouen.vercel.app/?q=concert%20jazz"))).toEqual(view("https://agenda-rouen.vercel.app/"));
  });

  it("leaves a URL without search untouched", () => {
    const url = "https://agenda-rouen.vercel.app/?cat=cin%C3%A9ma&utm_source=a%20b";
    expect(withoutSearchText(view(url))).toEqual(view(url));
  });
});
