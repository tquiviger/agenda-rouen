import { describe, expect, it, vi } from "vitest";
import { categorize, type Classifier } from "./classify";
import { rawEvent } from "./test-helpers";

describe("categorize", () => {
  it("resolves known raw categories without calling the LLM", async () => {
    const classifier = vi.fn<Classifier>();
    const e = rawEvent({ raw_category: "Concerts à Rouen" });
    const result = await categorize([e], classifier);
    expect(result.get(e)).toBe("musique");
    expect(classifier).not.toHaveBeenCalled();
  });

  it("returns null for raw categories mapped to drop", async () => {
    const e = rawEvent({ raw_category: "Marchés à Rouen" });
    expect((await categorize([e], null)).get(e)).toBeNull();
  });

  it("applies source overrides before anything else", async () => {
    const classifier = vi.fn<Classifier>();
    const e = rawEvent({ source: "openagenda_bibliotheques", raw_category: "Concerts à Rouen" });
    expect((await categorize([e], classifier)).get(e)).toBe("ateliers");
    expect(classifier).not.toHaveBeenCalled();
  });

  it("asks the LLM for unknown categories and uncategorized events, once per unique value", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) =>
      items.map((i) => (i.includes("Jazz") || i.includes("Opéra") ? "musique" : "sport")),
    );
    const a = rawEvent({ raw_category: "Opéra à Rouen" });
    const b = rawEvent({ raw_category: "Opéra à Rouen", title: "Autre" });
    const c = rawEvent({ title: "Soirée Jazz" });
    const d = rawEvent({ title: "Soirée Jazz", source: "openagenda_metropole" });

    const result = await categorize([a, b, c, d], classifier);

    expect(classifier).toHaveBeenCalledTimes(2);
    expect(classifier.mock.calls[0][1]).toEqual(["Opéra à Rouen"]);
    expect(classifier.mock.calls[1][1]).toEqual(["Soirée Jazz"]);
    expect([a, b, c, d].map((e) => result.get(e))).toEqual(["musique", "musique", "musique", "musique"]);
  });

  it("sends the title, the place and the start of the description, cut to 200 characters", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => "musique"));
    const e = rawEvent({
      title: "Les Vieilles Charrues",
      location: "Le 106",
      description: `  Trois  jours\nde ${"concerts ".repeat(40)}`,
    });
    await categorize([e], classifier);
    const [item] = classifier.mock.calls[0][1];
    const prefix = "Les Vieilles Charrues | lieu : Le 106 | description : ";
    expect(item.startsWith(`${prefix}Trois jours de concerts concerts`)).toBe(true);
    expect(item.length).toBe(prefix.length + 200);
  });

  it("sends the source's category label as a hint, between the place and the description", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => "spectacles"));
    const e = rawEvent({ title: "Sorcellerie", location: "Place Saint-Sever", description: "Un spectacle", category_hint: "Spectacle" });
    const result = await categorize([e], classifier);
    expect(classifier.mock.calls[0][1]).toEqual([
      "Sorcellerie | lieu : Place Saint-Sever | catégorie de la source : Spectacle | description : Un spectacle",
    ]);
    expect(classifier.mock.calls[0][0]).toContain("catégorie de la source");
    expect(result.get(e)).toBe("spectacles");
  });

  it("sends the title alone when the description is empty or repeats it", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => "musique"));
    const a = rawEvent({ title: "Soirée Jazz", description: " " });
    const b = rawEvent({ title: "Avant Première Surprise", description: "Avant première surprise" });
    await categorize([a, b], classifier);
    expect(classifier.mock.calls[0][1]).toEqual(["Soirée Jazz", "Avant Première Surprise"]);
  });

  it("uses the JDS day-list place, so a detail page answering or not gives the same item", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => "musique"));
    const id_basis = { location: "Le 106", end: "2026-12-12" };
    const a = rawEvent({ title: "Concert", location: "Le 106 - Grande salle", id_basis });
    const b = rawEvent({ title: "Concert", location: "Le 106", id_basis });
    await categorize([a, b], classifier);
    expect(classifier.mock.calls[0][1]).toEqual(["Concert | lieu : Le 106"]);
  });

  it("ignores whitespace when checking whether the description repeats the title", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => "musique"));
    const e = rawEvent({ title: "Soirée  Jazz ", description: "soirée jazz" });
    await categorize([e], classifier);
    expect(classifier.mock.calls[0][1]).toEqual(["Soirée  Jazz "]);
  });

  it("classifies same-titled events with different descriptions separately", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) =>
      items.map((i) => (i.includes("contes") ? "famille" : "musique")),
    );
    const a = rawEvent({ title: "Noël au musée", description: "Lecture de contes pour les enfants" });
    const b = rawEvent({ title: "Noël au musée", description: "Concert de la chorale" });
    const c = rawEvent({ title: "Noël au musée", description: "Concert de la chorale", date_start: "2026-12-19" });
    const result = await categorize([a, b, c], classifier);
    expect(classifier.mock.calls[0][1]).toHaveLength(2);
    expect([a, b, c].map((e) => result.get(e))).toEqual(["famille", "musique", "musique"]);
  });

  it("classifies events with an uninformative raw category by title and description", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => "festival"));
    const e = rawEvent({ title: "Feu d'artifice", description: "Pour la nouvelle année", raw_category: "Manifestations à Rouen" });
    expect((await categorize([e], classifier)).get(e)).toBe("festival");
    expect(classifier.mock.calls[0][1]).toEqual(["Feu d'artifice | description : Pour la nouvelle année"]);
    expect((await categorize([e], null)).get(e)).toBe("autre");
  });

  it("classifies JDS 'Spectacles à Rouen' events by title, place and description, like events without a raw category", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => "ateliers"));
    const uncategorized = rawEvent({ title: "Soirée Jazz" });
    const e = rawEvent({
      title: "Les Tricotines",
      location: "Salle Delaporte",
      description: "Atelier tricot",
      raw_category: "Spectacles à Rouen",
    });

    const result = await categorize([uncategorized, e], classifier);

    expect(result.get(e)).toBe("ateliers");
    expect(classifier).toHaveBeenCalledOnce();
    expect(classifier.mock.calls[0][1]).toEqual([
      "Soirée Jazz",
      "Les Tricotines | lieu : Salle Delaporte | description : Atelier tricot",
    ]);
  });

  it("keeps the precise JDS show raw categories in 'spectacles' without asking the LLM", async () => {
    const classifier = vi.fn<Classifier>();
    const play = rawEvent({ title: "Le Misanthrope", raw_category: "Théâtre à Rouen" });
    const standUp = rawEvent({ title: "Stand-up", raw_category: "Humour à Rouen" });
    const result = await categorize([play, standUp], classifier);
    expect([result.get(play), result.get(standUp)]).toEqual(["spectacles", "spectacles"]);
    expect(classifier).not.toHaveBeenCalled();
  });

  it("keeps lotos in 'autre' without asking the LLM", async () => {
    const classifier = vi.fn<Classifier>();
    const e = rawEvent({ title: "Super loto", raw_category: "Lotos à Rouen" });
    expect((await categorize([e], classifier)).get(e)).toBe("autre");
    expect(classifier).not.toHaveBeenCalled();
  });

  it("batches events by 100", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) => items.map(() => undefined));
    const events = Array.from({ length: 250 }, (_, i) => rawEvent({ title: `Event ${i}` }));
    await categorize(events, classifier);
    expect(classifier.mock.calls.map((call) => call[1].length)).toEqual([100, 100, 50]);
  });

  it("falls back to 'autre' for invalid LLM answers or no classifier", async () => {
    const e = rawEvent({ title: "Truc" });
    expect((await categorize([e], async () => ["cuisine"])).get(e)).toBe("autre");
    expect((await categorize([e], async () => [undefined])).get(e)).toBe("autre");
    expect((await categorize([e], null)).get(e)).toBe("autre");
  });

  it("maps answers back by position, not by text", async () => {
    const a = rawEvent({ title: "Concert « Jazz » – Hangar 23" });
    const b = rawEvent({ title: "Match de foot" });
    const result = await categorize([a, b], async () => ["musique", "sport"]);
    expect([result.get(a), result.get(b)]).toEqual(["musique", "sport"]);
  });

  it("propagates LLM failures so the build fails", async () => {
    const e = rawEvent({ title: "Truc" });
    await expect(categorize([e], async () => Promise.reject(new Error("503")))).rejects.toThrow("503");
  });
});
