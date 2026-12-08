import { describe, expect, it } from "vitest";
import { sourcesSentence } from "./sources";

describe("sourcesSentence", () => {
  it("groups the OpenAgenda agendas and puts et before the last source", () => {
    expect(sourcesSentence({ openagenda_metropole: 235, openagenda_bibliotheques: 70, jds: 216 })).toBe(
      "Sources : OpenAgenda (Métropole Rouen Normandie, Bibliothèques) et JDS.",
    );
  });

  it("names only the sources of the build, skipping a key without a label (a source since removed)", () => {
    expect(sourcesSentence({ openagenda_rouen: 186, openagenda_bibliotheques: 70, jds: 216 })).toBe(
      "Sources : OpenAgenda (Bibliothèques) et JDS.",
    );
  });

  it("is singular for a single source", () => {
    expect(sourcesSentence({ jds: 216 })).toBe("Source : JDS.");
  });

  it("is null when no source of the file has a label", () => {
    expect(sourcesSentence({ openagenda_rouen: 186 })).toBeNull();
  });
});
