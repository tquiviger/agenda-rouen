/** Ellipsis included: every event's price is in the home page's payload. */
export const MAX_PRICE_CHARS = 150;

/** JDS writes "NC" (non communiqué) when it has no price. */
const NOT_GIVEN = /^n\.?\s*c\.?$/i;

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
  if (NOT_GIVEN.test(text)) return "";
  const chars = [...text];
  if (chars.length <= MAX_PRICE_CHARS) return text;
  const head = chars.slice(0, MAX_PRICE_CHARS - 1).join("");
  // A text without a space in its head (a long URL) is cut mid-word.
  const cut = /\s/u.test(chars[MAX_PRICE_CHARS - 1]) ? head : head.replace(/\s+\S*$/u, "");
  return `${cut.replace(/[\s,;:.!?…|–-]+$/u, "")}…`;
}
