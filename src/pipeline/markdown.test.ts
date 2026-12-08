import { describe, expect, it } from "vitest";
import { markdownToText } from "./markdown";

describe("markdownToText", () => {
  it("turns a link into its text", () => {
    expect(markdownToText("Tout le programme sur [le site du festival](https://www.automnecurieux.fr/)")).toBe(
      "Tout le programme sur le site du festival",
    );
  });

  it("drops images, which a page without third-party images cannot show", () => {
    expect(markdownToText("![Affiche du spectacle](https://img.fr/a.jpg)\n\nUn spectacle.")).toBe("Un spectacle.");
  });

  it("drops bold and heading marks, keeping their text", () => {
    expect(markdownToText("### **Impact : la biodiversité en questions**\n\nPlus d’1 million d’espèces sont en **danger d’extinction**.")).toBe(
      "Impact : la biodiversité en questions\n\nPlus d’1 million d’espèces sont en danger d’extinction.",
    );
  });

  it("drops bold marks written with underscores", () => {
    expect(markdownToText("Un spectacle __interactif__, pour tous.")).toBe("Un spectacle interactif, pour tous.");
  });

  it("turns each list item into a line", () => {
    expect(markdownToText("*   Lundi 7 décembre à 19h : premier soir.\n*   Mardi 8 décembre à 19h : la magie continue !\n- Mercredi 9 décembre à 19h : final.")).toBe(
      "Lundi 7 décembre à 19h : premier soir.\nMardi 8 décembre à 19h : la magie continue !\nMercredi 9 décembre à 19h : final.",
    );
  });

  it("keeps line and paragraph breaks, without the spaces around them", () => {
    expect(markdownToText("À partir de 6 ans  \nNombre de places limité.  \nDurée : 60 min\n\n\n\nProgramme complet au Refuge givré.  \n")).toBe(
      "À partir de 6 ans\nNombre de places limité.\nDurée : 60 min\n\nProgramme complet au Refuge givré.",
    );
  });

  it("drops italic marks, but not the underscores inside a word", () => {
    expect(markdownToText("Un célèbre _Carnaval_, au réseau _**Jardinons !**_\n_Inscription à partir du 22 juin._ Écrire à atelier_bois@rouen.fr")).toBe(
      "Un célèbre Carnaval, au réseau Jardinons !\nInscription à partir du 22 juin. Écrire à atelier_bois@rouen.fr",
    );
  });

  it("keeps escaped characters as they are, without their backslash", () => {
    expect(markdownToText("\\- Mercredi 9 décembre\n\\- Vendredi 11 décembre\nDu GIEC\\* normand, \\*\\*pas en gras\\*\\*, C:\\\\temp\n_\\- - -_")).toBe(
      "- Mercredi 9 décembre\n- Vendredi 11 décembre\nDu GIEC* normand, **pas en gras**, C:\\temp\n- - -",
    );
  });

  it("decodes HTML entities, a non-breaking space staying one", () => {
    expect(markdownToText("Tom &amp; Jerry à l&#39;atelier, &lt;gratuit&gt;&nbsp;!")).toBe("Tom & Jerry à l'atelier, <gratuit>\u00a0!");
  });
});
