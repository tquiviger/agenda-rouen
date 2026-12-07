import { ApiError } from "@google/genai";
import { describe, expect, it } from "vitest";
import { isTransient, parseAnswers } from "./gemini";

describe("isTransient", () => {
  it("retries overload, timeouts and transport failures", () => {
    for (const status of [408, 429, 499, 500, 503]) {
      expect(isTransient(new ApiError({ message: "x", status }))).toBe(true);
    }
    expect(isTransient(new TypeError("fetch failed"))).toBe(true);
    expect(isTransient(Object.assign(new Error("reset"), { code: "ECONNRESET" }))).toBe(true);
    expect(isTransient(new Error("x", { cause: { code: "UND_ERR_SOCKET" } }))).toBe(true);
  });

  it("does not retry request errors", () => {
    expect(isTransient(new ApiError({ message: "x", status: 400 }))).toBe(false);
    expect(isTransient(new ApiError({ message: "x", status: 404 }))).toBe(false);
    expect(isTransient(new Error("invalid JSON"))).toBe(false);
    expect(isTransient(null)).toBe(false);
  });
});

describe("parseAnswers", () => {
  it("reads answers back by index, leaving gaps undefined", () => {
    expect(parseAnswers('{"0":"musique","2":"sport","1":42}', 3, "m")).toEqual(["musique", undefined, "sport"]);
  });

  it("rejects invalid or non-object output", () => {
    expect(() => parseAnswers("", 1, "m")).toThrow(/invalid JSON/);
    expect(() => parseAnswers("[]", 1, "m")).toThrow(/expected a JSON object/);
  });
});
