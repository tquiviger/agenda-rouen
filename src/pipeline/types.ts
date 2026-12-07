import type { Session } from "../lib/types";

/** Event as scraped from a source, before classification. Dates are YYYY-MM-DD. */
export interface RawEvent {
  title: string;
  description: string;
  date_start: string;
  date_end: string | null;
  /** HH:MM, or "" when unknown. */
  time: string;
  location: string;
  address: string;
  url: string;
  image_url: string;
  /** Small variant (about 200px) for list thumbnails; same as image_url when the source has none. */
  thumb_url: string;
  source: string;
  /** Category as labeled by the source site, "" when the source has none. */
  raw_category: string;
  sessions?: Session[];
  continuous?: boolean;
}

export interface Source {
  name: string;
  /** Disabled sources are skipped and do not trip the empty-source guard. */
  enabled: boolean;
  scrape(window: DateWindow): Promise<RawEvent[]>;
}

export interface DateWindow {
  /** First day of the window, in Europe/Paris. */
  today: string;
  days: number;
}
