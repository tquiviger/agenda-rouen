import { describe, expect, it } from "vitest";
import { EVENT_ID, type Category } from "../lib/types";
import { mergeEvents } from "./merge";
import { rawEvent } from "./test-helpers";
import type { RawEvent } from "./types";

const categorized = (events: RawEvent[], category: Category | null = "musique") =>
  new Map(events.map((e) => [e, category]));

describe("mergeEvents", () => {
  it("dedups by normalized title and start date, merging urls and sources", () => {
    const a = rawEvent({ title: "Soirée  Jazz", source: "jds", url: "https://jds.fr/a", description: "court" });
    const b = rawEvent({ title: "soirée jazz ", source: "openagenda_metropole", url: "https://oa.fr/b", description: "plus long" });
    const [event, ...rest] = mergeEvents([a, b], categorized([a, b]));

    expect(rest).toHaveLength(0);
    expect(event.description).toBe("plus long");
    expect(event.urls).toEqual(["https://oa.fr/b", "https://jds.fr/a"]);
    expect(event.sources).toEqual(["openagenda_metropole", "jds"]);
  });

  it("gives ids in the format event page paths end with", () => {
    const raw = rawEvent({ title: "Soirée jazz" });
    const [event] = mergeEvents([raw], categorized([raw]));
    expect(event.id).toMatch(EVENT_ID);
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
    const oa = rawEvent({ title: "Marche de noël de Rouen !", source: "openagenda_metropole", date_start: "2026-11-25", date_end: "2026-12-27", image_url: "https://img/x.jpg" });
    const [event, ...rest] = mergeEvents([jds, oa], categorized([jds, oa]));
    expect(rest).toHaveLength(0);
    expect(event).toMatchObject({ date_start: "2026-11-25", image_url: "https://img/x.jpg" });
    expect(event.sources).toEqual(["jds", "openagenda_metropole"]);
  });

  it("gives multi-day events the same id whatever their placeholder start", () => {
    const monday = rawEvent({ date_start: "2026-12-07", date_end: "2026-12-27" });
    const tuesday = rawEvent({ date_start: "2026-12-08", date_end: "2026-12-27" });
    expect(mergeEvents([monday], categorized([monday]))[0].id).toBe(mergeEvents([tuesday], categorized([tuesday]))[0].id);
  });

  it("keeps same-titled multi-day events in different places apart", () => {
    const rouen = rawEvent({ title: "Marché de Noël", location: "Place de la Cathédrale, Rouen", date_start: "2026-11-25", date_end: "2026-12-24" });
    const elbeuf = rawEvent({ title: "Marché de Noël", location: "Elbeuf-sur-Seine", date_start: "2026-12-05", date_end: "2026-12-24" });
    expect(mergeEvents([rouen, elbeuf], categorized([rouen, elbeuf]))).toHaveLength(2);
  });

  it("matches a city-only venue with a venue whose address is in that city", () => {
    const jds = rawEvent({ title: "Marché de Noël de Rouen 2026", source: "jds", location: "Rouen", date_start: "2026-12-06", date_end: "2026-12-27" });
    const oa = rawEvent({ title: "Marché de Noël de Rouen", source: "openagenda_metropole", location: "Parvis de la cathédrale", address: "Place de la Cathédrale, 76000 Rouen", date_start: "2026-11-25", date_end: "2026-12-27" });
    expect(mergeEvents([jds, oa], categorized([jds, oa]))).toHaveLength(1);
  });

  it("merges a single-day entry with a multi-day one sharing its end or start", () => {
    const lastDay = rawEvent({ title: "Expo", source: "jds", date_start: "2026-12-27", date_end: "2026-12-27" });
    const range = rawEvent({ title: "Expo", source: "openagenda_metropole", date_start: "2026-11-25", date_end: "2026-12-27" });
    expect(mergeEvents([lastDay, range], categorized([lastDay, range]))).toHaveLength(1);

    const overnight = rawEvent({ title: "Nuit électro", source: "openagenda_metropole", date_start: "2026-12-12", date_end: "2026-12-13" });
    const card = rawEvent({ title: "Nuit électro", source: "jds", date_start: "2026-12-12" });
    expect(mergeEvents([overnight, card], categorized([overnight, card]))).toHaveLength(1);
  });

  it("keeps the sessions and continuity of the entry that has them, even when another entry is kept", () => {
    const sessions = [
      { date: "2026-12-09", start: "15:00", end: "16:00" },
      { date: "2026-12-12", start: "11:00", end: "12:00" },
    ];
    // JDS has the longer description, so its entry is the kept one.
    const jds = rawEvent({ title: "Les Nuits Polaires", source: "jds", date_start: "2026-12-09", date_end: "2026-12-12", description: "description JDS bien plus longue" });
    const oa = rawEvent({ title: "Les Nuits Polaires", source: "openagenda_metropole", date_start: "2026-12-09", date_end: "2026-12-12", sessions, sessions_until: "2027-01-05", continuous: false });
    const [event, ...rest] = mergeEvents([jds, oa], categorized([jds, oa]));
    expect(rest).toHaveLength(0);
    expect(event.description).toBe("description JDS bien plus longue");
    expect(event.sessions).toEqual(sessions);
    expect(event.sessions_until).toBe("2027-01-05");
    expect(event.continuous).toBe(false);
  });

  describe("free", () => {
    const merged = (...free: (boolean | undefined)[]) => {
      const entries = free.map((f, i) => rawEvent({ source: i ? "jds" : "openagenda_metropole", ...(f === undefined ? {} : { free: f }) }));
      const events = mergeEvents(entries, categorized(entries));
      expect(events).toHaveLength(1);
      return events[0];
    };

    it("is known when one source says it and the other does not", () => {
      expect(merged(true, undefined).free).toBe(true);
      expect(merged(undefined, true).free).toBe(true);
      expect(merged(undefined, false).free).toBe(false);
    });

    it("stays when the sources agree", () => {
      expect(merged(true, true).free).toBe(true);
      expect(merged(false, false).free).toBe(false);
    });

    it("is dropped when the sources disagree or none says it", () => {
      expect(merged(true, false)).not.toHaveProperty("free");
      expect(merged(undefined, undefined)).not.toHaveProperty("free");
    });
  });

  describe("a single-day card and an event with sessions", () => {
    const sessions = [
      { date: "2026-12-09", start: "20:00", end: "22:00" },
      { date: "2026-12-12", start: "20:00", end: "22:00" },
      { date: "2026-12-19", start: "20:00", end: "22:00" },
    ];
    const withSessions = rawEvent({ title: "Sorcellerie", source: "openagenda_metropole", url: "https://oa.fr/s", location: "Théâtre des Arts", address: "7 rue du Docteur Rambert, 76000 Rouen", date_start: "2026-12-09", date_end: "2026-12-19", sessions, continuous: false });

    it("merge when the card's day is a session day", () => {
      const card = rawEvent({ title: "Sorcellerie !", source: "jds", url: "https://jds.fr/s", location: "Rouen", date_start: "2026-12-12" });
      const [event, ...rest] = mergeEvents([card, withSessions], categorized([card, withSessions]));
      expect(rest).toHaveLength(0);
      expect(event).toMatchObject({ date_start: "2026-12-09", date_end: "2026-12-19", sessions, continuous: false });
      expect(event.urls).toEqual(expect.arrayContaining(["https://oa.fr/s", "https://jds.fr/s"]));
      expect(event.sources).toEqual(expect.arrayContaining(["openagenda_metropole", "jds"]));
    });

    it("keep the id of the event with sessions when the card is kept for its text", () => {
      // The card has the longer description, so it is the kept entry.
      const card = rawEvent({ title: "Sorcellerie", source: "jds", location: "Rouen", date_start: "2026-12-12", description: "description JDS bien plus longue" });
      const alone = mergeEvents([withSessions], categorized([withSessions]))[0];
      const [merged] = mergeEvents([card, withSessions], categorized([card, withSessions]));
      expect(merged.description).toBe("description JDS bien plus longue");
      expect(merged.id).toBe(alone.id);
    });

    it("take the place and time of the event with sessions when the card is kept for its text", () => {
      const timed = { ...withSessions, time: "20:00" };
      const card = rawEvent({ title: "Sorcellerie", source: "jds", location: "Rouen", time: "", date_start: "2026-12-12", description: "description JDS bien plus longue" });
      const [merged] = mergeEvents([card, timed], categorized([card, timed]));
      expect(merged).toMatchObject({ description: "description JDS bien plus longue", location: "Théâtre des Arts", address: "7 rue du Docteur Rambert, 76000 Rouen", time: "20:00" });
    });

    it("merge several cards for different session days into one event", () => {
      // Both cards have longer descriptions, so they come before the entry with sessions.
      const first = rawEvent({ title: "Sorcellerie", source: "jds", url: "https://jds.fr/a", location: "Rouen", date_start: "2026-12-12", description: "description JDS longue A" });
      const second = rawEvent({ title: "Sorcellerie", source: "jds", url: "https://jds.fr/b", location: "Rouen", date_start: "2026-12-19", description: "description JDS longue B" });
      const all = [first, second, withSessions];
      const [event, ...rest] = mergeEvents(all, categorized(all));
      expect(rest).toHaveLength(0);
      expect(event.urls).toEqual(expect.arrayContaining(["https://jds.fr/a", "https://jds.fr/b", "https://oa.fr/s"]));
    });

    it("join one event with sessions only, even when the card matches two", () => {
      // Two productions on overlapping dates without a shared bound: the city-only card matches both.
      const at = (location: string, dates: string[]) =>
        rawEvent({ title: "Casse-Noisette", source: "openagenda_metropole", location, address: "76000 Rouen", date_start: dates[0], date_end: dates.at(-1)!, sessions: dates.map((date) => ({ date, start: "20:00", end: "22:00" })), continuous: false });
      const theatre = at("Théâtre des Arts", ["2026-12-12", "2026-12-13"]);
      const zenith = at("Zénith", ["2026-12-11", "2026-12-12", "2026-12-20"]);
      const card = rawEvent({ title: "Casse-Noisette", source: "jds", location: "Rouen", date_start: "2026-12-12", description: "description JDS la plus longue" });
      const all = [card, theatre, zenith];
      expect(mergeEvents(all, categorized(all))).toHaveLength(2);
    });

    it("join a group only by matching its event with sessions directly", () => {
      // The city-only middle entry matches both ends, which do not match each other.
      const at = (location: string, dates: string[]) =>
        rawEvent({ title: "Casse-Noisette", source: "openagenda_metropole", location, address: "76000 Rouen", date_start: dates[0], date_end: dates.at(-1)!, sessions: dates.map((date) => ({ date, start: "20:00", end: "22:00" })), continuous: false });
      const theatre = at("Théâtre des Arts", ["2026-12-12", "2026-12-13"]);
      const city = { ...at("", ["2026-12-12", "2026-12-20"]), location: "Rouen", address: "" };
      const zenith = at("Zénith", ["2026-12-15", "2026-12-20"]);
      const all = [theatre, city, zenith];
      expect(mergeEvents(all, categorized(all))).toHaveLength(2);
    });

    it("leave the id of a range merge as it was, when the range entry is kept", () => {
      const range = rawEvent({ title: "Sorcellerie", source: "jds", location: "Rouen", date_start: "2026-12-01", date_end: "2026-12-19", description: "description JDS bien plus longue" });
      const rangeAlone = mergeEvents([range], categorized([range]))[0];
      const [merged, ...rest] = mergeEvents([range, withSessions], categorized([range, withSessions]));
      expect(rest).toHaveLength(0);
      expect(merged.id).toBe(rangeAlone.id);
    });

    it("stay apart when the card's day is not a session day", () => {
      const card = rawEvent({ title: "Sorcellerie", source: "jds", location: "Rouen", date_start: "2026-12-15" });
      expect(mergeEvents([card, withSessions], categorized([card, withSessions]))).toHaveLength(2);
    });

    it("stay apart when the event with sessions is continuous", () => {
      // Continuous events (exhibitions with opening hours) are out of the spec's matching rule.
      const exhibition = { ...withSessions, continuous: true };
      const card = rawEvent({ title: "Sorcellerie", source: "jds", location: "Rouen", date_start: "2026-12-12" });
      expect(mergeEvents([card, exhibition], categorized([card, exhibition]))).toHaveLength(2);
    });

    it("stay apart when the locations are incompatible", () => {
      const card = rawEvent({ title: "Sorcellerie", source: "jds", location: "Elbeuf-sur-Seine", date_start: "2026-12-12" });
      expect(mergeEvents([card, withSessions], categorized([card, withSessions]))).toHaveLength(2);
    });
  });

  describe("a series (one announcement per date)", () => {
    // From the data of December 7, 2026: OpenAgenda gives each date its own event with a single timing.
    const echecs = (date: string, start: string, end: string, url: string) =>
      rawEvent({ title: "Initiation aux échecs", source: "openagenda_bibliotheques", url, description: "Viens t'initier et jouer aux échecs à la bibliothèque, avec un animateur du club de Rouen.", location: "Bibliothèque Simone de Beauvoir", address: "Place Alfred de Musset, 76000 Rouen", date_start: date, date_end: date, time: start, sessions: [{ date, start, end }], sessions_until: "2027-01-05" });

    it("is free when its dates say so and none is priced", () => {
      const first = { ...echecs("2026-12-19", "10:30", "12:00", "https://oa.fr/echecs-19"), free: true };
      const second = echecs("2026-12-23", "14:30", "16:00", "https://oa.fr/echecs-23");
      const priced = { ...echecs("2026-12-26", "14:30", "16:00", "https://oa.fr/echecs-26"), free: false };
      expect(mergeEvents([first, second], categorized([first, second]))[0].free).toBe(true);
      expect(mergeEvents([first, second, priced], categorized([first, second, priced]))[0]).not.toHaveProperty("free");
    });

    it("becomes one event with sessions", () => {
      const first = echecs("2026-12-19", "10:30", "12:00", "https://oa.fr/echecs-19");
      const second = echecs("2026-12-23", "14:30", "16:00", "https://oa.fr/echecs-23");
      const [event, ...rest] = mergeEvents([second, first], categorized([second, first]));
      expect(rest).toHaveLength(0);
      expect(event).toMatchObject({
        date_start: "2026-12-19",
        date_end: "2026-12-23",
        location: "Bibliothèque Simone de Beauvoir",
        continuous: false,
        sessions: [
          { date: "2026-12-19", start: "10:30", end: "12:00" },
          { date: "2026-12-23", start: "14:30", end: "16:00" },
        ],
      });
      expect(event.urls).toEqual(["https://oa.fr/echecs-19"]);
    });

    it("from JDS gives each date a session without time, comparing only the start of truncated descriptions", () => {
      const coudre = (date: string, description: string, image_url = "") =>
        rawEvent({ title: "Atelier machine à coudre", source: "jds", url: `https://jds.fr/coudre-${date}`, location: "Salle Delaporte - Vascoeuil", date_start: date, description, image_url });
      const short = coudre("2026-12-09", "Dans le cadre des activités de l'association HAUGR, à Vascoeuil, un atelier [...]");
      const long = coudre("2026-12-16", "Dans le cadre des activités de l'association HAUGR, à Vascoeuil, venez apprendre à utiliser une machine [...]", "https://jds.fr/coudre.webp");
      const [event, ...rest] = mergeEvents([short, long], categorized([short, long]));
      expect(rest).toHaveLength(0);
      expect(event).toMatchObject({
        date_start: "2026-12-09",
        date_end: "2026-12-16",
        description: long.description,
        image_url: "https://jds.fr/coudre.webp",
        urls: ["https://jds.fr/coudre-2026-12-09"],
        continuous: false,
        sessions: [
          { date: "2026-12-09", start: "", end: "" },
          { date: "2026-12-16", start: "", end: "" },
        ],
      });
    });

    it("keeps a day's time when another announcement gives that day without time", () => {
      const at = (dates: [string, string][]) =>
        rawEvent({ title: "Atelier vélo", description: "Réparez votre vélo avec les bénévoles de l'atelier, outils fournis.", location: "Maison des associations", date_start: dates[0][0], date_end: dates.at(-1)![0], sessions: dates.map(([date, start]) => ({ date, start, end: "" })), continuous: false });
      const timed = at([["2026-12-09", "14:00"], ["2026-12-12", "14:00"]]);
      const untimed = at([["2026-12-05", ""], ["2026-12-09", ""], ["2026-12-20", ""]]);
      const [event, ...rest] = mergeEvents([timed, untimed], categorized([timed, untimed]));
      expect(rest).toHaveLength(0);
      expect(event.sessions?.map((s) => [s.date, s.start])).toEqual([
        ["2026-12-05", ""],
        ["2026-12-09", "14:00"],
        ["2026-12-12", "14:00"],
        ["2026-12-20", ""],
      ]);
    });

    it("counts once a date published by JDS and OpenAgenda", () => {
      const card = rawEvent({ title: "Initiation aux échecs", source: "jds", location: "Rouen", date_start: "2026-12-19", description: "Viens t'initier [...]" });
      const all = [card, echecs("2026-12-19", "10:30", "12:00", "https://oa.fr/echecs-19"), echecs("2026-12-23", "14:30", "16:00", "https://oa.fr/echecs-23")];
      const [event, ...rest] = mergeEvents(all, categorized(all));
      expect(rest).toHaveLength(0);
      expect(event.sessions?.map((s) => s.date)).toEqual(["2026-12-19", "2026-12-23"]);
      expect(event.sources).toEqual(expect.arrayContaining(["jds", "openagenda_bibliotheques"]));
    });

    it("keeps its id when its first date leaves the window", () => {
      const dates = [["2026-12-19", "10:30"], ["2026-12-23", "14:30"], ["2026-12-30", "14:30"]].map(([date, start]) => echecs(date, start, "16:00", `https://oa.fr/${date}`));
      const before = mergeEvents(dates, categorized(dates));
      const after = mergeEvents(dates.slice(1), categorized(dates.slice(1)));
      expect(before).toHaveLength(1);
      expect(after[0].id).toBe(before[0].id);
    });

    it("gives a lone event its usual id (title, end day, place), whatever its description", () => {
      const lone = echecs("2026-12-19", "10:30", "12:00", "https://oa.fr/a");
      const plain = { ...lone, sessions: undefined, sessions_until: undefined };
      const withOtherText = { ...plain, description: "Un autre texte, plus riche, publié par une autre source." };
      const [a] = mergeEvents([plain], categorized([plain]));
      const [b] = mergeEvents([withOtherText], categorized([withOtherText]));
      expect(a.id).toBe(b.id);
      const range = { ...plain, date_start: "2026-12-01" };
      expect(a.id).toBe(mergeEvents([range], categorized([range]))[0].id);
    });

    it("leaves the id of an event with sessions as it is when its sessions drop to a single day", () => {
      const twoDays = rawEvent({ title: "Atelier vélo", source: "openagenda_metropole", description: "Réparez votre vélo avec les bénévoles de l'atelier, outils fournis.", location: "Maison des associations", date_start: "2026-12-09", date_end: "2026-12-12", sessions: [{ date: "2026-12-09", start: "14:00", end: "17:00" }, { date: "2026-12-12", start: "14:00", end: "17:00" }], continuous: false });
      const lastDay = { ...twoDays, date_start: "2026-12-12", sessions: twoDays.sessions!.slice(1) };
      expect(mergeEvents([lastDay], categorized([lastDay]))[0].id).toBe(mergeEvents([twoDays], categorized([twoDays]))[0].id);
    });

    it("keeps the id of its event with sessions over several days, whether another date joins or leaves", () => {
      const twoDays = rawEvent({ title: "Atelier vélo", source: "openagenda_metropole", description: "Réparez votre vélo avec les bénévoles de l'atelier, outils fournis.", location: "Maison des associations", date_start: "2026-12-09", date_end: "2026-12-12", sessions: [{ date: "2026-12-09", start: "14:00", end: "17:00" }, { date: "2026-12-12", start: "14:00", end: "17:00" }], continuous: false });
      const card = rawEvent({ title: "Atelier vélo", source: "jds", description: "Réparez votre vélo avec les bénévoles de l'atelier, outils [...]", location: "Maison des associations", date_start: "2026-12-16" });
      const [series, ...rest] = mergeEvents([twoDays, card], categorized([twoDays, card]));
      expect(rest).toHaveLength(0);
      expect(series.id).toBe(mergeEvents([twoDays], categorized([twoDays]))[0].id);
    });

    it("stays apart from a same-titled event with another description", () => {
      // Two guided tours in two museums, on two themes.
      const visit = (date: string, description: string, location: string) =>
        rawEvent({ title: "Visite commentée", source: "openagenda_metropole", date_start: date, time: "15:00", description, location });
      const tournelles = visit("2026-12-12", "Les incontournables du musée, en une heure de visite avec un médiateur.", "Musée Le Secq des Tournelles");
      const flaubert = visit("2026-12-19", "La jeunesse de Gustave Flaubert, racontée dans la maison de son enfance.", "Musée Le Secq des Tournelles");
      expect(mergeEvents([tournelles, flaubert], categorized([tournelles, flaubert]))).toHaveLength(2);
    });

    it("gets an id of its own next to a same-titled series with another description", () => {
      // Two themed tours, each repeated.
      const visit = (date: string, description: string) =>
        rawEvent({ title: "Visite commentée", source: "openagenda_metropole", date_start: date, time: "15:00", description, location: "Musée des Beaux-Arts" });
      const all = [
        visit("2026-12-12", "Les incontournables du musée, en une heure de visite avec un médiateur."),
        visit("2026-12-19", "Les incontournables du musée, en une heure de visite avec un médiateur."),
        visit("2026-12-13", "Les impressionnistes de la collection Depeaux, commentés par une conférencière."),
        visit("2026-12-20", "Les impressionnistes de la collection Depeaux, commentés par une conférencière."),
      ];
      const events = mergeEvents(all, categorized(all));
      expect(events).toHaveLength(2);
      expect(new Set(events.map((e) => e.id)).size).toBe(2);
    });

    describe("over several places", () => {
      // From the data of December 7, 2026: "Déclics" in several libraries, one OpenAgenda event per date.
      const declics = (date: string, start: string, location: string, address: string) =>
        rawEvent({ title: "Déclics : rendez-vous numériques individuels novembre-décembre", source: "openagenda_bibliotheques", url: `https://oa.fr/declics-${date}`, description: "Venez à nos rendez-vous individuels gratuits pour résoudre vos soucis numériques.", location, address, date_start: date, date_end: date, time: start, sessions: [{ date, start, end: "14:45" }], sessions_until: "2027-01-06" });
      const parment = declics("2026-12-08", "14:00", "Bibliothèque Parment", "8 All. Eugène Delacroix, 76000 Rouen");
      const aretha = declics("2026-12-10", "14:00", "Bibliothèque Aretha-Franklin", "65 Avenue de Bretagne, 76100 Rouen");
      const parmentAgain = declics("2026-12-22", "14:00", "Bibliothèque Parment", "8 All. Eugène Delacroix, 76000 Rouen");

      it("becomes one event with sessions, each session giving its place when it is not the event's", () => {
        const all = [aretha, parmentAgain, parment];
        const [event, ...rest] = mergeEvents(all, categorized(all));
        expect(rest).toHaveLength(0);
        expect(event).toMatchObject({ location: "Bibliothèque Parment", address: "8 All. Eugène Delacroix, 76000 Rouen", continuous: false });
        expect(event.sessions).toEqual([
          { date: "2026-12-08", start: "14:00", end: "14:45" },
          { date: "2026-12-10", start: "14:00", end: "14:45", location: "Bibliothèque Aretha-Franklin", address: "65 Avenue de Bretagne, 76100 Rouen" },
          { date: "2026-12-22", start: "14:00", end: "14:45" },
        ]);
      });

      it("gives a session held elsewhere its place's position and sector, and the event those of its own place", () => {
        const located = [
          { ...aretha, lat: 49.43142, lng: 1.08127, sector: "rive-gauche" as const },
          { ...parment, lat: 49.44296, lng: 1.09311, sector: "rive-droite" as const },
          { ...parmentAgain, lat: 49.44296, lng: 1.09311, sector: "rive-droite" as const },
        ];
        const [event] = mergeEvents(located, categorized(located));
        expect(event).toMatchObject({ lat: 49.44296, lng: 1.09311, sector: "rive-droite" });
        expect(event.sessions).toEqual([
          { date: "2026-12-08", start: "14:00", end: "14:45" },
          { date: "2026-12-10", start: "14:00", end: "14:45", location: "Bibliothèque Aretha-Franklin", address: "65 Avenue de Bretagne, 76100 Rouen", lat: 49.43142, lng: 1.08127, sector: "rive-gauche" },
          { date: "2026-12-22", start: "14:00", end: "14:45" },
        ]);
      });

      it("takes its position and sector from a member at its place when its first date is a JDS card", () => {
        const card = rawEvent({ ...parment, source: "jds", url: "https://jds.fr/declics", sessions: undefined, sessions_until: undefined });
        const located = [
          card,
          { ...aretha, lat: 49.43142, lng: 1.08127, sector: "rive-gauche" as const },
          { ...parmentAgain, lat: 49.44296, lng: 1.09311, sector: "rive-droite" as const },
        ];
        const [event, ...rest] = mergeEvents(located, categorized(located));
        expect(rest).toHaveLength(0);
        expect(event).toMatchObject({ location: "Bibliothèque Parment", lat: 49.44296, lng: 1.09311, sector: "rive-droite" });
      });

      it("keeps its id while the window moves, whichever place's event with sessions comes first", () => {
        const conversation = (location: string, dates: string[]) =>
          rawEvent({ title: "Ateliers de conversation en français", source: "openagenda_bibliotheques", description: "Vous apprenez le français ? Ce rendez-vous est pour vous.", location, date_start: dates[0], date_end: dates.at(-1)!, sessions: dates.map((date) => ({ date, start: "14:00", end: "16:00" })), continuous: false });
        const madeleine = conversation("Bibliothèque Madeleine-Riffaud", ["2026-12-08", "2026-12-15", "2026-12-22"]);
        const chatelet = conversation("Bibliothèque Émilie-du-Châtelet", ["2026-12-10", "2026-12-17"]);
        const madeleineLater = { ...madeleine, date_start: "2026-12-15", sessions: madeleine.sessions!.slice(1) };
        const before = mergeEvents([madeleine, chatelet], categorized([madeleine, chatelet]));
        const after = mergeEvents([madeleineLater, chatelet], categorized([madeleineLater, chatelet]));
        expect(before).toHaveLength(1);
        expect(after).toHaveLength(1);
        expect(after[0].id).toBe(before[0].id);
      });

      it("counts once a session that two agendas give at the same place, one without its address", () => {
        const withSessions = (address: string, dates: string[]) =>
          rawEvent({ ...parment, address, date_start: dates[0], date_end: dates.at(-1)!, sessions: dates.map((date) => ({ date, start: "14:00", end: "14:45" })), continuous: false });
        const all = [withSessions("8 All. Eugène Delacroix, 76000 Rouen", ["2026-12-08", "2026-12-15"]), withSessions("", ["2026-12-15", "2026-12-22"]), aretha];
        const [event, ...rest] = mergeEvents(all, categorized(all));
        expect(rest).toHaveLength(0);
        expect(event.sessions?.map((s) => [s.date, s.location ?? event.location])).toEqual([
          ["2026-12-08", "Bibliothèque Parment"],
          ["2026-12-10", "Bibliothèque Aretha-Franklin"],
          ["2026-12-15", "Bibliothèque Parment"],
          ["2026-12-22", "Bibliothèque Parment"],
        ]);
      });

      it("keeps two libraries on the same day as two sessions", () => {
        const arethaSameDay = declics("2026-12-08", "15:45", "Bibliothèque Aretha-Franklin", "65 Avenue de Bretagne, 76100 Rouen");
        const all = [parment, arethaSameDay, parmentAgain];
        const [event, ...rest] = mergeEvents(all, categorized(all));
        expect(rest).toHaveLength(0);
        expect(event.sessions?.filter((s) => s.date === "2026-12-08").map((s) => s.location ?? event.location)).toEqual(["Bibliothèque Parment", "Bibliothèque Aretha-Franklin"]);
      });

      describe("with a JDS card giving only the city", () => {
        const card = (date: string, time: string) =>
          rawEvent({ title: parment.title, source: "jds", url: `https://jds.fr/declics-${date}`, description: "Venez à nos rendez-vous individuels gratuits pour résoudre vos [...]", location: "Rouen", date_start: date, time });

        it("takes its place and links from the first date with an address, not from the card", () => {
          const all = [card("2026-12-07", ""), parment, aretha];
          const [event, ...rest] = mergeEvents(all, categorized(all));
          expect(rest).toHaveLength(0);
          expect(event).toMatchObject({ location: "Bibliothèque Parment", date_start: "2026-12-07", urls: ["https://oa.fr/declics-2026-12-08"] });
          expect(event.sessions?.[0]).toEqual({ date: "2026-12-07", start: "", end: "", location: "Rouen", address: "" });
        });

        it("adds no session on a day and time a place with an address already has", () => {
          // An address without the city: the card's "Rouen" does not match it, so the card stays out of the dedup.
          const chatelet = declics("2026-12-15", "14:00", "Bibliothèque Émilie-du-Châtelet", "Place de Châtelet");
          const all = [parment, chatelet, card("2026-12-15", "14:00")];
          const [event, ...rest] = mergeEvents(all, categorized(all));
          expect(rest).toHaveLength(0);
          expect(event.sessions?.filter((s) => s.date === "2026-12-15")).toEqual([
            { date: "2026-12-15", start: "14:00", end: "14:45", location: "Bibliothèque Émilie-du-Châtelet", address: "Place de Châtelet" },
          ]);
        });
      });

      it("keeps both sessions of a day at the same time in two places", () => {
        // "Ateliers de conversation en français": one event with sessions per library.
        const conversation = (location: string, dates: string[]) =>
          rawEvent({ title: "Ateliers de conversation en français", source: "openagenda_bibliotheques", description: "Vous apprenez le français ? Ce rendez-vous est pour vous.", location, date_start: dates[0], date_end: dates.at(-1)!, sessions: dates.map((date) => ({ date, start: "14:00", end: "16:00" })), continuous: false });
        const all = [conversation("Bibliothèque Madeleine-Riffaud", ["2026-12-08", "2026-12-15"]), conversation("Bibliothèque Émilie-du-Châtelet", ["2026-12-15", "2026-12-29"])];
        const [event, ...rest] = mergeEvents(all, categorized(all));
        expect(rest).toHaveLength(0);
        expect(event.sessions?.filter((s) => s.date === "2026-12-15").map((s) => s.location ?? event.location)).toEqual(["Bibliothèque Madeleine-Riffaud", "Bibliothèque Émilie-du-Châtelet"]);
      });

      it("keeps its id when its first date, at another place, leaves the window", () => {
        const before = mergeEvents([parment, aretha, parmentAgain], categorized([parment, aretha, parmentAgain]));
        const after = mergeEvents([aretha, parmentAgain], categorized([aretha, parmentAgain]));
        expect(before).toHaveLength(1);
        expect(after).toHaveLength(1);
        expect(after[0].location).toBe("Bibliothèque Aretha-Franklin");
        expect(after[0].id).toBe(before[0].id);
      });
    });

    it("never forms without description", () => {
      // JDS often gives only the city: two "Concert" cards in "Rouen" are not one series.
      const concerts = [rawEvent({ title: "Concert", date_start: "2026-12-12", location: "Rouen" }), rawEvent({ title: "Concert", date_start: "2026-12-19", location: "Rouen" })];
      expect(mergeEvents(concerts, categorized(concerts))).toHaveLength(2);
    });

    it("leaves out a date range whose session list is empty", () => {
      const single = rawEvent({ title: "Expo photo", description: "Les photographes du collectif exposent leurs tirages.", location: "Le Hangar 107", date_start: "2026-12-12" });
      const emptySessions = { ...single, date_start: "2026-12-14", date_end: "2026-12-31", sessions: [], continuous: false };
      expect(mergeEvents([single, emptySessions], categorized([single, emptySessions]))).toHaveLength(2);
    });

    it("leaves out continuous events and date ranges", () => {
      const single = rawEvent({ title: "Expo photo", location: "Le Hangar 107", date_start: "2026-12-12" });
      const range = rawEvent({ title: "Expo photo", location: "Le Hangar 107", date_start: "2026-12-14", date_end: "2026-12-31" });
      const continuous = rawEvent({ title: "Expo photo", location: "Le Hangar 107", date_start: "2026-12-14", date_end: "2026-12-14", sessions: [{ date: "2026-12-14", start: "10:00", end: "18:00" }], continuous: true });
      expect(mergeEvents([single, range], categorized([single, range]))).toHaveLength(2);
      expect(mergeEvents([single, continuous], categorized([single, continuous]))).toHaveLength(2);
    });
  });

  describe("position and sector", () => {
    it("keeps those of OpenAgenda when JDS gives the same event and is kept for its text", () => {
      const jds = rawEvent({ title: "Soirée jazz", source: "jds", location: "Le 106", description: "une description bien plus longue" });
      const oa = rawEvent({ title: "Soirée jazz", source: "openagenda_metropole", location: "Le 106", lat: 49.43338, lng: 1.07869, sector: "rive-gauche" });
      const [event] = mergeEvents([jds, oa], categorized([jds, oa]));
      expect(event).toMatchObject({ description: "une description bien plus longue", lat: 49.43338, lng: 1.07869, sector: "rive-gauche" });
    });

    it("takes position and sector each from the entry that knows it", () => {
      const sectorOnly = rawEvent({ title: "Soirée jazz", source: "openagenda_metropole", location: "Le 106", sector: "rive-gauche" });
      const positionOnly = rawEvent({ title: "Soirée jazz", source: "openagenda_metropole", location: "Le 106", lat: 49.43338, lng: 1.07869 });
      const [event] = mergeEvents([sectorOnly, positionOnly], categorized([sectorOnly, positionOnly]));
      expect(event).toMatchObject({ lat: 49.43338, lng: 1.07869, sector: "rive-gauche" });
    });

    it("takes the place, with its address and position, from OpenAgenda when the kept JDS card gives only the city", () => {
      const card = rawEvent({ title: "Soirée jazz", source: "jds", location: "Rouen", description: "une description bien plus longue" });
      const oa = rawEvent({ title: "Soirée jazz", source: "openagenda_metropole", location: "Le 106", address: "Quai Jean de Béthencourt, 76100 Rouen", lat: 49.43338, lng: 1.07869, sector: "rive-gauche" });
      const [event] = mergeEvents([card, oa], categorized([card, oa]));
      expect(event).toMatchObject({ location: "Le 106", address: "Quai Jean de Béthencourt, 76100 Rouen", lat: 49.43338, lng: 1.07869, sector: "rive-gauche" });
    });

    it("also takes it from OpenAgenda when the kept JDS card's address is only a postal code and city", () => {
      const card = rawEvent({ title: "Dire Straits Experience", source: "jds", location: "Zénith de Rouen", address: "76120 Le Grand-Quevilly", description: "une description bien plus longue" });
      const oa = rawEvent({ title: "Dire Straits Experience", source: "openagenda_metropole", location: "Zénith", address: "44 Avenue des Canadiens, 76120 Le Grand-Quevilly", lat: 49.40542, lng: 1.05412, sector: "metropole" });
      const [event] = mergeEvents([card, oa], categorized([card, oa]));
      expect(event).toMatchObject({ location: "Zénith", address: "44 Avenue des Canadiens, 76120 Le Grand-Quevilly", sector: "metropole" });
    });

    it("takes no position from an entry at another place than the kept one's", () => {
      const jds = rawEvent({ title: "Marché de Noël", source: "jds", date_start: "2026-12-05", date_end: "2026-12-24", location: "Centre Marc Sangnier", address: "Rue Jean Mermoz, Mont-Saint-Aignan", description: "une description bien plus longue" });
      const oa = rawEvent({ title: "Marché de Noël", source: "openagenda_metropole", date_start: "2026-12-05", date_end: "2026-12-20", location: "Place Marc Sangnier", address: "Place Marc Sangnier, 76130 Mont-Saint-Aignan", lat: 49.46, lng: 1.08, sector: "metropole" });
      const [event, ...rest] = mergeEvents([jds, oa], categorized([jds, oa]));
      expect(rest).toHaveLength(0);
      expect(event.location).toBe("Centre Marc Sangnier");
      for (const field of ["lat", "lng", "sector"]) expect(event).not.toHaveProperty(field);
    });

    it("adds no field when no entry knows them", () => {
      const [event] = mergeEvents([rawEvent()], categorized([rawEvent()]));
      for (const field of ["lat", "lng", "sector"]) expect(event).not.toHaveProperty(field);
    });

    it("do not change the id", () => {
      const plain = rawEvent({ title: "Soirée jazz", location: "Le 106" });
      const located = { ...plain, lat: 49.43338, lng: 1.07869, sector: "rive-gauche" as const };
      expect(mergeEvents([located], categorized([located]))[0].id).toBe(mergeEvents([plain], categorized([plain]))[0].id);
    });
  });

  it("takes the latest end date across merged entries", () => {
    // The JDS card is kept for its text but only covers December 9-12; OpenAgenda runs to December 19.
    const jds = rawEvent({ title: "Les Nuits Polaires", source: "jds", date_start: "2026-12-09", date_end: "2026-12-12", description: "description JDS bien plus longue" });
    const oa = rawEvent({ title: "Les Nuits Polaires", source: "openagenda_metropole", date_start: "2026-12-09", date_end: "2026-12-19" });
    const [event] = mergeEvents([jds, oa], categorized([jds, oa]));
    expect(event).toMatchObject({ description: "description JDS bien plus longue", date_start: "2026-12-09", date_end: "2026-12-19" });
  });

  it("drops events categorized as null", () => {
    const a = rawEvent();
    expect(mergeEvents([a], categorized([a], null))).toEqual([]);
  });

  it("keeps a group when only some of its entries have a dropped category", () => {
    const dropped = rawEvent({ title: "Marché de Noël", source: "jds", description: "description bien plus longue" });
    const kept = rawEvent({ title: "Marché de Noël", source: "openagenda_metropole", description: "court" });
    const categories = new Map<RawEvent, Category | null>([[dropped, null], [kept, "festival"]]);
    const [event, ...rest] = mergeEvents([dropped, kept], categories);
    expect(rest).toHaveLength(0);
    expect(event).toMatchObject({ category: "festival", description: "court" });
    expect(event.sources).toEqual(["openagenda_metropole", "jds"]);
  });

  it("gives a JDS event the same id on its last day as before", () => {
    const before = rawEvent({ date_start: "2026-12-20", date_end: "2026-12-27" });
    const lastDay = rawEvent({ date_start: "2026-12-27", date_end: "2026-12-27" });
    expect(mergeEvents([before], categorized([before]))[0].id).toBe(mergeEvents([lastDay], categorized([lastDay]))[0].id);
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

  it("merges a JDS exhibition at its real start with the same exhibition on OpenAgenda", () => {
    const jds = rawEvent({
      title: "Art nouveau, art déco en Seine-Maritime",
      source: "jds",
      date_start: "2026-10-13",
      date_end: "2027-01-17",
      location: "Tour des Archives de Rouen",
      address: "42 Rue Henri II Plantagenêt, 76100 Rouen",
      id_basis: { location: "Rouen", end: "2027-01-17" },
    });
    const oa = rawEvent({
      title: "Art nouveau, Art déco en Seine-Maritime",
      source: "openagenda_metropole",
      date_start: "2026-10-13",
      date_end: "2027-01-16",
      location: "Archives départementales de la Seine-Maritime",
      address: "42 rue Henri-II-Plantagenêt, 76100, Rouen",
    });
    const [event, ...rest] = mergeEvents([jds, oa], categorized([jds, oa]));
    expect(rest).toHaveLength(0);
    expect(event.sources).toEqual(expect.arrayContaining(["jds", "openagenda_metropole"]));
  });

  describe("an OpenAgenda entry whose long description replaces its summary", () => {
    const show = (date: string) => ({ title: "Sorcellerie", date_start: date, time: "14:00" });
    const longText = "Sorcellerie est une quadrilogie de livres dont vous êtes le héros, adaptée en spectacles interactifs.";

    it("gives the text of a JDS event without changing its id, place or time", () => {
      const jds = rawEvent({ ...show("2026-12-12"), source: "jds", location: "Rouen", description: "Un spectacle interactif au Refuge givré." });
      const oa = (description: string, summary?: string) =>
        rawEvent({ ...show("2026-12-12"), source: "openagenda_metropole", location: "Place Saint-Sever", address: "Place Saint-Sever, 76100 Rouen", time: "", description, summary });
      const [before] = mergeEvents([jds, oa("Rouen Givrée")], categorized([jds, oa("Rouen Givrée")]));
      const withText = oa(longText, "Rouen Givrée");
      const [after, ...rest] = mergeEvents([jds, withText], categorized([jds, withText]));
      expect(rest).toHaveLength(0);
      expect(after).toEqual({ ...before, description: longText, summary: "Rouen Givrée" });
    });

    it("keeps the summary for search only when its description does not contain it", () => {
      const oa = (description: string) =>
        rawEvent({ ...show("2026-12-12"), source: "openagenda_metropole", location: "Place Saint-Sever", description, summary: "Rouen Givrée" });
      const replaced = oa(longText);
      const containing = oa(`${longText} Un rendez-vous de Rouen givrée.`);
      expect(mergeEvents([replaced], categorized([replaced]))[0].summary).toBe("Rouen Givrée");
      expect(mergeEvents([containing], categorized([containing]))[0]).not.toHaveProperty("summary");
    });

    it("leaves a series as it was, members and id, the key reading the summary", () => {
      const date = (day: string, description = "Rouen Givrée", summary?: string) =>
        rawEvent({ ...show(day), source: "openagenda_metropole", location: "Place Saint-Sever", description, summary });
      const summaries = [date("2026-12-12"), date("2026-12-19")];
      const before = mergeEvents(summaries, categorized(summaries));
      expect(before).toHaveLength(1);
      const sameText = [date("2026-12-12", longText, "Rouen Givrée"), date("2026-12-19", longText, "Rouen Givrée")];
      const otherTexts = [date("2026-12-12", longText, "Rouen Givrée"), date("2026-12-19", "Un autre texte, sur une autre date.", "Rouen Givrée")];
      for (const dates of [sameText, otherTexts]) {
        expect(mergeEvents(dates, categorized(dates)).map((e) => [e.id, e.description])).toEqual([[before[0].id, longText]]);
      }
    });

    it("joins no series when its summary is empty, as before", () => {
      const date = (day: string, description = "", summary?: string) =>
        rawEvent({ ...show(day), source: "openagenda_metropole", location: "Place Saint-Sever", description, summary });
      const summaries = [date("2026-12-12"), date("2026-12-19")];
      const withText = [date("2026-12-12", longText, ""), date("2026-12-19", longText, "")];
      const ids = (dates: RawEvent[]) => mergeEvents(dates, categorized(dates)).map((e) => e.id);
      expect(ids(withText)).toEqual(ids(summaries));
      expect(ids(withText)).toHaveLength(2);
    });

    it("leaves the title (page path), category and image of a series as they were when a later date gains it", () => {
      const date = (day: string, title: string, description = "Rouen Givrée", summary?: string) =>
        rawEvent({ ...show(day), title, source: "openagenda_metropole", location: "Place Saint-Sever", image_url: `https://img/${day}.jpg`, description, summary });
      const first = date("2026-12-12", "Sorcellerie 2026");
      const later = date("2026-12-19", "Sorcellerie");
      const laterWithText = date("2026-12-19", "Sorcellerie", longText, "Rouen Givrée");
      const categories = new Map<RawEvent, Category | null>([[first, "spectacles"], [later, "festival"], [laterWithText, "festival"]]);
      const [before] = mergeEvents([first, later], categories);
      const [after, ...rest] = mergeEvents([first, laterWithText], categories);
      expect(rest).toHaveLength(0);
      expect(after).toEqual({ ...before, description: longText, summary: "Rouen Givrée" });
    });
  });

  describe("a title and the same title with a subtitle, on the same day", () => {
    const library = { location: "Bibliothèque Aretha-Franklin", address: "Rue Jean-Baptiste Lully, 76800 Saint-Étienne-du-Rouvray", time: "10:30" };
    const short = rawEvent({ ...library, title: "Comptines signées", source: "openagenda_metropole", url: "https://oa.fr/short", description: "Des comptines en langue des signes." });
    const long = rawEvent({ ...library, title: "Comptines signées : comptines en langue des signes française", source: "openagenda_metropole", url: "https://oa.fr/long" });
    const merge = (events: RawEvent[]) => mergeEvents(events, categorized(events));
    const withUrl = (events: ReturnType<typeof merge>, url: string) => events.find((e) => e.urls.includes(url));

    it("never use a city-only card as a bridge between two venues", () => {
      const parment = { location: "Bibliothèque Parment", address: "Rue Parment, 76000 Rouen" };
      const sP = { ...short, ...parment, url: "https://oa.fr/sp" };
      const card = { ...short, source: "jds", url: "https://jds.fr/card", location: "Rouen", address: "", description: "" };
      const lP = { ...long, ...parment, title: "Comptines signées : LSF", url: "https://oa.fr/lp" };
      const lQ = { ...lP, location: "Bibliothèque Simone de Beauvoir", address: "Rue Saint-Julien, 76100 Rouen", url: "https://oa.fr/lq" };
      const events = merge([sP, card, lP, lQ]);
      expect(withUrl(events, "https://oa.fr/sp")?.urls).toEqual(expect.arrayContaining(["https://oa.fr/lp"]));
      expect(withUrl(events, "https://oa.fr/lq")?.urls).toEqual(["https://oa.fr/lq"]);
    });

    it("stay apart when the short entry has no venue", () => {
      const card = { ...short, location: "", address: "" };
      expect(merge([card, long])).toHaveLength(2);
    });

    it("stay apart when two subtitles at two times extend an untimed title", () => {
      const generic = { ...short, title: "Atelier créatif", time: "" };
      const morning = { ...long, title: "Atelier créatif : Noël", time: "10:30" };
      const afternoon = { ...long, title: "Atelier créatif : Noël en famille", time: "15:00", url: "https://oa.fr/pm" };
      const events = merge([generic, morning, afternoon]);
      expect(events).toHaveLength(3);
    });

    it("keep the subtitled title when a short card on a session day is kept for its text", () => {
      const sessions = ["2026-12-12", "2026-12-19"].map((date) => ({ date, start: "10:30", end: "11:00" }));
      const subtitled = { ...long, date_end: "2026-12-19", sessions, continuous: false };
      const card = { ...short, source: "jds", description: "Une description JDS bien plus longue que les autres." };
      const [event, ...rest] = merge([card, subtitled]);
      expect(rest).toHaveLength(0);
      expect(event.title).toBe(long.title);
      expect(event.id).toBe(merge([subtitled])[0].id);
    });

    it("pick the same id whichever subtitled entry is kept for its text", () => {
      const jds = { ...long, source: "jds", location: "Bibliothèque Aretha-Franklin Saint-Étienne-du-Rouvray", url: "https://jds.fr/long" };
      const rich = (e: RawEvent) => ({ ...e, description: "Une description bien plus longue que toutes les autres." });
      const ids = [merge([short, rich(long), jds]), merge([short, long, rich(jds)])].map((events) => {
        expect(events).toHaveLength(1);
        return events[0].id;
      });
      expect(ids[0]).toBe(ids[1]);
    });

    it("merge at the same place, keeping the longer title", () => {
      const [event, ...rest] = merge([short, long]);
      expect(rest).toHaveLength(0);
      expect(event.title).toBe(long.title);
      expect(event.description).toBe(short.description);
      expect(event.urls).toEqual(["https://oa.fr/short", "https://oa.fr/long"]);
    });

    it("keep the id of the subtitled entry, whichever entry is kept for its text", () => {
      const alone = merge([long])[0].id;
      expect(merge([short, long])[0].id).toBe(alone);
      const richLong = { ...long, description: "Une description bien plus longue que celle de l'autre annonce." };
      expect(merge([short, richLong])[0].id).toBe(alone);
    });

    it("merge across sources with a dash separator and a venue given with its city", () => {
      const oa = rawEvent({ title: "The Dire Straits Experience", source: "openagenda_metropole", location: "Zénith", address: "44 Avenue des Canadiens, 76120 Le Grand-Quevilly", time: "20:00" });
      const jds = rawEvent({ title: "The Dire Straits Experience - The Long Highway Tour 2026", source: "jds", location: "Zénith de Rouen", time: "20:00" });
      const [event, ...rest] = merge([oa, jds]);
      expect(rest).toHaveLength(0);
      expect(event.title).toBe(jds.title);
      expect(event.sources).toEqual(expect.arrayContaining(["jds", "openagenda_metropole"]));
    });

    it("stay apart when the shorter title is a single word", () => {
      const concert = rawEvent({ ...library, title: "Concert" });
      const named = rawEvent({ ...library, title: "Concert : Trio Esquisse" });
      expect(merge([concert, named])).toHaveLength(2);
    });

    it("stay apart when the longer title goes on without a separator", () => {
      const magic = rawEvent({ ...library, title: "La magie de Noël" });
      const village = rawEvent({ ...library, title: "La Magie de Noël à Sainte-Marguerite-sur-Duclair" });
      expect(merge([magic, village])).toHaveLength(2);
    });

    it("stay apart in two libraries", () => {
      const other = { ...long, location: "Bibliothèque Émilie-du-Châtelet", address: "Place Émilie-du-Châtelet, 76000 Rouen" };
      expect(merge([short, other])).toHaveLength(2);
    });

    it("stay apart at two different times", () => {
      expect(merge([short, { ...long, time: "15:00" }])).toHaveLength(2);
    });

    it("stay apart on two days", () => {
      expect(merge([short, { ...long, date_start: "2026-12-13" }])).toHaveLength(2);
    });

    it("leave a card on a session day with its same-titled event with sessions", () => {
      const sessions = ["2026-12-09", "2026-12-12"].map((date) => ({ date, start: "10:30", end: "11:00" }));
      const withSessions = { ...short, url: "https://oa.fr/s", date_start: "2026-12-09", date_end: "2026-12-12", sessions, continuous: false };
      const card = { ...short, source: "jds", url: "https://jds.fr/card", date_start: "2026-12-12" };
      const subtitled = { ...long, date_start: "2026-12-12" };
      const alone = merge([withSessions])[0].id;
      const anchored = merge([withSessions, card, subtitled]).find((e) => e.urls.includes("https://oa.fr/s"));
      expect(anchored?.urls).toContain("https://jds.fr/card");
      expect(anchored?.id).toBe(alone);
    });

    it("keep the id of an event with a single session when the subtitled card is kept for its text", () => {
      const single = { ...short, description: "", sessions: [{ date: "2026-12-12", start: "10:30", end: "11:00" }], continuous: false };
      const card = { ...long, source: "jds", description: "Une description bien plus longue." };
      const [event, ...rest] = merge([single, card]);
      expect(rest).toHaveLength(0);
      expect(event.id).toBe(merge([single])[0].id);
    });

    it("leave a city-only card with its same-titled twin when only the card matches the subtitled entry", () => {
      const parment = { ...short, url: "https://oa.fr/parment", location: "Bibliothèque Parment", address: "Rue Parment, 76000 Rouen" };
      const card = { ...short, source: "jds", url: "https://jds.fr/card", location: "Rouen", address: "", description: "" };
      const other = { ...long, location: "Bibliothèque Simone de Beauvoir", address: "Rue Saint-Julien, 76100 Rouen" };
      const events = merge([parment, card, other]);
      expect(events).toHaveLength(2);
      expect(events.find((e) => e.urls.includes("https://oa.fr/parment"))?.urls).toContain("https://jds.fr/card");
    });

    it("move a title and all its same-titled twins to the subtitled entry", () => {
      const twin = { ...short, url: "https://oa.fr/twin" };
      expect(merge([short, twin, long])).toHaveLength(1);
    });

    it("stay apart when an en dash joins two words", () => {
      expect(merge([short, { ...long, title: "Comptines signées–Rouen" }])).toHaveLength(2);
    });

    it("stay apart when two different subtitles extend the title", () => {
      const songs = { ...long, title: "Comptines signées : chansons de Noël" };
      expect(merge([short, long, songs])).toHaveLength(3);
    });
  });
});

describe("mergeEvents image credit", () => {
  const merge = (events: RawEvent[]) => mergeEvents(events, categorized(events));
  const jds = rawEvent({ title: "Ça pirouette", source: "jds", description: "Un concert pour les petits, avec des chansons." });
  const oa = rawEvent({ title: "Ça pirouette !", source: "openagenda_metropole", description: "Concert" });

  it("comes with the image from the entry that gives it", () => {
    const [event] = merge([jds, { ...oa, image_url: "https://img/oa.jpg", image_credit: "Gilles Brunet" }]);
    expect(event).toMatchObject({ image_url: "https://img/oa.jpg", image_credit: "Gilles Brunet" });
  });

  it("never credits the image of another entry", () => {
    const [event] = merge([{ ...jds, image_url: "https://jds.fr/a.webp" }, { ...oa, image_url: "https://img/oa.jpg", image_credit: "Gilles Brunet" }]);
    expect(event.image_url).toBe("https://jds.fr/a.webp");
    expect(event).not.toHaveProperty("image_credit");
  });

  describe("in a series", () => {
    const date = (day: string, description: string, image?: { image_url: string; image_credit?: string }) =>
      rawEvent({ title: "Atelier couture", source: "jds", url: `https://jds.fr/couture-${day}`, location: "Salle Delaporte", date_start: day, description, ...image });
    const text = "Venez apprendre à coudre avec l'association du village, machines et fils fournis";

    it("comes with the image from the date that gives it", () => {
      const lead = date("2026-12-09", `${text} et tissus offerts.`);
      const credited = date("2026-12-16", text, { image_url: "https://jds.fr/couture.webp", image_credit: "Association HAUGR" });
      const [event, ...rest] = merge([lead, credited]);
      expect(rest).toHaveLength(0);
      expect(event).toMatchObject({ image_url: "https://jds.fr/couture.webp", image_credit: "Association HAUGR" });
    });

    it("never credits the lead's image with another date's credit", () => {
      const lead = date("2026-12-09", `${text} et tissus offerts.`, { image_url: "https://jds.fr/lead.webp" });
      const credited = date("2026-12-16", text, { image_url: "https://jds.fr/couture.webp", image_credit: "Association HAUGR" });
      const [event, ...rest] = merge([lead, credited]);
      expect(rest).toHaveLength(0);
      expect(event.image_url).toBe("https://jds.fr/lead.webp");
      expect(event).not.toHaveProperty("image_credit");
    });
  });
});

describe("mergeEvents price and booking", () => {
  const merge = (events: RawEvent[]) => mergeEvents(events, categorized(events));
  // The JDS entry is kept: its text is the richer.
  const jds = rawEvent({ title: "Ça pirouette", source: "jds", description: "Un concert pour les petits, avec des chansons." });
  const oa = rawEvent({ title: "Ça pirouette !", source: "openagenda_metropole", description: "Concert" });

  it("takes the kept entry's price and booking", () => {
    const [event, ...rest] = merge([
      { ...oa, price: "7 € / 5 €", booking: { url: "https://oa-billet.fr/" } },
      { ...jds, price: "De 7€ à 38€", booking: { url: "https://jds-billet.fr/" } },
    ]);
    expect(rest).toHaveLength(0);
    expect(event).toMatchObject({ price: "De 7€ à 38€", booking: { url: "https://jds-billet.fr/" } });
  });

  it("else the first entry of the group that gives them", () => {
    const [event] = merge([jds, { ...oa, price: "7 € / 5 €", booking: { phone: "02 35 98 74 78" } }]);
    expect(event).toMatchObject({ price: "7 € / 5 €", booking: { phone: "02 35 98 74 78" } });
  });

  it("takes each part of the booking from the first entry that gives it", () => {
    const [event] = merge([
      { ...jds, booking: { phone: "02 35 98 74 78" } },
      { ...oa, booking: { url: "https://oa-billet.fr/", phone: "02 35 00 00 01", email: "billetterie@oonr.fr" } },
    ]);
    expect(event.booking).toEqual({ url: "https://oa-billet.fr/", phone: "02 35 98 74 78", email: "billetterie@oonr.fr" });
  });

  it("omits them when no entry gives them", () => {
    const [event] = merge([jds, oa]);
    expect(event).not.toHaveProperty("price");
    expect(event).not.toHaveProperty("booking");
  });

  describe("in a series", () => {
    const date = (day: string, description: string, extra: Partial<RawEvent> = {}) =>
      rawEvent({ title: "Atelier couture", source: "jds", url: `https://jds.fr/couture-${day}`, location: "Salle Delaporte", date_start: day, description, ...extra });
    const text = "Venez apprendre à coudre avec l'association du village, machines et fils fournis";

    it("takes the lead's price and booking", () => {
      const other = date("2026-12-09", text, { price: "Gratuit", booking: { url: "https://other.fr/" } });
      const lead = date("2026-12-16", `${text} et tissus offerts.`, { price: "5 €", booking: { url: "https://lead.fr/" } });
      const [event, ...rest] = merge([other, lead]);
      expect(rest).toHaveLength(0);
      expect(event).toMatchObject({ price: "5 €", booking: { url: "https://lead.fr/" } });
    });

    it("else the first date that gives them", () => {
      const lead = date("2026-12-09", `${text} et tissus offerts.`);
      const later = date("2026-12-23", text, { price: "3 €", booking: { url: "https://later.fr/" } });
      const second = date("2026-12-16", text, { price: "2 €", booking: { email: "atelier@village.fr" } });
      const [event, ...rest] = merge([lead, later, second]);
      expect(rest).toHaveLength(0);
      expect(event).toMatchObject({ price: "2 €", booking: { email: "atelier@village.fr", url: "https://later.fr/" } });
    });
  });
});
