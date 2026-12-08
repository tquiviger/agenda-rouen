import { describe, expect, it } from "vitest";
import { sitemapEntries } from "./sitemap";
import type { Event } from "./types";

const ORIGIN = "https://agenda-rouen.vercel.app";
const GENERATED_AT = "2026-12-08T05:12:44.000Z";

function event(id: string, title: string): Event {
  return {
    id,
    title,
    description: "",
    date_start: "2026-12-08",
    date_end: null,
    time: "",
    location: "",
    address: "",
    category: "musique",
    urls: [],
    image_id: "",
    sources: ["jds"],
  };
}

describe("sitemapEntries", () => {
  it("lists the agenda and the calendars dated by the build, then every event page without a date", () => {
    const events = [
      event("72e9cfea738918fd", "L’Aître Saint-Maclou"),
      event("a09cff87898c95c6", "Exposition : Enfants et alcools"),
    ];
    expect(sitemapEntries(events, ORIGIN, GENERATED_AT)).toEqual([
      { url: "https://agenda-rouen.vercel.app/", lastModified: GENERATED_AT },
      { url: "https://agenda-rouen.vercel.app/calendriers", lastModified: GENERATED_AT },
      { url: "https://agenda-rouen.vercel.app/evenements/l-aitre-saint-maclou-72e9cfea738918fd" },
      { url: "https://agenda-rouen.vercel.app/evenements/exposition-enfants-et-alcools-a09cff87898c95c6" },
    ]);
  });
});
