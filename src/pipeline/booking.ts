import type { Booking } from "../lib/types";
import { webUrl } from "../lib/web-url";

const MIN_PHONE_DIGITS = 6;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const VALID: Record<keyof Booking, (value: string) => string> = {
  url: webUrl,
  phone: (v) => ((v.match(/\d/g)?.length ?? 0) >= MIN_PHONE_DIGITS ? v : ""),
  email: (v) => (EMAIL.test(v) ? v : ""),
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
