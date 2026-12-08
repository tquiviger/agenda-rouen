import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FEATURED_COUNT } from "../lib/agenda";
import type { Event } from "../lib/types";
import type { Classifier } from "./classify";
import { descriptionKey, MAX_HOOKS_PER_BUILD, validHook, withHooks, type PublishedHooks } from "./hooks";

// A Tuesday.
const TODAY = "2026-12-08";
const DESCRIPTION = "Le trio de Paul Martin joue ses compositions de jazz manouche au Hangar 23, avec un invité surprise.";

let seq = 0;
function event(overrides: Partial<Event> = {}): Event {
  const n = seq++;
  return {
    id: `e${n}`,
    title: `Concert ${String(n).padStart(3, "0")}`,
    description: DESCRIPTION,
    date_start: TODAY,
    date_end: null,
    time: "",
    location: "",
    address: "",
    category: "musique",
    urls: [],
    image_id: "img",
    sources: ["jds"],
    ...overrides,
  };
}

/** Answers "Jazz manouche, accroche <n>" to each item (a word of DESCRIPTION, so valid), and records the calls. */
function fakeWriter(answer: (item: string, i: number) => string | undefined = (_, i) => `Jazz manouche, accroche numéro ${i}.`) {
  const calls: string[][] = [];
  const write: Classifier = async (_system, items) => {
    calls.push(items);
    return items.map(answer);
  };
  return { write, calls };
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const hookOf = (events: Event[], id: string) => events.find((e) => e.id === id)?.hook;

describe("withHooks", () => {
  it("writes hooks for the featured events only, in one request, keyed by their description", async () => {
    const events = Array.from({ length: FEATURED_COUNT + 5 }, () => event());
    const { write, calls } = fakeWriter();

    const result = await withHooks(events, write, new Map(), TODAY);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(FEATURED_COUNT);
    expect(calls[0][0]).toContain(DESCRIPTION);
    const hooked = result.filter((e) => e.hook);
    expect(hooked.map((e) => e.id)).toEqual(events.slice(0, FEATURED_COUNT).map((e) => e.id));
    expect(hooked[0]).toMatchObject({ hook: "Jazz manouche, accroche numéro 0.", hook_key: descriptionKey(DESCRIPTION) });
  });

  it("also covers events featured on the next days, and in a category filter", async () => {
    const later = event({ date_start: "2026-12-10" });
    const crowded = Array.from({ length: FEATURED_COUNT }, () => event());
    const sport = event({ category: "sport" });
    const { write, calls } = fakeWriter();

    const result = await withHooks([...crowded, sport, later], write, new Map(), TODAY);

    expect(calls).toHaveLength(1);
    expect(hookOf(result, later.id)).toBeTruthy();
    expect(hookOf(result, sport.id)).toBeTruthy();
  });

  it("covers events that move into the carousel once earlier ones are over, and under the free filter", async () => {
    const early = Array.from({ length: FEATURED_COUNT }, () => event({ time: "10:00" }));
    const evening = event({ time: "20:30", title: "Zz soirée" });
    const priced = Array.from({ length: FEATURED_COUNT }, () => event({ date_start: "2026-12-10", free: false }));
    const free = event({ date_start: "2026-12-10", free: true, title: "Zz gratuit" });
    const { write } = fakeWriter();

    const result = await withHooks([...early, evening, ...priced, free], write, new Map(), TODAY);

    expect(hookOf(result, evening.id)).toBeTruthy();
    expect(hookOf(result, free.id)).toBeTruthy();
  });

  it("reuses a published hook when the description is unchanged, without calling the model", async () => {
    const e = event();
    const published: PublishedHooks = new Map([[e.id, { hook: "Jazz manouche au Hangar 23.", key: descriptionKey(DESCRIPTION) }]]);
    const { write, calls } = fakeWriter();

    const result = await withHooks([e], write, published, TODAY);

    expect(calls).toHaveLength(0);
    expect(result[0]).toMatchObject({ hook: "Jazz manouche au Hangar 23.", hook_key: descriptionKey(DESCRIPTION) });
  });

  it("keeps a published hook for an event no longer featured, while its description is unchanged", async () => {
    const featured = Array.from({ length: FEATURED_COUNT }, () => event());
    const overflow = event({ title: "Zz concert" });
    const published: PublishedHooks = new Map([
      ...featured.map((e) => [e.id, { hook: "Jazz manouche au Hangar 23.", key: descriptionKey(DESCRIPTION) }] as const),
      [overflow.id, { hook: "Une soirée de jazz manouche.", key: descriptionKey(DESCRIPTION) }],
    ]);
    const { write, calls } = fakeWriter();

    const result = await withHooks([...featured, overflow], write, published, TODAY);

    expect(calls).toHaveLength(0);
    expect(hookOf(result, overflow.id)).toBe("Une soirée de jazz manouche.");
  });

  it("writes a new hook when the description changed", async () => {
    const e = event({ description: `${DESCRIPTION} Complet.` });
    const published: PublishedHooks = new Map([[e.id, { hook: "Ancienne accroche du concert.", key: descriptionKey(DESCRIPTION) }]]);
    const { write, calls } = fakeWriter();

    const result = await withHooks([e], write, published, TODAY);

    expect(calls).toHaveLength(1);
    expect(result[0]).toMatchObject({ hook: "Jazz manouche, accroche numéro 0.", hook_key: descriptionKey(e.description) });
  });

  it("skips events whose description is too short or repeats the title", async () => {
    const short = event({ description: "Visite guidée" });
    const same = event({ title: "Le grand bal de Noël des familles", description: "Le Grand Bal de Noël des familles" });
    const { write, calls } = fakeWriter();

    const result = await withHooks([short, same], write, new Map(), TODAY);

    expect(calls).toHaveLength(0);
    expect(result.every((e) => !e.hook)).toBe(true);
  });

  it(`sends at most ${MAX_HOOKS_PER_BUILD} events, the ones featured first`, async () => {
    const days = Array.from({ length: 7 }, (_, d) => `2026-12-${String(8 + d).padStart(2, "0")}`);
    const events = days.flatMap((day) =>
      (["musique", "sport"] as const).flatMap((category) =>
        Array.from({ length: FEATURED_COUNT }, () => event({ date_start: day, category })),
      ),
    );
    expect(events.length).toBeGreaterThan(MAX_HOOKS_PER_BUILD);
    const { write, calls } = fakeWriter();

    await withHooks(events, write, new Map(), TODAY);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(MAX_HOOKS_PER_BUILD);
    expect(calls[0][0]).toContain(events[0].title);
  });

  it("sends the events featured soonest when over the cap, whatever tab features them", async () => {
    // Featured on day 0 only by the "À venir" hero, far in the future: must still come before day-1 events.
    const upcomingHero = event({ date_start: "2026-12-30", title: "Aa grand concert" });
    // Up to Sunday, so that "À venir" holds only the hero.
    const days = Array.from({ length: 6 }, (_, d) => `2026-12-${String(8 + d).padStart(2, "0")}`);
    const crowd = days.flatMap((day) =>
      (["musique", "sport"] as const).flatMap((category) =>
        Array.from({ length: FEATURED_COUNT }, () => event({ date_start: day, category })),
      ),
    );
    const { write, calls } = fakeWriter();

    await withHooks([...crowd, upcomingHero], write, new Map(), TODAY);

    const sent = calls[0].join("\n");
    expect(sent).toContain(upcomingHero.title);
    for (const e of crowd.filter((e) => e.date_start <= "2026-12-11")) expect(sent).toContain(e.title);
  });

  it("leaves invalid answers without hook and warns", async () => {
    const events = Array.from({ length: 3 }, () => event());
    const { write } = fakeWriter((_, i) => [undefined, "Un concert incroyable !", "Le trio joue du jazz manouche."][i]);

    const result = await withHooks(events, write, new Map(), TODAY);

    expect(result.map((e) => e.hook)).toEqual([undefined, undefined, "Le trio joue du jazz manouche."]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("2/3"));
  });

  it("never fails the build when the model fails: published hooks stay, the others go without", async () => {
    const kept = event();
    const fresh = event();
    const published: PublishedHooks = new Map([[kept.id, { hook: "Jazz manouche au Hangar 23.", key: descriptionKey(DESCRIPTION) }]]);
    const write: Classifier = async () => Promise.reject(new Error("Gemini: 429 quota exceeded"));

    const result = await withHooks([kept, fresh], write, published, TODAY);

    expect(hookOf(result, kept.id)).toBe("Jazz manouche au Hangar 23.");
    expect(hookOf(result, fresh.id)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("429 quota exceeded"));
  });

  it("without a model, only reuses published hooks", async () => {
    const kept = event();
    const fresh = event();
    const published: PublishedHooks = new Map([[kept.id, { hook: "Jazz manouche au Hangar 23.", key: descriptionKey(DESCRIPTION) }]]);

    const result = await withHooks([kept, fresh], null, published, TODAY);

    expect(result.map((e) => e.hook)).toEqual(["Jazz manouche au Hangar 23.", undefined]);
  });
});

describe("validHook", () => {
  const title = "Paul Martin Trio";

  it("trims and unquotes a valid hook", () => {
    expect(validHook("  « Le trio joue ses compositions de jazz manouche. » ", title, DESCRIPTION)).toBe(
      "Le trio joue ses compositions de jazz manouche.",
    );
  });

  it("keeps initials, abbreviations and compound names", () => {
    const hook = "Le chœur de M. Dupont chante J.-S. Bach à St. Sever, rive-gauche.";
    expect(validHook(hook, title, "Le chœur de Paul Dupont chante la Passion selon saint Jean.")).toBe(hook);
  });

  it("keeps a question written the French way, as published hooks have it", () => {
    const hook = "Vous apprenez le français ? Ce rendez-vous est pour vous";
    expect(validHook(hook, "Ateliers de conversation", "Vous apprenez le français ? Ce rendez-vous est pour vous.")).toBe(hook);
  });

  it.each([
    ["empty", "  "],
    ["more than 15 words", "un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize"],
    ["an exclamation", "Du jazz manouche au Hangar !"],
    ["an emoji", "Du jazz manouche au Hangar 🎷"],
    ["a copy of the title", "Paul Martin trio."],
    ["multiline", "Du jazz.\nAu Hangar."],
    ["two sentences", "Du jazz manouche. Au Hangar 23."],
    ["an em dash", "Du jazz manouche — au Hangar 23."],
    ["an en dash", "Du jazz manouche – au Hangar 23."],
    ["a spaced hyphen", "Du jazz manouche - au Hangar 23."],
    ["an unpaired quote", "« Du jazz manouche au Hangar 23."],
    ["a domain", "Du jazz manouche et billets à moitié prix sur promo-rouen.fr."],
    ["a URL", "Du jazz manouche, réservez sur www.billets.example."],
    ["no word of its own description", "Billets à moitié prix pour toute la saison."],
    ["only the city in common", "Une soirée inoubliable à Rouen."],
  ])("rejects %s", (_, text) => {
    expect(validHook(text, title, DESCRIPTION)).toBeNull();
  });
});
