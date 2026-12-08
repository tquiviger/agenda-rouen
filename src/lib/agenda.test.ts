import { describe, expect, it } from "vitest";
import {
  buildTab,
  dayGroups,
  dayStrip,
  effectiveDay,
  eventAt,
  FEATURED_COUNT,
  formatDayHeading,
  formatDayLong,
  formatKicker,
  formatDistance,
  formatNextDates,
  formatTimeAndMoreDates,
  formatTodayStatus,
  formatUntil,
  formatWhen,
  interestScore,
  isFeaturable,
  isEventOver,
  limitSections,
  mapPoints,
  mondayOf,
  nearestDays,
  otherTabMatches,
  savedEvents,
  sortByDistance,
  placeOn,
  rowDistance,
  rowWhen,
  tabSectors,
  sundayOf,
  upcomingEvents,
  upcomingSummary,
  visibleEvents,
  weekendRange,
  type Filters,
  type Tab,
} from "./agenda";
import { eventPath, pathSearchWords } from "./event-page";
import type { Event, Session } from "./types";

// 2026-12-09 is a Wednesday
const TODAY = "2026-12-09";
const NO_FILTER = { category: null, query: "", free: false, sector: null };

let seq = 0;
function event(overrides: Partial<Event> = {}): Event {
  return {
    id: `e${seq++}`,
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

const titles = (events: Event[]) => events.map((e) => e.title);

describe("week helpers", () => {
  it("finds the Monday and Sunday of the current week", () => {
    expect(mondayOf(TODAY)).toBe("2026-12-07");
    expect(sundayOf(TODAY)).toBe("2026-12-13");
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
    expect(sundayOf("2026-12-13")).toBe("2026-12-13");
  });

  it("computes the coming weekend, or the current one on Saturday and Sunday", () => {
    expect(weekendRange(TODAY)).toEqual({ from: "2026-12-12", to: "2026-12-13" });
    expect(weekendRange("2026-12-12")).toEqual({ from: "2026-12-12", to: "2026-12-13" });
    expect(weekendRange("2026-12-13")).toEqual({ from: "2026-12-13", to: "2026-12-13" });
  });
});

describe("visibleEvents", () => {
  it("drops ended events and applies category and accent-insensitive search", () => {
    const ended = event({ title: "Fini", date_start: "2026-12-01", date_end: "2026-12-08" });
    const theatre = event({ title: "Théâtre de l'Écho", category: "spectacles" });
    const opera = event({ title: "Gala", location: "Opéra de Rouen" });
    const all = [ended, theatre, opera];
    expect(titles(visibleEvents(all, NO_FILTER, TODAY))).toEqual(["Théâtre de l'Écho", "Gala"]);
    expect(titles(visibleEvents(all, { ...NO_FILTER, category: "spectacles" as const }, TODAY))).toEqual(["Théâtre de l'Écho"]);
    expect(titles(visibleEvents(all, { ...NO_FILTER, query: "OPERA" }, TODAY))).toEqual(["Gala"]);
  });

  it("keeps only events known to be free, combined with category and search", () => {
    const free = event({ title: "Concert gratuit", free: true });
    const priced = event({ title: "Concert payant", free: false });
    const unknown = event({ title: "Concert" });
    const freeShow = event({ title: "Spectacle", category: "spectacles", free: true });
    const all = [free, priced, unknown, freeShow];
    expect(titles(visibleEvents(all, { ...NO_FILTER, free: true }, TODAY))).toEqual(["Concert gratuit", "Spectacle"]);
    expect(titles(visibleEvents(all, { ...NO_FILTER, free: true, category: "musique" }, TODAY))).toEqual(["Concert gratuit"]);
    expect(titles(visibleEvents(all, { ...NO_FILTER, free: true, query: "spect" }, TODAY))).toEqual(["Spectacle"]);
  });

  it("finds a series by the place of any of its sessions", () => {
    const declics = event({
      title: "Déclics",
      location: "Bibliothèque Parment",
      date_end: "2026-12-17",
      continuous: false,
      sessions: [
        { date: TODAY, start: "14:00", end: "14:45" },
        { date: "2026-12-17", start: "15:45", end: "16:30", location: "Bibliothèque Amélie-Bosquet", address: "21, rue des Capucins, 76000 Rouen" },
      ],
    });
    expect(titles(visibleEvents([declics], { ...NO_FILTER, query: "amelie" }, TODAY))).toEqual(["Déclics"]);
  });

  it("finds a title with œ or æ from the words of its event page path", () => {
    const heart = event({ id: "0f1e2d3c4b5a6978", title: "Cœur de pirate, ex æquo" });
    const words = pathSearchWords(eventPath(heart)) ?? "";
    expect(titles(visibleEvents([heart], { ...NO_FILTER, query: words }, TODAY))).toEqual([heart.title]);
    expect(titles(visibleEvents([heart], { ...NO_FILTER, query: "cœur" }, TODAY))).toEqual([heart.title]);
  });

  it("searches across punctuation, as the words of an event page path give it", () => {
    const visit = event({ title: "« L’Aître Saint-Maclou, un joyau rouennais ! »" });
    expect(titles(visibleEvents([visit], { ...NO_FILTER, query: "l aitre saint maclou un joyau" }, TODAY))).toEqual([visit.title]);
    expect(titles(visibleEvents([visit], { ...NO_FILTER, query: "l'aitre saint-maclou" }, TODAY))).toEqual([visit.title]);
    expect(titles(visibleEvents([visit], { ...NO_FILTER, query: "saint maclou rouen" }, TODAY))).toEqual([]);
  });

  it("finds an event by the source summary its description replaced", () => {
    const show = event({ title: "Sorcellerie", description: "Un spectacle interactif dont vous êtes le héros.", summary: "Rouen Givrée" });
    expect(titles(visibleEvents([show], { ...NO_FILTER, query: "rouen givree" }, TODAY))).toEqual(["Sorcellerie"]);
  });
});

describe("buildTab", () => {
  const evening = event({ title: "Soir", time: "20:00" });
  const morning = event({ title: "Matin", time: "10:00" });
  const startedYesterday = event({ title: "Festival", date_start: "2026-12-08", date_end: "2026-12-10" });
  const friday = event({ title: "Vendredi", date_start: "2026-12-11" });
  const saturday = event({ title: "Samedi", date_start: "2026-12-12", time: "15:00" });
  const nextWeek = event({ title: "Lundi prochain", date_start: "2026-12-14" });
  const inTwoWeeks = event({ title: "Dans deux semaines", date_start: "2026-12-22" });
  const expoSoon = event({ title: "Expo courte", date_start: "2026-11-01", date_end: "2026-12-20" });
  const expoLong = event({ title: "Expo longue", date_start: "2026-11-01", date_end: "2027-03-01" });
  const all = [evening, morning, startedYesterday, friday, saturday, nextWeek, inTwoWeeks, expoSoon, expoLong];

  it("today: today's short events by time, then the rest of the week", () => {
    const tab = buildTab(all, "today", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Matin", "Soir", "Festival"]);
    expect(tab.sections.map((s) => [s.title, titles(s.events)])).toEqual([
      ["Plus tard cette semaine", ["Vendredi", "Samedi"]],
    ]);
    expect(tab.total).toBe(3);
  });

  it("weekend: weekend events, then the other days of this week", () => {
    const tab = buildTab(all, "weekend", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Samedi"]);
    expect(titles(tab.sections[0].events)).toEqual(["Matin", "Soir", "Festival", "Vendredi"]);
  });

  it("upcoming: after this Sunday, hero then one section per week", () => {
    const tab = buildTab(all, "upcoming", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Lundi prochain"]);
    expect(tab.sections.map((s) => [s.title, titles(s.events)])).toEqual([["Semaine du 21 déc.", ["Dans deux semaines"]]]);
    expect(titles(upcomingEvents(all, NO_FILTER, TODAY))).toEqual(["Lundi prochain", "Dans deux semaines"]);
  });

  it("ongoing: long-running events sorted by end date", () => {
    expect(titles(buildTab(all, "ongoing", NO_FILTER, TODAY).featured)).toEqual(["Expo courte", "Expo longue"]);
  });

  it("keeps long-running events out of En cours until they open, and lists their opening", () => {
    const opensSaturday = event({ title: "Expo samedi", date_start: "2026-12-12", date_end: "2027-02-01" });
    const opensLater = event({ title: "Expo janvier", date_start: "2026-12-20", date_end: "2027-03-01" });
    const events = [expoSoon, opensSaturday, opensLater];
    expect(titles(buildTab(events, "ongoing", NO_FILTER, TODAY).featured)).toEqual(["Expo courte"]);
    expect(titles(buildTab(events, "weekend", NO_FILTER, TODAY).featured)).toEqual(["Expo samedi"]);
    expect(titles(buildTab(events, "upcoming", NO_FILTER, TODAY).featured)).toEqual(["Expo janvier"]);
    expect(formatKicker(opensLater, TODAY)).toBe("Dim 20 déc.");
  });

  it("dates weekend entries from Saturday, not from today", () => {
    const festival = event({ title: "Festival", date_start: "2026-12-08", date_end: "2026-12-12", time: "20:00" });
    const tab = buildTab([festival], "weekend", NO_FILTER, TODAY);
    expect(tab.featuredFrom).toBe("2026-12-12");
    expect(formatKicker(festival, TODAY, tab.featuredFrom)).toBe("Sam 12");
  });

  it("moves events beyond the featured ones to a list section", () => {
    const many = Array.from({ length: FEATURED_COUNT + 2 }, (_, i) => event({ title: `E${String(i).padStart(2, "0")}` }));
    const tab = buildTab(many, "today", NO_FILTER, TODAY);
    expect(tab.featured).toHaveLength(FEATURED_COUNT);
    expect(tab.sections[0]).toMatchObject({ title: "Aussi aujourd'hui" });
    expect(tab.sections[0].events).toHaveLength(2);
  });

  it("applies the free filter to every tab", () => {
    const free = { free: true };
    const today = event({ title: "Aujourd'hui gratuit", ...free });
    const weekend = event({ title: "Week-end gratuit", date_start: "2026-12-12", ...free });
    const later = event({ title: "Plus tard gratuit", date_start: "2026-12-16", ...free });
    const expo = event({ title: "Expo gratuite", date_start: "2026-11-01", date_end: "2027-01-31", ...free });
    const events = [...all, today, weekend, later, expo];
    const shown = (tab: Tab) => {
      const content = buildTab(events, tab, { ...NO_FILTER, free: true }, TODAY);
      return titles([...content.featured, ...content.sections.flatMap((s) => s.events)]);
    };
    expect(shown("today")).toEqual(["Aujourd'hui gratuit", "Week-end gratuit"]);
    expect(shown("weekend")).toEqual(["Week-end gratuit", "Aujourd'hui gratuit"]);
    expect(shown("upcoming")).toEqual(["Plus tard gratuit"]);
    expect(shown("ongoing")).toEqual(["Expo gratuite"]);
  });

  it("applies the category filter to every tab", () => {
    const sport = event({ title: "Match", category: "sport", date_start: "2026-12-12" });
    const tab = buildTab([...all, sport], "weekend", { ...NO_FILTER, category: "sport" as const }, TODAY);
    expect(titles(tab.featured)).toEqual(["Match"]);
    expect(tab.sections).toEqual([]);
  });
});

describe("Mes sorties", () => {
  const sessions = (dates: [string, string, string][]) =>
    dates.map(([date, start, end]) => ({ date, start, end }));

  it("lists the kept events only, by date then time, past ones left out", () => {
    const later = event({ id: "later", title: "Plus tard", date_start: "2026-12-20" });
    const evening = event({ id: "evening", title: "Ce soir", time: "20:00" });
    const morning = event({ id: "morning", title: "Ce matin", time: "10:00" });
    const expo = event({ id: "expo", title: "Expo", date_start: "2026-11-01", date_end: "2027-01-31" });
    const past = event({ id: "past", title: "Passé", date_start: "2026-12-01" });
    const notKept = event({ id: "other", title: "Pas gardé" });
    const ids = new Set(["later", "evening", "morning", "expo", "past", "gone"]);
    expect(titles(savedEvents([later, evening, morning, expo, past, notKept], ids, NO_FILTER, TODAY))).toEqual([
      "Ce matin",
      "Ce soir",
      "Expo",
      "Plus tard",
    ]);
  });

  it("leaves out what is over today, and dates an event with sessions by its next session", () => {
    const done = event({ id: "done", title: "Fini", time: "09:00" });
    const atelier = event({
      id: "atelier",
      title: "Atelier",
      date_start: "2026-12-09",
      date_end: "2026-12-16",
      continuous: false,
      sessions: sessions([
        ["2026-12-09", "09:00", "10:00"],
        ["2026-12-16", "09:00", "10:00"],
      ]),
    });
    const tomorrow = event({ id: "tomorrow", title: "Demain", date_start: "2026-12-10" });
    const ids = new Set(["done", "atelier", "tomorrow"]);
    expect(titles(savedEvents([done, atelier, tomorrow], ids, NO_FILTER, TODAY, "12:00"))).toEqual(["Demain", "Atelier"]);
  });

  it("applies the filters", () => {
    const free = event({ id: "free", title: "Gratuit", free: true });
    const priced = event({ id: "priced", title: "Payant", free: false });
    const ids = new Set(["free", "priced"]);
    expect(titles(savedEvents([free, priced], ids, { ...NO_FILTER, free: true }, TODAY))).toEqual(["Gratuit"]);
  });

  it("is a tab with a single list and no cover", () => {
    const kept = event({ id: "kept", title: "Gardé", image_id: "img" });
    const content = buildTab([kept, event()], "saved", NO_FILTER, TODAY, "", { savedIds: new Set(["kept"]) });
    expect(content.featured).toEqual([]);
    expect(content.total).toBe(1);
    expect(content.sections).toEqual([{ id: "saved", title: "Mes sorties", events: [kept], from: TODAY, byDay: true }]);
    expect(buildTab([kept], "saved", NO_FILTER, TODAY).sections).toEqual([]);
  });

  it("ignores listed ids that are past or no longer published", () => {
    const kept = event({ id: "kept", title: "Gardé" });
    const past = event({ id: "past", title: "Passé", date_start: "2026-12-01" });
    const content = buildTab([kept, past], "saved", NO_FILTER, TODAY, "", { savedIds: new Set(["kept", "past", "gone"]) });
    expect(content.sections.flatMap((s) => s.events)).toEqual([kept]);
  });
});

describe("JDS events completed by their detail page", () => {
  it("lists an exhibition at its real start in En cours", () => {
    const expo = event({ title: "Art nouveau, art déco en Seine-Maritime", category: "expositions", date_start: "2026-10-13", date_end: "2027-01-17", sources: ["jds"] });
    expect(titles(buildTab([expo], "ongoing", NO_FILTER, TODAY).featured)).toEqual([expo.title]);
  });

  it("shows the time of a one-day event", () => {
    const cineclub = event({ title: "Cinéclub de décembre", date_start: TODAY, time: "20:00", sources: ["jds"] });
    expect(formatTimeAndMoreDates(cineclub, TODAY, TODAY)).toBe("20h00");
  });
});

describe("interestScore", () => {
  const score = (overrides: Partial<Event>) => interestScore(event({ category: "cinéma", ...overrides }), TODAY);
  const longDescription = "Une soirée de chansons françaises reprises par un quatuor à cordes. ".repeat(6);

  it("prefers an evening start, on the day the event is shown", () => {
    expect(score({ time: "20:00" })).toBeGreaterThan(score({ time: "14:00" }));
    expect(score({ time: "18:00" })).toBeGreaterThan(score({}));
    const sessions = [{ date: TODAY, start: "20:30", end: "" }, { date: "2026-12-10", start: "10:00", end: "" }];
    const series = event({ category: "cinéma", date_end: "2026-12-10", continuous: false, sessions });
    expect(interestScore(series, TODAY)).toBeGreaterThan(interestScore(series, "2026-12-10"));
  });

  it("prefers lively categories and puts ateliers and autre last", () => {
    for (const lively of ["musique", "spectacles", "festival", "vie-nocturne"] as const) {
      expect(score({ category: lively }), lively).toBeGreaterThan(score({}));
    }
    expect(score({ category: "ateliers" })).toBeLessThan(score({}));
    expect(score({ category: "autre" })).toBeLessThan(score({}));
  });

  it("prefers an image or a long description", () => {
    expect(score({ image_id: "a" })).toBeGreaterThan(score({}));
    expect(score({ description: longDescription })).toBeGreaterThan(score({ description: "Concert de Noël." }));
  });

  it("ignores how many sources list the event", () => {
    expect(score({ sources: ["openagenda_rouen", "openagenda_metropole", "openagenda_bibliotheques"] })).toBe(score({}));
  });

  // The build picks the events to write a hook for before any is attached: the page must pick the same ones.
  it("ignores the hook", () => {
    expect(score({ hook: "Un quatuor revisite la chanson française" })).toBe(score({}));
  });
});

describe("isFeaturable", () => {
  it("keeps individual help and drop-in services out of the hero and the carousel", () => {
    const excluded = [
      { title: "Déclics : rendez-vous numériques individuels novembre-décembre" },
      { title: "Tu me lis ça ?", description: "Un rendez-vous de lecture individuelle dès le plus jeune âge ! Il n’est jamais trop tôt." },
      { title: "Séance d’accompagnement aux révisions" },
      { title: "Aide aux devoirs" },
      { title: "Permanence juridique" },
      { title: "Écrivain public" },
      { title: "Rendez-vous numérique : votre smartphone" },
    ];
    for (const overrides of excluded) expect(isFeaturable(event(overrides)), overrides.title).toBe(false);
  });

  it("keeps guided visits and concerts that mention an accompaniment, and patterns past the first sentence", () => {
    const kept = [
      { title: "Visite accompagnée de la cathédrale" },
      { title: "Concert", description: "Chant accompagné au piano." },
      { title: "Festival", description: "Trois jours de concerts. Une permanence billetterie est assurée sur place." },
      { title: "Indivisibles", category: "spectacles" as const },
      { title: "Concert de Noël", description: "Chorale et orgue\nPermanence billetterie sur place" },
      { title: "Exposition individuelle de Sylvia Sikken", category: "expositions" as const },
      { title: "Peintures", description: "Une exposition individuelle de l'artiste." },
    ];
    for (const overrides of kept) expect(isFeaturable(event(overrides)), overrides.title).toBe(true);
  });
});

describe("hero and carousel", () => {
  const featured = (events: Event[], tab: Tab = "today") => titles(buildTab(events, tab, NO_FILTER, TODAY).featured);

  it("leads with the best scored event with an image, the carousel after it by time", () => {
    const atelier = event({ title: "Atelier", category: "ateliers", image_id: "a", time: "10:00" });
    const noImage = event({ title: "Sans image", time: "11:00" });
    const concert = event({ title: "Concert", image_id: "c", time: "20:00" });
    const film = event({ title: "Film", category: "cinéma", image_id: "f", time: "14:00" });
    expect(featured([atelier, noImage, concert, film])).toEqual(["Concert", "Atelier", "Sans image", "Film"]);
  });

  it("takes the earliest of equal scores as the hero", () => {
    const late = event({ title: "Tard", image_id: "a", time: "21:00" });
    const early = event({ title: "Tôt", image_id: "b", time: "20:00" });
    expect(featured([late, early])).toEqual(["Tôt", "Tard"]);
  });

  it("leads with the best scored landscape image, a poster only when there is none", () => {
    const poster = event({ title: "Affiche", image_id: "p", image_ratio: 0.71, time: "20:00" });
    const square = event({ title: "Carré", image_id: "s", image_ratio: 1, time: "20:30" });
    const landscape = event({ title: "Paysage", category: "ateliers", image_id: "l", image_ratio: 1.5, time: "10:00" });
    const unknown = event({ title: "Ratio inconnu", category: "ateliers", image_id: "u", time: "11:00" });
    expect(featured([poster, square, landscape])[0]).toBe("Paysage");
    expect(featured([poster, square, unknown])[0]).toBe("Ratio inconnu");
    expect(featured([square, poster])[0]).toBe("Affiche");
  });

  it("in En cours, prefers an event open today, then a landscape image", () => {
    const expo = (title: string, image_ratio: number, sessions: Session[]) =>
      event({
        title,
        category: "expositions",
        image_id: title,
        image_ratio,
        date_start: "2026-11-01",
        date_end: "2026-12-31",
        continuous: true,
        sessions,
        sessions_until: "2027-01-07",
      });
    const closedLandscape = expo("Fermée, paysage", 1.5, [{ date: "2026-12-10", start: "10:00", end: "18:00" }]);
    const openPoster = expo("Ouverte, affiche", 0.7, [{ date: TODAY, start: "10:00", end: "18:00" }]);
    const openLandscape = expo("Ouverte, paysage", 1.5, [{ date: TODAY, start: "10:00", end: "18:00" }]);
    expect(featured([closedLandscape, openPoster], "ongoing")[0]).toBe("Ouverte, affiche");
    expect(featured([closedLandscape, openPoster, openLandscape], "ongoing")[0]).toBe("Ouverte, paysage");
  });

  it("never picks a sold-out or cancelled event as the hero", () => {
    const soldOut = event({ title: "COMPLET | Concert de Noël", image_id: "a", time: "20:00" });
    const cancelled = event({ title: "Concert annulé", image_id: "b", time: "20:00" });
    const ok = event({ title: "Spectacle", category: "spectacles", image_id: "c" });
    expect(featured([soldOut, cancelled, ok])[0]).toBe("Spectacle");
  });

  it("matches availability flags as whole words only", () => {
    const show = event({ title: "Complètement à l'Ouest", category: "spectacles", image_id: "a" });
    const postponed = event({ title: "REPORTÉ - Concert X", image_id: "b" });
    expect(featured([postponed, show])[0]).toBe("Complètement à l'Ouest");
  });

  it("without any image, keeps the order", () => {
    const morning = event({ title: "Matin", category: "ateliers", time: "10:00" });
    const evening = event({ title: "Soir", time: "20:00" });
    expect(featured([evening, morning])).toEqual(["Matin", "Soir"]);
  });

  it("keeps individual help out of the hero and the carousel, but lists it", () => {
    const declics = event({ title: "Déclics : rendez-vous numériques individuels", image_id: "d", time: "20:00" });
    const atelier = event({ title: "Atelier", category: "ateliers", time: "10:00" });
    const tab = buildTab([declics, atelier], "today", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Atelier"]);
    expect(tab.sections.map((s) => [s.title, titles(s.events)])).toEqual([["Aussi aujourd'hui", [declics.title]]]);
    expect(tab.total).toBe(2);
  });

  it("features the best scored events and lists the others by time", () => {
    const ateliers = Array.from({ length: FEATURED_COUNT }, (_, i) =>
      event({ title: `Atelier ${String(i).padStart(2, "0")}`, category: "ateliers", time: "09:00" }),
    );
    const concert = event({ title: "Concert", image_id: "c", time: "20:30" });
    const show = event({ title: "Spectacle", category: "spectacles", time: "18:00" });
    const tab = buildTab([concert, ...ateliers, show], "today", NO_FILTER, TODAY);
    const [hero, ...carousel] = titles(tab.featured);
    expect(hero).toBe("Concert");
    expect(carousel.at(-1)).toBe("Spectacle");
    expect(carousel).not.toContain("Atelier 11");
    expect(titles(tab.sections[0].events)).toEqual(["Atelier 11", "Atelier 12"]);
  });

  it("picks the hero of À venir by score", () => {
    const monday = event({ title: "Atelier lundi", category: "ateliers", image_id: "a", date_start: "2026-12-14", time: "10:00" });
    const friday = event({ title: "Concert vendredi", image_id: "b", date_start: "2026-12-18", time: "20:00" });
    expect(featured([monday, friday], "upcoming")).toEqual(["Concert vendredi"]);
  });

  it("in En cours, leads with an event open today", () => {
    const expo = (title: string, sessions: Session[]) =>
      event({
        title,
        category: "expositions",
        image_id: title,
        date_start: "2026-11-01",
        date_end: "2026-12-31",
        continuous: true,
        sessions,
        sessions_until: "2027-01-07",
      });
    const closedToday = expo("Fermée aujourd'hui", [{ date: "2026-12-10", start: "20:00", end: "23:00" }]);
    const openToday = expo("Ouverte aujourd'hui", [{ date: TODAY, start: "10:00", end: "18:00" }]);
    expect(featured([closedToday, openToday], "ongoing")).toEqual(["Ouverte aujourd'hui", "Fermée aujourd'hui"]);
  });
});

describe("events with sessions", () => {
  // Sessions on Wednesday 9 (two), Saturday 12 and Wednesday 16: spread over 18 days but not continuous.
  const nuitsPolaires = () =>
    event({
      title: "Les Nuits Polaires",
      date_start: "2026-12-01",
      date_end: "2026-12-19",
      continuous: false,
      sessions: [
        { date: "2026-12-09", start: "15:00", end: "16:00" },
        { date: "2026-12-09", start: "19:00", end: "20:00" },
        { date: "2026-12-12", start: "11:00", end: "12:00" },
        { date: "2026-12-16", start: "15:00", end: "16:00" },
      ],
    });

  it("shows in Aujourd'hui when it has a session today, and no longer in En cours", () => {
    const e = nuitsPolaires();
    expect(titles(buildTab([e], "today", NO_FILTER, TODAY).featured)).toEqual(["Les Nuits Polaires"]);
    expect(buildTab([e], "ongoing", NO_FILTER, TODAY).featured).toEqual([]);
  });

  it("is dated from today's session, with its time and the number of other session days", () => {
    expect(formatKicker(nuitsPolaires(), TODAY)).toBe("Aujourd'hui · 15h00 · +2 dates");
  });

  it("shows once in Week-end, dated from its Saturday session", () => {
    const e = nuitsPolaires();
    const tab = buildTab([e], "weekend", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Les Nuits Polaires"]);
    expect(tab.sections).toEqual([]);
    expect(formatKicker(e, TODAY, tab.featuredFrom)).toBe("Sam 12 · 11h00 · +2 dates");
  });

  it("shows once in À venir, dated from its first session after Sunday", () => {
    const e = nuitsPolaires();
    const tab = buildTab([e], "upcoming", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Les Nuits Polaires"]);
    expect(tab.sections).toEqual([]);
    expect(formatKicker(e, TODAY, tab.featuredFrom)).toBe("Mer 16 déc. · 15h00 · +2 dates");
  });

  // Sessions this week, then in three weeks of À venir: Monday 14 and Wednesday 16, Tuesday 22, Saturday 2 January.
  const atelier = () =>
    event({
      title: "Atelier hebdo",
      date_start: "2026-12-09",
      date_end: "2027-01-02",
      continuous: false,
      sessions: [
        { date: "2026-12-09", start: "10:00", end: "12:00" },
        { date: "2026-12-14", start: "18:00", end: "20:00" },
        { date: "2026-12-16", start: "10:00", end: "12:00" },
        { date: "2026-12-22", start: "14:30", end: "16:00" },
        { date: "2027-01-02", start: "11:00", end: "12:00" },
      ],
    });

  it("shows in every week of À venir where it has a session, and in no other", () => {
    const e = atelier();
    const cover = event({ title: "Couverture", date_start: "2026-12-15", image_id: "img" });
    const january = event({ title: "Janvier", date_start: "2027-01-05" });
    const tab = buildTab([e, cover, january], "upcoming", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Couverture"]);
    expect(tab.sections.map((s) => [s.title, titles(s.events)])).toEqual([
      ["Semaine du 14 déc.", ["Atelier hebdo"]],
      ["Semaine du 21 déc.", ["Atelier hebdo"]],
      ["Semaine du 28 déc.", ["Atelier hebdo"]],
      ["Semaine du 4 janv. 2027", ["Janvier"]],
    ]);
  });

  it("is dated in each week of À venir from its first session of that week, with its time", () => {
    const e = atelier();
    const cover = event({ title: "Couverture", date_start: "2026-12-15", image_id: "img" });
    const tab = buildTab([e, cover], "upcoming", NO_FILTER, TODAY);
    expect(tab.sections.map((s) => formatKicker(e, TODAY, s.from))).toEqual([
      "Lun 14 déc. · 18h00 · +4 dates",
      "Mar 22 déc. · 14h30 · +4 dates",
      "Sam 2 janv. 2027 · 11h00 · +4 dates",
    ]);
  });

  it("as the hero of À venir, is not repeated in its own week but shows in its later weeks", () => {
    const e = atelier();
    const tab = buildTab([e], "upcoming", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Atelier hebdo"]);
    expect(formatKicker(e, TODAY, tab.featuredFrom)).toBe("Lun 14 déc. · 18h00 · +4 dates");
    expect(tab.sections.map((s) => [s.title, titles(s.events)])).toEqual([
      ["Semaine du 21 déc.", ["Atelier hebdo"]],
      ["Semaine du 28 déc.", ["Atelier hebdo"]],
    ]);
  });

  it("extends the following-weeks teaser to its last session of À venir", () => {
    expect(upcomingSummary([atelier()], NO_FILTER, TODAY)).toEqual({ count: 1, lastDay: "2027-01-02" });
  });

  it("is sorted by its session time among the other events of a later week", () => {
    const morning = event({ title: "Matinée", date_start: "2026-12-22", time: "10:00" });
    const evening = event({ title: "Soirée", date_start: "2026-12-22", time: "20:00" });
    const cover = event({ title: "Couverture", date_start: "2026-12-15", image_id: "img" });
    const tab = buildTab([evening, atelier(), morning, cover], "upcoming", NO_FILTER, TODAY);
    expect(titles(tab.sections[1].events)).toEqual(["Matinée", "Atelier hebdo", "Soirée"]);
  });

  it("shows in « Plus tard cette semaine » on its next session day", () => {
    const fridayOnly = event({
      title: "Atelier du vendredi",
      date_start: "2026-12-04",
      date_end: "2026-12-18",
      continuous: false,
      sessions: [
        { date: "2026-12-04", start: "10:00", end: "12:00" },
        { date: "2026-12-11", start: "10:00", end: "12:00" },
        { date: "2026-12-18", start: "10:00", end: "12:00" },
      ],
    });
    const tab = buildTab([fridayOnly], "today", NO_FILTER, TODAY);
    expect(tab.featured).toEqual([]);
    expect(tab.sections.map((s) => [s.title, titles(s.events)])).toEqual([["Plus tard cette semaine", ["Atelier du vendredi"]]]);
    expect(formatKicker(fridayOnly, TODAY, tab.sections[0].from)).toBe("Ven 11 · 10h00 · +1 date");
  });

  it("stays in En cours when it is continuous", () => {
    const expo = event({
      title: "S'emparer du paysage",
      date_start: "2026-11-02",
      date_end: "2026-12-18",
      continuous: true,
      sessions: [{ date: "2026-12-09", start: "08:45", end: "17:00" }],
    });
    expect(titles(buildTab([expo], "ongoing", NO_FILTER, TODAY).featured)).toEqual(["S'emparer du paysage"]);
    expect(buildTab([expo], "today", NO_FILTER, TODAY).featured).toEqual([]);
  });

  it("treats an event with a single long session and no continuity flag by its duration", () => {
    // One timing from December 5 to 20: not an event with sessions, so the duration rule applies.
    const longSession = event({
      title: "Installation",
      date_start: "2026-12-05",
      date_end: "2026-12-20",
      sessions: [{ date: "2026-12-05", start: "10:00", end: "18:00" }],
    });
    expect(titles(buildTab([longSession], "ongoing", NO_FILTER, TODAY).featured)).toEqual(["Installation"]);
  });

  it("keeps sorting events without sessions by their own time", () => {
    const multiDay = event({ title: "Festival", date_start: "2026-12-08", date_end: "2026-12-10", time: "10:00" });
    const evening = event({ title: "Concert", time: "18:00" });
    expect(titles(buildTab([evening, multiDay], "today", NO_FILTER, TODAY).featured)).toEqual(["Festival", "Concert"]);
  });

  it("summarises À venir for the following-weeks teaser", () => {
    const later = event({ title: "Réveillon", date_start: "2026-12-22" });
    expect(upcomingSummary([nuitsPolaires(), later], NO_FILTER, TODAY)).toEqual({ count: 2, lastDay: "2026-12-22" });
    expect(upcomingSummary([], NO_FILTER, TODAY)).toEqual({ count: 0, lastDay: null });
  });
});

describe("what is already over in Aujourd'hui", () => {
  const featuredAt = (events: Event[], time: string, tab: Tab = "today") =>
    titles(buildTab(events, tab, NO_FILTER, TODAY, time).featured);

  it("hides a 10:00 event at 12:00, an hour after its start when its end is unknown", () => {
    const atelier = event({ title: "Atelier", time: "10:00" });
    expect(featuredAt([atelier], "11:00")).toEqual(["Atelier"]);
    expect(featuredAt([atelier], "11:01")).toEqual([]);
    expect(featuredAt([atelier], "12:00")).toEqual([]);
    expect(buildTab([atelier], "today", NO_FILTER, TODAY, "12:00").sections).toEqual([]);
  });

  it("hides an event with a single timing after its end", () => {
    const film = event({ title: "Avant-première", time: "20:15", sessions: [{ date: TODAY, start: "20:15", end: "23:15" }] });
    expect(featuredAt([film], "23:00")).toEqual(["Avant-première"]);
    expect(featuredAt([film], "23:15")).toEqual([]);
  });

  it("takes the end of its single session today whatever its start (merged sources)", () => {
    const merged = event({ title: "Concert", time: "20:00", sessions: [{ date: TODAY, start: "20:30", end: "23:30" }] });
    expect(featuredAt([merged], "22:00")).toEqual(["Concert"]);
    expect(featuredAt([merged], "23:30")).toEqual([]);
    const noTime = event({ title: "Concert", sessions: [{ date: TODAY, start: "20:30", end: "23:30" }] });
    expect(featuredAt([noTime], "23:30")).toEqual([]);
  });

  it("gives the detail the event as it stands now", () => {
    const e = event({
      title: "Les Nuits Polaires",
      date_start: "2026-12-01",
      date_end: "2026-12-19",
      continuous: false,
      sessions: [
        { date: TODAY, start: "15:00", end: "16:00" },
        { date: TODAY, start: "19:00", end: "20:00" },
      ],
    });
    expect(eventAt([e], e.id, TODAY, "14:00")?.sessions).toHaveLength(2);
    expect(eventAt([e], e.id, TODAY, "17:00")?.sessions).toEqual([{ date: TODAY, start: "19:00", end: "20:00" }]);
    expect(eventAt([e], e.id, TODAY, "21:00")).toBeNull();
    expect(eventAt([e], "unknown", TODAY, "14:00")).toBeNull();
  });

  it("hides nothing without a time (the prerendered page)", () => {
    expect(featuredAt([event({ title: "Atelier", time: "10:00" })], "")).toEqual(["Atelier"]);
  });

  it("keeps events without a time and events over several days", () => {
    const untimed = event({ title: "Sans heure" });
    const festival = event({ title: "Festival", date_start: "2026-12-08", date_end: "2026-12-10", time: "10:00" });
    expect(featuredAt([untimed, festival], "23:00")).toEqual(["Festival", "Sans heure"]);
  });

  it("leaves Week-end too once over, on a Saturday", () => {
    const saturday = "2026-12-12";
    const morning = event({ title: "Marché", date_start: saturday, time: "09:00" });
    const sunday = event({ title: "Brocante", date_start: "2026-12-13", time: "09:00" });
    expect(titles(buildTab([morning, sunday], "weekend", NO_FILTER, saturday, "15:00").featured)).toEqual(["Brocante"]);
  });

  describe("events with sessions", () => {
    const withSessions = (sessions: Session[]) =>
      event({ title: "Les Nuits Polaires", date_start: "2026-12-01", date_end: "2026-12-19", continuous: false, sessions });
    const nuitsPolaires = () =>
      withSessions([
        { date: TODAY, start: "15:00", end: "16:00" },
        { date: TODAY, start: "19:00", end: "20:00" },
        { date: "2026-12-12", start: "11:00", end: "12:00" },
      ]);

    it("stays while a session is left today, shown at that session's time", () => {
      const [shown] = buildTab([nuitsPolaires()], "today", NO_FILTER, TODAY, "16:00").featured;
      expect(formatKicker(shown, TODAY)).toBe("Aujourd'hui · 19h00 · +1 date");
      expect(formatTimeAndMoreDates(shown, TODAY, TODAY)).toBe("19h00 · +1 date");
    });

    it("lists today's next session first in the detail, as the calendar export does", () => {
      const [shown] = buildTab([nuitsPolaires()], "today", NO_FILTER, TODAY, "16:00").featured;
      expect(formatNextDates(shown, TODAY).dates).toEqual(["mer. 9 déc. · 19h00", "sam. 12 déc. · 11h00"]);
    });

    it("leaves Aujourd'hui once today's sessions are over, for its next session day later this week", () => {
      const tab = buildTab([nuitsPolaires()], "today", NO_FILTER, TODAY, "20:00");
      expect(tab.featured).toEqual([]);
      expect(tab.sections.map((s) => [s.title, titles(s.events)])).toEqual([["Plus tard cette semaine", ["Les Nuits Polaires"]]]);
      expect(formatKicker(tab.sections[0].events[0], TODAY, tab.sections[0].from)).toBe("Sam 12 · 11h00");
      expect(featuredAt([nuitsPolaires()], "20:00", "weekend")).toEqual(["Les Nuits Polaires"]);
    });

    it("disappears once its last session is over", () => {
      const lastDay = withSessions([{ date: TODAY, start: "15:00", end: "16:00" }]);
      expect(buildTab([lastDay], "today", NO_FILTER, TODAY, "16:30")).toMatchObject({ featured: [], sections: [] });
    });

    it("judges a session without an end an hour after its start, and keeps untimed and overnight ones", () => {
      const noEnd = withSessions([{ date: TODAY, start: "15:00", end: "" }]);
      expect(featuredAt([noEnd], "16:00")).toEqual(["Les Nuits Polaires"]);
      expect(featuredAt([noEnd], "16:01")).toEqual([]);
      expect(featuredAt([withSessions([{ date: TODAY, start: "", end: "" }])], "23:00")).toEqual(["Les Nuits Polaires"]);
      expect(featuredAt([withSessions([{ date: TODAY, start: "22:00", end: "02:00" }])], "23:30")).toEqual(["Les Nuits Polaires"]);
      const severalDays = withSessions([{ date: TODAY, start: "10:00", end: "09:00", end_date: "2026-12-11" }]);
      expect(featuredAt([severalDays], "23:30")).toEqual(["Les Nuits Polaires"]);
    });
  });

  it("keeps continuous events in En cours", () => {
    const expo = event({
      title: "S'emparer du paysage",
      date_start: "2026-11-02",
      date_end: TODAY,
      continuous: true,
      sessions: [{ date: TODAY, start: "08:45", end: "17:00" }],
    });
    expect(featuredAt([expo], "18:00", "ongoing")).toEqual(["S'emparer du paysage"]);
  });
});

describe("a series over several places", () => {
  // "Déclics" from the data of December 7, 2026: the event's place is its first date's.
  const declics = () =>
    event({
      title: "Déclics",
      location: "Bibliothèque Parment",
      address: "8 All. Eugène Delacroix, 76000 Rouen",
      date_start: "2026-12-08",
      date_end: "2026-12-22",
      continuous: false,
      sessions: [
        { date: "2026-12-08", start: "14:00", end: "14:45" },
        { date: "2026-12-17", start: "15:45", end: "16:30", location: "Bibliothèque Amélie-Bosquet", address: "21, rue des Capucins, 76000 Rouen" },
        { date: "2026-12-22", start: "14:00", end: "14:45" },
      ],
    });

  it("is listed once a week in À venir, each row at the place of the date it shows", () => {
    const { featured, featuredFrom, sections } = buildTab([declics()], "upcoming", NO_FILTER, TODAY);
    const shownPlace = (from: string) => (e: Event) => placeOn(e, effectiveDay(e, from)).location;
    // The hero shows the week of December 14, the week of December 21 lists it again.
    expect(featured.map(shownPlace(featuredFrom))).toEqual(["Bibliothèque Amélie-Bosquet"]);
    expect(sections.flatMap((section) => section.events.map(shownPlace(section.from)))).toEqual(["Bibliothèque Parment"]);
  });

  it("is at the place of the next date in the detail view", () => {
    expect(placeOn(declics(), effectiveDay(declics(), TODAY))).toEqual({ location: "Bibliothèque Amélie-Bosquet", address: "21, rue des Capucins, 76000 Rouen" });
  });

  it("lists each next date with its place in the detail view", () => {
    const e = declics();
    e.sessions!.push({ date: "2026-12-22", start: "", end: "", location: "Bibliothèque Amélie-Bosquet" });
    expect(formatNextDates(e, TODAY).dates).toEqual([
      "jeu. 17 déc. · 15h45, Bibliothèque Amélie-Bosquet",
      "mar. 22 déc. · 14h00, Bibliothèque Parment · Bibliothèque Amélie-Bosquet",
    ]);
  });

  it("lists next dates without place once they all take place at the same one", () => {
    const e = { ...declics(), sessions: declics().sessions!.filter((s) => s.date !== "2026-12-22") };
    expect(formatNextDates(e, TODAY).dates).toEqual(["jeu. 17 déc. · 15h45"]);
  });

  it("lists next dates without place when only dates past the shown ones are elsewhere", () => {
    const days = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"];
    const sessions: Session[] = [
      ...days.map((date) => ({ date, start: "14:00", end: "14:45" })),
      { date: "2026-12-22", start: "14:00", end: "14:45", location: "Bibliothèque Amélie-Bosquet" },
    ];
    const { dates, more } = formatNextDates({ ...declics(), sessions }, TODAY);
    expect(dates.at(-1)).toBe("mar. 15 déc. · 14h00");
    expect(more).toBe("et 1 autre date");
  });

  it("keeps its own place for an event without sessions", () => {
    const concert = event({ location: "Le 106", address: "Quai Jean de Béthencourt, Rouen" });
    expect(placeOn(concert, TODAY)).toEqual({ location: "Le 106", address: "Quai Jean de Béthencourt, Rouen" });
  });
});

describe("sector filter", () => {
  const droite = event({ title: "Rive droite", location: "Le Kalif", sector: "rive-droite", free: true });
  const gauche = event({ title: "Rive gauche", location: "Le 106", sector: "rive-gauche", category: "spectacles" });
  const elbeuf = event({ title: "Elbeuf", sector: "metropole", free: true });
  const unknown = event({ title: "Sans secteur" });
  const all = [droite, gauche, elbeuf, unknown];
  const listed = (content: ReturnType<typeof buildTab>) => titles([...content.featured, ...content.sections.flatMap((s) => s.events)]);

  it("keeps the events of the chosen sector, and those without sector only when none is chosen", () => {
    expect(listed(buildTab(all, "today", { ...NO_FILTER, sector: "rive-gauche" }, TODAY))).toEqual(["Rive gauche"]);
    expect(listed(buildTab(all, "today", NO_FILTER, TODAY))).toHaveLength(4);
    expect(listed(buildTab(all, "today", { ...NO_FILTER, sector: "hors-metropole" }, TODAY))).toEqual([]);
  });

  it("combines with the category, the free filter and the search", () => {
    expect(titles(visibleEvents(all, { ...NO_FILTER, sector: "rive-gauche", category: "musique" }, TODAY))).toEqual([]);
    expect(titles(visibleEvents(all, { ...NO_FILTER, sector: "metropole", free: true }, TODAY))).toEqual(["Elbeuf"]);
    expect(titles(visibleEvents(all, { ...NO_FILTER, sector: "rive-droite", query: "kalif" }, TODAY))).toEqual(["Rive droite"]);
    expect(titles(visibleEvents(all, { ...NO_FILTER, sector: "rive-droite", query: "106" }, TODAY))).toEqual([]);
  });

  it("matches an event without session days by the sector of a session held elsewhere", () => {
    const fair = event({
      title: "Salon",
      sector: "rive-droite",
      sessions: [{ date: TODAY, start: "10:00", end: "18:00", location: "Parc des expositions", address: "", sector: "metropole" }],
    });
    expect(titles(visibleEvents([fair], { ...NO_FILTER, sector: "metropole" }, TODAY))).toEqual(["Salon"]);
    expect(titles(visibleEvents([fair], { ...NO_FILTER, sector: "rive-droite" }, TODAY))).toEqual(["Salon"]);
    expect(tabSectors([fair], "today", NO_FILTER, TODAY)).toEqual(["rive-droite", "metropole"]);
  });

  it("applies to Mes sorties", () => {
    const ids = new Set([droite.id, gauche.id]);
    expect(listed(buildTab(all, "saved", { ...NO_FILTER, sector: "rive-droite" }, TODAY, "", { savedIds: ids }))).toEqual(["Rive droite"]);
  });

  it("offers the sectors that have events in the tab, with the other filters", () => {
    expect(tabSectors(all, "today", NO_FILTER, TODAY)).toEqual(["rive-droite", "rive-gauche", "metropole"]);
    expect(tabSectors(all, "today", { ...NO_FILTER, free: true, sector: "rive-gauche" }, TODAY)).toEqual(["rive-droite", "metropole"]);
    // Week-end lists today's events under "Cette semaine", like the category chips count them.
    expect(tabSectors(all, "weekend", NO_FILTER, TODAY)).toEqual(["rive-droite", "rive-gauche", "metropole"]);
    expect(tabSectors(all, "upcoming", NO_FILTER, TODAY)).toEqual([]);
  });

  describe("an event with sessions in two sectors", () => {
    // Main place on the right bank; the 18:00 session today and the one next week are on the left bank.
    const series = event({
      title: "Déclics",
      location: "Bibliothèque Parment",
      sector: "rive-droite",
      date_start: TODAY,
      date_end: "2026-12-17",
      continuous: false,
      sessions: [
        { date: TODAY, start: "14:00", end: "14:45" },
        { date: TODAY, start: "18:00", end: "18:45", location: "Bibliothèque Aretha-Franklin", address: "", sector: "rive-gauche" },
        { date: "2026-12-10", start: "14:00", end: "14:45" },
        { date: "2026-12-17", start: "14:00", end: "14:45", location: "Bibliothèque Aretha-Franklin", address: "", sector: "rive-gauche" },
      ],
    });
    const shown = (sector: "rive-droite" | "rive-gauche", tab: Tab = "today") => {
      const [e] = buildTab([series], tab, { ...NO_FILTER, sector }, TODAY).featured;
      const day = effectiveDay(e, TODAY);
      return [placeOn(e, day).location, formatTimeAndMoreDates(e, TODAY, day)];
    };

    it("is listed in the sector of each of its places, its row showing that sector's first session", () => {
      expect(shown("rive-gauche")).toEqual(["Bibliothèque Aretha-Franklin", "18h00 · +1 date"]);
      expect(shown("rive-droite")).toEqual(["Bibliothèque Parment", "14h00 · +1 date"]);
    });

    it("is listed only where a session of the period is in the chosen sector", () => {
      const tomorrow = { ...series, sessions: series.sessions!.filter((s) => s.date !== TODAY || !s.location) };
      const content = buildTab([tomorrow], "today", { ...NO_FILTER, sector: "rive-gauche" }, TODAY);
      expect(content.total).toBe(0);
      expect(content.sections).toEqual([]);
      expect(tabSectors([tomorrow], "today", NO_FILTER, TODAY)).toEqual(["rive-droite"]);
    });

    it("shows in the detail view the sessions of the chosen sector, all of them without one", () => {
      expect(eventAt([series], series.id, TODAY, "")?.sessions).toHaveLength(4);
      const detail = eventAt([series], series.id, TODAY, "", "rive-gauche")!;
      expect(placeOn(detail, effectiveDay(detail, TODAY)).location).toBe("Bibliothèque Aretha-Franklin");
      expect(detail.sessions?.map((s) => s.date)).toEqual([TODAY, "2026-12-17"]);
    });
  });
});

describe("map points", () => {
  const KALIF = { lat: 49.44, lng: 1.09 };
  const LE_106 = { lat: 49.43, lng: 1.08 };
  const pointsOf = (tab: Tab, events: Event[], filters: Filters = NO_FILTER) => mapPoints(buildTab(events, tab, filters, TODAY), tab, TODAY);
  const summary = ({ points, unlocated }: ReturnType<typeof mapPoints>) => ({
    points: points.map((p) => [p.location, ...p.events.map(({ event, when }) => `${event.title} (${when})`)]),
    unlocated,
  });

  it("puts the events of one position in one point, in list order, and counts those without position", () => {
    const events = [
      event({ title: "Jazz", time: "20:00", location: "Le Kalif", ...KALIF }),
      event({ title: "Rap", time: "21:00", location: "Le 106", ...LE_106 }),
      event({ title: "Blues", time: "22:00", location: "Le Kalif", ...KALIF }),
      event({ title: "Ailleurs", time: "19:00", location: "Salle inconnue" }),
      event({ title: "Bis", time: "23:00", location: "Le 106", ...LE_106 }),
    ];
    expect(summary(pointsOf("today", events))).toEqual({
      points: [
        ["Le Kalif", "Jazz (Aujourd'hui · 20h00)", "Blues (Aujourd'hui · 22h00)"],
        ["Le 106", "Rap (Aujourd'hui · 21h00)", "Bis (Aujourd'hui · 23h00)"],
      ],
      unlocated: 1,
    });
    expect(pointsOf("today", events).points[0]).toMatchObject(KALIF);
  });

  it("shows only today's events on the Aujourd'hui map, the rest of the week on the Week-end map", () => {
    const events = [
      event({ title: "Ce soir", time: "20:00", location: "Le Kalif", ...KALIF }),
      event({ title: "Demain", date_start: "2026-12-10", time: "18:00", location: "Le 106", ...LE_106 }),
      event({ title: "Demain sans lieu", date_start: "2026-12-10" }),
    ];
    expect(summary(pointsOf("today", events))).toEqual({ points: [["Le Kalif", "Ce soir (Aujourd'hui · 20h00)"]], unlocated: 0 });
    expect(summary(pointsOf("weekend", events))).toEqual({
      points: [["Le Kalif", "Ce soir (Aujourd'hui · 20h00)"], ["Le 106", "Demain (Demain · 18h00)"]],
      unlocated: 1,
    });
  });

  it("keeps the place of each event at a position shared by several places", () => {
    const events = [
      event({ title: "Jazz", time: "20:00", location: "Le Kalif", ...KALIF }),
      event({ title: "Expo", time: "21:00", location: "Galerie du Kalif", ...KALIF }),
    ];
    const [point] = pointsOf("today", events).points;
    expect(point.events.map((e) => e.location)).toEqual(["Le Kalif", "Galerie du Kalif"]);
  });

  it("places an event with sessions at the place of the session its row shows", () => {
    const series = event({
      title: "Déclics",
      location: "Bibliothèque Parment",
      sector: "rive-droite",
      ...KALIF,
      date_start: TODAY,
      date_end: "2026-12-17",
      continuous: false,
      sessions: [
        { date: TODAY, start: "14:00", end: "14:45" },
        { date: "2026-12-12", start: "15:00", end: "15:45", location: "Bibliothèque Aretha-Franklin", address: "", sector: "rive-gauche", ...LE_106 },
      ],
    });
    expect(summary(pointsOf("today", [series])).points).toEqual([["Bibliothèque Parment", "Déclics (Aujourd'hui · 14h00 · +1 date)"]]);
    expect(summary(pointsOf("weekend", [series])).points).toEqual([["Bibliothèque Aretha-Franklin", "Déclics (Sam 12 · 15h00 · +1 date)"]]);
    expect(summary(pointsOf("weekend", [series], { ...NO_FILTER, sector: "rive-gauche" })).points).toEqual([
      ["Bibliothèque Aretha-Franklin", "Déclics (Sam 12 · 15h00)"],
    ]);
  });

  it("leaves out a session held elsewhere without position, even when the event's place has one", () => {
    const series = event({
      title: "Déclics",
      ...KALIF,
      continuous: false,
      date_end: "2026-12-10",
      sessions: [{ date: TODAY, start: "14:00", end: "14:45", location: "Bibliothèque Aretha-Franklin", address: "" }],
    });
    expect(pointsOf("today", [series])).toEqual({ points: [], unlocated: 1 });
  });

  it("shows once an event listed in several weeks of À venir, at the place of its first row", () => {
    const series = event({
      title: "Atelier",
      location: "Le Kalif",
      ...KALIF,
      date_start: "2026-12-15",
      date_end: "2026-12-22",
      continuous: false,
      sessions: [
        { date: "2026-12-15", start: "14:00", end: "15:00" },
        { date: "2026-12-22", start: "14:00", end: "15:00", location: "Le 106", address: "", ...LE_106 },
      ],
    });
    const { points, unlocated } = pointsOf("upcoming", [series, event({ title: "Sans lieu", date_start: "2026-12-16" })]);
    expect(points.map((p) => [p.location, p.events.length])).toEqual([["Le Kalif", 1]]);
    expect(unlocated).toBe(1);
  });
});

describe("next dates in the detail view", () => {
  const withSessions = (sessions: Session[]) =>
    event({ title: "Les Nuits Polaires", date_start: "2026-12-01", date_end: "2027-01-08", continuous: false, sessions });

  it("lists the next session days from today, each with all its times", () => {
    const e = withSessions([
      { date: "2026-12-05", start: "15:00", end: "16:00" },
      { date: TODAY, start: "19:00", end: "20:00" },
      { date: TODAY, start: "15:00", end: "16:00" },
      { date: "2026-12-12", start: "11:00", end: "" },
      { date: "2027-01-02", start: "22:00", end: "02:00" },
    ]);
    expect(formatNextDates(e, TODAY)).toEqual({
      dates: ["mer. 9 déc. · 15h00, 19h00", "sam. 12 déc. · 11h00", "sam. 2 janv. 2027 · 22h00"],
      more: "",
    });
  });

  it("shows 6 session days, then how many others remain", () => {
    const days = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];
    const e = withSessions(days.map((date) => ({ date, start: "20:00", end: "22:00" })));
    const { dates, more } = formatNextDates(e, TODAY);
    expect(dates).toHaveLength(6);
    expect(dates.at(-1)).toBe("mar. 15 déc. · 20h00");
    expect(more).toBe("et 2 autres dates");
    expect(formatNextDates(withSessions(days.slice(0, 7).map((date) => ({ date, start: "20:00", end: "" }))), TODAY).more).toBe(
      "et 1 autre date",
    );
  });

  it("says other dates follow when the event runs past the days its sessions cover", () => {
    const sessions = [{ date: "2026-12-12", start: "20:00", end: "22:00" }, { date: "2026-12-19", start: "20:00", end: "22:00" }];
    const e = { ...withSessions(sessions), date_end: "2027-01-08", sessions_until: "2027-01-07" };
    expect(formatNextDates(e, TODAY)).toEqual({
      dates: ["sam. 12 déc. · 20h00", "sam. 19 déc. · 20h00"],
      more: "et d'autres dates jusqu'au 8 janv. 2027",
    });
    const days = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"];
    const many = { ...withSessions(days.map((date) => ({ date, start: "20:00", end: "" }))), sessions_until: "2027-01-07" };
    expect(formatNextDates(many, TODAY).more).toBe("et d'autres dates jusqu'au 8 janv. 2027");
    expect(formatNextDates({ ...e, sessions_until: "2027-01-08" }, TODAY).more).toBe("");
  });

  it("skips empty session times, and shows only the day when it has none", () => {
    const e = withSessions([
      { date: "2026-12-12", start: "", end: "" },
      { date: "2026-12-13", start: "", end: "" },
      { date: "2026-12-13", start: "15:00", end: "" },
    ]);
    expect(formatNextDates(e, TODAY).dates).toEqual(["sam. 12 déc.", "dim. 13 déc. · 15h00"]);
  });

  it("lists nothing for continuous events or events without sessions", () => {
    const expo = event({ continuous: true, sessions: [{ date: TODAY, start: "10:00", end: "18:00" }] });
    expect(formatNextDates(expo, TODAY)).toEqual({ dates: [], more: "" });
    expect(formatNextDates(event({ time: "20:00" }), TODAY)).toEqual({ dates: [], more: "" });
  });
});

describe("today's status of continuous events with sessions", () => {
  const expo = (sessions: Session[]) =>
    event({
      title: "Mirage",
      category: "expositions",
      date_start: "2026-11-02",
      date_end: "2026-12-31",
      continuous: true,
      sessions,
      sessions_until: "2027-01-07",
    });

  it("gives today's opening hours when open today", () => {
    const e = expo([{ date: TODAY, start: "13:30", end: "17:30" }, { date: "2026-12-10", start: "13:30", end: "17:30" }]);
    expect(formatTodayStatus(e, TODAY)).toBe("Ouvert aujourd'hui de 13h30 à 17h30");
    expect(formatKicker(e, TODAY)).toBe("Ouvert aujourd'hui de 13h30 à 17h30");
  });

  it("lists every opening range of today", () => {
    const e = expo([{ date: TODAY, start: "09:30", end: "12:00" }, { date: TODAY, start: "14:00", end: "18:00" }]);
    expect(formatTodayStatus(e, TODAY)).toBe("Ouvert aujourd'hui · 9h30–12h, 14h–18h");
  });

  it("says open all day for a session from midnight to 23:59", () => {
    expect(formatTodayStatus(expo([{ date: TODAY, start: "00:00", end: "23:59" }]), TODAY)).toBe("Ouvert aujourd'hui toute la journée");
  });

  it("lists repeated or overlapping sessions of today as one range", () => {
    const repeated = expo([{ date: TODAY, start: "10:00", end: "18:00" }, { date: TODAY, start: "10:00", end: "18:00" }]);
    const overlapping = expo([
      { date: TODAY, start: "10:00", end: "13:00" },
      { date: TODAY, start: "12:00", end: "18:00" },
      { date: TODAY, start: "20:00", end: "22:00" },
    ]);
    expect(formatTodayStatus(repeated, TODAY)).toBe("Ouvert aujourd'hui de 10h à 18h");
    expect(formatTodayStatus(overlapping, TODAY)).toBe("Ouvert aujourd'hui · 10h–18h, 20h–22h");
  });

  it("gives the next opening day when closed today", () => {
    const e = expo([{ date: "2026-12-08", start: "10:00", end: "18:00" }, { date: "2026-12-16", start: "10:00", end: "18:00" }]);
    expect(formatTodayStatus(e, TODAY)).toBe("Fermé aujourd'hui · prochaine ouverture mer. 16 déc.");
  });

  it("adds « Derniers jours » when it ends within 3 days", () => {
    const open = { ...expo([{ date: TODAY, start: "10:00", end: "18:00" }]), date_end: "2026-12-11" };
    const closed = { ...expo([{ date: "2026-12-10", start: "10:00", end: "18:00" }]), date_end: "2026-12-11" };
    expect(formatTodayStatus(open, TODAY)).toBe("Ouvert aujourd'hui de 10h à 18h · Derniers jours");
    expect(formatTodayStatus(closed, TODAY)).toBe("Fermé aujourd'hui · prochaine ouverture jeu. 10 déc. · Derniers jours");
  });

  it("says closed today on its last day without a session", () => {
    const e = { ...expo([{ date: "2026-12-08", start: "10:00", end: "18:00" }]), date_end: TODAY };
    expect(formatTodayStatus(e, TODAY)).toBe("Fermé aujourd'hui · Derniers jours");
  });

  it("gives its end date when closed for the rest of the window but running after it", () => {
    const e = { ...expo([{ date: "2026-12-08", start: "10:00", end: "18:00" }]), date_end: "2027-03-31" };
    expect(formatTodayStatus(e, TODAY)).toBe("Fermé aujourd'hui · jusqu'au 31 mars 2027");
  });

  it("gives only the opening time of a session without an end time", () => {
    expect(formatTodayStatus(expo([{ date: TODAY, start: "10:00", end: "" }]), TODAY)).toBe("Ouvert aujourd'hui dès 10h");
    const twoSlots = expo([{ date: TODAY, start: "10:00", end: "" }, { date: TODAY, start: "14:00", end: "18:00" }]);
    expect(formatTodayStatus(twoSlots, TODAY)).toBe("Ouvert aujourd'hui · dès 10h, 14h–18h");
  });

  it("falls back to « Jusqu'au… » once today is past the days its sessions cover", () => {
    // Built on November 9: sessions known up to December 8, the exhibition runs until March 31.
    const stale = {
      ...expo([{ date: "2026-12-08", start: "10:00", end: "18:00" }]),
      date_end: "2027-03-31",
      sessions_until: "2026-12-08",
    };
    expect(formatTodayStatus(stale, TODAY)).toBe("");
    expect(formatKicker(stale, TODAY)).toBe("Jusqu'au 31 mars 2027");
  });

  it("leaves continuous events without sessions on « Jusqu'au… » and « Derniers jours »", () => {
    const jds = event({ title: "Expo JDS", date_start: "2026-11-01", date_end: "2026-12-31" });
    const endingSoon = event({ title: "Expo JDS", date_start: "2026-11-01", date_end: "2026-12-11" });
    const singleTiming = event({
      date_start: "2026-12-05",
      date_end: "2026-12-20",
      sessions: [{ date: "2026-12-05", start: "10:00", end: "18:00" }],
    });
    expect(formatTodayStatus(jds, TODAY)).toBe("");
    expect(formatKicker(jds, TODAY)).toBe("Jusqu'au 31 déc.");
    expect(formatKicker(endingSoon, TODAY)).toBe("Derniers jours");
    expect(formatKicker(singleTiming, TODAY)).toBe("Jusqu'au 20 déc.");
  });

  it("puts forward in En cours an event open today, with the usual cover criteria", () => {
    const closed = expo([{ date: "2026-12-10", start: "10:00", end: "18:00" }]);
    const endsFirst = { ...closed, id: "closed", title: "Fermée", date_end: "2026-12-20", image_id: "img" };
    const openNoImage = { ...expo([{ date: TODAY, start: "10:00", end: "18:00" }]), id: "open-no-image", title: "Ouverte sans image" };
    const open = { ...openNoImage, id: "open", title: "Ouverte", image_id: "img" };
    const jds = event({ title: "Expo JDS", date_start: "2026-11-01", date_end: "2026-12-15", image_id: "img" });
    const tab = buildTab([open, openNoImage, endsFirst, jds], "ongoing", NO_FILTER, TODAY);
    expect(titles(tab.featured)).toEqual(["Ouverte", "Expo JDS", "Fermée", "Ouverte sans image"]);
    expect(titles(buildTab([endsFirst, jds], "ongoing", NO_FILTER, TODAY).featured)).toEqual(["Expo JDS", "Fermée"]);
  });

  it("prefers an exhibition with an image to a low-key event open today as the En cours hero", () => {
    const expoClosed = { ...expo([{ date: "2026-12-10", start: "10:00", end: "18:00" }]), id: "expo", image_id: "img" };
    const atelierOpen = {
      ...expo([{ date: TODAY, start: "10:00", end: "18:00" }]),
      id: "atelier",
      title: "Atelier ouvert",
      category: "ateliers" as const,
      date_end: "2026-12-20",
      image_id: "img",
    };
    expect(titles(buildTab([atelierOpen, expoClosed], "ongoing", NO_FILTER, TODAY).featured)).toEqual(["Mirage", "Atelier ouvert"]);
  });
});

describe("day groups", () => {
  const headings = (content: ReturnType<typeof buildTab>) =>
    content.sections.map((s) => [s.title, dayGroups(s, TODAY).map((g) => [g.title, titles(g.events)])]);

  it("splits the rest of the week into one group per day, under its day's name", () => {
    const events = [
      event({ title: "Jeudi soir", date_start: "2026-12-10", time: "20:30" }),
      event({ title: "Jeudi matin", date_start: "2026-12-10", time: "10:00" }),
      event({ title: "Samedi", date_start: "2026-12-12" }),
    ];
    expect(headings(buildTab(events, "today", NO_FILTER, TODAY))).toEqual([
      ["Plus tard cette semaine", [["Jeudi 10", ["Jeudi matin", "Jeudi soir"]], ["Samedi 12", ["Samedi"]]]],
    ]);
  });

  it("leaves a single-day section in one group without heading: its title gives the day", () => {
    const many = Array.from({ length: FEATURED_COUNT + 1 }, (_, i) => event({ title: `E${String(i).padStart(2, "0")}` }));
    expect(headings(buildTab(many, "today", NO_FILTER, TODAY))).toEqual([["Aussi aujourd'hui", [["", ["E13"]]]]]);
  });

  it("splits the weekend overflow into Saturday and Sunday, but not on Sunday", () => {
    const weekend = [
      ...Array.from({ length: FEATURED_COUNT }, (_, i) => event({ title: `Une ${i}`, date_start: "2026-12-12", time: "08:00" })),
      event({ title: "Samedi soir", category: "ateliers", date_start: "2026-12-12", time: "21:00" }),
      event({ title: "Dimanche", category: "ateliers", date_start: "2026-12-13", time: "15:00" }),
    ];
    expect(headings(buildTab(weekend, "weekend", NO_FILTER, TODAY))).toEqual([
      ["Aussi ce week-end", [["Samedi 12", ["Samedi soir"]], ["Dimanche 13", ["Dimanche"]]]],
    ]);
    const sundays = Array.from({ length: FEATURED_COUNT + 1 }, (_, i) => event({ title: `D${i}`, date_start: "2026-12-13" }));
    const sunday = buildTab(sundays, "weekend", NO_FILTER, "2026-12-13");
    expect(sunday.sections.map((s) => dayGroups(s, "2026-12-13").map((g) => g.title))).toEqual([[""]]);
  });

  it("splits the weeks of À venir and Mes sorties by day, naming the month outside the current one", () => {
    const events = [
      event({ id: "a", title: "Lundi prochain", date_start: "2026-12-14" }),
      event({ id: "b", title: "Mardi 29", date_start: "2026-12-29", image_id: "img" }),
      event({ id: "c", title: "Vendredi 1er", date_start: "2027-01-01" }),
    ];
    expect(headings(buildTab(events, "upcoming", NO_FILTER, TODAY))).toEqual([
      ["Semaine du 14 déc.", [["Lundi 14", ["Lundi prochain"]]]],
      ["Semaine du 28 déc.", [["Vendredi 1er janv. 2027", ["Vendredi 1er"]]]],
    ]);
    const saved = buildTab(events, "saved", NO_FILTER, TODAY, "", { savedIds: new Set(["a", "b"]) });
    expect(headings(saved)).toEqual([["Mes sorties", [["Lundi 14", ["Lundi prochain"]], ["Mardi 29", ["Mardi 29"]]]]]);
  });

  it("groups an event under the day its row shows: today for one already open, its next session for a series", () => {
    const expo = event({ id: "expo", title: "Expo", date_start: "2026-11-01", date_end: "2027-01-04" });
    const series = event({
      id: "series",
      title: "Atelier",
      date_start: "2026-12-01",
      date_end: "2026-12-16",
      continuous: false,
      sessions: [{ date: "2026-12-11", start: "10:00", end: "12:00" }, { date: "2026-12-16", start: "10:00", end: "12:00" }],
    });
    const saved = buildTab([expo, series], "saved", NO_FILTER, TODAY, "", { savedIds: new Set(["expo", "series"]) });
    expect(headings(saved)).toEqual([["Mes sorties", [["Mercredi 9", ["Expo"]], ["Vendredi 11", ["Atelier"]]]]]);
  });
});

describe("row column", () => {
  const sessions = (...days: [string, string][]) => days.map(([date, start]) => ({ date, start, end: "" }));

  it("shows the start time, or Journée without one", () => {
    expect(rowWhen(event({ time: "20:30" }), TODAY, TODAY)).toEqual({ lead: "", main: "20h30", status: "" });
    expect(rowWhen(event(), TODAY, TODAY)).toEqual({ lead: "", main: "Journée", status: "" });
  });

  it("shows the time of the session on the row's day, the other days in the status", () => {
    const series = event({ date_end: "2026-12-16", continuous: false, sessions: sessions(["2026-12-11", "10:00"], ["2026-12-16", ""]) });
    expect(rowWhen(series, TODAY, "2026-12-11")).toEqual({ lead: "", main: "10h00", status: "+1 date" });
    expect(rowWhen(series, TODAY, "2026-12-16")).toEqual({ lead: "", main: "Journée", status: "+1 date" });
  });

  it("shows the end date of an event running past the row's day, without its year", () => {
    const expo = event({ date_start: "2026-12-12", date_end: "2027-02-01", time: "10:00" });
    expect(rowWhen(expo, TODAY, "2026-12-12")).toEqual({ lead: "jusqu'au", main: "1er févr.", status: "" });
  });

  it("names the year of an end date in this month next year or later, which would read as past", () => {
    const yearLong = event({ date_start: "2026-12-10", date_end: "2027-12-04" });
    expect(rowWhen(yearLong, TODAY, "2026-12-10").main).toBe("4 déc. 2027");
    expect(rowWhen(event({ date_start: "2026-12-10", date_end: "2027-11-30" }), TODAY, "2026-12-10").main).toBe("30 nov.");
  });

  it("writes the first of the month 1er", () => {
    expect(rowWhen(event({ date_start: "2026-12-10", date_end: "2027-01-01" }), TODAY, "2026-12-10").main).toBe("1er janv.");
    expect(formatDayHeading("2027-01-01", "2027-01-01")).toBe("Vendredi 1er");
    expect(formatDayHeading("2027-01-11", "2027-01-01")).toBe("Lundi 11");
  });

  it("keeps the jusqu'au column for an open event, today's opening or its last days in the status", () => {
    expect(rowWhen(event({ date_start: "2026-11-01", date_end: "2027-01-04" }), TODAY, TODAY)).toEqual({
      lead: "jusqu'au",
      main: "4 janv.",
      status: "",
    });
    expect(rowWhen(event({ date_start: "2026-11-01", date_end: TODAY }), TODAY, TODAY)).toEqual({
      lead: "jusqu'au",
      main: "9 déc.",
      status: "Derniers jours",
    });
    const open = event({
      date_start: "2026-11-01",
      date_end: "2026-12-31",
      continuous: true,
      sessions_until: "2026-12-31",
      sessions: [{ date: TODAY, start: "10:00", end: "18:00" }],
    });
    expect(rowWhen(open, TODAY, TODAY)).toEqual({ lead: "jusqu'au", main: "31 déc.", status: "Ouvert aujourd'hui de 10h à 18h" });
  });
});

describe("limitSections", () => {
  it("cuts after the limit and reports hidden events", () => {
    const sections = [
      { id: "a", title: "A", events: [event(), event()], from: TODAY, byDay: false },
      { id: "b", title: "B", events: [event(), event()], from: TODAY, byDay: false },
      { id: "c", title: "C", events: [event()], from: TODAY, byDay: false },
    ];
    const { sections: shown, hidden } = limitSections(sections, 3);
    expect(shown.map((s) => [s.id, s.events.length])).toEqual([["a", 2], ["b", 1]]);
    expect(hidden).toBe(2);
  });

  it("cuts by event count, so a day heading always keeps a row under it", () => {
    const events = [
      event({ title: "Jeudi A", date_start: "2026-12-10", time: "10:00" }),
      event({ title: "Jeudi B", date_start: "2026-12-10", time: "11:00" }),
      event({ title: "Vendredi A", date_start: "2026-12-11", time: "10:00" }),
      event({ title: "Vendredi B", date_start: "2026-12-11", time: "11:00" }),
    ];
    const { sections } = buildTab(events, "today", NO_FILTER, TODAY);
    const groups = (limit: number) =>
      limitSections(sections, limit).sections.map((s) => dayGroups(s, TODAY).map((g) => [g.title, titles(g.events)]));
    expect(groups(1)).toEqual([[["Jeudi 10", ["Jeudi A"]]]]);
    expect(groups(3)).toEqual([[["Jeudi 10", ["Jeudi A", "Jeudi B"]], ["Vendredi 11", ["Vendredi A"]]]]);
  });
});

describe("formatting", () => {
  it("formats kickers relative to today", () => {
    expect(formatKicker(event({ time: "18:00" }), TODAY)).toBe("Aujourd'hui · 18h00");
    expect(formatKicker(event({ date_start: "2026-12-10" }), TODAY)).toBe("Demain");
    expect(formatKicker(event({ date_start: "2026-12-12", time: "20:00" }), TODAY)).toBe("Sam 12 · 20h00");
    expect(formatKicker(event({ date_start: "2026-12-16" }), TODAY)).toBe("Mer 16 déc.");
    expect(formatKicker(event({ date_start: "2027-01-05" }), TODAY)).toBe("Mar 5 janv. 2027");
    expect(formatKicker(event({ date_start: "2026-11-01", date_end: "2026-12-31" }), TODAY)).toBe("Jusqu'au 31 déc.");
  });

  it("describes when an event happens", () => {
    expect(formatWhen(event({ date_start: "2026-12-12", time: "20:30" }), TODAY)).toBe("Samedi 12 décembre à 20h30");
    expect(formatWhen(event({ date_start: "2026-12-12", date_end: "2027-01-03" }), TODAY)).toBe("Du 12 déc. au 3 janv. 2027");
    expect(formatWhen(event({ date_start: TODAY, date_end: "2026-12-31" }), TODAY)).toBe("Du 9 déc. au 31 déc.");
  });

  it("flags last days of long-running events", () => {
    expect(formatUntil(event({ date_start: "2026-11-01", date_end: "2026-12-11" }), TODAY)).toBe("Derniers jours");
  });

  it("names a day in full, with its year when it is not this year's", () => {
    expect(formatDayLong("2026-12-20", TODAY)).toBe("dimanche 20 décembre");
    expect(formatDayLong("2027-01-02", TODAY)).toBe("samedi 2 janvier 2027");
  });
});

describe("près de moi", () => {
  it("formats distances in metres under a kilometre, with one decimal under 10 km", () => {
    expect(formatDistance(0.347)).toBe("350 m");
    expect(formatDistance(0.004)).toBe("10 m");
    expect(formatDistance(0.998)).toBe("1 km");
    expect(formatDistance(2.43)).toBe("2,4 km");
    expect(formatDistance(3.02)).toBe("3 km");
    expect(formatDistance(18.2)).toBe("18 km");
  });

  // From the cathedral; one degree of latitude is 111.2 km on a 6,371 km sphere.
  const ORIGIN = { lat: 49.44, lng: 1.09 };

  it("measures the distance as the crow flies to the place of the row", () => {
    expect(rowDistance(event({ lat: 50.44, lng: 1.09 }), TODAY, ORIGIN)).toBeCloseTo(111.2, 1);
    expect(rowDistance(event({ location: "Salle inconnue" }), TODAY, ORIGIN)).toBeNull();
  });

  it("measures an event with sessions to the place of the session its row shows", () => {
    const series = event({
      lat: 49.44,
      lng: 1.09,
      date_end: "2026-12-12",
      continuous: false,
      sessions: [
        { date: TODAY, start: "14:00", end: "15:00" },
        { date: "2026-12-12", start: "14:00", end: "15:00", location: "Ailleurs", address: "", lat: 49.54, lng: 1.09 },
      ],
    });
    expect(rowDistance(series, TODAY, ORIGIN)).toBe(0);
    expect(rowDistance(series, "2026-12-12", ORIGIN)).toBeCloseTo(11.1, 1);
  });

  const at = (km: number) => ({ lat: ORIGIN.lat + km / 111.195, lng: ORIGIN.lng });

  it("sorts each section by distance, events without position last in their usual order, the featured ones untouched", () => {
    const featured = Array.from({ length: FEATURED_COUNT }, (_, i) => event({ title: `Une ${i}`, time: "08:00", ...at(20) }));
    const events = [
      ...featured,
      event({ title: "Loin", category: "ateliers", time: "18:00", ...at(5) }),
      event({ title: "Sans lieu A", category: "ateliers", time: "19:00" }),
      event({ title: "Près", category: "ateliers", time: "20:00", ...at(0.3) }),
      event({ title: "Sans lieu B", category: "ateliers", time: "21:00" }),
      event({ title: "Demain loin", date_start: "2026-12-10", ...at(3) }),
      event({ title: "Demain près", date_start: "2026-12-10", ...at(1) }),
    ];
    const content = buildTab(events, "today", NO_FILTER, TODAY);
    const sorted = sortByDistance(content, ORIGIN);
    expect(sorted.featured).toEqual(content.featured);
    expect(sorted.sections.map((s) => titles(s.events))).toEqual([
      ["Près", "Loin", "Sans lieu A", "Sans lieu B"],
      ["Demain près", "Demain loin"],
    ]);
  });

  it("sorts a section of several days within each day, never mixing days", () => {
    const events = [
      event({ title: "Jeudi loin", date_start: "2026-12-10", time: "10:00", ...at(5) }),
      event({ title: "Jeudi sans lieu", date_start: "2026-12-10", time: "11:00" }),
      event({ title: "Jeudi près", date_start: "2026-12-10", time: "20:00", ...at(1) }),
      event({ title: "Samedi tout près", date_start: "2026-12-12", ...at(0.1) }),
    ];
    const sorted = sortByDistance(buildTab(events, "today", NO_FILTER, TODAY), ORIGIN);
    expect(sorted.sections.map((s) => dayGroups(s, TODAY).map((g) => [g.title, titles(g.events)]))).toEqual([
      [
        ["Jeudi 10", ["Jeudi près", "Jeudi loin", "Jeudi sans lieu"]],
        ["Samedi 12", ["Samedi tout près"]],
      ],
    ]);
  });

  it("sorts Mes sorties within each day too", () => {
    const events = [
      event({ id: "a", title: "Ce soir loin", time: "20:00", ...at(5) }),
      event({ id: "b", title: "Ce soir près", time: "21:00", ...at(2) }),
      event({ id: "c", title: "Demain tout près", date_start: "2026-12-10", ...at(1) }),
    ];
    const content = buildTab(events, "saved", NO_FILTER, TODAY, "", { savedIds: new Set(["a", "b", "c"]) });
    expect(titles(sortByDistance(content, ORIGIN).sections[0].events)).toEqual([
      "Ce soir près",
      "Ce soir loin",
      "Demain tout près",
    ]);
  });
});

describe("isEventOver", () => {
  it("is over once its last day is past", () => {
    const e = event({ date_start: "2026-12-01", date_end: "2026-12-08" });
    expect(isEventOver(e, "2026-12-08", "23:00")).toBe(false);
    expect(isEventOver(e, TODAY, "")).toBe(true);
  });

  it("is over once its time today, or its last session today, is over, as eventAt has it", () => {
    const tonight = event({ time: "20:00" });
    expect(isEventOver(tonight, TODAY, "20:30")).toBe(false);
    expect(isEventOver(tonight, TODAY, "21:01")).toBe(true);
    const series = event({
      date_start: "2026-12-05",
      date_end: TODAY,
      continuous: false,
      sessions: [
        { date: "2026-12-05", start: "15:00", end: "17:00" },
        { date: TODAY, start: "15:00", end: "17:00" },
      ],
    });
    expect(isEventOver(series, TODAY, "16:00")).toBe(false);
    expect(isEventOver(series, TODAY, "17:00")).toBe(true);
  });

  it("is not over past its known sessions when it runs after the days they cover", () => {
    const e = event({
      date_start: "2026-12-01",
      date_end: "2027-02-28",
      continuous: false,
      sessions_until: "2026-12-31",
      sessions: [{ date: "2026-12-02", start: "15:00", end: "17:00" }],
    });
    expect(isEventOver(e, TODAY, "12:00")).toBe(false);
    expect(isEventOver({ ...e, sessions_until: undefined }, TODAY, "12:00")).toBe(true);
  });

  it("is never over during the day before hydration, without time", () => {
    expect(isEventOver(event({ time: "10:00" }), TODAY, "")).toBe(false);
  });
});

describe("otherTabMatches", () => {
  it("counts the other period tabs where the filters find something, in tab order", () => {
    const expo = event({ title: "Expo Turner", date_start: "2026-11-01", date_end: "2027-01-31" });
    const nextWeek = event({ title: "Turner, la conférence", date_start: "2026-12-15" });
    const other = event({ title: "Concert" });
    const filters = { ...NO_FILTER, query: "turner" };
    expect(buildTab([expo, nextWeek, other], "today", filters, TODAY).total).toBe(0);
    expect(otherTabMatches([expo, nextWeek, other], "today", filters, TODAY)).toEqual([
      { tab: "upcoming", count: 1 },
      { tab: "ongoing", count: 1 },
    ]);
  });

  // What a narrowed view (Ce soir, a picked day) lists, as Magazine passes it.
  const shownIn = (events: Event[], tab: Tab, filters: Filters, options: { day?: string; evening?: boolean }) => {
    const content = buildTab(events, tab, filters, TODAY, "", options);
    return new Set([...content.featured, ...content.sections.flatMap((s) => s.events)].map((e) => e.id));
  };

  it("cites Aujourd'hui itself, whole, when Ce soir hides some of its matches", () => {
    const all = [event({ title: "Concert de l'après-midi", time: "15:00" }), event({ title: "Concert du soir", time: "21:00" })];
    const filters = { ...NO_FILTER, query: "concert" };
    const shown = shownIn(all, "today", filters, { evening: true });
    expect(otherTabMatches(all, "today", filters, TODAY, "", shown)).toEqual([{ tab: "today", count: 2 }]);
  });

  it("leaves Aujourd'hui out when Ce soir already shows all its matches", () => {
    const all = [event({ title: "Concert du soir", time: "21:00" })];
    const filters = { ...NO_FILTER, query: "concert" };
    const shown = shownIn(all, "today", filters, { evening: true });
    expect(otherTabMatches(all, "today", filters, TODAY, "", shown)).toEqual([]);
  });

  it("cites À venir itself, whole, when the picked day hides some of its matches", () => {
    const all = [event({ title: "Concert lundi", date_start: "2026-12-14" }), event({ title: "Concert mardi", date_start: "2026-12-15" })];
    const filters = { ...NO_FILTER, query: "concert" };
    const shown = shownIn(all, "upcoming", filters, { day: "2026-12-14" });
    expect(otherTabMatches(all, "upcoming", filters, TODAY, "", shown)).toEqual([{ tab: "upcoming", count: 2 }]);
  });

  it("cites À venir itself when a day picked before its weeks shows as many matches as it holds", () => {
    // The strip starts tomorrow, whole À venir next Monday: the picked day is not a part of it.
    const all = [event({ title: "Concert jeudi", date_start: "2026-12-10" }), event({ title: "Concert mardi", date_start: "2026-12-15" })];
    const filters = { ...NO_FILTER, query: "concert" };
    const shown = shownIn(all, "upcoming", filters, { day: "2026-12-10" });
    expect(otherTabMatches(all, "upcoming", filters, TODAY, "", shown)).toEqual([{ tab: "upcoming", count: 1 }]);
  });

  it("counts the period tabs from Mes sorties, never Mes sorties itself", () => {
    const tonight = event({ title: "Concert" });
    const filters = { ...NO_FILTER, query: "concert" };
    expect(otherTabMatches([tonight], "saved", filters, TODAY)).toEqual([{ tab: "today", count: 1 }]);
  });
});

describe("a day picked in À venir", () => {
  const SATURDAY = "2026-12-12";
  const evening = event({ title: "Concert samedi", date_start: SATURDAY, time: "20:00" });
  const morning = event({ title: "Marché", date_start: SATURDAY, time: "10:00" });
  const festival = event({ title: "Festival", date_start: "2026-12-11", date_end: "2026-12-13" });
  const opening = event({ title: "Expo samedi", date_start: SATURDAY, date_end: "2027-02-01" });
  const alreadyOpen = event({ title: "Expo ouverte", date_start: "2026-11-01", date_end: "2027-03-01" });
  const sunday = event({ title: "Dimanche", date_start: "2026-12-13" });
  const atelier = event({
    title: "Atelier",
    date_start: "2026-12-10",
    date_end: SATURDAY,
    continuous: false,
    sessions: [
      { date: "2026-12-10", start: "15:00", end: "16:00" },
      { date: SATURDAY, start: "15:00", end: "16:00" },
    ],
  });
  const all = [evening, morning, festival, opening, alreadyOpen, sunday, atelier];

  it("lists that day as Aujourd'hui would, without the rest of the week", () => {
    const content = buildTab(all, "upcoming", NO_FILTER, TODAY, "", { day: SATURDAY });
    expect(titles(content.featured)).toEqual(["Marché", "Atelier", "Concert samedi", "Expo samedi", "Festival"]);
    expect(content.featuredFrom).toBe(SATURDAY);
    expect(content.sections).toEqual([]);
    expect(content.total).toBe(5);
  });

  it("judges what is over from now, not from the day picked", () => {
    const tomorrow = "2026-12-10";
    const late = "23:00";
    const content = buildTab(all, "upcoming", NO_FILTER, TODAY, late, { day: tomorrow });
    expect(titles(content.featured)).toEqual(["Atelier"]);
    expect(formatKicker(content.featured[0], TODAY, content.featuredFrom)).toBe("Demain · 15h00 · +1 date");
    const saturday = buildTab(all, "upcoming", NO_FILTER, TODAY, late, { day: SATURDAY });
    expect(formatKicker(saturday.featured[0], TODAY, saturday.featuredFrom)).toBe("Sam 12 · 10h00");
  });

  it("moves the events beyond the featured ones to « Aussi ce jour-là »", () => {
    const many = Array.from({ length: FEATURED_COUNT + 1 }, (_, i) => event({ title: `E${i}`, date_start: SATURDAY }));
    const content = buildTab(many, "upcoming", NO_FILTER, TODAY, "", { day: SATURDAY });
    expect(content.sections.map((s) => [s.title, s.events.length, s.from])).toEqual([["Aussi ce jour-là", 1, SATURDAY]]);
  });

  it("offers the sectors of that day's sessions", () => {
    const series = event({
      title: "Lectures",
      date_start: SATURDAY,
      date_end: "2026-12-16",
      continuous: false,
      sessions: [
        { date: SATURDAY, start: "10:00", end: "11:00", location: "Bibliothèque Simone de Beauvoir", address: "", sector: "rive-gauche" },
        { date: "2026-12-16", start: "10:00", end: "11:00", location: "Bibliothèque Villon", address: "", sector: "rive-droite" },
      ],
    });
    expect(tabSectors([series], "upcoming", NO_FILTER, TODAY, "", { day: SATURDAY })).toEqual(["rive-gauche"]);
    expect(tabSectors([series], "upcoming", NO_FILTER, TODAY, "", { day: "2026-12-16" })).toEqual(["rive-droite"]);
  });

  it("is picked in a strip from tomorrow to the window's last day, counting what each day lists with the filters", () => {
    expect(dayStrip(all, NO_FILTER, TODAY, "", "2026-12-14")).toEqual([
      { day: "2026-12-10", count: 1 },
      { day: "2026-12-11", count: 1 },
      { day: SATURDAY, count: 5 },
      { day: "2026-12-13", count: 2 },
      { day: "2026-12-14", count: 0 },
    ]);
    const expo = dayStrip(all, { ...NO_FILTER, query: "expo" }, TODAY, "", "2026-12-14");
    expect(expo.map((d) => d.count)).toEqual([0, 0, 1, 0, 0]);
  });

  it("points an empty day to the nearest days before and after it that list something", () => {
    const strip = [
      { day: "2026-12-10", count: 2 },
      { day: "2026-12-11", count: 0 },
      { day: "2026-12-12", count: 0 },
      { day: "2026-12-13", count: 0 },
      { day: "2026-12-14", count: 3 },
      { day: "2026-12-15", count: 0 },
    ];
    expect(nearestDays(strip, "2026-12-12")).toEqual({
      before: { day: "2026-12-10", count: 2 },
      after: { day: "2026-12-14", count: 3 },
    });
    expect(nearestDays(strip, "2026-12-15")).toEqual({ before: { day: "2026-12-14", count: 3 }, after: null });
    expect(nearestDays(strip.map((d) => ({ ...d, count: 0 })), "2026-12-12")).toEqual({ before: null, after: null });
  });
});

describe("Ce soir in Aujourd'hui", () => {
  const concert = event({ title: "Concert", time: "20:30" });
  const atSix = event({ title: "Apéro", time: "18:00" });
  const workshop = event({ title: "Atelier", time: "17:30" });
  const untimed = event({ title: "Sans heure" });
  const expo = event({ title: "Expo", date_start: "2026-12-01", date_end: "2027-02-01", continuous: true, time: "19:00" });
  const friday = event({ title: "Vendredi soir", date_start: "2026-12-11", time: "20:00" });
  const all = [concert, atSix, workshop, untimed, expo, friday];

  it("lists only today's events starting at 18:00 or later, without the rest of the week", () => {
    const content = buildTab(all, "today", NO_FILTER, TODAY, "", { evening: true });
    expect(titles(content.featured)).toEqual(["Apéro", "Concert"]);
    expect(content.sections).toEqual([]);
    expect(content.total).toBe(2);
  });

  it("shows an event with sessions at its first evening session, at that session's place", () => {
    const series = event({
      title: "Lectures",
      date_start: TODAY,
      date_end: "2026-12-16",
      continuous: false,
      sessions: [
        { date: TODAY, start: "15:00", end: "16:00", location: "Bibliothèque Villon", address: "", sector: "rive-droite" },
        { date: TODAY, start: "19:00", end: "20:00", location: "Bibliothèque Simone de Beauvoir", address: "", sector: "rive-gauche" },
        { date: "2026-12-11", start: "20:00", end: "21:00", location: "Bibliothèque Parment", address: "", sector: "rive-droite" },
      ],
    });
    const content = buildTab([series], "today", NO_FILTER, TODAY, "", { evening: true });
    expect(formatKicker(content.featured[0], TODAY, content.featuredFrom)).toBe("Aujourd'hui · 19h00 · +1 date");
    expect(placeOn(content.featured[0], TODAY).location).toBe("Bibliothèque Simone de Beauvoir");
    expect(tabSectors([series], "today", NO_FILTER, TODAY, "", { evening: true })).toEqual(["rive-gauche"]);
  });

  it("judges an event with a single session (no continuity flag) on that session, as for what is over", () => {
    const merged = event({ title: "Fusionné", time: "17:00", sessions: [{ date: TODAY, start: "20:00", end: "" }] });
    const afternoon = event({ title: "Après-midi", time: "20:00", sessions: [{ date: TODAY, start: "15:00", end: "" }] });
    const content = buildTab([merged, afternoon], "today", NO_FILTER, TODAY, "", { evening: true });
    expect(titles(content.featured)).toEqual(["Fusionné"]);
  });

  it("is ignored outside Aujourd'hui", () => {
    for (const tab of ["weekend", "upcoming", "ongoing"] as const) {
      expect(buildTab(all, tab, NO_FILTER, TODAY, "", { evening: true })).toEqual(buildTab(all, tab, NO_FILTER, TODAY));
    }
  });
});
