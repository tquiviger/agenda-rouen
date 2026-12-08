import { describe, expect, it } from "vitest";
import { imagePath, imageSrcSet, shouldShowWhole, showsWhole } from "./images";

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

describe("shouldShowWhole", () => {
  it.each([
    // 1.9 in 1.5 loses 21% of its width; 1.9 in 1.78 loses 6%.
    [1.9, 1.5, true],
    [1.9, 1.78, false],
    [1.9, 2.9, true],
    [1.5, 1.6, false],
    [1.5, 1.4, false],
    [0.71, 1.6, true],
    [1.6, 1.6, false],
  ])("an image of ratio %s in a frame of ratio %s shows whole: %s", (image, frame, whole) => {
    expect(shouldShowWhole(image, frame)).toBe(whole);
  });

  it("crops an image of unknown ratio, as before ratios existed", () => {
    expect(shouldShowWhole(undefined, 1.5)).toBe(false);
  });
});
