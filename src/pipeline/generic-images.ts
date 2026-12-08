import { isSubtitled, normalize } from "./merge";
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
    titles.set(key, [...(titles.get(key) ?? []), e.title]);
  }
  const generic = new Set([...titles].filter(([, t]) => titleBases(t) >= MIN_GENERIC_IMAGE_TITLES).map(([key]) => key));
  const isGeneric = (e: RawEvent) => e.source === "jds" && !!e.image_url && generic.has(mediaKey(e.image_url));
  return {
    raw: raw.map((e) => (isGeneric(e) ? withoutImage(e) : e)),
    images: generic.size,
    cards: raw.filter(isGeneric).length,
  };
}

function withoutImage(e: RawEvent): RawEvent {
  const copy = { ...e, image_url: "" };
  delete copy.image_credit;
  return copy;
}

/**
 * The day lists give ".../marche-de-noel-2-1143312-260-260.webp", the detail page "...-1200-630.webp": a card whose
 * detail page was not read keeps the list size.
 */
const mediaKey = (url: string) => url.replace(/-\d+-\d+(\.\w+)$/, "$1");

/**
 * Titles count once when they normalize alike, or when one adds a subtitle to another as merge reads it
 * ("Casse-Noisette : ballet"); "Marché de Noël" and "Marché de Noël de Butot" are two markets.
 */
function titleBases(titles: string[]): number {
  const byKey = new Map(titles.map((t) => [normalize(t), t]));
  const bases: string[] = [];
  for (const t of [...byKey.values()].sort((a, b) => normalize(a).length - normalize(b).length)) {
    if (!bases.some((b) => isSubtitled(t, b))) bases.push(t);
  }
  return bases.length;
}
