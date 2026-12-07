import { describe, expect, it } from "vitest";
import { METROPOLE_COMMUNES, sectorOf } from "./places";

describe("sectorOf", () => {
  it("splits Rouen by postal code, the Seine's two banks", () => {
    expect(sectorOf("76540", "76000")).toBe("rive-droite");
    expect(sectorOf("76540", "76100")).toBe("rive-gauche");
  });

  it("puts the other communes of the Métropole in metropole, whatever their postal code", () => {
    expect(sectorOf("76451", "76130")).toBe("metropole"); // Mont-Saint-Aignan
    expect(sectorOf("76484", "76350")).toBe("metropole"); // Oissel-sur-Seine
    expect(sectorOf("76231", "")).toBe("metropole"); // Elbeuf
  });

  it("puts any other commune outside the Métropole", () => {
    expect(sectorOf("76179", "76690")).toBe("hors-metropole"); // Clères
    expect(sectorOf("27056", "27100")).toBe("hors-metropole"); // Val-de-Reuil, Eure
  });

  it("gives no sector without a commune, or in Rouen without 76000 or 76100", () => {
    expect(sectorOf("", "76000")).toBeUndefined();
    expect(sectorOf(undefined, undefined)).toBeUndefined();
    expect(sectorOf("76540", "")).toBeUndefined();
    expect(sectorOf("76540", "76230")).toBeUndefined();
  });

  it("knows the 71 communes of the Métropole Rouen Normandie", () => {
    expect(METROPOLE_COMMUNES.size).toBe(71);
  });
});
