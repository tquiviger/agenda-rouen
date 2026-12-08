import type { Event } from "./types";

/** Shared by the prompt, the validation of its answers and the fallback. */
export const HOOK_MAX_WORDS = 15;

export const squash = (text: string): string => text.replace(/\s+/g, " ").trim();
/** Case, accents and punctuation ignored. */
export const comparable = (text: string): string =>
  squash(text.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ")).toLowerCase();

/**
 * Fallback hook: the first sentence of the description, cut at HOOK_MAX_WORDS words.
 * "" when there is nothing to add to the title.
 */
export function descriptionStart(description: string, title: string): string {
  const text = squash(description);
  if (!text || comparable(text) === comparable(title)) return "";
  const sentence = text.match(/^.+?[.!?…](?=\s|$)/u)?.[0] ?? text;
  const words = sentence.split(" ");
  if (words.length <= HOOK_MAX_WORDS) return sentence;
  return `${words.slice(0, HOOK_MAX_WORDS).join(" ").replace(/[\s,;:.–-]+$/u, "")}…`;
}

/** What a hero or carousel card shows under the title. */
export function cardHook(event: Pick<Event, "title" | "description" | "hook">): string {
  return event.hook || descriptionStart(event.description, event.title);
}
