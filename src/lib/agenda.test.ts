import { describe, expect, it } from "vitest";
import {
  buildAgenda,
  dateRange,
  filterByDateAndQuery,
  formatDayHeading,
  formatUntil,
  formatWhen,
  limitDays,
  normalizeText,
} from "./agenda";
import type { Event } from "./types";

// 2026-12-09 is a Wednesday
const TODAY = "2026-12-09";

function event(overrides: Partial<Event> = {}): Event {
  return {
    id: Math.random().toString(16).slice(2),
    title: "Concert",
    description: "",
    date_start: TODAY,
    date_end: null,
    time: "",
    location: "",
    address: "",
    category: "musique",
    urls: [],
    image_url: "",
    thumb_url: "",
    sources: ["jds"],
    ...overrides,
  };
}

describe("dateRange", () => {
  it("computes the coming weekend on a weekday", () => {
    expect(dateRange("weekend", TODAY)).toEqual({ from: "2026-12-12", to: "2026-12-13" });
  });

  it("uses the current weekend on Saturday and Sunday", () => {
    expect(dateRange("weekend", "2026-12-12")).toEqual({ from: "2026-12-12", to: "2026-12-13" });
    expect(dateRange("weekend", "2026-12-13")).toEqual({ from: "2026-12-13", to: "2026-12-13" });
  });

  it("covers today, tomorrow and the next 7 days", () => {
    expect(dateRange("today", TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(dateRange("tomorrow", TODAY)).toEqual({ from: "2026-12-10", to: "2026-12-10" });
    expect(dateRange("week", TODAY)).toEqual({ from: TODAY, to: "2026-12-15" });
    expect(dateRange("all", TODAY)).toEqual({ from: TODAY, to: null });
  });
});

describe("filterByDateAndQuery", () => {
  it("drops ended events and keeps ongoing ones", () => {
    const ended = event({ date_start: "2026-12-01", date_end: "2026-12-08" });
    const ongoing = event({ date_start: "2026-12-01", date_end: "2026-12-20" });
    expect(filterByDateAndQuery([ended, ongoing], { date: "all", query: "" }, TODAY)).toEqual([ongoing]);
  });

  it("keeps events overlapping the range", () => {
    const later = event({ date_start: "2026-12-20" });
    const thisWeekend = event({ date_start: "2026-12-13" });
    expect(filterByDateAndQuery([later, thisWeekend], { date: "weekend", query: "" }, TODAY)).toEqual([thisWeekend]);
  });

  it("searches title, location and description, ignoring accents and case", () => {
    const a = event({ title: "Théâtre de l'Écho" });
    const b = event({ location: "Opéra de Rouen" });
    const c = event({ description: "Une soirée électro" });
    const all = [a, b, c];
    expect(filterByDateAndQuery(all, { date: "all", query: "THEATRE" }, TODAY)).toEqual([a]);
    expect(filterByDateAndQuery(all, { date: "all", query: "opera" }, TODAY)).toEqual([b]);
    expect(filterByDateAndQuery(all, { date: "all", query: "electro" }, TODAY)).toEqual([c]);
  });
});

describe("buildAgenda", () => {
  it("groups short events by day, sorted by time, and lists long ones apart by end date", () => {
    const late = event({ title: "B", time: "21:00" });
    const early = event({ title: "A", time: "18:00" });
    const noTime = event({ title: "C" });
    const tomorrow = event({ date_start: "2026-12-10" });
    const startedYesterday = event({ title: "Festival", date_start: "2026-12-08", date_end: "2026-12-10" });
    const expoLong = event({ title: "Expo 2", date_start: "2026-11-01", date_end: "2027-01-31" });
    const expoShort = event({ title: "Expo 1", date_start: "2026-11-01", date_end: "2026-12-31" });

    const { days, longRunning, total } = buildAgenda(
      [late, early, noTime, tomorrow, startedYesterday, expoLong, expoShort],
      { date: "all", category: null, query: "" },
      TODAY,
    );

    expect(days.map((d) => d.day)).toEqual([TODAY, "2026-12-10"]);
    expect(days[0].events.map((e) => e.title)).toEqual(["A", "B", "C", "Festival"]);
    expect(longRunning.map((e) => e.title)).toEqual(["Expo 1", "Expo 2"]);
    expect(total).toBe(7);
  });

  it("applies the category filter", () => {
    const music = event();
    const sport = event({ category: "sport" });
    const { days } = buildAgenda([music, sport], { date: "all", category: "sport", query: "" }, TODAY);
    expect(days[0].events).toEqual([sport]);
  });
});

describe("limitDays", () => {
  it("cuts after the limit and reports hidden events", () => {
    const days = [
      { day: "a", events: [event(), event()] },
      { day: "b", events: [event(), event()] },
      { day: "c", events: [event()] },
    ];
    const { days: shown, hidden } = limitDays(days, 3);
    expect(shown.map((d) => [d.day, d.events.length])).toEqual([["a", 2], ["b", 1]]);
    expect(hidden).toBe(2);
  });
});

describe("formatting", () => {
  it("formats day headings", () => {
    expect(formatDayHeading(TODAY, TODAY)).toBe("Aujourd'hui");
    expect(formatDayHeading("2026-12-10", TODAY)).toBe("Demain");
    expect(formatDayHeading("2026-12-12", TODAY)).toBe("Samedi 12 décembre");
    expect(formatDayHeading("2027-01-02", TODAY)).toBe("Samedi 2 janvier 2027");
  });

  it("describes when an event happens", () => {
    expect(formatWhen(event({ date_start: "2026-12-12", time: "20:30" }), TODAY)).toBe("Samedi 12 décembre à 20h30");
    expect(formatWhen(event({ date_start: "2026-12-12", date_end: "2027-01-03" }), TODAY)).toBe(
      "Du 12 déc. au 3 janv. 2027",
    );
    expect(formatWhen(event({ date_start: "2026-11-01", date_end: "2026-12-31" }), TODAY)).toBe("Jusqu'au 31 déc.");
    expect(formatWhen(event({ date_start: TODAY, date_end: "2026-12-31" }), TODAY)).toBe("Jusqu'au 31 déc.");
  });

  it("flags last days of long-running events", () => {
    expect(formatUntil(event({ date_start: "2026-11-01", date_end: "2026-12-11" }), TODAY)).toBe("Derniers jours");
    expect(formatUntil(event({ date_start: "2026-11-01", date_end: "2026-12-31" }), TODAY)).toBe("Jusqu'au 31 déc.");
  });

  it("normalizes text for search", () => {
    expect(normalizeText("  Église Saint-Ouen ")).toBe("eglise saint-ouen");
  });
});
