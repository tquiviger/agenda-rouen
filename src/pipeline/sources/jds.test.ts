import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dayUrl, parseDateText, parseDayPage } from "./jds";

const fixture = readFileSync(new URL("./__fixtures__/jds-day.html", import.meta.url), "utf8");

describe("dayUrl", () => {
  it("uses unaccented French month names", () => {
    expect(dayUrl("2026-12-12")).toBe(
      "https://www.jds.fr/rouen/agenda/agenda-du-jour/samedi-12-decembre-2026-12-12-2026_JPJ",
    );
    expect(dayUrl("2027-08-01")).toContain("/dimanche-1-aout-2027-1-8-2027_JPJ");
  });
});

describe("parseDateText", () => {
  it("parses a single date", () => {
    expect(parseDateText("Le 12/12/2026", "2026-12-08")).toEqual({ start: "2026-12-12", end: null });
  });

  it("parses an arrow range", () => {
    expect(parseDateText("08/12/2026 → 31/12/2026", "2026-12-08")).toEqual({
      start: "2026-12-08",
      end: "2026-12-31",
    });
  });

  it("parses a Du/au range", () => {
    expect(parseDateText("Du 18/03/2026 au 04/11/2026", "2026-03-20")).toEqual({
      start: "2026-03-18",
      end: "2026-11-04",
    });
  });

  it("starts Jusqu'au events the day before the page day (already running)", () => {
    expect(parseDateText("Jusqu'au 27/12/2026", "2026-12-12")).toEqual({
      start: "2026-12-11",
      end: "2026-12-27",
    });
  });

  it("rejects unknown or invalid formats", () => {
    expect(parseDateText("Tous les samedis", "2026-12-12")).toBeNull();
    expect(parseDateText("Le 31/02/2026", "2026-12-12")).toBeNull();
  });
});

describe("parseDayPage", () => {
  const events = parseDayPage(fixture, "2026-12-12");

  it("parses every card of a real JDS page", () => {
    expect(events.map((e) => e.title)).toEqual([
      "Marché de Noël de Rouen 2026",
      "Cité Immersive Vikings",
      "Quevilly - Aubagne (Football National 1)",
      'Exposition "De proche en proche, trouver son nom"',
    ]);
  });

  it("extracts all fields", () => {
    expect(events[2]).toMatchObject({
      date_start: "2026-12-12",
      date_end: null,
      location: "Stade Robert Diochon - Le Petit-Quevilly",
      raw_category: "Matchs à Rouen",
      source: "jds",
    });
    expect(events[2].url).toMatch(/^https:\/\/www\.jds\.fr\/.+_A$/);
    expect(events[2].image_url).toMatch(/^https:\/\/www\.jds\.fr\/medias\//);
    expect(events[0].description).not.toBe("");
  });

  it("drops the leading \"Description :\" label", () => {
    expect(events[3].description).toMatch(/^Une exposition de Marianne Mispelaëre/);
  });

  it("returns nothing when the list markup is gone", () => {
    expect(parseDayPage("<html><body><p>Refonte du site</p></body></html>", "2026-12-12")).toEqual([]);
  });
});
