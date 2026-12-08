import { describe, expect, it } from "vitest";
import { cardHook, descriptionStart, HOOK_MAX_WORDS } from "./hook";

describe("descriptionStart", () => {
  it("keeps a short description whole", () => {
    expect(descriptionStart("Un concert de jazz au Hangar 23.", "Jazz")).toBe("Un concert de jazz au Hangar 23.");
  });

  it("stops at the end of the first sentence", () => {
    expect(descriptionStart("Trio de jazz manouche. Entrée libre dans la limite des places.", "Jazz")).toBe(
      "Trio de jazz manouche.",
    );
  });

  it(`cuts a long first sentence at ${HOOK_MAX_WORDS} words, with an ellipsis`, () => {
    const words = Array.from({ length: 30 }, (_, i) => `mot${i}`);
    const start = descriptionStart(words.join(" "), "Titre");
    expect(start).toBe(`${words.slice(0, HOOK_MAX_WORDS).join(" ")}…`);
  });

  it("drops trailing punctuation before the ellipsis and squashes whitespace", () => {
    const text = "Un  deux, trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze, seize dix-sept";
    expect(descriptionStart(text, "Titre")).toBe("Un deux, trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze…");
  });

  it("does not end a sentence at an initial or an abbreviation", () => {
    expect(descriptionStart("Avec M. Dupont au piano, le trio joue du jazz. Entrée libre.", "Jazz")).toBe(
      "Avec M. Dupont au piano, le trio joue du jazz.",
    );
    expect(descriptionStart("Le chœur chante J.-S. Bach à St. Sever. Entrée libre.", "Bach")).toBe(
      "Le chœur chante J.-S. Bach à St. Sever.",
    );
    expect(descriptionStart("Récital de Mme. Durand. Entrée libre.", "Récital")).toBe("Récital de Mme. Durand.");
  });

  it("ends a sentence at a question or exclamation mark after a space, as French writes it", () => {
    expect(descriptionStart("Que peut-on faire des plumes ? À travers ce film, les oiseaux racontent leur histoire.", "Film")).toBe(
      "Que peut-on faire des plumes ?",
    );
    expect(descriptionStart("Bienvenue au marché\u00a0! Venez goûter les produits locaux.", "Marché")).toBe("Bienvenue au marché !");
  });

  it("joins a first sentence of under 3 words to the next one", () => {
    expect(descriptionStart("Durée 1h15. Le trio joue ses compositions. Entrée libre.", "Jazz")).toBe(
      "Durée 1h15. Le trio joue ses compositions.",
    );
  });

  it("skips a first sentence that repeats the title", () => {
    expect(
      descriptionStart("Robinson Khoury. Le tromboniste présente son nouvel album. Durée 1h15.", "Robinson Khoury"),
    ).toBe("Le tromboniste présente son nouvel album.");
    expect(descriptionStart("Robinson Khoury.", "Robinson Khoury")).toBe("");
  });

  it("gives nothing for an empty description or one that repeats the title", () => {
    expect(descriptionStart("  ", "Titre")).toBe("");
    expect(descriptionStart("Le Lac des cygnes", "Le lac des Cygnes")).toBe("");
  });
});

describe("cardHook", () => {
  it("prefers the hook written at build", () => {
    expect(cardHook({ title: "Jazz", description: "Trio de jazz.", hook: "Trois musiciens, une soirée." })).toBe(
      "Trois musiciens, une soirée.",
    );
  });

  it("falls back on the start of the description", () => {
    expect(cardHook({ title: "Jazz", description: "Trio de jazz. Entrée libre." })).toBe("Trio de jazz.");
  });
});
