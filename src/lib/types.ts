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

/** Event ids: the first hex characters of a SHA-256 (`shortHash` in src/pipeline/merge.ts). Event page paths end with one. */
export const EVENT_ID_LENGTH = 16;
export const EVENT_ID = new RegExp(`^[0-9a-f]{${EVENT_ID_LENGTH}}$`);

/** Part of the territory a place is in (see GLOSSARY.md); the same values are used in the URL. */
export type Sector = "rive-droite" | "rive-gauche" | "metropole" | "hors-metropole";

export const SECTORS: Sector[] = ["rive-droite", "rive-gauche", "metropole", "hors-metropole"];

export const SECTOR_LABELS: Record<Sector, string> = {
  "rive-droite": "Rouen rive droite",
  "rive-gauche": "Rouen rive gauche",
  metropole: "Métropole",
  "hors-metropole": "Hors métropole",
};

/** Where a place is, computed at build. Each field is absent when unknown. */
export interface Located {
  /** WGS 84, rounded to 5 decimals (about 1 m). */
  lat?: number;
  lng?: number;
  sector?: Sector;
}

/** A dated slot of an event, in Paris time. `end` earlier than `start` means it ends after midnight. */
export interface Session extends Located {
  date: string;
  start: string;
  end: string;
  /** Day `end` falls on, only when it differs from `date` (kept off same-day sessions to spare page weight). */
  end_date?: string;
  /** Place of a series session held elsewhere than the event's `location`, kept off the others to spare page weight. */
  location?: string;
  /** Address of that place, "" when the source gives none; set only with `location`, like the `Located` fields. */
  address?: string;
}

/** How to book or register, as the source gives it; each field absent when unknown or invalid. */
export interface Booking {
  /** An http(s) link, the fiche's main button. */
  url?: string;
  phone?: string;
  email?: string;
}

/** Where an event or one of its sessions takes place. */
export interface Place extends Located {
  location: string;
  address: string;
}

/** `Located` fields: those of its main place. */
export interface Event extends Located {
  id: string;
  title: string;
  description: string;
  /**
   * The source's summary, when a longer description replaced it without containing it: searched, never shown. It
   * often names a festival or season ("Rouen Givrée") that visitors search for.
   */
  summary?: string;
  date_start: string;
  date_end: string | null;
  time: string;
  location: string;
  address: string;
  category: Category;
  urls: string[];
  /** Id of the image copied at build (src/lib/images.ts), "" when there is none or the copy failed. */
  image_id: string;
  /** Width / height of that image, to 2 decimals (src/lib/images.ts says how it is shown); absent without image or when unread. */
  image_ratio?: number;
  /** Who the source credits that image to, shown as "© …" under it on the fiche; absent when unknown or without image. */
  image_credit?: string;
  sources: string[];
  /** Sessions within the window, when the source lists them (OpenAgenda). */
  sessions?: Session[];
  /** Last day `sessions` covers (the window end): past it, an event's sessions are unknown. */
  sessions_until?: string;
  /** Computed at build time; absent when the source gives no sessions (see `isContinuous`). */
  continuous?: boolean;
  /** True free for everyone, false priced; absent when unknown or when the sources disagree. */
  free?: boolean;
  /** The source's price text, cleaned by `priceText`; absent when it gives none. */
  price?: string;
  /** Each part from the first source entry that gives it: see `priceAndBooking` in src/pipeline/merge.ts. */
  booking?: Booking;
  /** Editorial line written at build for events that may be featured (src/pipeline/hooks.ts); absent otherwise. */
  hook?: string;
  /** Short hash of the description the hook was written from: the next build reuses the hook while it matches. */
  hook_key?: string;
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
