import { normalizeText } from "../lib/agenda";

const FREE = /\b(?:gratuit(?:e|s|es|ement)?|entree libre|acces libre|libre acces|non payant(?:e|s|es)?)\b/g;
const PRICE = /(\d+(?:[.,]\d+)?)\s*(?:€|euros?\b)|€\s*(\d+(?:[.,]\d+)?)/g;
const PAID = /(?<!\bnon )\bpayant/;
/** Splits a label into facts, keeping decimals ("7.50 €", "2,50 €") whole. */
const PART_SEPARATOR = /([;|\n–\u2014]|[.,](?=\s|$)|\s-\s)/;
/** A fact about something else than entry: its price or "gratuit" says nothing of the event's. */
const NOT_ENTRY =
  /\b(?:parking|catalogues?|vestiaires?|consommations?|boissons?|buvette|restauration|repas|bar|adhesion|cotisation)\b/;
/**
 * A restriction is looked for after a free mention up to the end of its sentence part, parentheses and
 * " - " included ("Gratuit (moins de 12 ans)", "Gratuit - réservé aux adhérents"), and before it back to
 * the previous separator ("Enfants : gratuit"). " - " ends the part before: long labels chain unrelated
 * facts with it ("(dès 3 ans) - Durée : 30 min - Gratuit").
 */
const AFTER_END = /[,;.|\n–\u2014]/;
const BEFORE_START = /[,;.|\n–\u2014]|\s-\s/g;
/** Who or when a free mention is restricted to. Not restrictions: "pour tous", age advice ("dès 3 ans"), opening days ("du mardi au dimanche"). */
const RESTRICTION = new RegExp(
  [
    "\\bpour (?!tou(?:s|t|te|tes)\\b)",
    "\\bmoins\\b",
    "(?<!\\ba partir de |\\bdes )\\b\\d+\\s*ans\\b",
    "\\b(?:enfants?|adherent|etudiant|jeunes?\\b|scolaires?\\b|abonne|membres?\\b|demandeurs?\\b|chomeurs?\\b)",
    "\\b(?:beneficiaires?|habitants?|residents?|titulaires?)\\b",
    "\\b(?:sauf|premiers?|1er|reservee?s?)\\b",
    "(?<!\\b(?:inscription|reservation|obligatoire) )\\b(?:seulement|uniquement)\\b",
    "\\bsous conditions?\\b",
    "(?<!\\b(?:du|au) )\\b(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?\\b",
  ].join("|"),
);

/**
 * Whether a price label (OpenAgenda `conditions`, JDS "Tarifs") says the event is free: true for a free
 * mention for everyone, false for a non-zero entry price or "payant" (a price beats "gratuit pour les
 * moins de 12 ans"), null otherwise, including free for some only without a price, "prix libre" and "au
 * chapeau". Registration or booking does not make a free event partial.
 */
export function detectFree(label: string): boolean | null {
  const text = normalizeText(label.replace(/[  ]/g, " "))
    .split(PART_SEPARATOR)
    .map((part, i) => (i % 2 === 0 && NOT_ENTRY.test(part) ? "" : part))
    .join("");
  const prices = [...text.matchAll(PRICE)].map((m) => Number((m[1] ?? m[2]).replace(",", ".")));
  if (prices.some((p) => p > 0) || PAID.test(text)) return false;
  const mentions = [...text.matchAll(FREE)];
  if (mentions.length === 0) return null;
  const forEveryone = mentions.some((m) => {
    const before = text.slice(0, m.index);
    const partStart = Math.max(0, ...[...before.matchAll(BEFORE_START)].map((s) => s.index + s[0].length));
    const after = text.slice(m.index + m[0].length).split(AFTER_END)[0];
    return !RESTRICTION.test(before.slice(partStart)) && !RESTRICTION.test(after);
  });
  return forEveryone ? true : null;
}
