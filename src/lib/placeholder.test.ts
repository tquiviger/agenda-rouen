import { describe, expect, it } from "vitest";
import { placeholderArt } from "./placeholder";
import { CATEGORIES } from "./types";

const ID = "3f9a1c2b4d5e6f70";

describe("placeholderArt", () => {
  it("gives every category its own pictogram and tint", () => {
    const arts = CATEGORIES.map((category) => placeholderArt({ id: ID, category }));
    for (const art of arts) {
      expect(art.Icon).toBeTruthy();
      expect(art.tint).toMatch(/^#[0-9a-f]{6}$/);
      expect(art.ink).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(new Set(arts.map((art) => art.Icon)).size).toBe(CATEGORIES.length);
    expect(new Set(arts.map((art) => art.tint)).size).toBe(CATEGORIES.length);
  });

  it("keeps the same gradient angle for the same id, on server and client alike", () => {
    expect(placeholderArt({ id: ID, category: "musique" }).angle).toBe(
      placeholderArt({ id: ID, category: "musique" }).angle,
    );
  });

  it("does not let the category change the angle", () => {
    expect(placeholderArt({ id: ID, category: "musique" }).angle).toBe(
      placeholderArt({ id: ID, category: "sport" }).angle,
    );
  });

  it("varies the angle between neighbouring events of one category", () => {
    const ids = ["0a1b2c3d4e5f6071", "0a1b2c3d4e5f6072", "9e8d7c6b5a493827", "ffffffffffffffff", "0000000000000000", ID];
    const angles = ids.map((id) => placeholderArt({ id, category: "musique" }).angle);
    expect(new Set(angles).size).toBeGreaterThanOrEqual(5);
    for (const angle of angles) {
      expect(angle).toBeGreaterThanOrEqual(0);
      expect(angle).toBeLessThan(360);
    }
  });
});
