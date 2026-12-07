import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fullAddress, parseOpenAgendaEvent } from "./openagenda";

const page = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-page.json", import.meta.url), "utf8"),
) as { events: Parameters<typeof parseOpenAgendaEvent>[0][] };

describe("parseOpenAgendaEvent on a real API page", () => {
  const events = page.events.map((raw) => parseOpenAgendaEvent(raw, "openagenda_rouen"));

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
    expect(parseOpenAgendaEvent(base, "openagenda_rouen")).toEqual({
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
    const event = parseOpenAgendaEvent({ ...base, title: { fr: "Concert", en: "Gig" } }, "x");
    expect(event?.title).toBe("Concert");
  });

  it("drops the image when only the directory prefix is given", () => {
    const event = parseOpenAgendaEvent({ ...base, image: { base: "https://img.openagenda.com/main/" } }, "x");
    expect(event?.image_url).toBe("");
  });

  it("falls back to registration then links, skipping mailto", () => {
    const noCanonical = { ...base, canonicalUrl: undefined };
    expect(
      parseOpenAgendaEvent(
        { ...noCanonical, registration: [{ type: "link", value: "mailto:a@b.fr" }, { type: "link", value: "https://billet.fr" }] },
        "x",
      )?.url,
    ).toBe("https://billet.fr");
    expect(
      parseOpenAgendaEvent({ ...noCanonical, links: [{ link: "mailto:a@b.fr" }, { link: "https://site.fr" }] }, "x")?.url,
    ).toBe("https://site.fr");
  });

  it("rejects events without title or start date", () => {
    expect(parseOpenAgendaEvent({ ...base, title: "" }, "x")).toBeNull();
    expect(parseOpenAgendaEvent({ ...base, firstTiming: null }, "x")).toBeNull();
  });
});
