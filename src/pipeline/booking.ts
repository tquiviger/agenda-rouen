import { telHref } from "../lib/booking";
import type { Booking } from "../lib/types";
import { webUrl } from "../lib/web-url";

// No "?", "&", "/" or ":": the fiche puts the address in a mailto: link, whose parameters it must not carry.
const EMAIL = /^[\p{L}\p{N}_.+'-]+@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+$/u;

const VALID: Record<keyof Booking, (value: string) => string> = {
  url: webUrl,
  // Kept as written ("02 35 98 74 78 (9h-12h)"): the fiche links only the number in it.
  phone: (v) => (telHref(v) ? v : ""),
  email: (v) => {
    const address = v.replace(/^mailto:/i, "");
    return EMAIL.test(address) ? address : "";
  },
};

/**
 * The first valid value of each kind a source gives, in its order; undefined when none is valid. Links are http(s)
 * only: the fiche builds the tel: and mailto: links itself.
 */
export function booking(candidates: { [K in keyof Booking]?: (string | undefined)[] }): Booking | undefined {
  const found: Booking = {};
  for (const key of Object.keys(VALID) as (keyof Booking)[]) {
    const value = (candidates[key] ?? []).map((v) => VALID[key](v?.trim() ?? "")).find(Boolean);
    if (value) found[key] = value;
  }
  return Object.keys(found).length ? found : undefined;
}
