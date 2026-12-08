import { describe, expect, it } from "vitest";
import { buildRss } from "./rss";
import type { Event, EventsFile } from "./types";

// 2026-12-08 is a Tuesday; 06:12 in Paris.
const GENERATED_AT = "2026-12-08T05:12:00.000Z";
const ORIGIN = "https://agenda-rouen.vercel.app";

function event(overrides: Partial<Event> = {}): Event {
  return {
    id: "a09cff87898c95c6",
    title: "Concert",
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
    ...overrides,
  };
}

const feed = (events: Event[]): string =>
  buildRss({ generated_at: GENERATED_AT, sources: {}, events } as EventsFile, ORIGIN);

const itemTitles = (xml: string): string[] =>
  [...xml.matchAll(/<item>\s*<title>([^<]*)<\/title>/g)].map((m) => m[1]);

describe("buildRss", () => {
  it("lists the events with a day in the 7 days from the build day, by next day", () => {
    const xml = feed([
      event({ id: "1", title: "Lundi prochain", date_start: "2026-12-14" }),
      event({ id: "2", title: "Mardi suivant", date_start: "2026-12-15" }),
      event({ id: "3", title: "Hier", date_start: "2026-12-07" }),
      event({ id: "4", title: "Ce soir", date_start: "2026-12-08", time: "20:00" }),
      event({ id: "5", title: "Exposition en cours", date_start: "2026-10-01", date_end: "2027-01-31", continuous: true }),
    ]);
    expect(itemTitles(xml)).toEqual(["Ce soir", "Exposition en cours", "Lundi prochain"]);
  });

  it("lists an event with sessions once, only when one of its sessions falls in the 7 days", () => {
    const sessions = (dates: string[]) => dates.map((date) => ({ date, start: "20:00", end: "" }));
    const xml = feed([
      event({ id: "1", title: "Tournée", date_start: "2026-12-10", date_end: "2026-12-20", continuous: false, sessions: sessions(["2026-12-10", "2026-12-12", "2026-12-20"]) }),
      event({ id: "2", title: "Relâche cette semaine", date_start: "2026-12-07", date_end: "2026-12-20", continuous: false, sessions: sessions(["2026-12-07", "2026-12-20"]) }),
    ]);
    expect(itemTitles(xml)).toEqual(["Tournée"]);
  });

  it("orders events of the same day as the site: by their own time, untimed last, then by title", () => {
    const xml = feed([
      event({ id: "1", title: "Soir", time: "20:30" }),
      event({ id: "2", title: "Midi", time: "12:00" }),
      event({ id: "3", title: "Journée", time: "" }),
      event({ id: "4", title: "Atelier", time: "" }),
      event({ id: "5", title: "Salon", date_start: "2026-12-07", date_end: "2026-12-09", time: "10:00" }),
    ]);
    expect(itemTitles(xml)).toEqual(["Salon", "Midi", "Soir", "Atelier", "Journée"]);
  });

  it("links each item to its event page on production, with the event id as a stable guid", () => {
    const xml = feed([event({ id: "72e9cfea738918fd", title: "L’Aître Saint-Maclou" })]);
    expect(xml).toContain(`<link>${ORIGIN}/evenements/l-aitre-saint-maclou-72e9cfea738918fd</link>`);
    expect(xml).toContain('<guid isPermaLink="false">72e9cfea738918fd</guid>');
  });

  it("describes an item by its date, place and the start of its description", () => {
    const xml = feed([
      event({ title: "Jazz", date_start: "2026-12-12", time: "20:00", location: "Le 106", description: "Un trio de jazz." }),
    ]);
    expect(xml).toContain("<description>Samedi 12 décembre à 20h00, Le 106. Un trio de jazz.</description>");
    expect(xml).toContain("<category>Musique</category>");
  });

  it("escapes markup characters and drops characters XML forbids", () => {
    const xml = feed([
      event({ title: `Tom & Jerry <live> "ciné" l'après-midi`, description: "A\u0000B\u0008C & <b>D</b>" }),
    ]);
    expect(xml).toContain("<title>Tom &amp; Jerry &lt;live&gt; &quot;ciné&quot; l&apos;après-midi</title>");
    expect(xml).toContain("ABC &amp; &lt;b&gt;D&lt;/b&gt;");
    expect(xml).not.toMatch(/[\u0000-\u0008]/);
  });

  it("describes the channel: home page, self link and build date, items without pubDate", () => {
    const xml = feed([event()]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">')).toBe(true);
    expect(xml).toContain(`<link>${ORIGIN}/</link>`);
    expect(xml).toContain(`<atom:link href="${ORIGIN}/rss.xml" rel="self" type="application/rss+xml"/>`);
    expect(xml).toContain("<language>fr</language>");
    expect(xml).toContain("<lastBuildDate>Tue, 08 Dec 2026 05:12:00 GMT</lastBuildDate>");
    expect(xml).not.toContain("<pubDate>");
  });
});
