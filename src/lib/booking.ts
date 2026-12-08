import { detectFree } from "../pipeline/free";
import type { Event } from "./types";

/**
 * The fiche's Tarif line: the source's text, led by "Gratuit" when the event is free and the text does not say so
 * ("Sur inscription"), so an event the Gratuit filter shows never hides it; "" when there is nothing to say.
 */
export function priceLabel({ price, free }: Pick<Event, "price" | "free">): string {
  if (!price) return free ? "Gratuit" : "";
  return free && detectFree(price) !== true ? `Gratuit · ${price}` : price;
}

/** A French number: +33 or 0033 (with an optional "(0)"), or 0, then 9 digits in pairs ("02 35 98 74 78"). */
const FRENCH_PHONE = /(?<![\d+])(?:(\+33|0033)\s*(?:\(0\)\s*)?|0)([1-9](?:[\s.-]?\d{2}){4})(?!\d)/;

/**
 * A dialable link for the first French number of a phone text as a source writes it ("02 35 98 74 78 (9h-12h)"),
 * "" when it holds none: digits around it (hours, a second number) are never dialed.
 */
export function telHref(phone: string): string {
  const match = phone.match(FRENCH_PHONE);
  if (!match) return "";
  const [, international, rest] = match;
  return `tel:${international ? "+33" : "0"}${rest.replace(/\D/g, "")}`;
}
