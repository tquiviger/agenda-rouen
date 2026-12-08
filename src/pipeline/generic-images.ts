import { normalize } from "./merge";
import type { RawEvent } from "./types";

/** Under this, two or so cards sharing an image are likely one show under different names. */
export const MIN_GENERIC_IMAGE_TITLES = 3;

export interface GenericImagesResult {
  /** The entries, those with a generic image replaced by copies without it. */
  raw: RawEvent[];
  /** Generic images dropped, each JDS media once. */
  images: number;
  /** JDS cards that lost their image. */
  cards: number;
}

/**
 * JDS gives one stock photo per section to events without their own. Such an image is generic when JDS cards with
 * MIN_GENERIC_IMAGE_TITLES different titles carry it; it is blanked so the merged event takes another entry's image
 * (an OpenAgenda copy) or the placeholder. Other sources are left alone: an organizer's festival poster shared by
 * several concerts is the right picture.
 */
export function withoutGenericImages(raw: RawEvent[]): GenericImagesResult {
  const titles = new Map<string, string[]>();
  for (const e of raw) {
    if (e.source !== "jds" || !e.image_url) continue;
    const key = mediaKey(e.image_url);
    titles.set(key, [...(titles.get(key) ?? []), normalize(e.title)]);
  }
  const generic = new Set([...titles].filter(([, t]) => titleBases(t) >= MIN_GENERIC_IMAGE_TITLES).map(([key]) => key));
  const isGeneric = (e: RawEvent) => e.source === "jds" && !!e.image_url && generic.has(mediaKey(e.image_url));
  return {
    raw: raw.map((e) => (isGeneric(e) ? { ...e, image_url: "" } : e)),
    images: generic.size,
    cards: raw.filter(isGeneric).length,
  };
}

/**
 * The day lists give ".../marche-de-noel-2-1143312-260-260.webp", the detail page "...-1200-630.webp": a card whose
 * detail page was not read keeps the list size.
 */
const mediaKey = (url: string) => url.replace(/-\d+-\d+(\.\w+)$/, "$1");

/** "Casse-Noisette" and "Casse-Noisette : ballet" are one show: a title extending another on a word boundary joins it. */
function titleBases(normalized: string[]): number {
  const bases: string[] = [];
  for (const t of [...new Set(normalized)].sort((a, b) => a.length - b.length)) {
    if (!bases.some((b) => t.startsWith(`${b} `))) bases.push(t);
  }
  return bases.length;
}
