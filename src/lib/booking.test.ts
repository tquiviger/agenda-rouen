import { describe, expect, it } from "vitest";
import { priceLabel, telHref } from "./booking";

describe("priceLabel", () => {
  it.each([
    [{ price: "De 7€ à 38€", free: false }, "De 7€ à 38€"],
    [{ price: "De 7€ à 38€" }, "De 7€ à 38€"],
    [{ free: true }, "Gratuit"],
    [{}, ""],
    [{ free: false }, ""],
    // Real texts: the first says it is free, the others do not.
    [{ price: "Entrée libre", free: true }, "Entrée libre"],
    [{ price: "Sur inscription", free: true }, "Gratuit · Sur inscription"],
    [{ price: "Gratuit pour les moins de 12 ans", free: true }, "Gratuit · Gratuit pour les moins de 12 ans"],
  ])("labels %j as %j", (event, label) => {
    expect(priceLabel(event)).toBe(label);
  });
});

describe("telHref", () => {
  it.each([
    // Real OpenAgenda `registration` phones.
    ["02 35 98 74 78", "tel:0235987478"],
    ["0600000000", "tel:0600000000"],
    // JDS writes its contacts this way.
    ["+33 2 35 72 31 05", "tel:+33235723105"],
    ["+33 (0)2 35 72 31 05", "tel:+33235723105"],
    ["0033 2 35 72 31 05", "tel:+33235723105"],
    ["02.35.98.74.78", "tel:0235987478"],
    ["02-35-98-74-78", "tel:0235987478"],
  ])("dials %j as %j", (phone, href) => {
    expect(telHref(phone)).toBe(href);
  });

  it("dials only the first number of a text that says more", () => {
    expect(telHref("02 35 98 74 78 (9h-12h)")).toBe("tel:0235987478");
    expect(telHref("02 35 98 74 78 / 06 12 34 56 78")).toBe("tel:0235987478");
    expect(telHref("Billetterie : 02 35 98 74 78")).toBe("tel:0235987478");
  });

  it.each(["voir site", "12", "123456", "02 35 98 74", "1234567890"])("has nothing to dial in %j", (phone) => {
    expect(telHref(phone)).toBe("");
  });
});
