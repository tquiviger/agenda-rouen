// "Crédit photo :", "Photo :" or a "©", any number of times: the site writes its own "©" before the name.
const LEADING_LABELS = /^(?:\s*(?:©|(?:cr[ée]dits?(?:\s+photos?)?|photos?)\s*:))+\s*/iu;

/** The name a source credits its image to, without its label; "" when it gives none. */
export function imageCredit(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim().replace(LEADING_LABELS, "");
}
