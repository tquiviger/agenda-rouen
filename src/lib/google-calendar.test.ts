import { describe, expect, it } from "vitest";
import { clockInstant, googleCalendarUrl } from "./google-calendar";
import type { Event, Session } from "./types";

// 11:00 in Paris.
const NOW = new Date("2026-12-09T10:00:00Z");

const base: Event = {
  id: "abc123",
  title: "Concert & jazz",
  description: "Une soirée de jazz au 106.",
  date_start: "2026-12-12",
  date_end: null,
  time: "20:30",
  location: "Le 106",
  address: "Quai Jean de Béthencourt, Rouen",
  category: "musique",
  urls: ["https://example.com/e?a=1&b=2"],
  image_id: "",
  sources: ["jds"],
};

const params = (event: Event, now = NOW) => {
  const url = new URL(googleCalendarUrl(event, now));
  return { url, p: url.searchParams };
};

describe("googleCalendarUrl", () => {
  it("opens Google Calendar's event template with the title", () => {
    const { url, p } = params(base);
    expect(`${url.origin}${url.pathname}`).toBe("https://calendar.google.com/calendar/render");
    expect(p.get("action")).toBe("TEMPLATE");
    expect(p.get("text")).toBe("Concert & jazz");
  });

  it("gives a timed single-day event a 2-hour slot in Paris time", () => {
    const { p } = params(base);
    expect(p.get("dates")).toBe("20261212T203000/20261212T223000");
    expect(p.get("ctz")).toBe("Europe/Paris");
  });

  it("keeps Paris wall-clock times in summer", () => {
    const { p } = params({ ...base, date_start: "2026-07-14", time: "22:30" });
    expect(p.get("dates")).toBe("20260714T223000/20260715T003000");
  });

  it("makes an untimed event an all-day one with an exclusive end", () => {
    const { p } = params({ ...base, time: "" });
    expect(p.get("dates")).toBe("20261212/20261213");
    expect(p.has("ctz")).toBe(false);
  });

  it("makes a multi-day event an all-day range", () => {
    const { p } = params({ ...base, date_end: "2026-12-14" });
    expect(p.get("dates")).toBe("20261212/20261215");
  });

  it("puts the place and its address in the location", () => {
    expect(params(base).p.get("location")).toBe("Le 106, Quai Jean de Béthencourt, Rouen");
    expect(params({ ...base, address: "" }).p.has("location")).toBe(true);
    expect(params({ ...base, location: "", address: "" }).p.has("location")).toBe(false);
  });

  it("links to the event in the details, after the start of its description", () => {
    expect(params(base).p.get("details")).toBe("Une soirée de jazz au 106.\n\nhttps://example.com/e?a=1&b=2");
    const long = params({ ...base, description: `${"mot ".repeat(200)}fin` }).p.get("details")!;
    const [text, link] = long.split("\n\n");
    expect(text.length).toBeLessThanOrEqual(301);
    expect(text.endsWith("mot…")).toBe(true);
    expect(link).toBe("https://example.com/e?a=1&b=2");
    expect(params({ ...base, urls: [] }).p.get("details")).toBe("Une soirée de jazz au 106.");
  });

  describe("events with sessions", () => {
    const withSessions = (sessions: Session[]): Event => ({
      ...base,
      date_start: "2026-12-01",
      date_end: "2026-12-19",
      time: "",
      continuous: false,
      sessions,
    });

    it("gives the next session not over yet, with its real start and end", () => {
      const e = withSessions([
        { date: "2026-12-05", start: "15:00", end: "16:00" },
        { date: "2026-12-09", start: "08:00", end: "10:30" },
        { date: "2026-12-09", start: "10:30", end: "12:00" },
        { date: "2026-12-12", start: "15:00", end: "16:00" },
      ]);
      expect(params(e).p.get("dates")).toBe("20261209T103000/20261209T120000");
      expect(params(e, new Date("2026-12-09T11:00:00Z")).p.get("dates")).toBe("20261212T150000/20261212T160000");
    });

    it("skips a session without an end started more than an hour ago", () => {
      const e = withSessions([
        { date: "2026-12-09", start: "09:30", end: "" },
        { date: "2026-12-12", start: "20:30", end: "" },
      ]);
      expect(params(e, new Date("2026-12-09T09:30:00Z")).p.get("dates")).toBe("20261209T093000/20261209T113000");
      expect(params(e).p.get("dates")).toBe("20261212T203000/20261212T223000");
    });

    it("ends a session running past midnight on the next day", () => {
      const e = withSessions([{ date: "2026-12-12", start: "22:00", end: "02:00" }]);
      expect(params(e).p.get("dates")).toBe("20261212T220000/20261213T020000");
    });

    it("ends a session spanning several days on its end day", () => {
      const e = withSessions([{ date: "2026-12-12", start: "10:00", end: "18:00", end_date: "2026-12-14" }]);
      expect(params(e).p.get("dates")).toBe("20261212T100000/20261214T180000");
    });

    it("gives a session without time its whole day", () => {
      const e = withSessions([{ date: "2026-12-16", start: "", end: "" }]);
      expect(params(e).p.get("dates")).toBe("20261216/20261217");
    });

    it("uses the place of a session held elsewhere", () => {
      const e = withSessions([
        { date: "2026-12-10", start: "15:45", end: "16:30", location: "Bibliothèque Amélie-Bosquet", address: "21, rue des Capucins, 76000 Rouen" },
      ]);
      expect(params(e).p.get("location")).toBe("Bibliothèque Amélie-Bosquet, 21, rue des Capucins, 76000 Rouen");
    });

    it("falls back to the rest of the date range, from today, once every session has ended", () => {
      const e = withSessions([{ date: "2026-12-05", start: "15:00", end: "16:00" }]);
      expect(params(e).p.get("dates")).toBe("20261209/20261220");
    });
  });

  it("reads a summer session as not over at the real instant", () => {
    const e: Event = { ...base, continuous: false, date_start: "2026-07-14", date_end: "2026-07-20", time: "", sessions: [
      { date: "2026-07-14", start: "10:00", end: "11:00" },
      { date: "2026-07-20", start: "10:00", end: "11:00" },
    ] };
    // 10:30 in Paris (UTC+2).
    expect(params(e, new Date("2026-07-14T08:30:00Z")).p.get("dates")).toBe("20260714T100000/20260714T110000");
    expect(params(e, new Date("2026-07-14T09:00:00Z")).p.get("dates")).toBe("20260720T100000/20260720T110000");
  });

  it("cuts a long description on characters, never inside an emoji", () => {
    const details = params({ ...base, description: `${"a".repeat(299)}🎷 suite ${"mot ".repeat(100)}` }).p.get("details")!;
    expect(details.split("\n\n")[0]).toBe(`${"a".repeat(299)}🎷…`);
  });

  it("escapes the description, which Google reads as HTML", () => {
    const details = params({ ...base, description: "Rock & <b>blues</b>" }).p.get("details");
    expect(details).toBe("Rock &amp; &lt;b&gt;blues&lt;/b&gt;\n\nhttps://example.com/e?a=1&b=2");
  });
});

describe("clockInstant", () => {
  it("reads the useNow clock in Paris time, winter and summer, for the link rendered before any click", () => {
    expect(clockInstant({ today: "2026-12-09", time: "11:00" }).toISOString()).toBe("2026-12-09T10:00:00.000Z");
    expect(clockInstant({ today: "2026-07-14", time: "11:00" }).toISOString()).toBe("2026-07-14T09:00:00.000Z");
    expect(clockInstant({ today: "2026-12-09", time: "" }).toISOString()).toBe("2026-12-08T23:00:00.000Z");
  });
});
