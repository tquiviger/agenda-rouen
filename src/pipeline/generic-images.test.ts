import { describe, expect, it } from "vitest";
import { withoutGenericImages } from "./generic-images";
import { rawEvent } from "./test-helpers";
import type { RawEvent } from "./types";

const STOCK = "https://www.jds.fr/medias/image/sports-animations-sportifs-faire-du-sport-alsace-127409-1200-630.webp";
const STOCK_LIST = "https://www.jds.fr/medias/image/sports-animations-sportifs-faire-du-sport-alsace-127409-260-260.webp";

const jds = (title: string, image_url: string) => rawEvent({ title, image_url, source: "jds" });
const images = (raw: RawEvent[]) => raw.map((e) => e.image_url);

describe("withoutGenericImages", () => {
  it("blanks a JDS image carried by three titles, on copies, and counts it", () => {
    const scraped = [
      jds("Dispositif de franchissement à poney", STOCK),
      jds("Initiation gratuite au golf", STOCK),
      jds("Orientation à poney", STOCK),
      jds("Michel Polnareff", "https://www.jds.fr/medias/image/michel-polnareff-1188214-1200-630.webp"),
    ];
    const { raw, images: dropped, cards } = withoutGenericImages(scraped);

    expect(images(raw)).toEqual(["", "", "", "https://www.jds.fr/medias/image/michel-polnareff-1188214-1200-630.webp"]);
    expect({ dropped, cards }).toEqual({ dropped: 1, cards: 3 });
    expect(images(scraped)).toEqual([STOCK, STOCK, STOCK, "https://www.jds.fr/medias/image/michel-polnareff-1188214-1200-630.webp"]);
    expect(raw[3]).toBe(scraped[3]);
  });

  it("blanks the credit with the generic image", () => {
    const scraped = ["Golf", "Poney", "Tennis"].map((t) => ({ ...jds(t, STOCK), image_credit: "Banque d'images" }));
    expect(withoutGenericImages(scraped).raw.some((e) => "image_credit" in e)).toBe(false);
  });

  it("counts the list and detail sizes of one JDS media as one image", () => {
    const { raw, images: dropped } = withoutGenericImages([
      jds("Dispositif de franchissement à poney", STOCK),
      jds("Initiation gratuite au golf", STOCK_LIST),
      jds("Orientation à poney", STOCK_LIST),
    ]);
    expect(images(raw)).toEqual(["", "", ""]);
    expect(dropped).toBe(1);
  });

  it("keeps an image shared by other sources, such as a festival poster", () => {
    const poster = "https://cibul.s3.amazonaws.com/festival-poster.jpg";
    const { raw, images: dropped } = withoutGenericImages(
      ["Trio Zéphyr", "Quatuor Ébène", "Orchestre de l'Opéra", "Chœur Accentus"].map((title) =>
        rawEvent({ title, image_url: poster, source: "openagenda_metropole" }),
      ),
    );
    expect(images(raw)).toEqual([poster, poster, poster, poster]);
    expect(dropped).toBe(0);
  });

  it("counts once titles that add a subtitle to another, or differ by accents, case or year", () => {
    const poster = "https://www.jds.fr/medias/image/casse-noisette-1175000-1200-630.webp";
    const { raw, images: dropped } = withoutGenericImages([
      jds("Casse-Noisette", poster),
      jds("Casse-Noisette : ballet", poster),
      jds("CASSE-NOISETTE 2026", poster),
      jds("Casse-Noisette - Ballet de Kiev", poster),
      jds("Casse-Noisette (Tchaïkovski)", poster),
      jds("Concert de Noël", poster),
    ]);
    expect(images(raw)).toEqual([poster, poster, poster, poster, poster, poster]);
    expect(dropped).toBe(0);
  });

  it("counts apart titles that extend another without a subtitle separator", () => {
    const { images: dropped } = withoutGenericImages([
      jds("Marché de Noël Bracquetuit", STOCK),
      jds("Marché de Noël de Bois-Guillaume", STOCK),
      jds("Marché de Noël", STOCK),
    ]);
    expect(dropped).toBe(1);
  });

  it("does not take a word prefix inside a word for the same title", () => {
    const { images: dropped } = withoutGenericImages([
      jds("Atelier", STOCK),
      jds("Ateliers d'écriture", STOCK),
      jds("Concert de Noël", STOCK),
    ]);
    expect(dropped).toBe(1);
  });
});
