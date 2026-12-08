import { normalizeText } from "./text";
import type { Event } from "./types";

const SAYS_FREE = /\b(?:gratuit|entree libre|acces libre|libre acces)/;

/**
 * The fiche's Tarif line: the source's text, led by "Gratuit" when the event is free and the text never says it
 * ("Sur inscription"), so an event the Gratuit filter shows never hides it; "" when there is nothing to say.
 */
export function priceLabel({ price, free }: Pick<Event, "price" | "free">): string {
  if (!price) return free ? "Gratuit" : "";
  return free && !SAYS_FREE.test(normalizeText(price)) ? `Gratuit · ${price}` : price;
}

/**
 * A French number in any grouping: +33 or 0033 (with an optional "(0)"), or 0, then 9 digits, with spaces, dots or
 * dashes anywhere between them ("0 800 12 34 56", "02 35 987 478").
 */
const FRENCH_PHONE = /(?<![\d+])(?:(\+33|0033)[\s.-]*(?:\(0\)[\s.-]*)?|0[\s.-]*)([1-9](?:[\s.-]*\d){8})(?!\d)/;

/**
 * The first French number of a phone text as a source writes it ("02 35 98 74 78 / 06 12 34 56 78"), with the text
 * around it, which is shown but never dialed; null when it holds none.
 */
export function phoneLink(phone: string): { before: string; number: string; after: string; href: string } | null {
  const match = FRENCH_PHONE.exec(phone);
  if (!match) return null;
  const [number, international, rest] = match;
  return {
    before: phone.slice(0, match.index),
    number,
    after: phone.slice(match.index + number.length),
    href: `tel:${international ? "+33" : "0"}${rest.replace(/\D/g, "")}`,
  };
}

/** The tel: link of the first French number of a phone text, "" when it holds none. */
export const telHref = (phone: string): string => phoneLink(phone)?.href ?? "";
