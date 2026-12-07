import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DateWindow } from "../types";
import { fullAddress, parseOpenAgendaEvent } from "./openagenda";

type OaRaw = Parameters<typeof parseOpenAgendaEvent>[0];
const WINDOW: DateWindow = { today: "2026-12-07", days: 30 };

const sessionsFixture = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-sessions.json", import.meta.url), "utf8"),
) as { events: OaRaw[] };
const parseFixture = (title: string, window: DateWindow = WINDOW) =>
  parseOpenAgendaEvent(sessionsFixture.events.find((e) => e.title === title)!, "openagenda_metropole", window)!;

describe("séances OpenAgenda (fixture réelle du 7 décembre 2026)", () => {
  it("garde les séances d'un événement à séances, avec leur heure de début et de fin", () => {
    const sorcellerie = parseFixture("Sorcellerie");
    expect(sorcellerie.continuous).toBe(false);
    expect(sorcellerie.sessions).toEqual([
      { date: "2026-12-09", start: "09:30", end: "10:30" },
      { date: "2026-12-09", start: "11:30", end: "12:30" },
      { date: "2026-12-09", start: "14:00", end: "15:00" },
      { date: "2026-12-21", start: "09:30", end: "10:30" },
      { date: "2026-12-21", start: "11:30", end: "12:30" },
      { date: "2026-12-21", start: "14:00", end: "15:00" },
    ]);
  });

  it("classe continu un événement étalé avec au moins 8 jours de séance dans la fenêtre", () => {
    // Exposition ouverte en semaine : 10 jours d'ouverture entre le 7 et le 18 décembre.
    expect(parseFixture("S'emparer du paysage").continuous).toBe(true);
  });

  it("garde continu un événement dans ses derniers jours si ses séances couvrent 60 % de ses jours restants", () => {
    // Fin le 12 décembre : 4 jours de séance sur les 6 jours restants dans la fenêtre.
    expect(parseFixture("Mirage").continuous).toBe(true);
  });

  it("classe à séances les événements ponctuels, quelle que soit leur durée", () => {
    // 4 jours de séance sur 11 jours ; 5 séances sur 4 jours, dont deux le 9 décembre.
    expect(parseFixture("Les Nuits Polaires").continuous).toBe(false);
    const concerts = parseFixture("Concerts de Noël du conservatoire");
    expect(concerts.continuous).toBe(false);
    expect(concerts.sessions?.filter((s) => s.date === "2026-12-09").map((s) => s.start)).toEqual(["17:00", "19:00"]);
  });

  it("ignore les séances hors de la fenêtre", () => {
    const sorcellerie = parseFixture("Sorcellerie", { today: "2026-12-10", days: 12 });
    expect(sorcellerie.sessions?.map((s) => s.date)).toEqual(["2026-12-21", "2026-12-21", "2026-12-21"]);
  });

  it("garde l'heure de fin réelle d'une séance qui finit après minuit", () => {
    const night = {
      ...sessionsFixture.events.find((e) => e.title === "Sorcellerie")!,
      timings: [{ begin: "2026-12-12T22:00:00+01:00", end: "2026-12-13T02:00:00+01:00" }],
    };
    expect(parseOpenAgendaEvent(night, "x", WINDOW)?.sessions).toEqual([{ date: "2026-12-12", start: "22:00", end: "02:00" }]);
  });

  it("garde le comportement par plage de dates sans liste de séances", () => {
    const noTimings = { ...sessionsFixture.events.find((e) => e.title === "Sorcellerie")!, timings: [] };
    const event = parseOpenAgendaEvent(noTimings, "x", WINDOW)!;
    expect(event.sessions).toBeUndefined();
    expect(event.continuous).toBeUndefined();
    expect(event).toMatchObject({ date_start: "2026-12-09", date_end: "2026-12-21" });
  });
});

const page = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-page.json", import.meta.url), "utf8"),
) as { events: Parameters<typeof parseOpenAgendaEvent>[0][] };

describe("parseOpenAgendaEvent on a real API page", () => {
  const events = page.events.map((raw) => parseOpenAgendaEvent(raw, "openagenda_rouen", WINDOW));

  it("parses every event", () => {
    expect(events.map((e) => e?.title)).toEqual([
      "Puzzle participatif",
      "S'emparer du paysage",
      "Installations lumineuses à l'Aître Saint-Maclou",
      "Ensemble nous sommes Monet, l’incroyable défi",
    ]);
  });

  it("produces valid dates, canonical URLs and real image files", () => {
    for (const e of events) {
      expect(e?.date_start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e?.url).toMatch(/^https:\/\/openagenda\.com\/.+\/events\//);
      if (e?.image_url) {
        expect(e.image_url).toMatch(/\.base\.image\.jpg$/);
        expect(e.thumb_url).toMatch(/\.thumb\.image\.jpg$/);
      }
    }
    expect(events[0]).toMatchObject({ date_start: "2026-12-05", time: "10:00", location: "Bibliothèque Parment" });
  });
});

const base = {
  title: "Puzzle participatif",
  description: "Cela fait 3 ans que notre puzzle est assemblé en moins de 10 jours.",
  firstTiming: { begin: "2026-12-05T10:00:00.000+01:00", end: "2026-12-05T23:59:59.000+01:00" },
  lastTiming: { begin: "2027-02-06T00:00:00.000+01:00", end: "2027-02-06T18:00:00.000+01:00" },
  location: { name: "Bibliothèque Parment", address: "8 All. Eugène Delacroix", postalCode: "76000", city: "Rouen" },
  image: {
    base: "https://img.openagenda.com/main/",
    filename: "dacc660e.base.image.jpg",
    variants: [
      { filename: "dacc660e.full.image.jpg", type: "full" },
      { filename: "dacc660e.thumb.image.jpg", type: "thumbnail" },
    ],
  },
  canonicalUrl: "https://openagenda.com/rouen-bibliotheques/events/5730067_puzzle-participatif",
};

describe("parseOpenAgendaEvent edge cases", () => {
  it("maps a real-shaped event", () => {
    expect(parseOpenAgendaEvent(base, "openagenda_rouen", WINDOW)).toEqual({
      title: "Puzzle participatif",
      description: "Cela fait 3 ans que notre puzzle est assemblé en moins de 10 jours.",
      date_start: "2026-12-05",
      date_end: "2027-02-06",
      time: "10:00",
      location: "Bibliothèque Parment",
      address: "8 All. Eugène Delacroix, 76000, Rouen",
      url: "https://openagenda.com/rouen-bibliotheques/events/5730067_puzzle-participatif",
      image_url: "https://img.openagenda.com/main/dacc660e.base.image.jpg",
      thumb_url: "https://img.openagenda.com/main/dacc660e.thumb.image.jpg",
      source: "openagenda_rouen",
      raw_category: "",
    });
  });

  it("does not repeat the postal code and city already in the address", () => {
    const event = parseOpenAgendaEvent(
      { ...base, location: { name: "Baba Yaga", address: "166, place Henry IV, 76000 Rouen", postalCode: "76000", city: "Rouen" } },
      "x",
      WINDOW,
    );
    expect(event?.address).toBe("166, place Henry IV, 76000 Rouen");
  });

  it("only skips postal code and city when the street already ends with them", () => {
    expect(fullAddress("166, place Henry IV, 76000 Rouen", "76000", "Rouen")).toBe("166, place Henry IV, 76000 Rouen");
    expect(fullAddress("12 rue de Rouen", "76000", "Rouen")).toBe("12 rue de Rouen, 76000, Rouen");
    expect(fullAddress("3 rue Eugène Varlin", "76260", "Eu")).toBe("3 rue Eugène Varlin, 76260, Eu");
    expect(fullAddress("", "76000", "Rouen")).toBe("76000, Rouen");
  });

  it("reads multilingual fields", () => {
    const event = parseOpenAgendaEvent({ ...base, title: { fr: "Concert", en: "Gig" } }, "x", WINDOW);
    expect(event?.title).toBe("Concert");
  });

  it("drops the image when only the directory prefix is given", () => {
    const event = parseOpenAgendaEvent({ ...base, image: { base: "https://img.openagenda.com/main/" } }, "x", WINDOW);
    expect(event?.image_url).toBe("");
  });

  it("falls back to registration then links, skipping mailto", () => {
    const noCanonical = { ...base, canonicalUrl: undefined };
    expect(
      parseOpenAgendaEvent(
        { ...noCanonical, registration: [{ type: "link", value: "mailto:a@b.fr" }, { type: "link", value: "https://billet.fr" }] },
        "x",
        WINDOW,
      )?.url,
    ).toBe("https://billet.fr");
    expect(
      parseOpenAgendaEvent({ ...noCanonical, links: [{ link: "mailto:a@b.fr" }, { link: "https://site.fr" }] }, "x", WINDOW)?.url,
    ).toBe("https://site.fr");
  });

  it("rejects events without title or start date", () => {
    expect(parseOpenAgendaEvent({ ...base, title: "" }, "x", WINDOW)).toBeNull();
    expect(parseOpenAgendaEvent({ ...base, firstTiming: null }, "x", WINDOW)).toBeNull();
  });
});
