import { describe, expect, it } from "vitest";
import { imageCredit } from "./credits";

describe("imageCredit", () => {
  it.each([
    // Read live on 2026-12-08: OpenAgenda `imageCredits`, JDS `span.copyright` text.
    ["Claire Lebreton", "Claire Lebreton"],
    ["© Maison Pour Tous", "Maison Pour Tous"],
    ["© ©Gilles-Brunet", "Gilles-Brunet"],
    // Not seen live.
    ["Crédit : Ville de Rouen", "Ville de Rouen"],
    ["Crédit photo : © Arnaud Bertereau", "Arnaud Bertereau"],
    ["Photo : Studio Frank Horvat", "Studio Frank Horvat"],
    ["photo: Freepik", "Freepik"],
    ["  Vincent \n Muteau  ", "Vincent Muteau"],
  ])("cleans %j to %j", (raw, credit) => {
    expect(imageCredit(raw)).toBe(credit);
  });

  it.each([null, undefined, "", "  ", "©", "Crédit :"])("gives no credit for %j", (raw) => {
    expect(imageCredit(raw)).toBe("");
  });

  it("keeps a name that only starts like a label", () => {
    expect(imageCredit("Photographies de Rouen")).toBe("Photographies de Rouen");
  });
});
