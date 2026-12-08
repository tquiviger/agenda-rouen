import { readFile } from "node:fs/promises";
import type { EventsFile } from "./types";

export const DATA_FILE = "data/events.json";
/** Same content as DATA_FILE, served as open data at /events.json. */
export const PUBLIC_DATA_FILE = "public/events.json";

let loaded: Promise<EventsFile> | null = null;

async function readEvents(): Promise<EventsFile> {
  try {
    return JSON.parse(await readFile(DATA_FILE, "utf8")) as EventsFile;
  } catch (err) {
    throw new Error(`Cannot read ${DATA_FILE}. Run \`npm run data\` first.`, { cause: err });
  }
}

/**
 * Server-only. The file is produced by `npm run data`, which `npm run build` runs first. Read once per build worker,
 * not once per event page; `next dev` reads it on every request, so a new `npm run data` shows without a restart.
 */
export function loadEvents(): Promise<EventsFile> {
  if (process.env.NODE_ENV !== "production") return readEvents();
  loaded ??= readEvents();
  return loaded;
}
