import { describe, expect, it } from "vitest";
import { productionOrigin } from "./site-url";

describe("productionOrigin", () => {
  it("uses the production domain Vercel provides at build", () => {
    expect(productionOrigin("sorties.example.fr")).toBe("https://sorties.example.fr");
  });

  it("falls back to the known production URL outside Vercel", () => {
    expect(productionOrigin(undefined)).toBe("https://agenda-rouen.vercel.app");
    expect(productionOrigin("")).toBe("https://agenda-rouen.vercel.app");
  });
});
