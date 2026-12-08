import { describe, expect, it } from "vitest";
import { buildCalendar } from "./ics";
import { buildCategoryFeed, categoryOfSlug, FEED_CATEGORIES, feedLinks, feedSlug } from "./feeds";
import type { Event, EventsFile } from "./types";

const concert: Event = {
  id: "abc123",
  title: "Concert",
  description: "Jazz",
  date_start: "2026-12-12",
  date_end: null,
  time: "20:30",
  location: "Le 106",
  address: "Quai Jean de Béthencourt, Rouen",
  category: "musique",
  urls: ["https://example.com/e"],
  image_id: "",
  sources: ["jds"],
};

const recital: Event = {
  ...concert,
  id: "ses1",
  title: "Récital",
  date_start: "2026-12-01",
  date_end: "2026-12-19",
  time: "",
  continuous: false,
  sessions: [
    { date: "2026-12-05", start: "15:00", end: "16:00" },
    { date: "2026-12-10", start: "15:00", end: "16:00" },
    { date: "2026-12-17", start: "15:00", end: "16:00" },
  ],
};

const film: Event = { ...concert, id: "film1", title: "Film", category: "cinéma" };

const file: EventsFile = {
  generated_at: "2026-12-09T05:00:00.000Z",
  sources: {},
  events: [concert, film, recital],
};

describe("feed slugs", () => {
  it("spells categories without accents", () => {
    expect(feedSlug("cinéma")).toBe("cinema");
    expect(feedSlug("vie-nocturne")).toBe("vie-nocturne");
    expect(categoryOfSlug("cinema")).toBe("cinéma");
    expect(categoryOfSlug("musique")).toBe("musique");
  });

  it("has no feed for the catch-all category or an unknown slug", () => {
    expect(FEED_CATEGORIES).not.toContain("autre");
    expect(categoryOfSlug("autre")).toBeNull();
    expect(categoryOfSlug("cinéma")).toBeNull();
    expect(categoryOfSlug("jazz")).toBeNull();
  });
});

describe("feedLinks", () => {
  it("gives a webcal link for calendar apps and the https address for Google Agenda", () => {
    expect(feedLinks("https://agenda-rouen.vercel.app", "cinéma")).toEqual({
      webcal: "webcal://agenda-rouen.vercel.app/calendriers/cinema.ics",
      https: "https://agenda-rouen.vercel.app/calendriers/cinema.ics",
    });
  });
});

describe("buildCategoryFeed", () => {
  it("holds the category's events only, every remaining session of events with sessions", () => {
    const ics = buildCategoryFeed(file, "musique");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics).toContain("UID:abc123@agenda-rouen");
    expect(ics).not.toContain("UID:film1@agenda-rouen");
    expect(ics).not.toContain("UID:ses1-20261205@agenda-rouen");
    expect(ics).toContain("UID:ses1-20261210@agenda-rouen");
    expect(ics).toContain("UID:ses1-20261217@agenda-rouen");
  });

  it("writes the entries as the build saw them, whatever the time it is served", () => {
    const entries = (ics: string) => ics.slice(ics.indexOf("BEGIN:VEVENT"), ics.lastIndexOf("END:VEVENT"));
    const ics = buildCategoryFeed(file, "musique");
    expect(entries(ics)).toBe(entries(buildCalendar([concert, recital], new Date(file.generated_at))));
    expect(ics).toContain("DTSTAMP:20261209T050000Z");
  });

  it("names the calendar and asks subscribers to refresh twice a day", () => {
    const ics = buildCategoryFeed(file, "cinéma");
    expect(ics).toContain("\r\nX-WR-CALNAME:Rouen/Sorties · Ciné\r\n");
    expect(ics).toContain("\r\nX-WR-TIMEZONE:Europe/Paris\r\n");
    expect(ics).toContain("\r\nREFRESH-INTERVAL;VALUE=DURATION:PT12H\r\n");
    expect(ics).toContain("\r\nX-PUBLISHED-TTL:PT12H\r\n");
    expect(ics.indexOf("X-WR-CALNAME")).toBeLessThan(ics.indexOf("BEGIN:VEVENT"));
  });

  it("is a valid empty calendar when the category has no event", () => {
    const ics = buildCategoryFeed(file, "sport");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toContain("BEGIN:VEVENT");
  });
});
