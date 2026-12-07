export type Category =
  | "musique"
  | "spectacles"
  | "sport"
  | "expositions"
  | "cinéma"
  | "festival"
  | "ateliers"
  | "famille"
  | "vie-nocturne"
  | "autre";

export interface Event {
  id: string;
  title: string;
  description: string;
  date_start: string;
  date_end: string | null;
  time: string;
  location: string;
  address: string;
  category: Category;
  urls: string[];
  /** Id of the image copied at build (src/lib/images.ts), "" when there is none or the copy failed. */
  image_id: string;
  sources: string[];
}

export interface EventsFile {
  generated_at: string;
  /** Raw event count per source, before dedup. */
  sources: Record<string, number>;
  events: Event[];
}

export const CATEGORIES: Category[] = [
  "musique",
  "spectacles",
  "sport",
  "expositions",
  "cinéma",
  "festival",
  "ateliers",
  "famille",
  "vie-nocturne",
  "autre",
];

export const CATEGORY_LABELS: Record<Category, string> = {
  musique: "Musique",
  spectacles: "Scène",
  sport: "Sport",
  expositions: "Expos",
  "cinéma": "Ciné",
  festival: "Festif",
  ateliers: "Ateliers",
  famille: "En famille",
  "vie-nocturne": "La nuit",
  autre: "Autre",
};
