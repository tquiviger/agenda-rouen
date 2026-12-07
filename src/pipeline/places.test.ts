import { describe, expect, it } from "vitest";
import { METROPOLE_COMMUNES, sectorOf } from "./places";

describe("sectorOf", () => {
  it("splits Rouen by postal code, the Seine's two banks", () => {
    expect(sectorOf({ insee: "76540", postalCode: "76000" })).toBe("rive-droite");
    expect(sectorOf({ insee: "76540", postalCode: "76100" })).toBe("rive-gauche");
  });

  it("reads postal codes written with a space or followed by CEDEX", () => {
    expect(sectorOf({ insee: "76540", postalCode: "76 100" })).toBe("rive-gauche");
    expect(sectorOf({ insee: "76540", postalCode: " 76000 CEDEX 1" })).toBe("rive-droite");
  });

  it("puts the other communes of the Métropole in metropole, whatever their postal code", () => {
    expect(sectorOf({ insee: "76451", postalCode: "76130" })).toBe("metropole"); // Mont-Saint-Aignan
    expect(sectorOf({ insee: "76484", postalCode: "76350" })).toBe("metropole"); // Oissel-sur-Seine
    expect(sectorOf({ insee: "76231" })).toBe("metropole"); // Elbeuf
  });

  it("puts any other commune outside the Métropole", () => {
    expect(sectorOf({ insee: "76179", postalCode: "76690" })).toBe("hors-metropole"); // Clères
    expect(sectorOf({ insee: "27056", postalCode: "27100" })).toBe("hors-metropole"); // Val-de-Reuil, Eure
  });

  it("finds a commune of the Métropole by its name when the INSEE code is missing", () => {
    // Aître Saint-Maclou on December 7, 2026: insee null, city "Rouen".
    expect(sectorOf({ insee: null, postalCode: "76000", city: "Rouen" })).toBe("rive-droite");
    expect(sectorOf({ postalCode: "76120", city: "Le Grand Quevilly" })).toBe("metropole");
    expect(sectorOf({ postalCode: "76800", city: "SAINT-ETIENNE-DU-ROUVRAY" })).toBe("metropole");
  });

  it("gives no sector when the commune is unknown, or in Rouen without 76000 or 76100", () => {
    expect(sectorOf({ postalCode: "76000" })).toBeUndefined();
    expect(sectorOf({})).toBeUndefined();
    // A name outside the Métropole may be a misspelt commune of it: no guess.
    expect(sectorOf({ postalCode: "76690", city: "Clères" })).toBeUndefined();
    expect(sectorOf({ insee: "76540", postalCode: "" })).toBeUndefined();
    expect(sectorOf({ insee: "76540", postalCode: "76230" })).toBeUndefined();
  });

  it("knows the 71 communes of the Métropole Rouen Normandie", () => {
    expect(METROPOLE_COMMUNES.size).toBe(71);
  });
});
