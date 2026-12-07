import type { RawEvent } from "./types";

export function rawEvent(overrides: Partial<RawEvent> = {}): RawEvent {
  return {
    title: "Concert",
    description: "",
    date_start: "2026-12-12",
    date_end: null,
    time: "",
    location: "",
    address: "",
    url: "",
    image_url: "",
    thumb_url: "",
    source: "jds",
    raw_category: "",
    ...overrides,
  };
}
