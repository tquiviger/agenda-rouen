import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Located } from "../lib/types";
import { fetchWithRetry } from "./http";
import { locatedFields, normalizeName, postalDigits, roundCoordinate, sectorOf } from "./places";
import type { MergedEvent } from "./types";

/** What the geocoding of an address keeps: no position when only the commune is known. */
export interface GeocodedPlace {
  lat?: number;
  lng?: number;
  insee: string;
  /** "" when only the commune is known and the address writes none. */
  postalCode: string;
}

export interface GeocodeResult {
  /** Address, as passed → what it geocodes to, for each address found. */
  places: Map<string, GeocodedPlace>;
  /** Addresses the service answered for, without a match good enough. */
  notFound: string[];
  /** "address: reason" for each address the service failed on, after retries. */
  failures: string[];
}

export type Geocoder = (addresses: string[]) => Promise<GeocodeResult>;

export interface GeocoderOptions {
  /** JSON file kept between builds. */
  cacheFile: string;
  fetch?: (url: string) => Promise<Response>;
}

/** IGN Géoplateforme, which replaced api-adresse.data.gouv.fr (sunset January 2026). Free, no key, 50 requests/s. */
const SEARCH_URL = "https://data.geopf.fr/geocodage/search";

/** Below this, the service guesses (a nearby street name, a homonym). */
export const MIN_SCORE = 0.5;

/** Well under the service's 50 requests per second. */
const CONCURRENCY = 5;
const GEOCODE_TIMEOUT_MS = 15_000;

/** Bumped when what an entry means changes, so older entries are asked again. */
const CACHE_VERSION = 1;

/** "76000 Rouen", "76 000 Rouen", "76037 Rouen Cedex 1", "Rouen": a town, maybe a postal code, no street. */
const STREETLESS = /^\s*(\d{2} ?\d{3}\s+)?[^\d,]+?(\s+cedex(\s+\d+)?)?\s*$/i;

type Feature = {
  geometry?: { coordinates?: [number, number] };
  properties?: { score?: number; type?: string; citycode?: string; postcode?: string; city?: string };
};

export function geoplateformeGeocoder({
  cacheFile,
  fetch = (url) => fetchWithRetry(url, { timeoutMs: GEOCODE_TIMEOUT_MS }),
}: GeocoderOptions): Geocoder {
  return async (addresses) => {
    const started = Date.now();
    const cache = await readCache(cacheFile);
    const keys = [...new Set(addresses.map(cacheKey))];
    const known = new Map<string, GeocodedPlace>();
    const notFoundKeys = new Set<string>();
    const failedKeys = new Map<string, string>();
    const toAsk = keys.filter((key) => {
      const cached = cache[key];
      if (cached) known.set(key, cached);
      return !cached;
    });
    // One address per key: its first spelling.
    const spelling = new Map<string, string>(addresses.map((a): [string, string] => [cacheKey(a), a]).reverse());

    let next = 0;
    const worker = async () => {
      while (next < toAsk.length) {
        const key = toAsk[next++];
        try {
          const place = await geocode(spelling.get(key)!);
          if (place) known.set(key, place);
          else notFoundKeys.add(key);
        } catch (err) {
          failedKeys.set(key, err instanceof Error ? err.message : String(err));
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    // Only this build's addresses: the cache does not grow day after day.
    await writeCache(cacheFile, Object.fromEntries(known));

    const places = new Map<string, GeocodedPlace>();
    for (const a of addresses) {
      const place = known.get(cacheKey(a));
      if (place) places.set(a, place);
    }
    const notFound = [...notFoundKeys].map((key) => spelling.get(key)!);
    const failures = [...failedKeys].map(([key, reason]) => `${spelling.get(key)}: ${reason}`);
    console.log(
      `Geocoding: ${keys.length} addresses (${keys.length - toAsk.length} from cache, ${toAsk.length} asked), ` +
        `${notFound.length} not found, ${failures.length} failed in ${Date.now() - started} ms`,
    );
    return { places, notFound, failures };
  };

  async function geocode(address: string): Promise<GeocodedPlace | null> {
    const url = new URL(SEARCH_URL);
    url.searchParams.set("q", address);
    url.searchParams.set("index", "address");
    url.searchParams.set("limit", "1");
    // Without a street, the address index answers some street of the town at a fair score.
    if (STREETLESS.test(address)) url.searchParams.set("type", "municipality");
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { features?: Feature[] };
    return toPlace(address, body.features?.[0]);
  }
}

function toPlace(address: string, feature: Feature | undefined): GeocodedPlace | null {
  const props = feature?.properties;
  const coordinates = feature?.geometry?.coordinates;
  if (!props?.citycode || !props.postcode || (props.score ?? 0) < MIN_SCORE || !inSameCommune(address, props)) return null;
  // A town centre would mislead the map and the distance sort; its commune is enough for the sector.
  if (props.type === "municipality" || !coordinates) {
    // The service answers the town's main postal code: in Rouen, that would pick a bank the address does not say.
    return { insee: props.citycode, postalCode: writtenPostalCode(address) ?? "" };
  }
  const [lng, lat] = coordinates;
  return { lat: roundCoordinate(lat), lng: roundCoordinate(lng), insee: props.citycode, postalCode: props.postcode };
}

/**
 * A venue name the service does not know matches a homonym anywhere ("Salle polyvalente, 76000 Rouen" gives a
 * lieu-dit of Baromesnil). Same postal code or same town name, since Rouen venues are often written 76000 for 76100.
 * Without a written postal code (rare on JDS, which writes "street, postal code town"), the score alone decides.
 */
function inSameCommune(address: string, { postcode, city }: { postcode?: string; city?: string }): boolean {
  const written = writtenPostalCode(address);
  if (!written) return true;
  return written === postcode || writtenTown(address) === normalizeName(city ?? "");
}

const writtenPostalCode = (address: string) => postalDigits(address) || undefined;

/** The words after the last postal code: "Mont-Saint-Aignan" must not match an answer in Saint-Aignan. */
const writtenTown = (address: string) => normalizeName(address.split(/\b\d{2} ?\d{3}\b/).at(-1) ?? "");

const cacheKey = normalizeName;

type Cache = Record<string, GeocodedPlace>;

/** A missing or unreadable cache is an empty one: everything is asked again. */
async function readCache(file: string): Promise<Cache> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as { version?: number; places?: Cache };
    return parsed.version === CACHE_VERSION && parsed.places ? parsed.places : {};
  } catch {
    return {};
  }
}

/** Renamed into place, so an interrupted build leaves the previous cache whole. */
async function writeCache(file: string, places: Cache): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify({ version: CACHE_VERSION, places }));
  await rename(tmp, file);
}

/** An event or a session, with the address of its place. */
type Addressed = Located & { address?: string };

const needsGeocoding = (place: Addressed) => place.lat === undefined && !!place.address?.trim();

/** Addresses of the places without position: events' own, and those of sessions held elsewhere. */
export function addressesToGeocode(events: MergedEvent[]): string[] {
  const addresses = events.flatMap((e) => [
    ...(needsGeocoding(e) ? [e.address] : []),
    ...(e.sessions ?? []).filter((s) => s.location !== undefined && needsGeocoding(s)).map((s) => s.address!),
  ]);
  return [...new Set(addresses)];
}

/** Places without position get the geocoded one; a sector already known (OpenAgenda's commune) is kept. */
export function withGeocodedPlaces(events: MergedEvent[], places: Map<string, GeocodedPlace>): MergedEvent[] {
  const locate = <T extends Addressed>(place: T): T => {
    const found = needsGeocoding(place) ? places.get(place.address!) : undefined;
    if (!found) return place;
    return { ...place, ...locatedFields({ lat: found.lat, lng: found.lng, sector: place.sector ?? sectorOf(found) }) };
  };
  return events.map((e) => {
    const located = locate(e);
    if (!e.sessions) return located;
    return { ...located, sessions: e.sessions.map((s) => (s.location === undefined ? s : locate(s))) };
  });
}
