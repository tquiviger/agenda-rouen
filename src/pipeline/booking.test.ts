import { describe, expect, it } from "vitest";
import { booking } from "./booking";

describe("booking", () => {
  it("keeps an http(s) link, a phone number and an e-mail address, trimmed", () => {
    // Real OpenAgenda `registration` values (Robinson Khoury, Opéra de Rouen).
    expect(
      booking({ url: [" http://www.operaorchestrenormandierouen.fr "], phone: ["02 35 98 74 78"], email: ["billetterie@oonr.fr "] }),
    ).toEqual({ url: "http://www.operaorchestrenormandierouen.fr/", phone: "02 35 98 74 78", email: "billetterie@oonr.fr" });
  });

  it("keeps only what is valid", () => {
    expect(booking({ url: ["javascript:alert(1)"], phone: ["0630576513"] })).toEqual({ phone: "0630576513" });
    expect(booking({ url: ["www.billet.fr"], email: ["bibliotheque@laneuvillechantdoisel.fr"] })).toEqual({
      email: "bibliotheque@laneuvillechantdoisel.fr",
    });
    expect(booking({ url: ["https://billet.fr/x"], phone: ["voir site"], email: ["pas une adresse"] })).toEqual({
      url: "https://billet.fr/x",
    });
  });

  it("takes the first valid value of each kind", () => {
    expect(
      booking({ url: ["mailto:a@b.fr", "https://billet.fr/a", "https://billet.fr/b"], phone: [undefined, "02 35 00 00 01", "02 35 00 00 02"] }),
    ).toEqual({ url: "https://billet.fr/a", phone: "02 35 00 00 01" });
  });

  it("is absent when nothing is valid", () => {
    expect(booking({})).toBeUndefined();
    expect(booking({ url: ["mailto:a@b.fr"], phone: ["12"], email: ["a@b"] })).toBeUndefined();
  });
});
