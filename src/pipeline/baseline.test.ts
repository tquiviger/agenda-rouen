import { describe, expect, it, vi } from "vitest";
import { allowSourceDrop, productionBaseline, productionEventsUrl } from "./baseline";

const EVENTS_URL = "https://example.test/events.json";

function fakeFetch(respond: () => Promise<Response>): typeof fetch {
  return vi.fn(respond) as unknown as typeof fetch;
}

const json = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

describe("productionBaseline", () => {
  it("returns the per-source counts of the production file", async () => {
    const fetchImpl = fakeFetch(json({ generated_at: "x", sources: { jds: 216, openagenda_metropole: 182 }, events: [] }));
    expect((await productionBaseline(EVENTS_URL, fetchImpl)())?.sources).toEqual({ jds: 216, openagenda_metropole: 182 });
  });

  it("returns the published hooks by event id, ignoring malformed entries", async () => {
    const events = [
      { id: "a", hook: "Du jazz manouche au Hangar.", hook_key: "1234abcd" },
      { id: "b" },
      { id: "c", hook: 42, hook_key: "x" },
      { id: "d", hook: "Sans clé." },
      null,
    ];
    const fetchImpl = fakeFetch(json({ sources: { jds: 216 }, events }));
    const baseline = await productionBaseline(EVENTS_URL, fetchImpl)();
    expect(baseline?.hooks).toEqual(new Map([["a", { hook: "Du jazz manouche au Hangar.", key: "1234abcd" }]]));
  });

  it("keeps the hooks when the counts are unusable, skipping only the guard", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const events = [{ id: "a", hook: "Du jazz manouche au Hangar.", hook_key: "1234abcd" }];
    const baseline = await productionBaseline(EVENTS_URL, fakeFetch(json({ sources: {}, events })))();
    expect(baseline).toEqual({ sources: null, hooks: new Map([["a", { hook: "Du jazz manouche au Hangar.", key: "1234abcd" }]]) });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("source volume guard skipped"));
    warn.mockRestore();
  });

  it("returns no hooks when the production file has no events array", async () => {
    const fetchImpl = fakeFetch(json({ sources: { jds: 216 } }));
    expect((await productionBaseline(EVENTS_URL, fetchImpl)())?.hooks).toEqual(new Map());
  });

  it.each([
    ["an HTTP error", fakeFetch(json({}, 404))],
    ["a network error", fakeFetch(async () => Promise.reject(new TypeError("fetch failed")))],
    ["a body that is not JSON", fakeFetch(async () => new Response("<html>"))],
  ])("returns null and warns on %s", async (_, fetchImpl) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await productionBaseline(EVENTS_URL, fetchImpl)()).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("source volume guard skipped"));
    warn.mockRestore();
  });

  it.each([
    ["a file without sources", fakeFetch(json({ events: [] }))],
    ["a non-numeric count", fakeFetch(json({ sources: { jds: "216" } }))],
    ["an empty sources object", fakeFetch(json({ sources: {} }))],
  ])("returns no counts and warns on %s", async (_, fetchImpl) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await productionBaseline(EVENTS_URL, fetchImpl)())?.sources).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("source volume guard skipped"));
    warn.mockRestore();
  });
});

describe("productionEventsUrl", () => {
  it("uses the production domain Vercel provides at build", () => {
    expect(productionEventsUrl("agenda-rouen.vercel.app")).toBe(
      "https://agenda-rouen.vercel.app/events.json",
    );
  });

  it("falls back to the known production URL outside Vercel", () => {
    expect(productionEventsUrl(undefined)).toBe("https://agenda-rouen.vercel.app/events.json");
  });
});

describe("allowSourceDrop", () => {
  it.each(["1", "true", "TRUE", " True "])("is on for %j", (value) => {
    expect(allowSourceDrop(value)).toBe(true);
  });

  it("is off when unset or empty, silently", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(allowSourceDrop(undefined)).toBe(false);
    expect(allowSourceDrop("")).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("is off and warns for any other value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(allowSourceDrop("yes")).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"yes"'));
    warn.mockRestore();
  });
});
