import { describe, expect, it } from "vitest";
import { addDays, isoDatePart, parisNow, parisOffset, parisToday, parseFrDate } from "./dates";

describe("dates", () => {
  it("computes today in Paris, not UTC", () => {
    expect(parisToday(new Date("2026-12-07T23:30:00Z"))).toBe("2026-12-08");
    expect(parisToday(new Date("2026-07-07T21:30:00Z"))).toBe("2026-07-07");
  });

  it("gives now in Paris as a day and a 24-hour time", () => {
    expect(parisNow(new Date("2026-12-07T23:05:00Z"))).toBe("2026-12-08T00:05");
    expect(parisNow(new Date("2026-07-07T11:30:59Z"))).toBe("2026-07-07T13:30");
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("parses French dates and rejects impossible ones", () => {
    expect(parseFrDate("24/03/2026")).toBe("2026-03-24");
    expect(parseFrDate("31/02/2026")).toBeNull();
    expect(parseFrDate("2026-03-24")).toBeNull();
  });

  it("returns the Paris offset for winter and summer time", () => {
    expect(parisOffset("2026-12-09")).toBe("+01:00");
    expect(parisOffset("2026-07-01")).toBe("+02:00");
  });

  it("uses the offset at the given local time on daylight-saving change days", () => {
    // 2026-10-25: clocks go back from 03:00 (+02:00) to 02:00 (+01:00)
    expect(parisOffset("2026-10-25", "01:30")).toBe("+02:00");
    expect(parisOffset("2026-10-25", "12:00")).toBe("+01:00");
    // 2026-03-29: clocks go forward from 02:00 (+01:00) to 03:00 (+02:00)
    expect(parisOffset("2026-03-29", "01:00")).toBe("+01:00");
    expect(parisOffset("2026-03-29", "12:00")).toBe("+02:00");
  });

  it("extracts the date part of ISO strings", () => {
    expect(isoDatePart("2026-12-05T10:00:00.000+01:00")).toBe("2026-12-05");
    expect(isoDatePart(undefined)).toBeNull();
    expect(isoDatePart("bientôt")).toBeNull();
  });
});
