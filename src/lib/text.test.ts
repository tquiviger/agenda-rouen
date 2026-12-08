import { describe, expect, it } from "vitest";
import { normalizeText, searchText } from "./text";

describe("normalizeText", () => {
  it("lowercases, strips accents and spells out œ and æ", () => {
    expect(normalizeText("  Église Saint-Ouen, Cœur, Ex æquo ")).toBe("eglise saint-ouen, coeur, ex aequo");
  });
});

describe("searchText", () => {
  it("reads punctuation as a space", () => {
    expect(searchText("« L’Aître Saint-Maclou ! »")).toBe("l aitre saint maclou");
  });

  it("is empty for a query made only of punctuation, which is no search", () => {
    expect(searchText(" « ! » - ")).toBe("");
  });
});
