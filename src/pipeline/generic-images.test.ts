import { describe, expect, it } from "vitest";
import { genericImages } from "./generic-images";
import type { MergedEvent } from "./types";

const STOCK = "https://www.jds.fr/medias/image/sports-animations-sportifs-faire-du-sport-alsace-127409-1200-630.webp";

function event(title: string, image_url: string): MergedEvent {
  return {
    id: title,
    title,
    description: "",
    date_start: "2026-12-12",
    date_end: null,
    time: "",
    location: "",
    address: "",
    category: "sport",
    urls: [],
    image_url,
    sources: ["jds"],
  };
}

describe("genericImages", () => {
  it("finds an image shared by three events with different titles, not the others", () => {
    const generic = genericImages([
      event("Dispositif de franchissement à poney", STOCK),
      event("Initiation gratuite au golf", STOCK),
      event("Orientation à poney", STOCK),
      event("Michel Polnareff", "https://x/polnareff.webp"),
    ]);
    expect(generic).toEqual(new Set([STOCK]));
  });

  it("leaves an image whose events have fewer than three titles once accents, case, punctuation and years are ignored", () => {
    const poster = "https://x/marche-de-noel.webp";
    const generic = genericImages([
      event("Marché de Noël 2026", poster),
      event("Marche de noel", poster),
      event("MARCHÉ DE NOËL !", poster),
      event("Concert du marché de Noël", poster),
    ]);
    expect(generic).toEqual(new Set());
  });
});
