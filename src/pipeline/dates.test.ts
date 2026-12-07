import { describe, expect, it } from "vitest";
import { addDays, isoDatePart, parisToday, parseFrDate } from "./dates";

describe("dates", () => {
  it("computes today in Paris, not UTC", () => {
    expect(parisToday(new Date("2026-12-07T23:30:00Z"))).toBe("2026-12-08");
    expect(parisToday(new Date("2026-07-07T21:30:00Z"))).toBe("2026-07-07");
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

  it("extracts the date part of ISO strings", () => {
    expect(isoDatePart("2026-12-05T10:00:00.000+01:00")).toBe("2026-12-05");
    expect(isoDatePart(undefined)).toBeNull();
    expect(isoDatePart("bientôt")).toBeNull();
  });
});
