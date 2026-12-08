import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  geoplateformeGeocoder,
  placeKey,
  placesToGeocode,
  withGeocodedPlaces,
  type GeocodedPlace,
  type PlaceToGeocode,
} from "./geocode";
import type { MergedEvent } from "./types";

/** Places known by their address only, as a source that gives no venue name. */
const at = (...addresses: string[]): PlaceToGeocode[] => addresses.map((address) => ({ location: "", address }));

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", `geoplateforme-${name}.json`), "utf8");

/** Real answers of the Géoplateforme, by query: addresses captured on 2026-12-07, venues and streets on 2026-12-08. */
const ANSWERS: Record<string, string> = {
  "42 Rue Henri II Plantagenêt, 76100 Rouen": fixture("housenumber"),
  "76100 Rouen": fixture("municipality"),
  "76000 Rouen": fixture("municipality"),
  "Chez Paulette, 76000 Rouen": fixture("low-score"),
  "Salle polyvalente, 76000 Rouen": fixture("other-commune"),
  "zzzz qqqq": fixture("empty"),
  "Musée des Beaux-Arts de Rouen|poi": fixture("poi"),
  "Théâtre à l'Ouest|poi": fixture("poi-other-name"),
  "Quai Ferdinand de Lesseps, 76000 Rouen": fixture("street"),
  /** The address nearest the Musée des Beaux-Arts: 76000. */
  reverse: fixture("reverse"),
};

/**
 * Answers known queries with their captured body ("<q>|municipality" for a query restricted to communes, "<q>|poi" for
 * the points of interest index, "reverse" for any reverse lookup); records each request.
 */
function fakeService(answers: Record<string, string | number> = ANSWERS) {
  const requests: URL[] = [];
  const fetch = async (url: string) => {
    const parsed = new URL(url);
    requests.push(parsed);
    // A reverse lookup has no text: "reverse" answers it.
    const q = parsed.pathname.endsWith("/reverse") ? "reverse" : (parsed.searchParams.get("q") ?? "");
    const type = parsed.searchParams.get("type") ?? (parsed.searchParams.get("index") === "poi" ? "poi" : null);
    const answer = (type ? answers[`${q}|${type}`] : undefined) ?? answers[q];
    if (typeof answer === "number") return new Response("", { status: answer });
    if (answer === undefined) return new Response(fixture("empty"));
    return new Response(answer, { headers: { "Content-Type": "application/json" } });
  };
  return { fetch, requests };
}

const offline = async (): Promise<Response> => Promise.reject(new Error("network down"));

let root: string;
let cacheFile: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "geocode-test-"));
  cacheFile = join(root, "cache", "geocoding.json");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("geoplateformeGeocoder", () => {
  it("gives a street address its position, commune and postal code", async () => {
    const { fetch, requests } = fakeService();
    const { places, notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })(at("42 Rue Henri II Plantagenêt, 76100 Rouen"));

    expect(places.get("42 Rue Henri II Plantagenêt, 76100 Rouen")).toEqual({
      lat: 49.42621,
      lng: 1.09697,
      insee: "76540",
      postalCode: "76100",
    });
    expect([notFound, failures]).toEqual([[], []]);
    expect(requests[0].origin + requests[0].pathname).toBe("https://data.geopf.fr/geocodage/search");
    expect(requests[0].searchParams.get("index")).toBe("address");
  });

  it("gives an address without street only its commune, with the postal code it was written with", async () => {
    const { fetch, requests } = fakeService();
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(at("76100 Rouen"));

    // The service answers Rouen's main postal code, 76000: the address knows the bank.
    expect(places.get("76100 Rouen")).toEqual({ insee: "76540", postalCode: "76100" });
    expect(requests[0].searchParams.get("type")).toBe("municipality");
  });

  it("leaves an address not found when the answer is below the score threshold, elsewhere or empty", async () => {
    const { fetch } = fakeService();
    const addresses = ["Chez Paulette, 76000 Rouen", "Salle polyvalente, 76000 Rouen", "zzzz qqqq"];
    const { places, notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })(at(...addresses));

    expect(places.size).toBe(0);
    expect(notFound).toEqual(addresses);
    expect(failures).toEqual([]);
  });

  it("leaves an address not found when the answer is in a commune whose name ends the written one", async () => {
    const real = JSON.parse(fixture("housenumber"));
    Object.assign(real.features[0].properties, { city: "Saint-Aignan", postcode: "41110", citycode: "41198" });
    const { fetch } = fakeService({ "1 Rue X, 76130 Mont-Saint-Aignan": JSON.stringify(real) });

    const { notFound } = await geoplateformeGeocoder({ cacheFile, fetch })(at("1 Rue X, 76130 Mont-Saint-Aignan"));

    expect(notFound).toEqual(["1 Rue X, 76130 Mont-Saint-Aignan"]);
  });

  it("reads a postal code written with a space", async () => {
    const { fetch, requests } = fakeService({ "76 100 Rouen": fixture("municipality") });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(at("76 100 Rouen"));

    expect(places.get("76 100 Rouen")).toEqual({ insee: "76540", postalCode: "76100" });
    expect(requests[0].searchParams.get("type")).toBe("municipality");
  });

  it("gives a town without postal code its commune only, so Rouen gets no bank", async () => {
    const { fetch, requests } = fakeService({ Rouen: fixture("municipality") });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(at("Rouen"));

    expect(places.get("Rouen")).toEqual({ insee: "76540", postalCode: "" });
    expect(requests[0].searchParams.get("type")).toBe("municipality");
  });

  it("accepts an answer in the town of a Cedex postal code", async () => {
    const address = "42 Rue Henri II Plantagenêt, 76037 Rouen Cedex 1";
    const { fetch } = fakeService({ [address]: fixture("housenumber") });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(at(address));
    expect(places.get(address)).toMatchObject({ lat: 49.42621, insee: "76540", postalCode: "76100" });
  });

  it("compares only the town, not what is written after it", async () => {
    const addresses = ["42 Rue Henri II Plantagenêt, 76000 Rouen, France", "42 Rue Henri II Plantagenêt, 76000 Rouen (salle 2)"];
    const { fetch } = fakeService(Object.fromEntries(addresses.map((a) => [a, fixture("housenumber")])));
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(at(...addresses));
    expect(places.size).toBe(2);
  });

  it("counts an address the service refuses (4xx) as not found, not as a service failure", async () => {
    const { fetch } = fakeService({ "76100 Rouen": 400, "Chez Paulette, 76000 Rouen": 429 });
    const { notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })(at("76100 Rouen", "Chez Paulette, 76000 Rouen"));
    expect(notFound).toEqual(["76100 Rouen"]);
    expect(failures).toEqual(["Chez Paulette, 76000 Rouen: HTTP 429"]);
  });

  it("asks the address index again when a street was taken for a town", async () => {
    const address = "Rue Henri II Plantagenêt Rouen";
    const { fetch, requests } = fakeService({
      [`${address}|municipality`]: fixture("municipality"),
      [address]: fixture("housenumber"),
    });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(at(address));
    expect(requests.map((r) => r.searchParams.get("type"))).toEqual(["municipality", null]);
    expect(places.get(address)).toMatchObject({ lat: 49.42621, insee: "76540" });
  });

  it("stops asking once the time budget is spent, counting the rest as failures", async () => {
    const { fetch, requests } = fakeService();
    const { failures } = await geoplateformeGeocoder({ cacheFile, fetch, budgetMs: 0 })(at("76100 Rouen"));
    expect(requests).toHaveLength(0);
    expect(failures).toEqual(["76100 Rouen: time budget spent"]);
  });

  it("stops asking once failures exceed the limit, the build failing anyway", async () => {
    const addresses = Array.from({ length: 40 }, (_, i) => `${i} Rue X, 76000 Rouen`);
    const { fetch, requests } = fakeService(Object.fromEntries(addresses.map((a) => [a, 503])));
    const { failures, total } = await geoplateformeGeocoder({ cacheFile, fetch })(at(...addresses));
    expect(requests.length).toBeLessThan(addresses.length);
    expect(failures).toHaveLength(addresses.length);
    expect(total).toBe(addresses.length);
  });

  it("counts addresses once whatever their spelling", async () => {
    const { total } = await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(at("76100 Rouen", "76100  rouen"));
    expect(total).toBe(1);
  });

  it("still answers when the cache cannot be written", async () => {
    await writeFile(join(root, "file"), "");
    const { places } = await geoplateformeGeocoder({ cacheFile: join(root, "file", "geocoding.json"), fetch: fakeService().fetch })(at("76100 Rouen"));
    expect(places.size).toBe(1);
  });

  it("reports addresses the service fails on, apart from those not found", async () => {
    const { fetch } = fakeService({ ...ANSWERS, "76100 Rouen": 503 });
    const { places, notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })(at("76100 Rouen", "42 Rue Henri II Plantagenêt, 76100 Rouen"));

    expect(failures).toEqual(["76100 Rouen: HTTP 503"]);
    expect(notFound).toEqual([]);
    expect([...places.keys()]).toEqual(["42 Rue Henri II Plantagenêt, 76100 Rouen"]);
  });

  it("reuses the answers of an earlier build without asking the service again", async () => {
    const addresses = ["42 Rue Henri II Plantagenêt, 76100 Rouen", "76100 Rouen"];
    const yesterday = await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(at(...addresses));

    const today = await geoplateformeGeocoder({ cacheFile, fetch: offline })(at(...addresses));

    expect(today.failures).toEqual([]);
    expect(today.places).toEqual(yesterday.places);
  });

  it("matches cached addresses whatever their case, spacing or accents", async () => {
    await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(at("42 Rue Henri II Plantagenêt, 76100 Rouen"));

    const { places } = await geoplateformeGeocoder({ cacheFile, fetch: offline })(at("42  rue Henri II Plantagenet,  76100 ROUEN"));

    expect(places.get("42  rue Henri II Plantagenet,  76100 ROUEN")?.insee).toBe("76540");
  });

  it("keeps the cache to the addresses of the last build", async () => {
    const { fetch } = fakeService();
    await geoplateformeGeocoder({ cacheFile, fetch })(at("42 Rue Henri II Plantagenêt, 76100 Rouen", "76100 Rouen"));
    await geoplateformeGeocoder({ cacheFile, fetch })(at("76100 Rouen"));

    const { failures } = await geoplateformeGeocoder({ cacheFile, fetch: offline })(at("42 Rue Henri II Plantagenêt, 76100 Rouen"));
    expect(failures).toEqual(["42 Rue Henri II Plantagenêt, 76100 Rouen: network down"]);
  });

  it("asks again for an address not found in an earlier build", async () => {
    await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(at("Chez Paulette, 76000 Rouen"));
    const { fetch, requests } = fakeService();

    await geoplateformeGeocoder({ cacheFile, fetch })(at("Chez Paulette, 76000 Rouen"));

    expect(requests).toHaveLength(1);
  });

  it("starts from an empty cache when the file is unreadable", async () => {
    await mkdir(dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, "{not json");
    const { fetch, requests } = fakeService();

    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(at("76100 Rouen"));

    expect(requests).toHaveLength(1);
    expect(places.get("76100 Rouen")?.insee).toBe("76540");
    expect(JSON.parse(await readFile(cacheFile, "utf8"))).toBeTruthy();
  });

  it("asks once per distinct address", async () => {
    const { fetch, requests } = fakeService();
    await geoplateformeGeocoder({ cacheFile, fetch })(at("76100 Rouen", "76100 Rouen", "76100  rouen"));
    expect(requests).toHaveLength(1);
  });

  describe("by venue name, for a place without street", () => {
    const museum = { location: "Musée des Beaux-Arts de Rouen", address: "76000 Rouen" };

    it("positions the place at the point of interest of that name in the commune, with the written postal code", async () => {
      const { fetch, requests } = fakeService();
      const { places, venues } = await geoplateformeGeocoder({ cacheFile, fetch })([museum]);

      expect(venues.get(placeKey(museum))).toEqual({ lat: 49.4448, lng: 1.09457, insee: "76540", postalCode: "76000" });
      expect(places.get("76000 Rouen")).toEqual({ insee: "76540", postalCode: "76000" });
      const poi = requests.find((r) => r.searchParams.get("index") === "poi")!;
      expect(poi.searchParams.get("citycode")).toBe("76540");
    });

    it("keeps the commune only when the point of interest has another name, whatever its score", async () => {
      // Unfiltered, the index answered the "Théâtre des Arts" metro station at 0.50.
      const real = JSON.parse(fixture("poi-other-name"));
      real.features[0].properties.score = 0.9;
      const theatre = { location: "Théâtre à l'Ouest", address: "76000 Rouen" };
      const { fetch } = fakeService({ ...ANSWERS, "Théâtre à l'Ouest|poi": JSON.stringify(real) });

      const { places, venues } = await geoplateformeGeocoder({ cacheFile, fetch })([theatre]);

      expect(venues.size).toBe(0);
      expect(places.get("76000 Rouen")).toEqual({ insee: "76540", postalCode: "76000" });
    });

    it("keeps the commune only when two points of that name answer apart", async () => {
      const real = JSON.parse(fixture("poi"));
      const twin = structuredClone(real.features[0]);
      twin.geometry.coordinates = [1.1, 49.45];
      real.features.push(twin);
      const { fetch } = fakeService({ ...ANSWERS, "Musée des Beaux-Arts de Rouen|poi": JSON.stringify(real) });

      const { venues } = await geoplateformeGeocoder({ cacheFile, fetch })([museum]);

      expect(venues.size).toBe(0);
    });

    it("positions a venue written as a street with the address index, in the written commune", async () => {
      const quay = { location: "Quai Ferdinand de Lesseps", address: "76000 Rouen" };
      const { fetch, requests } = fakeService();

      const { venues } = await geoplateformeGeocoder({ cacheFile, fetch })([quay]);

      expect(venues.get(placeKey(quay))).toEqual({ lat: 49.44449, lng: 1.06784, insee: "76540", postalCode: "76000" });
      expect(requests.at(-1)?.searchParams.get("index")).toBe("address");
    });

    it("takes the postal code of a venue written as a street, which knows Rouen's bank", async () => {
      const real = JSON.parse(fixture("street"));
      real.features[0].properties.postcode = "76100";
      const quay = { location: "Quai Ferdinand de Lesseps", address: "76000 Rouen" };
      const { fetch } = fakeService({ ...ANSWERS, "Quai Ferdinand de Lesseps, 76000 Rouen": JSON.stringify(real) });

      const { venues } = await geoplateformeGeocoder({ cacheFile, fetch })([quay]);

      expect(venues.get(placeKey(quay))?.postalCode).toBe("76100");
    });

    it("leaves venues without position, not failed, once the time budget is spent", async () => {
      await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(at("76000 Rouen"));
      const { fetch, requests } = fakeService();

      const { venues, failures } = await geoplateformeGeocoder({ cacheFile, fetch, budgetMs: 0 })([museum]);

      expect([venues.size, failures, requests.length]).toEqual([0, [], 0]);
    });

    it("does not look up the venue of an address with a street", async () => {
      const { fetch, requests } = fakeService();
      await geoplateformeGeocoder({ cacheFile, fetch })([
        { location: "Musée des Beaux-Arts de Rouen", address: "42 Rue Henri II Plantagenêt, 76100 Rouen" },
      ]);
      expect(requests).toHaveLength(1);
    });

    it("counts neither a venue the service fails on nor one it does not know: the failure limit is on addresses", async () => {
      const unknown = { location: "Le 106", address: "76000 Rouen" };
      const { fetch } = fakeService({ ...ANSWERS, "Musée des Beaux-Arts de Rouen|poi": 503 });

      const { venues, notFound, failures, total } = await geoplateformeGeocoder({ cacheFile, fetch })([museum, unknown]);

      expect([venues.size, failures, notFound, total]).toEqual([0, [], [], 1]);
    });

    it("does not give a venue position to a place whose address has a street", async () => {
      const street = { location: museum.location, address: "42 Rue Henri II Plantagenêt, 76100 Rouen" };
      const { venues } = await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })([museum, street]);
      expect([...venues.keys()]).toEqual([placeKey(museum)]);
    });

    it("in Rouen, keeps a point of interest only when the address at its point has the written postal code", async () => {
      const leftBank = { location: museum.location, address: "76100 Rouen" };
      const noPostalCode = { location: museum.location, address: "Rouen" };
      const { fetch, requests } = fakeService({ ...ANSWERS, Rouen: fixture("municipality") });

      const { venues } = await geoplateformeGeocoder({ cacheFile, fetch })([museum, leftBank, noPostalCode]);

      expect([...venues.keys()]).toEqual([placeKey(museum)]);
      const reverse = requests.filter((r) => r.pathname.endsWith("/reverse"));
      expect(reverse).toHaveLength(1);
      expect([reverse[0].searchParams.get("lat"), reverse[0].searchParams.get("lon")]).toEqual(["49.4448", "1.09457"]);
    });

    it("in Rouen, keeps the commune only when the reverse lookup finds nothing or fails, without failing the build", async () => {
      for (const reverse of [fixture("empty"), 503]) {
        const { fetch } = fakeService({ ...ANSWERS, reverse });
        const { venues, failures } = await geoplateformeGeocoder({ cacheFile: `${cacheFile}.${reverse}`, fetch })([museum]);
        expect([venues.size, failures]).toEqual([0, []]);
      }
    });

    it("gives the same venues whatever the order of the places sharing a venue", async () => {
      const leftBank = { location: museum.location, address: "76100 Rouen" };
      const run = async (places: PlaceToGeocode[]) => {
        const { fetch } = fakeService();
        const { venues } = await geoplateformeGeocoder({ cacheFile: `${cacheFile}.${places[0].address}`, fetch })(places);
        return [...venues.keys()];
      };
      expect(await run([museum, leftBank])).toEqual([placeKey(museum)]);
      expect(await run([leftBank, museum])).toEqual([placeKey(museum)]);
    });

    it("reads a venue's names on either side of a slash", async () => {
      const both = { location: "Château de Martainville/Musée des Beaux-Arts de Rouen", address: "76000 Rouen" };
      const { fetch } = fakeService({ ...ANSWERS, [`${both.location}|poi`]: fixture("poi") });
      const { venues } = await geoplateformeGeocoder({ cacheFile, fetch })([both]);
      expect(venues.get(placeKey(both))?.lat).toBe(49.4448);
    });

    it("reuses the venues of an earlier build without asking the service again", async () => {
      await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })([museum]);

      const { venues, failures } = await geoplateformeGeocoder({ cacheFile, fetch: offline })([museum]);

      expect(failures).toEqual([]);
      expect(venues.get(placeKey(museum))?.lat).toBe(49.4448);
    });

    it("does not look up a venue named after its commune or by a generic name", async () => {
      const { fetch, requests } = fakeService();
      const { places } = await geoplateformeGeocoder({ cacheFile, fetch })([
        { location: "Rouen", address: "76000 Rouen" },
        { location: "Salle des fêtes", address: "76000 Rouen" },
        { location: "Médiathèque", address: "76000 Rouen" },
        { location: "Église", address: "76000 Rouen" },
      ]);

      expect(places.get("76000 Rouen")?.insee).toBe("76540");
      expect(requests.filter((r) => r.searchParams.get("index") === "poi")).toEqual([]);
    });
  });
});

function event(overrides: Partial<MergedEvent> = {}): MergedEvent {
  return {
    id: "id",
    title: "Concert",
    description: "",
    date_start: "2026-12-12",
    date_end: null,
    time: "",
    location: "Le 106",
    address: "",
    category: "musique",
    urls: [],
    image_url: "",
    sources: ["jds"],
    ...overrides,
  };
}

describe("placesToGeocode", () => {
  it("lists the places without position, sessions held elsewhere included, once each", () => {
    const events = [
      event({ address: "42 Rue Henri II Plantagenêt, 76100 Rouen" }),
      event({ address: "1 Rue Oa, 76000 Rouen", lat: 49.4, lng: 1.1, sector: "rive-droite" }),
      event({ address: "" }),
      event({
        address: "1 Rue Oa, 76000 Rouen",
        lat: 49.4,
        lng: 1.1,
        sessions: [
          { date: "2026-12-12", start: "", end: "" },
          { date: "2026-12-13", start: "", end: "", location: "Médiathèque", address: "76690 Clères" },
          { date: "2026-12-14", start: "", end: "", location: "Salle", address: "2 Rue X, 76000 Rouen", lat: 49.4, lng: 1.1 },
        ],
      }),
      event({ address: "42 Rue Henri II Plantagenêt, 76100 Rouen" }),
    ];

    expect(placesToGeocode(events)).toEqual([
      { location: "Le 106", address: "42 Rue Henri II Plantagenêt, 76100 Rouen" },
      { location: "Médiathèque", address: "76690 Clères" },
    ]);
  });
});

describe("withGeocodedPlaces", () => {
  const places = new Map<string, GeocodedPlace>([
    ["42 Rue Henri II Plantagenêt, 76100 Rouen", { lat: 49.42621, lng: 1.09697, insee: "76540", postalCode: "76100" }],
    ["76000 Rouen", { insee: "76540", postalCode: "76000" }],
    ["1 Place de la Mairie, 76690 Clères", { lat: 49.6, lng: 1.11, insee: "76179", postalCode: "76690" }],
    ["10 Rue Jean Jaurès, 76300 Sotteville-lès-Rouen", { lat: 49.41, lng: 1.09, insee: "76681", postalCode: "76300" }],
    ["76100 Rouen", { insee: "76540", postalCode: "76100" }],
  ]);

  it("gives each place its position and the sector of its commune", () => {
    const [bank, centre, outside, metropole] = withGeocodedPlaces(
      [
        event({ address: "42 Rue Henri II Plantagenêt, 76100 Rouen" }),
        event({ address: "76000 Rouen" }),
        event({ address: "1 Place de la Mairie, 76690 Clères" }),
        event({ address: "10 Rue Jean Jaurès, 76300 Sotteville-lès-Rouen" }),
      ],
      places,
    );

    expect(bank).toMatchObject({ lat: 49.42621, lng: 1.09697, sector: "rive-gauche" });
    expect(centre).toMatchObject({ sector: "rive-droite" });
    expect(centre).not.toHaveProperty("lat");
    expect(outside).toMatchObject({ lat: 49.6, sector: "hors-metropole" });
    expect(metropole).toMatchObject({ sector: "metropole" });
  });

  it("gives no sector in Rouen without 76000 or 76100, and leaves places not found as they are", () => {
    const cedex = new Map<string, GeocodedPlace>([["76037 Rouen Cedex 1", { insee: "76540", postalCode: "76037" }]]);
    const [rouen, missing] = withGeocodedPlaces(
      [event({ address: "76037 Rouen Cedex 1" }), event({ address: "Chez Paulette, 76000 Rouen" })],
      cedex,
    );

    expect(rouen).not.toHaveProperty("sector");
    expect(missing).toEqual(event({ address: "Chez Paulette, 76000 Rouen" }));
  });

  it("keeps the position and sector OpenAgenda gives, and places sessions held elsewhere", () => {
    const [located] = withGeocodedPlaces(
      [
        event({
          address: "42 Rue Henri II Plantagenêt, 76100 Rouen",
          lat: 49.4,
          lng: 1.1,
          sector: "rive-droite",
          sessions: [
            { date: "2026-12-12", start: "", end: "" },
            { date: "2026-12-13", start: "", end: "", location: "Mairie", address: "1 Place de la Mairie, 76690 Clères" },
          ],
        }),
      ],
      places,
    );

    expect(located).toMatchObject({ lat: 49.4, lng: 1.1, sector: "rive-droite" });
    expect(located.sessions?.[0]).toEqual({ date: "2026-12-12", start: "", end: "" });
    expect(located.sessions?.[1]).toMatchObject({ lat: 49.6, lng: 1.11, sector: "hors-metropole" });
  });

  it("positions a place without street by its venue, with the sector of the written postal code", () => {
    const hall = { location: "Le 106", address: "76100 Rouen" };
    const venues = new Map([[placeKey(hall), { lat: 49.43, lng: 1.08, insee: "76540", postalCode: "76100" }]]);
    const [byName, otherVenue] = withGeocodedPlaces(
      [event(hall), event({ location: "Le 107", address: "76100 Rouen" })],
      places,
      venues,
    );

    expect(byName).toMatchObject({ lat: 49.43, lng: 1.08, sector: "rive-gauche" });
    expect(otherVenue).not.toHaveProperty("lat");
    expect(otherVenue).toMatchObject({ sector: "rive-gauche" });
  });

  it("keeps a sector known without position, and adds the geocoded position", () => {
    const [located] = withGeocodedPlaces(
      [event({ address: "42 Rue Henri II Plantagenêt, 76100 Rouen", sector: "rive-droite" })],
      places,
    );
    expect(located).toMatchObject({ lat: 49.42621, sector: "rive-droite" });
  });
});
