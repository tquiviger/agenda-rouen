const FREE = /\b(?:gratuit(?:e|s|es|ement)?|entree libre|acces libre|libre acces)\b/g;
const PRICE = /(\d+(?:[.,]\d+)?)\s*(?:€|euros?\b)|€\s*(\d+(?:[.,]\d+)?)/g;
/** What follows a free mention up to the end of its clause ("gratuit pour les moins de 12 ans, sur inscription"). */
const CLAUSE_END = /[,;.|()\n–\u2014]|\s-\s/;
/** Who or when a free mention is restricted to; "pour tous" is not a restriction. */
const RESTRICTION =
  /\bpour (?!tou[st]\b|toutes\b)|\bmoins\b|\d+\s*ans\b|\benfants?\b|\badherent|\betudiant|\bjeunes?\b|\bscolaires?\b|\babonne|\bmembres?\b|\bdemandeurs?\b|\bchomeurs?\b|\bbeneficiaires?\b|\bhabitants?\b|\bresidents?\b|\btitulaires?\b|\bsauf\b|\bpremiers?\b|\b1er\b|\bseulement\b|\buniquement\b/;

/**
 * Whether a price label (OpenAgenda `conditions`, JDS "Tarifs") says the event is free: true for a free
 * mention for everyone, false for a non-zero price or "payant" (a price beats "gratuit pour les moins de
 * 12 ans"), null otherwise, including free for some only without a price, "prix libre" and "au chapeau".
 * Registration or booking does not make a free event partial.
 */
export function detectFree(label: string): boolean | null {
  const text = label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[  ]/g, " ")
    .toLowerCase();
  const prices = [...text.matchAll(PRICE)].map((m) => Number((m[1] ?? m[2]).replace(",", ".")));
  if (prices.some((p) => p > 0) || /\bpayant/.test(text)) return false;
  const mentions = [...text.matchAll(FREE)];
  if (mentions.length === 0) return null;
  const forEveryone = mentions.some((m) => !RESTRICTION.test(text.slice(m.index + m[0].length).split(CLAUSE_END)[0]));
  return forEveryone ? true : null;
}
