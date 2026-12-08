const MAX_SLUG_LENGTH = 60;

/** Lowercase words without accents joined by hyphens, cut at a word within 60 characters; "" without letters or digits. */
export function slugify(text: string): string {
  const full = text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (full.length <= MAX_SLUG_LENGTH) return full;
  const cut = full.slice(0, MAX_SLUG_LENGTH + 1);
  // A first word longer than the limit is cut inside it.
  return cut.includes("-") ? cut.slice(0, cut.lastIndexOf("-")) : full.slice(0, MAX_SLUG_LENGTH);
}

export function downloadIcs(content: string, name: string): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: `${name}.ics` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
