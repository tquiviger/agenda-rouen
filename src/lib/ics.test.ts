import { describe, expect, it } from "vitest";
import { buildCalendar, buildIcs } from "./ics";
import type { Event, Session } from "./types";

const NOW = new Date("2026-12-09T10:00:00Z");

const base: Event = {
  id: "abc123",
  title: "Concert; jazz, live",
  description: "Ligne 1\nLigne 2",
  date_start: "2026-12-12",
  date_end: null,
  time: "20:30",
  location: "Le 106",
  address: "Quai Jean de Béthencourt, Rouen",
  category: "musique",
  urls: ["https://example.com/e"],
  image_id: "",
  sources: ["jds"],
};

describe("buildIcs", () => {
  it("creates a 2-hour slot in UTC for timed single-day events", () => {
    const ics = buildIcs(base, NOW);
    expect(ics).toContain("DTSTART:20261212T193000Z");
    expect(ics).toContain("DTEND:20261212T213000Z");
    expect(ics).not.toContain("TZID");
    expect(ics).toContain("DTSTAMP:20261209T100000Z");
  });

  it("uses the event id as UID for events without sessions", () => {
    expect(buildIcs(base, NOW)).toContain("UID:abc123@agenda-rouen");
    expect(buildIcs({ ...base, time: "" }, NOW)).toContain("UID:abc123@agenda-rouen");
    expect(buildIcs({ ...base, date_end: "2026-12-14" }, NOW)).toContain("UID:abc123@agenda-rouen");
  });

  it("creates an all-day event with exclusive end for multi-day events", () => {
    const ics = buildIcs({ ...base, date_end: "2026-12-14" }, NOW);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261212");
    expect(ics).toContain("DTEND;VALUE=DATE:20261215");
  });

  it("escapes text and uses CRLF line endings", () => {
    const ics = buildIcs(base, NOW);
    expect(ics).toContain("SUMMARY:Concert\\; jazz\\, live");
    expect(ics).toContain("DESCRIPTION:Ligne 1\\nLigne 2");
    expect(ics.split("\r\n").every((line) => !line.includes("\n"))).toBe(true);
  });

  it("keeps lone CRs and control characters from starting new properties", () => {
    const ics = buildIcs(
      { ...base, title: "A\rB\x0bC", description: "Concert\rBEGIN:VALARM\rACTION:DISPLAY", urls: ["javascript:alert(1)"] },
      NOW,
    );
    expect(ics).toContain("SUMMARY:A\\nBC");
    expect(ics).toContain("DESCRIPTION:Concert\\nBEGIN:VALARM\\nACTION:DISPLAY");
    expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n\x0b]/);
    expect(ics).not.toContain("URL:");
  });

  it("folds lines longer than 75 octets", () => {
    const ics = buildIcs({ ...base, description: "é".repeat(100) }, NOW);
    const lines = ics.split("\r\n");
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(lines.some((l) => l.startsWith(" é"))).toBe(true);
  });

  it("falls back to an all-day event when the time is malformed", () => {
    const ics = buildIcs({ ...base, time: "9:00" }, NOW);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261212");
    expect(ics).toContain("DTEND;VALUE=DATE:20261213");
  });

  it("uses summer time offsets", () => {
    const ics = buildIcs({ ...base, date_start: "2026-07-14", time: "22:30" }, NOW);
    expect(ics).toContain("DTSTART:20260714T203000Z");
    expect(ics).toContain("DTEND:20260714T223000Z");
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

    it("exports the first session that has not ended, with its real start and end", () => {
      const ics = buildIcs(
        withSessions([
          { date: "2026-12-05", start: "15:00", end: "16:00" },
          { date: "2026-12-09", start: "08:00", end: "10:30" },
          { date: "2026-12-09", start: "10:30", end: "12:00" },
          { date: "2026-12-12", start: "15:00", end: "16:00" },
        ]),
        NOW,
      );
      expect(ics).toContain("DTSTART:20261209T093000Z");
      expect(ics).toContain("DTEND:20261209T110000Z");
    });

    it("gives each exported session day its own UID, kept when the session's time changes", () => {
      const e = withSessions([
        { date: "2026-12-09", start: "10:30", end: "12:00" },
        { date: "2026-12-12", start: "15:00", end: "16:00" },
      ]);
      expect(buildIcs(e, NOW)).toContain("UID:abc123-20261209@agenda-rouen");
      expect(buildIcs(e, new Date("2026-12-10T10:00:00Z"))).toContain("UID:abc123-20261212@agenda-rouen");
      const moved = withSessions([{ date: "2026-12-09", start: "11:00", end: "12:00" }]);
      expect(buildIcs(moved, NOW)).toContain("UID:abc123-20261209@agenda-rouen");
    });

    it("gives a session without an end the default 2 hours", () => {
      const ics = buildIcs(withSessions([{ date: "2026-12-12", start: "20:30", end: "" }]), NOW);
      expect(ics).toContain("DTSTART:20261212T193000Z");
      expect(ics).toContain("DTEND:20261212T213000Z");
    });

    it("skips a session without an end started more than an hour ago, as the detail does", () => {
      // NOW is 11:00 in Paris.
      const e = withSessions([
        { date: "2026-12-09", start: "09:30", end: "" },
        { date: "2026-12-12", start: "15:00", end: "16:00" },
      ]);
      expect(buildIcs(e, NOW)).toContain("DTSTART:20261212T140000Z");
      const anHourAgo = withSessions([{ date: "2026-12-09", start: "10:00", end: "" }]);
      expect(buildIcs(anHourAgo, new Date("2026-12-09T10:00:59Z"))).toContain("DTSTART:20261209T090000Z");
    });

    it("counts a late session without an end as over at midnight, as the page does", () => {
      const e = withSessions([
        { date: "2026-12-09", start: "23:30", end: "" },
        { date: "2026-12-12", start: "15:00", end: "16:00" },
      ]);
      expect(buildIcs(e, new Date("2026-12-09T22:50:00Z"))).toContain("DTSTART:20261209T223000Z");
      expect(buildIcs(e, new Date("2026-12-09T23:10:00Z"))).toContain("DTSTART:20261212T140000Z");
    });

    it("ends a session that runs past midnight on the next day", () => {
      const ics = buildIcs(withSessions([{ date: "2026-12-12", start: "22:00", end: "02:00" }]), NOW);
      expect(ics).toContain("DTSTART:20261212T210000Z");
      expect(ics).toContain("DTEND:20261213T010000Z");
    });

    it("ends a session spanning several days on its end day", () => {
      const ics = buildIcs(withSessions([{ date: "2026-12-12", start: "10:00", end: "18:00", end_date: "2026-12-14" }]), NOW);
      expect(ics).toContain("DTSTART:20261212T090000Z");
      expect(ics).toContain("DTEND:20261214T170000Z");
    });

    it("keeps an overnight session that has started but not ended", () => {
      const lateNow = new Date("2026-12-12T23:30:00Z");
      const ics = buildIcs(withSessions([{ date: "2026-12-12", start: "22:00", end: "02:00" }]), lateNow);
      expect(ics).toContain("DTSTART:20261212T210000Z");
    });

    it("exports a session without time as that whole day, with its own UID", () => {
      // A series from JDS: one session per announcement, no time known.
      const e = withSessions([
        { date: "2026-12-05", start: "", end: "" },
        { date: "2026-12-09", start: "", end: "" },
        { date: "2026-12-16", start: "", end: "" },
      ]);
      const ics = buildIcs(e, NOW);
      expect(ics).toContain("DTSTART;VALUE=DATE:20261209");
      expect(ics).toContain("DTEND;VALUE=DATE:20261210");
      expect(ics).toContain("UID:abc123-20261209@agenda-rouen");
      expect(buildIcs(e, new Date("2026-12-10T10:00:00Z"))).toContain("DTSTART;VALUE=DATE:20261216");
    });

    it("exports the next session of a series over several places at that session's place", () => {
      const e = withSessions([
        { date: "2026-12-05", start: "14:00", end: "14:45" },
        { date: "2026-12-10", start: "15:45", end: "16:30", location: "Bibliothèque Amélie-Bosquet", address: "21, rue des Capucins, 76000 Rouen" },
      ]);
      const unfolded = buildIcs(e, NOW).replaceAll("\r\n ", "");
      expect(unfolded).toContain("LOCATION:Bibliothèque Amélie-Bosquet\\, 21\\, rue des Capucins\\, 76000 Rouen");
      const atEventPlace = withSessions([{ date: "2026-12-10", start: "14:00", end: "14:45" }]);
      expect(buildIcs(atEventPlace, NOW)).toContain("LOCATION:Le 106\\, Quai Jean de Béthencourt\\, Rouen");
    });

    it("falls back to the rest of the date range, from today, once every session has ended", () => {
      const ics = buildIcs(withSessions([{ date: "2026-12-05", start: "15:00", end: "16:00" }]), NOW);
      expect(ics).toContain("DTSTART;VALUE=DATE:20261209");
      expect(ics).toContain("DTEND;VALUE=DATE:20261220");
    });

    it("keeps the 2-hour slot from the event time for a single-timing event (no continuity flag)", () => {
      const single: Event = {
        ...base,
        sessions: [{ date: "2026-12-12", start: "20:30", end: "23:30" }],
        sessions_until: "2027-01-07",
      };
      const ics = buildIcs(single, NOW);
      expect(ics).toContain("DTSTART:20261212T193000Z");
      expect(ics).toContain("DTEND:20261212T213000Z");
    });

    it("keeps the date range for continuous events", () => {
      const expo = { ...withSessions([{ date: "2026-12-12", start: "10:00", end: "18:00" }]), continuous: true };
      const ics = buildIcs(expo, NOW);
      expect(ics).toContain("DTSTART;VALUE=DATE:20261201");
      expect(ics).toContain("DTEND;VALUE=DATE:20261220");
    });
  });
});

describe("buildCalendar", () => {
  const atelier: Event = {
    ...base,
    id: "ses1",
    title: "Atelier",
    date_start: "2026-12-01",
    date_end: "2026-12-19",
    time: "",
    continuous: false,
    sessions: [
      { date: "2026-12-05", start: "15:00", end: "16:00" },
      { date: "2026-12-10", start: "15:00", end: "16:00" },
      { date: "2026-12-17", start: "15:00", end: "16:00" },
    ],
  };

  it("writes one calendar with an entry per event, and one per remaining session for events with sessions", () => {
    const ics = buildCalendar([base, atelier], NOW);
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/END:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics).toContain("UID:abc123@agenda-rouen");
    expect(ics).not.toContain("UID:ses1-20261205@agenda-rouen");
    expect(ics).toContain("UID:ses1-20261210@agenda-rouen");
    expect(ics).toContain("UID:ses1-20261217@agenda-rouen");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("writes each session entry as the single export writes it once it is the next one", () => {
    const withoutStamp = (ics: string) => ics.replace(/DTSTAMP:\S+\r\n/g, "");
    const entry = (ics: string) => withoutStamp(ics.slice(ics.indexOf("BEGIN:VEVENT"), ics.indexOf("END:VEVENT")));
    const ics = withoutStamp(buildCalendar([atelier], NOW));
    expect(ics).toContain(entry(buildIcs(atelier, NOW)));
    expect(ics).toContain(entry(buildIcs(atelier, new Date("2026-12-11T10:00:00Z"))));
  });

  it("gives each session of a day with several its own UID from its start time", () => {
    const sameDay = {
      ...atelier,
      sessions: [
        { date: "2026-12-12", start: "09:30", end: "10:00" },
        { date: "2026-12-12", start: "10:30", end: "11:00" },
        { date: "2026-12-12", start: "10:30", end: "11:00", location: "Bibliothèque Parment", address: "" },
        { date: "2026-12-13", start: "10:30", end: "11:00" },
      ],
    };
    const uids = buildCalendar([sameDay], NOW).match(/^UID:.*$/gm);
    expect(uids).toEqual([
      "UID:ses1-20261212-0930@agenda-rouen",
      "UID:ses1-20261212-1030@agenda-rouen",
      "UID:ses1-20261212-1030-2@agenda-rouen",
      "UID:ses1-20261213@agenda-rouen",
    ]);
    expect(buildIcs(sameDay, new Date("2026-12-12T09:05:00Z"))).toContain("UID:ses1-20261212-1030@agenda-rouen");
  });

  it("keeps a session's UID when another is added earlier the same day", () => {
    const two = {
      ...atelier,
      sessions: [
        { date: "2026-12-12", start: "10:30", end: "11:00" },
        { date: "2026-12-12", start: "14:00", end: "15:00" },
      ],
    };
    const three = { ...two, sessions: [{ date: "2026-12-12", start: "09:00", end: "10:00" }, ...two.sessions] };
    const uids = (e: typeof two) => buildCalendar([e], NOW).match(/^UID:.*$/gm);
    expect(uids(two)).toEqual(["UID:ses1-20261212-1030@agenda-rouen", "UID:ses1-20261212-1400@agenda-rouen"]);
    expect(uids(three)).toEqual([
      "UID:ses1-20261212-0900@agenda-rouen",
      "UID:ses1-20261212-1030@agenda-rouen",
      "UID:ses1-20261212-1400@agenda-rouen",
    ]);
  });

  it("gives untimed sessions of a day with several the day's UID, then a rank", () => {
    const untimed = {
      ...atelier,
      sessions: [
        { date: "2026-12-12", start: "", end: "" },
        { date: "2026-12-12", start: "", end: "", location: "Bibliothèque Parment", address: "" },
      ],
    };
    expect(buildCalendar([untimed], NOW).match(/^UID:.*$/gm)).toEqual([
      "UID:ses1-20261212@agenda-rouen",
      "UID:ses1-20261212-2@agenda-rouen",
    ]);
  });

  it("keeps an event with sessions all over as the single export does", () => {
    const over = { ...atelier, sessions: [{ date: "2026-12-05", start: "15:00", end: "16:00" }] };
    expect(buildCalendar([over], NOW)).toBe(buildIcs(over, NOW));
  });
});
