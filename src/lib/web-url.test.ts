import { describe, expect, it } from "vitest";
import { webUrl } from "./web-url";

describe("webUrl", () => {
  it("keeps http(s) URLs", () => {
    expect(webUrl("https://example.com/e")).toBe("https://example.com/e");
    expect(webUrl("http://example.com")).toBe("http://example.com/");
  });

  it("rejects other schemes, relative and malformed URLs", () => {
    for (const value of ["mailto:a@b.fr", "javascript:alert(1)", "tel:0600000000", "/evenements/x", "", "not a url"]) {
      expect(webUrl(value)).toBe("");
    }
  });

  it("strips line breaks, which the URL parser removes", () => {
    expect(webUrl("https://example.com/a\r\nBEGIN:VALARM")).not.toMatch(/[\r\n]/);
  });
});
