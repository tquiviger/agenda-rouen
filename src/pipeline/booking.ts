import type { Booking } from "../lib/types";
import { webUrl } from "../lib/web-url";

/** "…" included. Every event's price is in the home page's payload. */
export const MAX_PRICE_CHARS = 150;

/** JDS writes "NC" (non communiqué) when it has no price. */
const UNKNOWN = /^n\.?\s*c\.?$/i;

/**
 * A source's price text (OpenAgenda `conditions`, JDS "Tarifs"), shown as is: on one line, cut on a word past
 * 150 characters, "" when it gives none. Amounts are not read: `detectFree` does that.
 */
export function priceText(raw: string | null | undefined): string {
  const lines = (raw ?? "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  // A line break between two facts would otherwise run them together ("par séance) 2€ pour…").
  const text = lines.reduce((joined, line) => (!joined ? line : /[.,;:!?|–-]$/u.test(joined) ? `${joined} ${line}` : `${joined}, ${line}`), "");
  if (UNKNOWN.test(text)) return "";
  const chars = [...text];
  if (chars.length <= MAX_PRICE_CHARS) return text;
  const head = chars.slice(0, MAX_PRICE_CHARS - 1).join("");
  const cut = /\s/u.test(chars[MAX_PRICE_CHARS - 1]) ? head : head.replace(/\s+\S*$/u, "");
  return `${cut.replace(/[\s,;:.!?…|–-]+$/u, "")}…`;
}

const MIN_PHONE_DIGITS = 6;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What of a source's booking the fiche can link to (it builds the tel: and mailto: links); undefined when nothing. */
export function booking(raw: { url?: string; phone?: string; email?: string }): Booking | undefined {
  const url = webUrl(raw.url?.trim() ?? "");
  const phone = raw.phone?.trim() ?? "";
  const email = raw.email?.trim() ?? "";
  const valid: Booking = {
    ...(url ? { url } : {}),
    ...((phone.match(/\d/g)?.length ?? 0) >= MIN_PHONE_DIGITS ? { phone } : {}),
    ...(EMAIL.test(email) ? { email } : {}),
  };
  return Object.keys(valid).length ? valid : undefined;
}
