import { describe, expect, it, vi } from "vitest";
import { FEATURED_COUNT } from "../lib/agenda";
import type { Classifier } from "./classify";
import { MAX_FAILED_GEOCODING_PERCENT, type Geocoder } from "./geocode";
import type { ImageCopier } from "./images";
import { MIN_EVENTS, PipelineError, runPipeline } from "./run";
import { rawEvent } from "./test-helpers";
import type { RawEvent, Source } from "./types";

const NOW = new Date("2026-12-07T23:30:00Z");

function source(name: string, count: number, enabled = true): Source {
  return {
    name,
    enabled,
    scrape: async () =>
      Array.from({ length: count }, (_, i) => rawEvent({ title: `${name} ${i}`, source: name, raw_category: "Concerts à Rouen" })),
  };
}

/** MIN_EVENTS events, the first ones with the given image URLs. */
function sourceWithImages(imageUrls: string[]): Source {
  const events: RawEvent[] = Array.from({ length: MIN_EVENTS }, (_, i) =>
    rawEvent({ title: `Concert ${i}`, raw_category: "Concerts à Rouen", image_url: imageUrls[i] ?? "" }),
  );
  return { name: "jds", enabled: true, scrape: async () => events };
}

/** Copies every image to "local:<url>" with ratio 1.5, except the failing ones. */
function fakeCopier(failing: string[] = []): ImageCopier {
  return async (urls) => ({
    images: new Map(urls.filter((u) => !failing.includes(u)).map((u) => [u, { id: `local:${u}`, ratio: 1.5 }])),
    failures: failing.filter((u) => urls.includes(u)).map((u) => `${u}: HTTP 404`),
  });
}

describe("runPipeline", () => {
  it("returns events, per-source counts and skipped sources", async () => {
    const { file, skipped } = await runPipeline(
      [source("a", MIN_EVENTS), source("b", 3), source("off", 0, false)],
      null,
      fakeCopier(),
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
    await runPipeline([spy], null, fakeCopier(), NOW).catch(() => {});
    expect(today).toBe("2026-12-08");
  });

  it("fails when an enabled source throws or returns nothing, reporting every problem", async () => {
    const broken: Source = { name: "broken", enabled: true, scrape: async () => Promise.reject(new Error("HTTP 500")) };
    const error = await runPipeline([source("a", MIN_EVENTS), source("empty", 0), broken], null, fakeCopier(), NOW).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PipelineError);
    expect((error as PipelineError).problems).toEqual([
      "empty: 0 events (site layout or API changed?)",
      "broken: Error: HTTP 500",
    ]);
  });

  it("fails below the minimum event count", async () => {
    await expect(runPipeline([source("a", MIN_EVENTS - 1)], null, fakeCopier(), NOW)).rejects.toThrow(/minimum/);
  });

  it("publishes events with the local copy of their image", async () => {
    const { file } = await runPipeline([sourceWithImages(["https://x/a.jpg"])], null, fakeCopier(), NOW);

    const byTitle = new Map(file.events.map((e) => [e.title, e]));
    expect(byTitle.get("Concert 0")?.image_id).toBe("local:https://x/a.jpg");
    expect(byTitle.get("Concert 1")?.image_id).toBe("");
    expect(file.events.some((e) => "image_url" in e)).toBe(false);
  });

  it("shows the placeholder for images that could not be copied", async () => {
    const urls = ["https://x/a.jpg", "https://x/b.jpg", "https://x/c.jpg"];
    const { file } = await runPipeline([sourceWithImages(urls)], null, fakeCopier(["https://x/b.jpg"]), NOW);

    const byTitle = new Map(file.events.map((e) => [e.title, e]));
    expect(byTitle.get("Concert 0")?.image_id).toBe("local:https://x/a.jpg");
    expect(byTitle.get("Concert 1")?.image_id).toBe("");
  });

  it("publishes an image credit only with the copy of its image", async () => {
    const stock = "https://x/stock.webp";
    const urls = [stock, stock, stock, "https://x/a.jpg", "https://x/b.jpg"];
    const events = Array.from({ length: MIN_EVENTS }, (_, i) =>
      rawEvent({ title: `Concert ${i}`, raw_category: "Concerts à Rouen", image_url: urls[i] ?? "", image_credit: "Studio" }),
    );
    const jds: Source = { name: "jds", enabled: true, scrape: async () => events };
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { file } = await runPipeline([jds], null, fakeCopier(["https://x/b.jpg"]), NOW);
    vi.mocked(console.log).mockRestore();

    const credited = file.events.filter((e) => "image_credit" in e);
    expect(credited.map((e) => [e.title, e.image_credit])).toEqual([["Concert 3", "Studio"]]);
  });

  it("drops images shared by three titles before copying them, and logs it", async () => {
    const stock = "https://x/stock.webp";
    const copier = vi.fn(fakeCopier());
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { file } = await runPipeline([sourceWithImages([stock, stock, stock, "https://x/a.jpg"])], null, copier, NOW);
    const lines = log.mock.calls.map((args) => args.join(" "));
    log.mockRestore();

    expect(copier).toHaveBeenCalledWith(["https://x/a.jpg"]);
    const byTitle = new Map(file.events.map((e) => [e.title, e]));
    expect(["Concert 0", "Concert 1", "Concert 2"].map((t) => byTitle.get(t)?.image_id)).toEqual(["", "", ""]);
    expect(byTitle.get("Concert 3")?.image_id).toBe("local:https://x/a.jpg");
    expect(lines).toContain("Generic images: 1 JDS image dropped (shared by 3+ titles), from 3 cards");
  });

  it("gives an event with a generic image the image of another of its sources", async () => {
    const stock = "https://x/stock.webp";
    const openagenda: Source = {
      name: "openagenda",
      enabled: true,
      scrape: async () => [
        rawEvent({ title: "Concert 1", source: "openagenda", raw_category: "Concerts à Rouen", image_url: "https://oa/1.jpg" }),
      ],
    };
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { file } = await runPipeline([sourceWithImages([stock, stock, stock]), openagenda], null, fakeCopier(), NOW);
    const lines = log.mock.calls.map((args) => args.join(" "));
    log.mockRestore();

    const byTitle = new Map(file.events.map((e) => [e.title, e]));
    expect(byTitle.get("Concert 1")?.sources).toEqual(["jds", "openagenda"]);
    expect(["Concert 0", "Concert 1", "Concert 2"].map((t) => byTitle.get(t)?.image_id)).toEqual([
      "",
      "local:https://oa/1.jpg",
      "",
    ]);
    expect(lines).toContain("Generic images: 1 JDS image dropped (shared by 3+ titles), from 3 cards");
  });

  it("keeps an image shared by the dates of one event", async () => {
    const poster = "https://x/poster.webp";
    const dates: Source = {
      name: "jds",
      enabled: true,
      scrape: async () => [
        ...["2026-12-10", "2026-12-11", "2026-12-12"].map((date_start) =>
          rawEvent({ title: "Atelier tricot", date_start, location: "Bibliothèque Parment", raw_category: "Concerts à Rouen", image_url: poster }),
        ),
        rawEvent({ title: "Atelier tricot 2026", location: "Bibliothèque Parment", raw_category: "Concerts à Rouen", image_url: poster }),
        ...Array.from({ length: MIN_EVENTS }, (_, i) => rawEvent({ title: `Concert ${i}`, raw_category: "Concerts à Rouen" })),
      ],
    };
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { file } = await runPipeline([dates], null, fakeCopier(), NOW);
    log.mockRestore();

    const tricot = file.events.filter((e) => e.title.startsWith("Atelier tricot"));
    expect(tricot.length).toBeGreaterThan(0);
    expect(tricot.every((e) => e.image_id === `local:${poster}`)).toBe(true);
  });

  it("fails when more than half of the images cannot be copied", async () => {
    const urls = ["https://x/a.jpg", "https://x/b.jpg", "https://x/c.jpg"];
    await expect(
      runPipeline([sourceWithImages(urls)], null, fakeCopier(["https://x/a.jpg", "https://x/b.jpg"]), NOW),
    ).rejects.toThrow(/2\/3 images/);
  });

  describe("geocoding", () => {
    /** MIN_EVENTS JDS events, each at its own address "<i> Rue X, 76000 Rouen". */
    const placedSource: Source = {
      name: "jds",
      enabled: true,
      scrape: async () =>
        Array.from({ length: MIN_EVENTS }, (_, i) =>
          rawEvent({ title: `Concert ${i}`, raw_category: "Concerts à Rouen", address: `${i} Rue X, 76000 Rouen` }),
        ),
    };
    /** Finds every address, except the not found and failing ones. */
    const fakeGeocoder =
      ({ notFound = [] as string[], failing = [] as string[] } = {}): Geocoder =>
      async (toGeocode) => {
        const addresses = toGeocode.map((p) => p.address);
        return {
          places: new Map(
            addresses
              .filter((a) => !notFound.includes(a) && !failing.includes(a))
              .map((a) => [a, { lat: 49.44, lng: 1.09, insee: "76540", postalCode: "76000" }]),
          ),
          venues: new Map(),
          notFound: notFound.filter((a) => addresses.includes(a)),
          failures: failing.filter((a) => addresses.includes(a)).map((a) => `${a}: HTTP 503`),
          total: addresses.length,
        };
      };
    const address = (i: number) => `${i} Rue X, 76000 Rouen`;

    it("gives JDS places their geocoded position and sector, and leaves those not found without", async () => {
      const { file } = await runPipeline([placedSource], null, fakeCopier(), NOW, {
        geocode: fakeGeocoder({ notFound: [address(1)] }),
      });

      const byTitle = new Map(file.events.map((e) => [e.title, e]));
      expect(byTitle.get("Concert 0")).toMatchObject({ lat: 49.44, lng: 1.09, sector: "rive-droite" });
      expect(byTitle.get("Concert 1")).not.toHaveProperty("lat");
      expect(byTitle.get("Concert 1")).not.toHaveProperty("sector");
    });

    it("copies images while geocoding, and gives geocoded events their image", async () => {
      const withImage: Source = {
        ...placedSource,
        scrape: async (window) => (await placedSource.scrape(window)).map((e, i) => ({ ...e, image_url: `https://img/${i}` })),
      };
      let copyStarted!: () => void;
      const copying = new Promise<void>((resolve) => (copyStarted = resolve));
      const copier: ImageCopier = (urls) => {
        copyStarted();
        return fakeCopier()(urls);
      };
      // Waits for the copy to start: deadlocks if the steps run one after the other.
      const geocode: Geocoder = async (places) => {
        await copying;
        return fakeGeocoder()(places);
      };

      const { file } = await runPipeline([withImage], null, copier, NOW, { geocode });

      const first = file.events.find((e) => e.title === "Concert 0");
      expect(first).toMatchObject({ lat: 49.44, image_id: "local:https://img/0", image_ratio: 1.5 });
      expect(first).not.toHaveProperty("image_url");
    });

    it("leaves the ratio out when the copier could not read it", async () => {
      const withImage: Source = {
        ...placedSource,
        scrape: async (window) => (await placedSource.scrape(window)).map((e, i) => ({ ...e, image_url: `https://img/${i}` })),
      };
      const unread: ImageCopier = async (urls) => ({ images: new Map(urls.map((u) => [u, { id: `local:${u}` }])), failures: [] });

      const { file } = await runPipeline([withImage], null, unread, NOW, { geocode: fakeGeocoder() });

      const first = file.events.find((e) => e.title === "Concert 0");
      expect(first).toMatchObject({ image_id: "local:https://img/0" });
      expect(first).not.toHaveProperty("image_ratio");
    });

    it("tolerates service failures on up to 10% of the addresses", async () => {
      const failing = Array.from({ length: (MIN_EVENTS * MAX_FAILED_GEOCODING_PERCENT) / 100 }, (_, i) => address(i));
      const { file } = await runPipeline([placedSource], null, fakeCopier(), NOW, { geocode: fakeGeocoder({ failing }) });
      expect(file.events.filter((e) => e.lat === undefined)).toHaveLength(failing.length);
    });

    it("measures failures against distinct addresses, whatever their spelling", async () => {
      const failing = Array.from({ length: (MIN_EVENTS * MAX_FAILED_GEOCODING_PERCENT) / 100 }, (_, i) => address(i));
      const geocode: Geocoder = async (addresses) => ({ ...(await fakeGeocoder({ failing })(addresses)), total: MIN_EVENTS / 2 });
      await expect(runPipeline([placedSource], null, fakeCopier(), NOW, { geocode })).rejects.toThrow(
        new RegExp(`${failing.length}/${MIN_EVENTS / 2} addresses`),
      );
    });

    it("fails when the service fails on more than 10% of the addresses", async () => {
      const failing = Array.from({ length: (MIN_EVENTS * MAX_FAILED_GEOCODING_PERCENT) / 100 + 1 }, (_, i) => address(i));
      await expect(
        runPipeline([placedSource], null, fakeCopier(), NOW, { geocode: fakeGeocoder({ failing }) }),
      ).rejects.toThrow(new RegExp(`${failing.length}/${MIN_EVENTS} addresses could not be geocoded`));
    });
  });

  describe("source volume guard", () => {
    const baseline = (counts: Record<string, number> | null) => async () => counts && { sources: counts, hooks: new Map() };

    it("fails when a source drops by more than half since production, naming the counts and the override", async () => {
      const error = await runPipeline([source("jds", 40), source("b", MIN_EVENTS)], null, fakeCopier(), NOW, {
        baseline: baseline({ jds: 100, b: MIN_EVENTS }),
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PipelineError);
      expect((error as PipelineError).problems).toEqual([
        "jds: 40 events, down 60% from 100 in production (limit 50%). Set ALLOW_SOURCE_DROP=1 to publish anyway.",
      ]);
    });

    it("rounds the reported drop up, so it never reads as within the limit", async () => {
      const error = await runPipeline([source("a", 101)], null, fakeCopier(), NOW, {
        baseline: baseline({ a: 203 }),
      }).catch((e: unknown) => e);
      expect((error as PipelineError).problems[0]).toMatch(/^a: 101 events, down 51% from 203 /);
    });

    it("fails just above half with an odd baseline, and passes just under", async () => {
      const run = (count: number) =>
        runPipeline([source("a", MIN_EVENTS), source("b", count)], null, fakeCopier(), NOW, {
          baseline: baseline({ b: 101 }),
        });
      await expect(run(50)).rejects.toThrow("b: 50 events, down 51% from 101");
      await expect(run(51)).resolves.toBeDefined();
    });

    it("ignores sources too small in production for a percentage to mean anything", async () => {
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      const { file } = await runPipeline([source("a", MIN_EVENTS), source("tiny", 2)], null, fakeCopier(), NOW, {
        baseline: baseline({ a: MIN_EVENTS, tiny: 19 }),
      });
      expect(file.sources.tiny).toBe(2);
      expect(log).toHaveBeenCalledWith(expect.stringContaining("tiny"));
      log.mockRestore();
    });

    it("treats a rejecting baseline fetcher as no baseline, keeping source errors as the failure", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const failing = async () => Promise.reject(new Error("boom"));
      await expect(
        runPipeline([source("a", MIN_EVENTS)], null, fakeCopier(), NOW, { baseline: failing }),
      ).resolves.toBeDefined();
      await expect(
        runPipeline([source("a", MIN_EVENTS), source("empty", 0)], null, fakeCopier(), NOW, { baseline: failing }),
      ).rejects.toThrow("empty: 0 events");
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("boom"));
      warn.mockRestore();
    });

    it("names the sources that have no production count", async () => {
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      await runPipeline([source("a", MIN_EVENTS), source("new", 3)], null, fakeCopier(), NOW, {
        baseline: baseline({ a: MIN_EVENTS }),
      });
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/no production count.*new/));
      log.mockRestore();
    });

    it("warns loudly whenever the override is on, even without a drop", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await runPipeline([source("a", MIN_EVENTS)], null, fakeCopier(), NOW, {
        baseline: baseline({ a: MIN_EVENTS }),
        allowSourceDrop: true,
      });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("ALLOW_SOURCE_DROP is on"));
      warn.mockRestore();
    });

    it("accepts a drop of exactly half, and a source production has no count for", async () => {
      const { file } = await runPipeline([source("a", MIN_EVENTS), source("new", 3)], null, fakeCopier(), NOW, {
        baseline: baseline({ a: MIN_EVENTS * 2, gone: 10 }),
      });
      expect(file.sources).toEqual({ a: MIN_EVENTS, new: 3 });
    });

    it("skips the guard when the production counts are unknown", async () => {
      const { file } = await runPipeline([source("a", MIN_EVENTS)], null, fakeCopier(), NOW, { baseline: baseline(null) });
      expect(file.sources).toEqual({ a: MIN_EVENTS });
    });

    it("publishes despite the drop when the override is set", async () => {
      const { file } = await runPipeline([source("a", MIN_EVENTS)], null, fakeCopier(), NOW, {
        baseline: baseline({ a: MIN_EVENTS * 10 }),
        allowSourceDrop: true,
      });
      expect(file.sources).toEqual({ a: MIN_EVENTS });
    });
  });

  describe("hooks", () => {
    const description = "Le trio de Paul Martin joue ses compositions de jazz manouche au Hangar 23.";
    const featuredSource: Source = {
      name: "jds",
      enabled: true,
      scrape: async () =>
        Array.from({ length: MIN_EVENTS }, (_, i) =>
          rawEvent({
            title: `Concert ${String(i).padStart(2, "0")}`,
            raw_category: "Concerts à Rouen",
            date_start: "2026-12-08",
            image_url: `https://x/${i}.jpg`,
            description,
          }),
        ),
    };
    const failingWriter: Classifier = async () => Promise.reject(new Error("Gemini: 429"));

    it("writes hooks, then reuses the published ones, and a failing model never fails the build", async () => {
      const writer = vi.fn<Classifier>(async (_system, items) => items.map(() => "Du jazz manouche au Hangar 23."));
      const first = await runPipeline([featuredSource], null, fakeCopier(), NOW, { hookWriter: writer });
      const hooked = first.file.events.filter((e) => e.hook);
      expect(writer).toHaveBeenCalledTimes(1);
      expect(hooked).toHaveLength(FEATURED_COUNT);

      const published = new Map(hooked.map((e) => [e.id, { hook: e.hook!, key: e.hook_key! }]));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const second = await runPipeline([featuredSource], null, fakeCopier(), NOW, {
        baseline: async () => ({ sources: { jds: MIN_EVENTS }, hooks: published }),
        hookWriter: failingWriter,
      });
      warn.mockRestore();
      expect(second.file.events.filter((e) => e.hook).map((e) => e.id)).toEqual(hooked.map((e) => e.id));
    });

    it("publishes without hooks when the model fails and nothing is published", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { file } = await runPipeline([featuredSource], null, fakeCopier(), NOW, { hookWriter: failingWriter });
      expect(file.events.some((e) => e.hook)).toBe(false);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("generation failed: Gemini: 429"));
      warn.mockRestore();
    });
  });
});
