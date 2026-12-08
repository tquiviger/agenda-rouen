/** Lowercase, accents stripped, œ and æ spelled out: "Théâtre" matches "theatre", "Cœur" matches "coeur". */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .trim();
}

/**
 * `normalizeText` with punctuation as a space, so "saint maclou", the words of an event page path, finds "Saint-Maclou".
 * "" for a query made only of punctuation: no search.
 */
export function searchText(text: string): string {
  return normalizeText(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
