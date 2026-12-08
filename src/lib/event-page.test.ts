import { describe, expect, it } from "vitest";
import { eventPath, findEventBySlug, pageDescription, pathSearchWords } from "./event-page";
import type { Event } from "./types";

// 2026-12-08 is a Tuesday.
const BUILD_DAY = "2026-12-08";

function event(overrides: Partial<Event> = {}): Event {
  return {
    id: "a09cff87898c95c6",
    title: "Concert",
    description: "",
    date_start: BUILD_DAY,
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

describe("eventPath", () => {
  it("reads the title without accents or punctuation, then the id", () => {
    const e = event({ id: "a09cff87898c95c6", title: "Exposition - Enfants et alcools : normes, éducation, prévention" });
    expect(eventPath(e)).toBe("/evenements/exposition-enfants-et-alcools-normes-education-prevention-a09cff87898c95c6");
  });

  it("drops leading and trailing punctuation and typographic apostrophes", () => {
    const e = event({ id: "72e9cfea738918fd", title: "« L’Aître Saint-Maclou, un joyau rouennais ! »" });
    expect(eventPath(e)).toBe("/evenements/l-aitre-saint-maclou-un-joyau-rouennais-72e9cfea738918fd");
  });

  it("cuts a long title at a word, within 60 characters, without a trailing hyphen", () => {
    const e = event({
      id: "76728a147bd8651d",
      title: "Paris Comedy Club - Les humoristes les plus drôles de la nouvelle génération",
    });
    expect(eventPath(e)).toBe("/evenements/paris-comedy-club-les-humoristes-les-plus-droles-de-la-76728a147bd8651d");
  });

  it("spells out œ and æ", () => {
    const e = event({ id: "0f1e2d3c4b5a6978", title: "Cœur de pirate, ex æquo" });
    expect(eventPath(e)).toBe("/evenements/coeur-de-pirate-ex-aequo-0f1e2d3c4b5a6978");
  });

  it("is the id alone for a title without letters or digits", () => {
    expect(eventPath(event({ id: "0123456789abcdef", title: "!!! ?" }))).toBe("/evenements/0123456789abcdef");
  });
});

describe("findEventBySlug", () => {
  const expo = event({ id: "a09cff87898c95c6", title: "Exposition : Enfants et alcools" });
  const visit = event({ id: "72e9cfea738918fd", title: "L’Aître Saint-Maclou" });

  it("finds the event whose path ends with the slug", () => {
    expect(findEventBySlug([expo, visit], "l-aitre-saint-maclou-72e9cfea738918fd")).toBe(visit);
  });

  it("finds nothing for an unknown id or a title that no longer matches", () => {
    expect(findEventBySlug([expo, visit], "l-aitre-saint-maclou-ffffffffffffffff")).toBeNull();
    expect(findEventBySlug([expo, visit], "ancien-titre-72e9cfea738918fd")).toBeNull();
  });
});

describe("pageDescription", () => {
  it("gives the date, the place, then the description", () => {
    const e = event({
      date_start: "2026-12-12",
      time: "20:00",
      location: "Le 106",
      address: "Quai Jean de Béthencourt, 76100 Rouen",
      description: "Rock indé venu de Glasgow.",
    });
    expect(pageDescription(e, BUILD_DAY)).toBe("Samedi 12 décembre à 20h00, Le 106. Rock indé venu de Glasgow.");
  });

  it("cuts the description at a word so the whole fits in 160 characters", () => {
    const e = event({
      date_start: "2026-12-12",
      location: "Le 106",
      description:
        "Une soirée de concerts avec trois groupes de la scène normande, une scène ouverte en première partie et un bar associatif tenu par les bénévoles du festival rouennais.",
    });
    const text = pageDescription(e, BUILD_DAY);
    expect(text).toBe(
      "Samedi 12 décembre, Le 106. Une soirée de concerts avec trois groupes de la scène normande, une scène ouverte en première partie et un bar associatif tenu par…",
    );
    expect(text.length).toBeLessThanOrEqual(160);
  });

  it("gives an event with sessions its next session from the build day, its place and the other dates", () => {
    const e = event({
      date_start: "2026-12-01",
      date_end: "2026-12-20",
      continuous: false,
      location: "Bibliothèque Parment",
      address: "Rue Parment, 76000 Rouen",
      sessions: [
        { date: "2026-12-01", start: "14:00", end: "" },
        { date: "2026-12-10", start: "15:00", end: "", location: "Bibliothèque Simone de Beauvoir", address: "76100 Rouen" },
        { date: "2026-12-17", start: "15:00", end: "" },
        { date: "2026-12-20", start: "15:00", end: "" },
      ],
    });
    expect(pageDescription(e, BUILD_DAY)).toBe("Jeudi 10 décembre à 15h00 (+2 dates), Bibliothèque Simone de Beauvoir.");
  });

  it("gives a long-running event its range", () => {
    const e = event({
      date_start: "2026-04-10",
      date_end: "2027-01-15",
      location: "Musée national de l'Éducation",
      description: "Images et imaginaires",
    });
    expect(pageDescription(e, BUILD_DAY)).toBe("Jusqu'au 15 janv. 2027, Musée national de l'Éducation. Images et imaginaires");
  });

  it("leaves the description out, and cuts the place at a word, when date and place take the 160 characters", () => {
    const e = event({ location: "Salle ".repeat(30).trim(), description: "Concert de Noël." });
    const text = pageDescription(e, BUILD_DAY);
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text).toMatch(/^Mardi 8 décembre, Salle( Salle)+…$/);
  });

  it("stays within 160 characters when date and place leave no room for the description", () => {
    // "Mardi 8 décembre, " is 18 characters.
    for (const total of [158, 159, 160]) {
      const location = "x".repeat(total - 18);
      const text = pageDescription(event({ location, description: "Concert de Noël au profit des Restos du cœur." }), BUILD_DAY);
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text.startsWith(`Mardi 8 décembre, ${location}`)).toBe(true);
      expect(text).not.toContain("Concert");
    }
  });

  it("falls back to the address without a venue, and leaves the place out without either", () => {
    expect(pageDescription(event({ address: "76100 Rouen" }), BUILD_DAY)).toBe("Mardi 8 décembre, 76100 Rouen.");
    expect(pageDescription(event(), BUILD_DAY)).toBe("Mardi 8 décembre.");
  });
});

describe("pathSearchWords", () => {
  it("reads the title words of an event page path, without the id", () => {
    expect(pathSearchWords("/evenements/l-aitre-saint-maclou-un-joyau-rouennais-72e9cfea738918fd")).toBe(
      "l aitre saint maclou un joyau rouennais",
    );
  });

  it("keeps every word when the path does not end with an id", () => {
    expect(pathSearchWords("/evenements/concert-de-jazz/")).toBe("concert de jazz");
  });

  it("decodes an encoded path", () => {
    expect(pathSearchWords("/evenements/caf%C3%A9-th%C3%A9%C3%A2tre-a09cff87898c95c6")).toBe("café théâtre");
  });

  it("gives nothing for a path with the id alone, outside event pages, or below one", () => {
    expect(pathSearchWords("/evenements/0123456789abcdef")).toBeNull();
    expect(pathSearchWords("/evenements/")).toBeNull();
    expect(pathSearchWords("/nimporte")).toBeNull();
    expect(pathSearchWords("/evenements/concert/plan")).toBeNull();
    expect(pathSearchWords("/evenements/%E0%A4%A")).toBeNull();
  });
});
