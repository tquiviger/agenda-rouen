import type { Event } from "./types";

/** Shared by the prompt, the validation of its answers and the fallback. */
export const HOOK_MAX_WORDS = 15;

export const squash = (text: string): string => text.replace(/\s+/g, " ").trim();
/** Case, accents and punctuation ignored. */
export const comparable = (text: string): string =>
  squash(text.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ")).toLowerCase();

/** Short words a dot does not end a sentence after; one- and two-letter words (M., J.-S., St.) never do either. */
const ABBREVIATIONS = new Set(["mme", "mlle", "mgr", "ste", "cie", "env"]);

/**
 * Splits at a sentence end: `.`, `!`, `?` or `…` after a word of 3+ letters or a number, then an uppercase
 * letter, a digit or a quote, or the end of the text. French puts a space, often a no-break one, before `!` and `?`:
 * such a mark ends a sentence too, unless `frenchSpacing` is false.
 */
export function sentences(text: string, { frenchSpacing = true } = {}): string[] {
  const result: string[] = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?…]+(?=\s+["«“\p{Lu}\p{N}]|\s*$)/gu)) {
    const [, word = "", space = ""] = text.slice(start, m.index).match(/([\p{L}\p{N}]+)([ \u00a0\u202f]?)$/u) ?? [];
    if (space && !(frenchSpacing && /^[!?]/.test(m[0]))) continue;
    const isEnd = /^\p{N}+$/u.test(word) || (word.length >= 3 && !ABBREVIATIONS.has(word.toLowerCase()));
    if (!isEnd) continue;
    const end = m.index + m[0].length;
    result.push(text.slice(start, end).trim());
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) result.push(rest);
  return result;
}

/** Under this, a first sentence ("Durée 1h15.") is joined to the next. */
const MIN_SENTENCE_WORDS = 3;

/**
 * Fallback hook: the first sentence of the description, cut at HOOK_MAX_WORDS words. A first sentence that
 * repeats the title is skipped. "" when there is nothing to add to the title.
 */
export function descriptionStart(description: string, title: string): string {
  const parts = sentences(squash(description));
  if (parts.length && comparable(parts[0]) === comparable(title)) parts.shift();
  let sentence = parts.shift() ?? "";
  while (parts.length && sentence.split(" ").length < MIN_SENTENCE_WORDS) sentence += ` ${parts.shift()}`;
  const words = sentence.split(" ");
  if (words.length <= HOOK_MAX_WORDS) return sentence;
  return `${words.slice(0, HOOK_MAX_WORDS).join(" ").replace(/[\s,;:.–-]+$/u, "")}…`;
}

/** What a hero or carousel card shows under the title. */
export function cardHook(event: Pick<Event, "title" | "description" | "hook">): string {
  return event.hook || descriptionStart(event.description, event.title);
}
