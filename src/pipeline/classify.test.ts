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

  it("asks the LLM for unknown categories and untitled events, once per unique value", async () => {
    const classifier = vi.fn<Classifier>(async (_system, items) =>
      items.map((i) => (i.includes("Jazz") || i.includes("Opéra") ? "musique" : "sport")),
    );
    const a = rawEvent({ raw_category: "Opéra à Rouen" });
    const b = rawEvent({ raw_category: "Opéra à Rouen", title: "Autre" });
    const c = rawEvent({ title: "Soirée Jazz" });
    const d = rawEvent({ title: "Soirée Jazz", source: "openagenda_rouen" });

    const result = await categorize([a, b, c, d], classifier);

    expect(classifier).toHaveBeenCalledTimes(2);
    expect(classifier.mock.calls[0][1]).toEqual(["Opéra à Rouen"]);
    expect(classifier.mock.calls[1][1]).toEqual(["Soirée Jazz"]);
    expect([a, b, c, d].map((e) => result.get(e))).toEqual(["musique", "musique", "musique", "musique"]);
  });

  it("batches titles by 100", async () => {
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
