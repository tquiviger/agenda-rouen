import type { SourceName } from "../lib/sources";
import type { Booking, Event, Located, Session, SourceCounts } from "../lib/types";
import type { PublishedHooks } from "./hooks";

/** Event as scraped from a source, before classification. Dates are YYYY-MM-DD. `Located` fields: its place's. */
export interface RawEvent extends Located {
  title: string;
  description: string;
  /**
   * The source's own summary, only when `description` holds a longer text instead. The merge ranks entries and keys
   * series on it, so that text changes no id (see `keyText` in merge.ts), and keeps it for search (`Event.summary`).
   */
  summary?: string;
  date_start: string;
  date_end: string | null;
  /** HH:MM, or "" when unknown. */
  time: string;
  location: string;
  address: string;
  url: string;
  /** Largest image the source offers; the build makes its own smaller variants. */
  image_url: string;
  /** Who the source credits `image_url` to, cleaned by `imageCredit`; absent when it names no one. */
  image_credit?: string;
  source: string;
  /** Category as labeled by the source site, "" when the source has none. */
  raw_category: string;
  sessions?: Session[];
  sessions_until?: string;
  continuous?: boolean;
  /** Absent when the source does not say (see `detectFree`). */
  free?: boolean;
  /** Cleaned by `priceText`; absent when the source gives none. */
  price?: string;
  /** Cleaned by `booking`; absent when the source gives nothing to link to. */
  booking?: Booking;
  /**
   * Place and last day the id is built from, when not `location` and the end: JDS keeps those of its
   * day list, so a detail page answering or failing does not change the id (ICS UID).
   */
  id_basis?: { location: string; end: string };
}

/** Event after merge, still pointing at the source's image. */
export type MergedEvent = Omit<Event, "image_id" | "image_ratio"> & { image_url: string };

/** What the build reuses or checks against from the deployment in production. */
export interface Baseline {
  /** Null when production's counts are unusable: the volume guard is skipped. */
  sources: SourceCounts | null;
  hooks: PublishedHooks;
}

/** The deployment in production, or null when unknown. */
export type BaselineFetcher = () => Promise<Baseline | null>;

export interface Source {
  name: string;
  /** Disabled sources are skipped and do not trip the empty-source guard. */
  enabled: boolean;
  scrape(window: DateWindow): Promise<RawEvent[]>;
}

/** A source whose name has a public label in `SOURCE_LABELS`. */
export type LabeledSource = Source & { name: SourceName };

export interface DateWindow {
  /** First day of the window, in Europe/Paris. */
  today: string;
  days: number;
}
