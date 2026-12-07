import { describe, expect, it } from "vitest";
import type { Category } from "../lib/types";
import { mergeEvents } from "./merge";
import { rawEvent } from "./test-helpers";
import type { RawEvent } from "./types";

const categorized = (events: RawEvent[], category: Category | null = "musique") =>
  new Map(events.map((e) => [e, category]));

describe("mergeEvents", () => {
  it("dedups by normalized title and start date, merging urls and sources", () => {
    const a = rawEvent({ title: "Soirée  Jazz", source: "jds", url: "https://jds.fr/a", description: "court" });
    const b = rawEvent({ title: "soirée jazz ", source: "openagenda_rouen", url: "https://oa.fr/b", description: "plus long" });
    const [event, ...rest] = mergeEvents([a, b], categorized([a, b]));

    expect(rest).toHaveLength(0);
    expect(event.description).toBe("plus long");
    expect(event.urls).toEqual(["https://oa.fr/b", "https://jds.fr/a"]);
    expect(event.sources).toEqual(["openagenda_rouen", "jds"]);
  });

  it("keeps events on different dates apart", () => {
    const a = rawEvent({ date_start: "2026-12-12" });
    const b = rawEvent({ date_start: "2026-12-13" });
    expect(mergeEvents([a, b], categorized([a, b]))).toHaveLength(2);
  });

  it("prefers the overridden source as the kept entry", () => {
    const a = rawEvent({ source: "openagenda_metropole", description: "très longue description" });
    const b = rawEvent({ source: "openagenda_bibliotheques", description: "" });
    expect(mergeEvents([a, b], categorized([a, b]))[0].sources[0]).toBe("openagenda_bibliotheques");
  });

  it("merges multi-day events on title and end date, keeping the earliest start and an image", () => {
    const jds = rawEvent({ title: "Marché de Noël de Rouen 2026", source: "jds", date_start: "2026-12-09", date_end: "2026-12-27", description: "longue description" });
    const oa = rawEvent({ title: "Marche de noël de Rouen !", source: "openagenda_rouen", date_start: "2026-11-25", date_end: "2026-12-27", image_url: "https://img/x.jpg", thumb_url: "https://img/t.jpg" });
    const [event, ...rest] = mergeEvents([jds, oa], categorized([jds, oa]));
    expect(rest).toHaveLength(0);
    expect(event).toMatchObject({ date_start: "2026-11-25", image_url: "https://img/x.jpg", thumb_url: "https://img/t.jpg" });
    expect(event.sources).toEqual(["jds", "openagenda_rouen"]);
  });

  it("gives multi-day events the same id whatever their placeholder start", () => {
    const monday = rawEvent({ date_start: "2026-12-07", date_end: "2026-12-27" });
    const tuesday = rawEvent({ date_start: "2026-12-08", date_end: "2026-12-27" });
    expect(mergeEvents([monday], categorized([monday]))[0].id).toBe(mergeEvents([tuesday], categorized([tuesday]))[0].id);
  });

  it("drops events categorized as null", () => {
    const a = rawEvent();
    expect(mergeEvents([a], categorized([a], null))).toEqual([]);
  });

  it("produces stable ids and sorts by date", () => {
    const late = rawEvent({ title: "B", date_start: "2026-12-20" });
    const early = rawEvent({ title: "A", date_start: "2026-12-10" });
    const first = mergeEvents([late, early], categorized([late, early]));
    const second = mergeEvents([early, late], categorized([early, late]));
    expect(first.map((e) => e.title)).toEqual(["A", "B"]);
    expect(first.map((e) => e.id)).toEqual(second.map((e) => e.id));
    expect(first[0].id).toMatch(/^[0-9a-f]{16}$/);
  });
});
