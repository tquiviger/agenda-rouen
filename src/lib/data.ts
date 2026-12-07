import { readFile } from "node:fs/promises";
import type { EventsFile } from "./types";

export const DATA_FILE = "data/events.json";
/** Same content as DATA_FILE, served as open data at /events.json. */
export const PUBLIC_DATA_FILE = "public/events.json";

/** Server-only. The file is produced by `npm run data`, which `npm run build` runs first. */
export async function loadEvents(): Promise<EventsFile> {
  try {
    return JSON.parse(await readFile(DATA_FILE, "utf8")) as EventsFile;
  } catch (err) {
    throw new Error(`Cannot read ${DATA_FILE}. Run \`npm run data\` first.`, { cause: err });
  }
}
