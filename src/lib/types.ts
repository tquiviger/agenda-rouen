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

/** A dated slot of an event, in Paris time. `end` earlier than `start` means it ends after midnight. */
export interface Session {
  date: string;
  start: string;
  end: string;
  /** Day `end` falls on, only when it differs from `date` (kept off same-day sessions to spare page weight). */
  end_date?: string;
  /** Place of a series session held elsewhere than the event's `location`, kept off the others to spare page weight. */
  location?: string;
  /** Address of that place, "" when the source gives none; set only with `location`. */
  address?: string;
}

/** Where an event or one of its sessions takes place. */
export interface Place {
  location: string;
  address: string;
}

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
  /** Sessions within the window, when the source lists them (OpenAgenda). */
  sessions?: Session[];
  /** Last day `sessions` covers (the window end): past it, an event's sessions are unknown. */
  sessions_until?: string;
  /** Computed at build time; absent when the source gives no sessions (see `isContinuous`). */
  continuous?: boolean;
  /** True free for everyone, false priced; absent when unknown or when the sources disagree. */
  free?: boolean;
}

/** Raw event count per source name, before dedup. */
export type SourceCounts = Record<string, number>;

export interface EventsFile {
  generated_at: string;
  sources: SourceCounts;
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
