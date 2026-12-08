import { buildSubscription } from "./ics";
import { CATEGORIES, CATEGORY_LABELS, type Category, type EventsFile } from "./types";

/** "autre" gathers what fits nowhere else: nobody would subscribe to it. */
export const FEED_CATEGORIES: Category[] = CATEGORIES.filter((c) => c !== "autre");

/** Without accents: calendar apps do not all accept them in an address ("cinéma" is "cinema"). */
export const feedSlug = (category: Category): string => category.normalize("NFD").replace(/\p{Diacritic}/gu, "");

export const categoryOfSlug = (slug: string): Category | null =>
  FEED_CATEGORIES.find((c) => feedSlug(c) === slug) ?? null;

export const feedPath = (category: Category): string => `/calendriers/${feedSlug(category)}.ics`;

/** `webcal` opens the calendar app; Google Agenda only takes the https address ("À partir de l'URL"). */
export const feedLinks = (origin: string, category: Category): { webcal: string; https: string } => ({
  webcal: `${origin.replace(/^https?:/, "webcal:")}${feedPath(category)}`,
  https: `${origin}${feedPath(category)}`,
});

export const feedName = (category: Category): string => `Rouen/Sorties · ${CATEGORY_LABELS[category]}`;

/** As of the build (`generated_at`): servers read the feed hours later, it must not depend on that time. */
export const buildCategoryFeed = (file: EventsFile, category: Category): string =>
  buildSubscription(
    file.events.filter((e) => e.category === category),
    new Date(file.generated_at),
    feedName(category),
  );
