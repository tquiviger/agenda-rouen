import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Located } from "../lib/types";
import { discard, fetchWithRetry } from "./http";
import { locatedFields, normalizeName, postalDigits, ROUEN, roundCoordinate, sectorOf } from "./places";
import type { MergedEvent } from "./types";

/** What the geocoding of an address keeps: no position when only the commune is known. */
export interface GeocodedPlace {
  lat?: number;
  lng?: number;
  insee: string;
  /** "" when only the commune is known and the address writes none. */
  postalCode: string;
}

/** A place to geocode: its venue name helps when its address has no street. */
export interface PlaceToGeocode {
  location: string;
  address: string;
}

export const placeKey = ({ location, address }: PlaceToGeocode): string => `${location}\n${address}`;

export interface GeocodeResult {
  /** Address, as passed → what it geocodes to, for each address found. */
  places: Map<string, GeocodedPlace>;
  /** `placeKey` → the place, for each place without street that its venue name positioned. */
  venues: Map<string, GeocodedPlace>;
  /** Addresses the service answered for, without a match good enough. */
  notFound: string[];
  /** "address: reason" for each address the service failed on (network, timeout, 429, 5xx), after retries. */
  failures: string[];
  /**
   * Distinct addresses (spellings that differ only by case, accents or punctuation count once): the base of the failure
   * limit. Venues looked up by name never count: their failures leave the place in its commune.
   */
  total: number;
}

export type Geocoder = (places: PlaceToGeocode[]) => Promise<GeocodeResult>;

export interface GeocoderOptions {
  /** JSON file kept between builds. */
  cacheFile: string;
  fetch?: (url: string) => Promise<Response>;
  budgetMs?: number;
}

/** IGN Géoplateforme, which replaced api-adresse.data.gouv.fr (sunset January 2026). Free, no key, 50 requests/s. */
const SEARCH_URL = "https://data.geopf.fr/geocodage/search";
const REVERSE_URL = "https://data.geopf.fr/geocodage/reverse";

/** Below this, the service guesses (a nearby street name, a homonym). */
export const MIN_SCORE = 0.5;

/** Above this share of service failures, the service is down: keep yesterday's deployment rather than a half-empty map. */
export const MAX_FAILED_GEOCODING_PERCENT = 10;

/** Well under the service's 50 requests per second. */
const CONCURRENCY = 5;
const GEOCODE_TIMEOUT_MS = 10_000;
/** The service answers bursts with 429s: one retry was not always enough on December 7, 2026. */
const GEOCODE_RETRIES = 2;
/** A hung service must not stall the build: past this, the addresses left count as failures. */
const GEOCODE_BUDGET_MS = 60_000;

/** Bumped when what an entry means changes, so older entries are asked again. */
const CACHE_VERSION = 4;

/**
 * "76000 Rouen", "76 000 Rouen", "76037 Rouen Cedex 1", "Rouen": a town, maybe a postal code, no street. Also matches
 * "Quai de la Bourse Rouen": a commune answer that does not name the whole text sends it to the address index.
 */
const STREETLESS = /^\s*(\d{2} ?\d{3}\s+)?[^\d,]+?(\s+cedex(\s+\d+)?)?\s*$/i;

/** A 4xx other than 429 is about the query, not the service being down. */
class Refused extends Error {}

type Feature = {
  geometry?: { coordinates?: [number, number] };
  properties?: { score?: number; type?: string; citycode?: string; postcode?: string; city?: string };
};

/** The points of interest index answers lists: names, and every postal code and commune the point touches. */
type PoiFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: { score?: number; name?: string[]; toponym?: string; citycode?: string[] };
};

/** Enough to see two points of the same name apart, and to look past the duplicates the index holds. */
const POI_LIMIT = 5;

export function geoplateformeGeocoder({
  cacheFile,
  fetch = (url) => fetchWithRetry(url, { retries: GEOCODE_RETRIES, timeoutMs: GEOCODE_TIMEOUT_MS }),
  budgetMs = GEOCODE_BUDGET_MS,
}: GeocoderOptions): Geocoder {
  return async (queries) => {
    const started = Date.now();
    const deadline = started + budgetMs;
    const cache = await readCache(cacheFile);
    const addresses = queries.map((q) => q.address);
    const keys = [...new Set(addresses.map(cacheKey))];
    const known = new Map<string, GeocodedPlace>();
    const knownVenues = new Map<string, VenuePosition>();
    const notFoundKeys = new Set<string>();
    const refused: string[] = [];
    const failed = new Map<string, string>();
    const overLimit = () => failed.size * 100 > keys.length * MAX_FAILED_GEOCODING_PERCENT;
    // One address per key: its first spelling.
    const spelling = new Map<string, string>(addresses.map((a): [string, string] => [cacheKey(a), a]).reverse());

    /** Runs each lookup (true when found) under the budget and the failure limit on addresses. */
    const runAll = async (
      lookups: { key: string; label: string; run: () => Promise<boolean> }[],
      onNotFound: (key: string) => void,
      onFailure: (label: string, reason: string) => void,
    ) => {
      let next = 0;
      const worker = async () => {
        while (next < lookups.length) {
          const i = next++;
          const { key, label, run } = lookups[i];
          // The build fails past the limit anyway: no need to wait for the rest.
          if (overLimit()) {
            onFailure(label, "not asked, the service is failing");
            continue;
          }
          if (Date.now() >= deadline) {
            onFailure(label, "time budget spent");
            continue;
          }
          try {
            if (!(await run())) onNotFound(key);
          } catch (err) {
            if (err instanceof Refused) {
              onNotFound(key);
              refused.push(`${label}: ${err.message}`);
            } else {
              onFailure(label, err instanceof Error ? err.message : String(err));
            }
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    };

    const toAsk = keys.filter((key) => {
      const cached = cache.places[key];
      if (cached) known.set(key, cached);
      return !cached;
    });
    await runAll(
      toAsk.map((key) => ({
        key,
        label: spelling.get(key)!,
        run: async () => {
          const place = await geocode(spelling.get(key)!);
          if (place) known.set(key, place);
          return !!place;
        },
      })),
      (key) => notFoundKeys.add(key),
      (label, reason) => failed.set(label, reason),
    );

    // Places whose address gave only the commune: their venue name may position them.
    const venueKeys = new Map<string, { location: string; address: string; insee: string }>();
    for (const { location, address } of queries) {
      const commune = known.get(cacheKey(address));
      if (!commune || commune.lat !== undefined || !(isStreet(location) || venueName(location, address))) continue;
      const key = venueKey(commune.insee, location);
      // The first place asks: its address only gives the commune's name, ignored in the venue's.
      if (!venueKeys.has(key)) venueKeys.set(key, { location, address, insee: commune.insee });
    }
    const venuesToAsk = [...venueKeys.keys()].filter((key) => {
      const cached = cache.venues[key];
      if (cached) knownVenues.set(key, cached);
      return !cached;
    });
    let venuesNotFound = 0;
    // A venue only improves a place already in its commune: its failures leave the place there, without failing the build.
    const venueFailures: string[] = [];
    await runAll(
      venuesToAsk.map((key) => {
        const { location, address, insee } = venueKeys.get(key)!;
        return {
          key,
          label: `${location}, ${address} (by name)`,
          run: async () => {
            const position = await findVenue(location, address, insee);
            if (position) knownVenues.set(key, position);
            return !!position;
          },
        };
      }),
      () => venuesNotFound++,
      (label, reason) => venueFailures.push(`${label}: ${reason}`),
    );
    if (venueFailures.length) {
      console.warn(`Geocoding: ${venueFailures.length} venues not looked up (left in their commune):`, venueFailures);
    }

    // Only this build's addresses: the cache does not grow day after day.
    try {
      await writeCache(cacheFile, { places: Object.fromEntries(known), venues: Object.fromEntries(knownVenues) });
    } catch (err) {
      console.warn(`Geocoding: cache not written, every address is asked again next build (${String(err)})`);
    }
    if (refused.length) console.warn(`Geocoding: ${refused.length} lookups refused by the service (not found):`, refused);

    const places = new Map<string, GeocodedPlace>();
    for (const a of addresses) {
      const place = known.get(cacheKey(a));
      if (place) places.set(a, place);
    }
    const venues = new Map<string, GeocodedPlace>();
    for (const query of queries) {
      const commune = places.get(query.address);
      if (!commune || commune.lat !== undefined) continue;
      const position = knownVenues.get(venueKey(commune.insee, query.location));
      if (!position) continue;
      // In Rouen, the address at the point tells its bank: it must be the written one, which sets the sector.
      if (position.poi && commune.insee === ROUEN && position.postalCode !== commune.postalCode) continue;
      const { lat, lng } = position;
      const postalCode = (!position.poi && position.postalCode) || commune.postalCode;
      venues.set(placeKey(query), { lat, lng, insee: commune.insee, postalCode });
    }
    const notFound = [...notFoundKeys].map((key) => spelling.get(key)!);
    const failures = [...failed].map(([label, reason]) => `${label}: ${reason}`);
    console.log(
      `Geocoding: ${keys.length} addresses (${keys.length - toAsk.length} from cache, ${toAsk.length} asked), ` +
        `${notFound.length} not found; ${venueKeys.size} venues without street (${venueKeys.size - venuesToAsk.length} ` +
        `from cache, ${venuesToAsk.length} asked), ${venuesNotFound} not matched, ${venueFailures.length} failed; ` +
        `${failures.length} addresses failed in ${Date.now() - started} ms`,
    );
    return { places, venues, notFound, failures, total: keys.length };
  };

  async function geocode(address: string): Promise<GeocodedPlace | null> {
    // Without a street, the address index answers some street of the town at a fair score.
    if (STREETLESS.test(address)) {
      const commune = await search(address, "municipality");
      if (!commune || normalizeName(commune.properties?.city ?? "") === writtenTown(address)) {
        return toPlace(address, commune);
      }
    }
    return toPlace(address, await search(address));
  }

  async function search(address: string, type?: "municipality"): Promise<Feature | undefined> {
    const body = await ask({ q: address, index: "address", limit: "1", ...(type ? { type } : {}) });
    return (body.features as Feature[] | undefined)?.[0];
  }

  /**
   * The point of interest named like the venue in its commune. Ambiguity means no position: no point of that name
   * (the index answers its nearest guess), or several apart.
   */
  async function findVenue(location: string, address: string, insee: string): Promise<VenuePosition | null> {
    if (isStreet(location)) {
      const street = `${location}, ${address}`;
      const place = toPlace(street, await search(street));
      return place?.lat !== undefined && place.lng !== undefined && place.insee === insee
        ? { lat: place.lat, lng: place.lng, postalCode: place.postalCode }
        : null;
    }
    const body = await ask({ q: location, index: "poi", citycode: insee, limit: String(POI_LIMIT) });
    const names = venueName(location, address)!;
    const town = writtenTown(address);
    const matches = ((body.features ?? []) as PoiFeature[]).flatMap((f) => {
      const props = f.properties;
      const coordinates = f.geometry?.coordinates;
      if (!props || !coordinates || (props.score ?? 0) < MIN_SCORE || !props.citycode?.includes(insee)) return [];
      const poiNames = [...(props.name ?? []), props.toponym ?? ""].map((n) => nameWords(n, town));
      if (!poiNames.some((n) => n && names.includes(n))) return [];
      const [lng, lat] = coordinates;
      return [{ lat: roundCoordinate(lat), lng: roundCoordinate(lng) }];
    });
    const distinct = new Set(matches.map(({ lat, lng }) => `${lat},${lng}`));
    if (distinct.size !== 1) return null;
    const { lat, lng } = matches[0];
    if (insee !== ROUEN) return { lat, lng, poi: true };
    // The index lists both of Rouen's postal codes for its points: the nearest address knows the bank.
    const nearest = await ask({ lat: String(lat), lon: String(lng), index: "address", limit: "1" }, REVERSE_URL);
    const postalCode = (nearest.features as Feature[] | undefined)?.[0]?.properties?.postcode;
    return postalCode ? { lat, lng, postalCode, poi: true } : null;
  }

  async function ask(params: Record<string, string>, endpoint = SEARCH_URL): Promise<{ features?: unknown[] }> {
    const url = new URL(endpoint);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    const res = await fetch(url.toString());
    if (!res.ok) await discard(res);
    if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new Refused(`HTTP ${res.status}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { features?: unknown[] };
  }
}

/**
 * `postalCode`: for a street, the address index's, which knows Rouen's bank; for a point of interest (`poi`) in Rouen,
 * that of the address nearest its point, checked against the written one; none elsewhere, the written one applies.
 */
type VenuePosition = { lat: number; lng: number; postalCode?: string; poi?: true };

/** Words that do not tell two places apart ("Musée des Beaux-Arts" and "Musée Beaux Arts"). */
const STOPWORDS = new Set(["le", "la", "les", "l", "de", "du", "des", "d", "a", "au", "aux", "et", "en", "sur"]);

/** A venue's words without stopwords nor its commune's name ("Musée des Beaux-Arts de Rouen" → "musee beaux arts"). */
function nameWords(name: string, town: string): string {
  const padded = ` ${normalizeName(name)} `;
  const withoutTown = town ? padded.replaceAll(` ${town} `, " ") : padded;
  return withoutTown
    .split(" ")
    .filter((w) => w && !STOPWORDS.has(w))
    .join(" ");
}

/** Kinds of places most communes have several of: a name made only of these may be another one of the commune. */
const GENERIC_WORDS = new Set(
  [
    "salle", "salles", "fetes", "polyvalente", "communale", "municipale", "mediatheque", "bibliotheque", "eglise",
    "chapelle", "mairie", "hotel", "ville", "ecole", "college", "lycee", "gymnase", "stade", "parc", "jardin", "place",
    "parking", "gare", "marche", "halle", "espace", "centre", "culturel", "socioculturel", "maison", "foyer", "rural",
    "theatre", "cinema", "musee", "auditorium", "conservatoire", "piscine", "cimetiere", "plage", "temple", "bourg",
  ],
);

/**
 * The names a venue goes by ("Château de Martainville / Musée des Traditions" is both), as `nameWords`; none when
 * it names only its commune or a kind of place ("Salle des fêtes", "Médiathèque").
 */
function venueName(location: string, address: string): string[] | null {
  const town = writtenTown(address);
  const names = location
    .split(/\s*\/\s*|\s+[–-]\s+|[,()]/)
    .map((part) => nameWords(part, town))
    .filter((words) => words.split(" ").some((w) => w && !GENERIC_WORDS.has(w)));
  return names.length ? names : null;
}

/** "Quai Ferdinand de Lesseps", "25 Place de la Cathédrale": JDS writes some places as a street, the commune apart. */
const isStreet = (location: string) =>
  /^(\d+ (bis |ter )?)?(rue|place|quai|avenue|boulevard|chemin|route|cours|impasse|allee|square|sente|ruelle|esplanade|promenade|parvis) \S/.test(
    normalizeName(location),
  );

const venueKey = (insee: string, location: string) => `${insee} ${normalizeName(location)}`;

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

/**
 * The town after the last postal code, up to a comma or parenthesis ("76000 Rouen, France", "76000 Rouen (salle 2)"),
 * without Cedex. Compared whole: "Mont-Saint-Aignan" must not match an answer in Saint-Aignan.
 */
const writtenTown = (address: string) => {
  const town = (address.split(/\b\d{2} ?\d{3}\b/).at(-1) ?? "").split(/[,(]/)[0];
  return normalizeName(town.replace(/\s+cedex(\s+\d+)?\s*$/i, ""));
};

const cacheKey = normalizeName;

/** Answers kept: by address key, and by `venueKey` for venues positioned by name. */
type Cache = { places: Record<string, GeocodedPlace>; venues: Record<string, VenuePosition> };

/** A missing or unreadable cache is an empty one: everything is asked again. */
async function readCache(file: string): Promise<Cache> {
  const empty = { places: {}, venues: {} };
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as { version?: number } & Partial<Cache>;
    const valid = parsed.version === CACHE_VERSION && parsed.places && parsed.venues;
    return valid ? { places: parsed.places!, venues: parsed.venues! } : empty;
  } catch {
    return empty;
  }
}

/** Renamed into place, so an interrupted build leaves the previous cache whole. */
async function writeCache(file: string, cache: Cache): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify({ version: CACHE_VERSION, ...cache }));
  await rename(tmp, file);
}

/** An event or a session, with the address of its place. */
type Addressed = Located & { address?: string };

const needsGeocoding = (place: Addressed) => place.lat === undefined && !!place.address?.trim();

/** The places without position: events' own, and those of sessions held elsewhere. */
export function placesToGeocode(events: MergedEvent[]): PlaceToGeocode[] {
  const places = events.flatMap((e) => [
    ...(needsGeocoding(e) ? [{ location: e.location, address: e.address }] : []),
    ...(e.sessions ?? [])
      .filter((s) => s.location !== undefined && needsGeocoding(s))
      .map((s) => ({ location: s.location!, address: s.address! })),
  ]);
  return [...new Map(places.map((p) => [placeKey(p), p])).values()];
}

/**
 * Places without position get the geocoded one, by venue name when their address gave only the commune; a sector
 * already known (OpenAgenda's commune) is kept.
 */
export function withGeocodedPlaces(
  events: MergedEvent[],
  places: Map<string, GeocodedPlace>,
  venues: Map<string, GeocodedPlace> = new Map(),
): MergedEvent[] {
  const locate = <T extends Addressed & { location?: string }>(place: T): T => {
    if (!needsGeocoding(place)) return place;
    const address = place.address!;
    const found = venues.get(placeKey({ location: place.location ?? "", address })) ?? places.get(address);
    if (!found) return place;
    return { ...place, ...locatedFields({ lat: found.lat, lng: found.lng, sector: place.sector ?? sectorOf(found) }) };
  };
  return events.map((e) => {
    const located = locate(e);
    if (!e.sessions) return located;
    return { ...located, sessions: e.sessions.map((s) => (s.location === undefined ? s : locate(s))) };
  });
}
