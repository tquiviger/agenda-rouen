/** A dialable link for a phone as a source writes it: the "(0)" of "+33 (0)2…" is not dialed. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/\(0\)/g, "").replace(/[^\d+]/g, "")}`;
}
