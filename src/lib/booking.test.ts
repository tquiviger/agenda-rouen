import { describe, expect, it } from "vitest";
import { phoneLink, priceLabel, telHref } from "./booking";

describe("priceLabel", () => {
  it.each([
    [{ price: "De 7€ à 38€", free: false }, "De 7€ à 38€"],
    [{ price: "De 7€ à 38€" }, "De 7€ à 38€"],
    [{ free: true }, "Gratuit"],
    [{}, ""],
    [{ free: false }, ""],
    // Real texts: only one that never says it is free gets the prefix.
    [{ price: "Entrée libre", free: true }, "Entrée libre"],
    [{ price: "ENTREE LIBRE et gratuite", free: true }, "ENTREE LIBRE et gratuite"],
    [{ price: "Accès gratuit, sur inscription", free: true }, "Accès gratuit, sur inscription"],
    [{ price: "Gratuit pour les moins de 12 ans", free: true }, "Gratuit pour les moins de 12 ans"],
    [{ price: "Sur inscription", free: true }, "Gratuit · Sur inscription"],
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
    ["02  35 98 74 78", "tel:0235987478"],
    ["02 . 35 . 98 . 74 . 78", "tel:0235987478"],
    ["0 800 12 34 56", "tel:0800123456"],
    ["+33 800 12 34 56", "tel:+33800123456"],
    ["0800 123 456", "tel:0800123456"],
    ["02 35 987 478", "tel:0235987478"],
  ])("dials %j as %j", (phone, href) => {
    expect(telHref(phone)).toBe(href);
  });

  it("dials only the first number of a text that says more", () => {
    expect(telHref("02 35 98 74 78 (9h-12h)")).toBe("tel:0235987478");
    expect(telHref("02 35 98 74 78 / 06 12 34 56 78")).toBe("tel:0235987478");
    expect(telHref("Billetterie : 02 35 98 74 78")).toBe("tel:0235987478");
  });

  it.each(["voir site", "12", "123456", "02 35 98 74", "1234567890", "02 35 98 74 789"])("has nothing to dial in %j", (phone) => {
    expect(telHref(phone)).toBe("");
  });
});

describe("phoneLink", () => {
  it("splits a phone text around the number it dials", () => {
    expect(phoneLink("02 35 98 74 78 / 06 12 34 56 78")).toEqual({
      before: "",
      number: "02 35 98 74 78",
      after: " / 06 12 34 56 78",
      href: "tel:0235987478",
    });
    expect(phoneLink("Billetterie : +33 (0)2 35 72 31 05 (9h-12h)")).toEqual({
      before: "Billetterie : ",
      number: "+33 (0)2 35 72 31 05",
      after: " (9h-12h)",
      href: "tel:+33235723105",
    });
  });

  it("is null without a number", () => {
    expect(phoneLink("voir site")).toBeNull();
  });
});
