import { describe, expect, it } from "vitest";
import { isOptimizable } from "./image-hosts";

describe("isOptimizable", () => {
  it("accepts only https URLs on configured hosts", () => {
    expect(isOptimizable("https://img.openagenda.com/main/x.base.image.jpg")).toBe(true);
    expect(isOptimizable("https://www.jds.fr/medias/image/x.webp")).toBe(true);
    expect(isOptimizable("http://www.jds.fr/medias/image/x.webp")).toBe(false);
    expect(isOptimizable("https://unknown.example.com/x.jpg")).toBe(false);
    expect(isOptimizable("not a url")).toBe(false);
  });
});
