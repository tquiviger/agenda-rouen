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
    expect(booking({ url: ["javascript:alert(1)"], phone: ["0600000000"] })).toEqual({ phone: "0600000000" });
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

  it("keeps a phone text as written when it holds a French number, and drops it otherwise", () => {
    expect(booking({ phone: ["02 35 98 74 78 (9h-12h)"] })).toEqual({ phone: "02 35 98 74 78 (9h-12h)" });
    expect(booking({ phone: ["123456", "1234567890", "02 35 98 74 78"] })).toEqual({ phone: "02 35 98 74 78" });
  });

  it("keeps an address with accented letters", () => {
    expect(booking({ email: ["contact@théâtre-rouen.fr", "élise.dupré@exemple.fr"] })).toEqual({ email: "contact@théâtre-rouen.fr" });
    expect(booking({ email: ["élise.dupré@exemple.fr"] })).toEqual({ email: "élise.dupré@exemple.fr" });
  });

  it("keeps an apostrophe, a plus or a dash in the local part", () => {
    expect(booking({ email: ["o'neil@asso.fr"] })).toEqual({ email: "o'neil@asso.fr" });
    expect(booking({ email: ["jean-paul+agenda@asso.fr"] })).toEqual({ email: "jean-paul+agenda@asso.fr" });
  });

  it("strips a leading mailto: and rejects an address carrying mailto parameters", () => {
    expect(booking({ email: ["mailto:billetterie@oonr.fr"] })).toEqual({ email: "billetterie@oonr.fr" });
    expect(booking({ email: ["a@b.fr?subject=x", "a@b.fr&cc=c@d.fr", "a/b@c.fr", "x:y@z.fr"] })).toBeUndefined();
  });

  it("is absent when nothing is valid", () => {
    expect(booking({})).toBeUndefined();
    expect(booking({ url: ["mailto:a@b.fr"], phone: ["12"], email: ["a@b"] })).toBeUndefined();
  });
});
