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
  image_url: string;
  thumb_url: string;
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

/** `hue` is an OKLCH hue; `muted` lowers chroma for the neutral "autre" category. */
export const CATEGORY_CONFIG: Record<Category, { label: string; hue: number; muted?: boolean }> = {
  musique: { label: "Musique", hue: 45 },
  spectacles: { label: "Spectacles", hue: 355 },
  sport: { label: "Sport", hue: 150 },
  expositions: { label: "Expositions", hue: 300 },
  "cinéma": { label: "Cinéma", hue: 20 },
  festival: { label: "Festival", hue: 85 },
  ateliers: { label: "Ateliers", hue: 220 },
  famille: { label: "Famille", hue: 180 },
  "vie-nocturne": { label: "Vie nocturne", hue: 275 },
  autre: { label: "Autre", hue: 250, muted: true },
};
