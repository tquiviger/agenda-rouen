import { describe, expect, it, vi } from "vitest";
import { createSavedStore, parseSaved, pruneSaved, SAVED_KEY, toggleSaved, type KeyValueStorage } from "./saved";
import type { Event } from "./types";

const TODAY = "2026-12-09";

function event(overrides: Partial<Event> = {}): Event {
  return {
    id: "e1",
    title: "Concert",
    description: "",
    date_start: TODAY,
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

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwing: KeyValueStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

describe("parseSaved", () => {
  it("reads ids with their last day and ignores anything malformed", () => {
    expect(parseSaved('{"a":"2026-12-10","b":3,"c":"demain"}')).toEqual({ a: "2026-12-10" });
    expect(parseSaved("not json")).toEqual({});
    expect(parseSaved("[1,2]")).toEqual({});
    expect(parseSaved(null)).toEqual({});
  });
});

describe("toggleSaved", () => {
  it("adds an event with its last day, and removes it when kept already", () => {
    const e = event({ id: "x", date_end: "2026-12-20" });
    const saved = toggleSaved({}, e);
    expect(saved).toEqual({ x: "2026-12-20" });
    expect(toggleSaved(saved, e)).toEqual({});
  });
});

describe("pruneSaved", () => {
  it("drops entries past their last day and refreshes the last day of events still published", () => {
    const extended = event({ id: "extended", date_end: "2026-12-31" });
    const saved = { extended: "2026-12-12", gone: "2026-12-15", past: "2026-12-08", today: TODAY };
    expect(pruneSaved(saved, [extended], TODAY)).toEqual({ extended: "2026-12-31", gone: "2026-12-15", today: TODAY });
  });

  it("returns the same object when nothing changes", () => {
    const saved = { e1: TODAY };
    expect(pruneSaved(saved, [event()], TODAY)).toBe(saved);
  });
});

describe("createSavedStore", () => {
  it("reads and writes the browser storage", () => {
    const storage = memoryStorage({ [SAVED_KEY]: '{"a":"2026-12-10"}' });
    const store = createSavedStore(() => storage);
    expect(store.get()).toEqual({ a: "2026-12-10" });
    store.set({ b: "2026-12-11" });
    expect(JSON.parse(storage.data[SAVED_KEY])).toEqual({ b: "2026-12-11" });
    expect(store.get()).toEqual({ b: "2026-12-11" });
  });

  it("keeps the same snapshot until something changes", () => {
    const store = createSavedStore(() => memoryStorage());
    expect(store.get()).toBe(store.get());
  });

  it("falls back to memory when the storage is missing or throws", () => {
    for (const storage of [null, throwing]) {
      const store = createSavedStore(() => storage);
      expect(store.get()).toEqual({});
      store.set({ a: "2026-12-10" });
      expect(store.get()).toEqual({ a: "2026-12-10" });
    }
  });

  it("falls back to memory when even reaching the storage throws", () => {
    const store = createSavedStore(() => {
      throw new Error("SecurityError");
    });
    store.set({ a: "2026-12-10" });
    expect(store.get()).toEqual({ a: "2026-12-10" });
  });

  it("notifies subscribers of a change, and stops after unsubscribing", () => {
    const store = createSavedStore(() => memoryStorage());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set({ a: "2026-12-10" });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.set({});
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
