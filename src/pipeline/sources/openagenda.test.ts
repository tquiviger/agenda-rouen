import { describe, expect, it } from "vitest";
import { parseOpenAgendaEvent } from "./openagenda";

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

describe("parseOpenAgendaEvent", () => {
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
