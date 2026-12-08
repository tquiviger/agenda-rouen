import { describe, expect, it } from "vitest";
import { imagePath, imageSrcSet } from "./images";

describe("image paths", () => {
  it("serves each width and format of a copied image from /img", () => {
    expect(imagePath("3f9a", 320, "webp")).toBe("/img/3f9a-320.webp");
    expect(imageSrcSet("3f9a", "avif")).toBe("/img/3f9a-320.avif 320w, /img/3f9a-640.avif 640w, /img/3f9a-1200.avif 1200w");
  });
});
