import { describe, expect, it } from "vitest";
import { buildIcs } from "./ics";
import type { Event } from "./types";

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
  image_url: "",
  thumb_url: "",
  sources: ["jds"],
};

describe("buildIcs", () => {
  it("creates a 2-hour slot in UTC for timed single-day events", () => {
    const ics = buildIcs(base, NOW);
    expect(ics).toContain("DTSTART:20261212T193000Z");
    expect(ics).toContain("DTEND:20261212T213000Z");
    expect(ics).not.toContain("TZID");
    expect(ics).toContain("DTSTAMP:20261209T100000Z");
    expect(ics).toContain("UID:abc123@agenda-rouen");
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
});
