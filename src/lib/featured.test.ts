import { describe, expect, it } from "vitest";
import frozen from "./__fixtures__/events-2026-12-08.json";
import { buildTab, NO_FILTERS, type Tab, type TabOptions } from "./agenda";
import { showsWhole } from "./images";
import type { Event } from "./types";

// The events Aujourd'hui and Week-end listed on Tuesday 8 December 2026, and the individual help of the next days.
const EVENTS = frozen.events as Event[];
const TODAY = "2026-12-08";

const VIEWS: { name: string; tab: Tab; options?: TabOptions }[] = [
  { name: "Aujourd'hui", tab: "today" },
  { name: "Ce soir", tab: "today", options: { evening: true } },
  { name: "Week-end", tab: "weekend" },
  { name: "À venir", tab: "upcoming" },
  { name: "À venir, 9 décembre", tab: "upcoming", options: { day: "2026-12-09" } },
  { name: "À venir, 10 décembre", tab: "upcoming", options: { day: "2026-12-10" } },
  { name: "En cours", tab: "ongoing" },
];

const view = (name: string) => {
  const { tab, options } = VIEWS.find((v) => v.name === name)!;
  return buildTab(EVENTS, tab, NO_FILTERS, TODAY, "", options);
};
const titles = (events: Event[]) => events.map((e) => e.title);
const INDIVIDUAL_HELP = [
  "Déclics : rendez-vous numériques individuels novembre-décembre",
  "Séance d’accompagnement aux révisions",
  "Tu me lis ça ?",
];

describe("hero and carousel on the frozen 8 December dataset", () => {
  it.each(VIEWS.map((v) => v.name))("%s features no individual help", (name) => {
    expect(titles(view(name).featured).filter((t) => INDIVIDUAL_HELP.includes(t))).toEqual([]);
  });

  // `featuredIds` (src/pipeline/hooks.ts) runs before hooks are attached, the page after.
  it.each(VIEWS.map((v) => v.name))("%s features the same events with or without hooks", (name) => {
    const { tab, options } = VIEWS.find((v) => v.name === name)!;
    const withoutHooks = EVENTS.map((e) => ({ ...e, hook: undefined }));
    const ids = (events: Event[]) => buildTab(events, tab, NO_FILTERS, TODAY, "", options).featured.map((e) => e.id);
    expect(ids(EVENTS)).toEqual(ids(withoutHooks));
  });

  it.each([
    ["Aujourd'hui", "Déclics : rendez-vous numériques individuels novembre-décembre"],
    ["À venir, 9 décembre", "Séance d’accompagnement aux révisions"],
    ["À venir, 10 décembre", "Déclics : rendez-vous numériques individuels novembre-décembre"],
    ["À venir", "Tu me lis ça ?"],
  ])("%s still lists %s", (name, title) => {
    expect(titles(view(name).sections.flatMap((s) => s.events))).toContain(title);
  });

  it.each([
    ["Aujourd'hui", "Concerts de Noël du conservatoire"],
    ["Ce soir", "Concerts de Noël du conservatoire"],
    // Ties with « Ça pirouette ! », also on Saturday at 18:00: the list puts it first by title.
    ["Week-end", "Afterworks givrés"],
    ["À venir", "Afterworks givrés"],
    // That day the concerts first start at 17:00, not in the evening: the same score, later in the day.
    ["À venir, 9 décembre", "Après midi givrés"],
    ["À venir, 10 décembre", "Concerts de Noël du conservatoire"],
    ["En cours", "Fridge Comedy Night"],
  ])("%s leads with %s", (name, hero) => {
    expect(titles(view(name).featured)[0]).toBe(hero);
  });

  it("Aujourd'hui shows its evening shows and leaves the library help out of the carousel", () => {
    expect(titles(view("Aujourd'hui").featured.slice(1))).toEqual([
      "Ateliers de conversation en français",
      "Atelier de sensibilisation à la langue des signes française",
      "La langue des signes française",
      "Je suis venue vous lire : ralentir",
      "Les vins de fête originaux",
      "Avant Première",
      "Cinéclub de décembre à la Maison Pour Tous de Sotteville Les Rouen",
      "Robinson Khoury",
      "Manu Joucla & Eric Massot",
      "Cité Immersive Viking",
      "Cité Immersive Vikings",
      "Fridge Comedy Night",
    ]);
  });

  it("Week-end features concerts and shows, by time, rather than its morning ateliers", () => {
    const weekend = view("Week-end");
    expect(titles(weekend.featured.slice(1))).toEqual([
      "Le Voyage de Léonie",
      "Musique et doudou",
      "Ça pirouette !",
      "Les Hurle-Vents - Théâtre du centaure - Camille",
      "\"30 impros chrono\" - Cie La Ruche",
      "Candlelight\u00a0: Céline Dion",
      "Maustetytöt",
      "Nes",
      "Candlelight\u00a0: hommage à Jean-Jacques Goldman",
      "Véronique Gallo - la Vraie Vie",
      "Candlelight\u00a0: hommage à Michael Jackson",
      "Candlelight\u00a0: Coldplay & Imagine Dragons",
    ]);
    expect(weekend.featured.some((e) => e.category === "ateliers")).toBe(false);
  });

  it.each(VIEWS.map((v) => v.name))("%s leads with a landscape image", (name) => {
    expect(showsWhole(view(name).featured[0])).toBe(false);
  });

  it("without a landscape image, Aujourd'hui leads with its best scored square or portrait one, shown whole", () => {
    const noLandscape = EVENTS.filter((e) => !e.image_id || showsWhole(e));
    const [hero] = buildTab(noLandscape, "today", NO_FILTERS, TODAY).featured;
    expect(hero.title).toBe("Manu Joucla & Eric Massot");
    expect(showsWhole(hero)).toBe(true);
  });
});
