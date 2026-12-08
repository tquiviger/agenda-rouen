import { describe, expect, it } from "vitest";
import { imagePath, imageSrcSet, showsWhole } from "./images";

describe("image paths", () => {
  it("serves each width and format of a copied image from /img", () => {
    expect(imagePath("3f9a", 320, "webp")).toBe("/img/3f9a-320.webp");
    expect(imageSrcSet("3f9a", "avif")).toBe("/img/3f9a-320.avif 320w, /img/3f9a-640.avif 640w, /img/3f9a-1200.avif 1200w");
  });
});

describe("showsWhole", () => {
  it.each([
    [0.71, true],
    [1, true],
    [1.29, true],
    [1.3, false],
    [1.78, false],
  ])("shows an image of ratio %s whole: %s", (image_ratio, whole) => {
    expect(showsWhole({ image_ratio })).toBe(whole);
  });

  it("crops an image of unknown ratio, as before ratios existed", () => {
    expect(showsWhole({})).toBe(false);
  });
});
