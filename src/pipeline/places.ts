import type { Located, Sector } from "../lib/types";

const ROUEN = "76540";
/** In Rouen, the postal codes follow the Seine. */
const ROUEN_BANKS = new Map<string, Sector>([["76000", "rive-droite"], ["76100", "rive-gauche"]]);

/**
 * INSEE codes of the Métropole Rouen Normandie (EPCI 200023414), from
 * https://geo.api.gouv.fr/epcis/200023414/communes. Updated by hand when communes merge.
 */
export const METROPOLE_COMMUNES: ReadonlySet<string> = new Set([
  "76005", "76020", "76039", "76056", "76069", "76088", "76095", "76103", "76108", "76116", "76131", "76157",
  "76165", "76178", "76212", "76216", "76222", "76231", "76237", "76273", "76282", "76313", "76319", "76322",
  "76350", "76354", "76366", "76367", "76377", "76378", "76391", "76402", "76410", "76429", "76436", "76448",
  "76451", "76457", "76464", "76474", "76475", "76484", "76486", "76497", "76498", "76513", "76514", "76536",
  "76540", "76550", "76558", "76560", "76561", "76575", "76591", "76599", "76608", "76614", "76617", "76631",
  "76634", "76636", "76640", "76681", "76682", "76705", "76709", "76717", "76750", "76753", "76759",
]);

/**
 * Sector of a place from its INSEE commune code and postal code. Undefined without a commune, or in Rouen
 * without 76000 or 76100: such an event only shows when no sector is chosen.
 */
export function sectorOf(insee: string | undefined, postalCode: string | undefined): Sector | undefined {
  if (!insee) return undefined;
  if (insee === ROUEN) return ROUEN_BANKS.get(postalCode ?? "");
  return METROPOLE_COMMUNES.has(insee) ? "metropole" : "hors-metropole";
}

/** About 1 m: more digits only weigh on the page. */
export const roundCoordinate = (value: number) => Math.round(value * 1e5) / 1e5;

/** The `Located` fields of `place` that are known, so unknown ones add no key to the events file. */
export function locatedFields({ lat, lng, sector }: Located): Located {
  return {
    ...(lat === undefined || lng === undefined ? {} : { lat, lng }),
    ...(sector ? { sector } : {}),
  };
}
