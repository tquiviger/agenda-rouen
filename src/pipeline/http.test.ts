import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson, fetchWithRetry } from "./http";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchWithRetry", () => {
  it("releases the body of a response it retries after", async () => {
    vi.useFakeTimers();
    const busy = new Response("busy", { status: 503, headers: { "Retry-After": "1" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(busy).mockResolvedValueOnce(new Response("ok")));

    const pending = fetchWithRetry("https://example.com");
    await vi.runAllTimersAsync();

    expect(await (await pending).text()).toBe("ok");
    expect(busy.bodyUsed).toBe(true);
  });
});

describe("fetchJson", () => {
  it("releases the body of an error response", async () => {
    const missing = new Response("not found", { status: 404 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(missing));

    await expect(fetchJson("https://example.com")).rejects.toThrow("HTTP 404");
    expect(missing.bodyUsed).toBe(true);
  });
});
