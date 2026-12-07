import { describe, expect, it } from "vitest";
import { MIN_EVENTS, PipelineError, runPipeline } from "./run";
import { rawEvent } from "./test-helpers";
import type { Source } from "./types";

const NOW = new Date("2026-12-07T23:30:00Z");

function source(name: string, count: number, enabled = true): Source {
  return {
    name,
    enabled,
    scrape: async () =>
      Array.from({ length: count }, (_, i) => rawEvent({ title: `${name} ${i}`, source: name, raw_category: "Concerts à Rouen" })),
  };
}

describe("runPipeline", () => {
  it("returns events, per-source counts and skipped sources", async () => {
    const { file, skipped } = await runPipeline(
      [source("a", MIN_EVENTS), source("b", 3), source("off", 0, false)],
      null,
      NOW,
    );
    expect(file.events).toHaveLength(MIN_EVENTS + 3);
    expect(file.sources).toEqual({ a: MIN_EVENTS, b: 3 });
    expect(file.generated_at).toBe(NOW.toISOString());
    expect(skipped).toEqual(["off"]);
  });

  it("passes a Paris-time window to sources", async () => {
    let today = "";
    const spy: Source = { name: "spy", enabled: true, scrape: async (w) => ((today = w.today), []) };
    await runPipeline([spy], null, NOW).catch(() => {});
    expect(today).toBe("2026-12-08");
  });

  it("fails when an enabled source throws or returns nothing, reporting every problem", async () => {
    const broken: Source = { name: "broken", enabled: true, scrape: async () => Promise.reject(new Error("HTTP 500")) };
    const error = await runPipeline([source("a", MIN_EVENTS), source("empty", 0), broken], null, NOW).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PipelineError);
    expect((error as PipelineError).problems).toEqual([
      "empty: 0 events (site layout or API changed?)",
      "broken: Error: HTTP 500",
    ]);
  });

  it("fails below the minimum event count", async () => {
    await expect(runPipeline([source("a", MIN_EVENTS - 1)], null, NOW)).rejects.toThrow(/minimum/);
  });
});
