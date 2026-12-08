import { describe, expect, it } from "vitest";
import { booking, MAX_PRICE_CHARS, priceText } from "./booking";

describe("priceText", () => {
  it.each([
    // Read live: OpenAgenda `conditions`, JDS "Tarifs" text as parseDetailPage reads it.
    ["De 12€ à 24€", "De 12€ à 24€"],
    ["Gratuit, sur inscription", "Gratuit, sur inscription"],
    ["  Entrée   libre ", "Entrée libre"],
    ["Gratuit\n", "Gratuit"],
    [
      "Gratuit pour les adhérents de la Maison Pour Tous (avec un.e invité.e par adhérent.es et par séance)\n2€ pour les non adhérents \n",
      "Gratuit pour les adhérents de la Maison Pour Tous (avec un.e invité.e par adhérent.es et par séance), 2€ pour les non adhérents",
    ],
    ["Plein tarif : 10€.\nRéduit : 5€", "Plein tarif : 10€. Réduit : 5€"],
  ])("cleans %j to %j", (raw, price) => {
    expect(priceText(raw)).toBe(price);
  });

  it.each([null, undefined, "", " \n ", "NC", "nc", "N.C."])("gives no price for %j", (raw) => {
    expect(priceText(raw)).toBe("");
  });

  it("cuts a text longer than 150 characters on a word, ellipsis included", () => {
    // Real OpenAgenda `conditions` (Donjon de Rouen), 201 characters.
    const raw =
      "À partir du 23 juin | De 11h à 19h | Tout public - De 3 à 103 ans | 7€/personne - Tarif réduit : 5€/personne - Tarif tribu 20€ (2 adultes et 2 enfants de moins de 18 ans) + 1€ par enfant supplémentaire";
    const price = priceText(raw);
    expect(price).toBe(
      "À partir du 23 juin | De 11h à 19h | Tout public - De 3 à 103 ans | 7€/personne - Tarif réduit : 5€/personne - Tarif tribu 20€ (2 adultes et 2…",
    );
    expect([...price].length).toBeLessThanOrEqual(MAX_PRICE_CHARS);
  });

  it("keeps a text of exactly 150 characters whole", () => {
    const raw = `${"a".repeat(140)} 123456789`;
    expect(priceText(raw)).toBe(raw);
  });
});

describe("booking", () => {
  it("keeps an http(s) link, a phone number and an e-mail address, trimmed", () => {
    // Real OpenAgenda `registration` values (Robinson Khoury, Opéra de Rouen).
    expect(
      booking({ url: " http://www.operaorchestrenormandierouen.fr ", phone: "02 35 98 74 78", email: "billetterie@oonr.fr " }),
    ).toEqual({ url: "http://www.operaorchestrenormandierouen.fr/", phone: "02 35 98 74 78", email: "billetterie@oonr.fr" });
  });

  it("keeps only what is valid", () => {
    expect(booking({ url: "javascript:alert(1)", phone: "0630576513" })).toEqual({ phone: "0630576513" });
    expect(booking({ url: "www.billet.fr", email: "bibliotheque@laneuvillechantdoisel.fr" })).toEqual({
      email: "bibliotheque@laneuvillechantdoisel.fr",
    });
    expect(booking({ url: "https://billet.fr/x", phone: "voir site", email: "pas une adresse" })).toEqual({
      url: "https://billet.fr/x",
    });
  });

  it("is absent when nothing is valid", () => {
    expect(booking({})).toBeUndefined();
    expect(booking({ url: "mailto:a@b.fr", phone: "12", email: "a@b" })).toBeUndefined();
  });
});
