import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addressesToGeocode, geoplateformeGeocoder, withGeocodedPlaces, type GeocodedPlace } from "./geocode";
import type { MergedEvent } from "./types";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", `geoplateforme-${name}.json`), "utf8");

/** Real answers of the Géoplateforme, captured on 2026-12-07, by query. */
const ANSWERS: Record<string, string> = {
  "42 Rue Henri II Plantagenêt, 76100 Rouen": fixture("housenumber"),
  "76100 Rouen": fixture("municipality"),
  "Chez Paulette, 76000 Rouen": fixture("low-score"),
  "Salle polyvalente, 76000 Rouen": fixture("other-commune"),
  "zzzz qqqq": fixture("empty"),
};

/** Answers known queries with their captured body ("<q>|municipality" for a query restricted to communes); records each request. */
function fakeService(answers: Record<string, string | number> = ANSWERS) {
  const requests: URL[] = [];
  const fetch = async (url: string) => {
    const parsed = new URL(url);
    requests.push(parsed);
    const q = parsed.searchParams.get("q") ?? "";
    const type = parsed.searchParams.get("type");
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
    const { places, notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })([
      "42 Rue Henri II Plantagenêt, 76100 Rouen",
    ]);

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
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(["76100 Rouen"]);

    // The service answers Rouen's main postal code, 76000: the address knows the bank.
    expect(places.get("76100 Rouen")).toEqual({ insee: "76540", postalCode: "76100" });
    expect(requests[0].searchParams.get("type")).toBe("municipality");
  });

  it("leaves an address not found when the answer is below the score threshold, elsewhere or empty", async () => {
    const { fetch } = fakeService();
    const addresses = ["Chez Paulette, 76000 Rouen", "Salle polyvalente, 76000 Rouen", "zzzz qqqq"];
    const { places, notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })(addresses);

    expect(places.size).toBe(0);
    expect(notFound).toEqual(addresses);
    expect(failures).toEqual([]);
  });

  it("leaves an address not found when the answer is in a commune whose name ends the written one", async () => {
    const real = JSON.parse(fixture("housenumber"));
    Object.assign(real.features[0].properties, { city: "Saint-Aignan", postcode: "41110", citycode: "41198" });
    const { fetch } = fakeService({ "1 Rue X, 76130 Mont-Saint-Aignan": JSON.stringify(real) });

    const { notFound } = await geoplateformeGeocoder({ cacheFile, fetch })(["1 Rue X, 76130 Mont-Saint-Aignan"]);

    expect(notFound).toEqual(["1 Rue X, 76130 Mont-Saint-Aignan"]);
  });

  it("reads a postal code written with a space", async () => {
    const { fetch, requests } = fakeService({ "76 100 Rouen": fixture("municipality") });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(["76 100 Rouen"]);

    expect(places.get("76 100 Rouen")).toEqual({ insee: "76540", postalCode: "76100" });
    expect(requests[0].searchParams.get("type")).toBe("municipality");
  });

  it("gives a town without postal code its commune only, so Rouen gets no bank", async () => {
    const { fetch, requests } = fakeService({ Rouen: fixture("municipality") });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(["Rouen"]);

    expect(places.get("Rouen")).toEqual({ insee: "76540", postalCode: "" });
    expect(requests[0].searchParams.get("type")).toBe("municipality");
  });

  it("accepts an answer in the town of a Cedex postal code", async () => {
    const address = "42 Rue Henri II Plantagenêt, 76037 Rouen Cedex 1";
    const { fetch } = fakeService({ [address]: fixture("housenumber") });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })([address]);
    expect(places.get(address)).toMatchObject({ lat: 49.42621, insee: "76540", postalCode: "76100" });
  });

  it("compares only the town, not what is written after it", async () => {
    const addresses = ["42 Rue Henri II Plantagenêt, 76000 Rouen, France", "42 Rue Henri II Plantagenêt, 76000 Rouen (salle 2)"];
    const { fetch } = fakeService(Object.fromEntries(addresses.map((a) => [a, fixture("housenumber")])));
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(addresses);
    expect(places.size).toBe(2);
  });

  it("counts an address the service refuses (4xx) as not found, not as a service failure", async () => {
    const { fetch } = fakeService({ "76100 Rouen": 400, "Chez Paulette, 76000 Rouen": 429 });
    const { notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })(["76100 Rouen", "Chez Paulette, 76000 Rouen"]);
    expect(notFound).toEqual(["76100 Rouen"]);
    expect(failures).toEqual(["Chez Paulette, 76000 Rouen: HTTP 429"]);
  });

  it("asks the address index again when a street was taken for a town", async () => {
    const address = "Rue Henri II Plantagenêt Rouen";
    const { fetch, requests } = fakeService({
      [`${address}|municipality`]: fixture("municipality"),
      [address]: fixture("housenumber"),
    });
    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })([address]);
    expect(requests.map((r) => r.searchParams.get("type"))).toEqual(["municipality", null]);
    expect(places.get(address)).toMatchObject({ lat: 49.42621, insee: "76540" });
  });

  it("stops asking once the time budget is spent, counting the rest as failures", async () => {
    const { fetch, requests } = fakeService();
    const { failures } = await geoplateformeGeocoder({ cacheFile, fetch, budgetMs: 0 })(["76100 Rouen"]);
    expect(requests).toHaveLength(0);
    expect(failures).toEqual(["76100 Rouen: time budget spent"]);
  });

  it("stops asking once failures exceed the limit, the build failing anyway", async () => {
    const addresses = Array.from({ length: 40 }, (_, i) => `${i} Rue X, 76000 Rouen`);
    const { fetch, requests } = fakeService(Object.fromEntries(addresses.map((a) => [a, 503])));
    const { failures, total } = await geoplateformeGeocoder({ cacheFile, fetch })(addresses);
    expect(requests.length).toBeLessThan(addresses.length);
    expect(failures).toHaveLength(addresses.length);
    expect(total).toBe(addresses.length);
  });

  it("counts addresses once whatever their spelling", async () => {
    const { total } = await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(["76100 Rouen", "76100  rouen"]);
    expect(total).toBe(1);
  });

  it("still answers when the cache cannot be written", async () => {
    await writeFile(join(root, "file"), "");
    const { places } = await geoplateformeGeocoder({ cacheFile: join(root, "file", "geocoding.json"), fetch: fakeService().fetch })([
      "76100 Rouen",
    ]);
    expect(places.size).toBe(1);
  });

  it("reports addresses the service fails on, apart from those not found", async () => {
    const { fetch } = fakeService({ ...ANSWERS, "76100 Rouen": 503 });
    const { places, notFound, failures } = await geoplateformeGeocoder({ cacheFile, fetch })([
      "76100 Rouen",
      "42 Rue Henri II Plantagenêt, 76100 Rouen",
    ]);

    expect(failures).toEqual(["76100 Rouen: HTTP 503"]);
    expect(notFound).toEqual([]);
    expect([...places.keys()]).toEqual(["42 Rue Henri II Plantagenêt, 76100 Rouen"]);
  });

  it("reuses the answers of an earlier build without asking the service again", async () => {
    const addresses = ["42 Rue Henri II Plantagenêt, 76100 Rouen", "76100 Rouen"];
    const yesterday = await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(addresses);

    const today = await geoplateformeGeocoder({ cacheFile, fetch: offline })(addresses);

    expect(today.failures).toEqual([]);
    expect(today.places).toEqual(yesterday.places);
  });

  it("matches cached addresses whatever their case, spacing or accents", async () => {
    await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(["42 Rue Henri II Plantagenêt, 76100 Rouen"]);

    const { places } = await geoplateformeGeocoder({ cacheFile, fetch: offline })([
      "42  rue Henri II Plantagenet,  76100 ROUEN",
    ]);

    expect(places.get("42  rue Henri II Plantagenet,  76100 ROUEN")?.insee).toBe("76540");
  });

  it("keeps the cache to the addresses of the last build", async () => {
    const { fetch } = fakeService();
    await geoplateformeGeocoder({ cacheFile, fetch })(["42 Rue Henri II Plantagenêt, 76100 Rouen", "76100 Rouen"]);
    await geoplateformeGeocoder({ cacheFile, fetch })(["76100 Rouen"]);

    const { failures } = await geoplateformeGeocoder({ cacheFile, fetch: offline })([
      "42 Rue Henri II Plantagenêt, 76100 Rouen",
    ]);
    expect(failures).toEqual(["42 Rue Henri II Plantagenêt, 76100 Rouen: network down"]);
  });

  it("asks again for an address not found in an earlier build", async () => {
    await geoplateformeGeocoder({ cacheFile, fetch: fakeService().fetch })(["Chez Paulette, 76000 Rouen"]);
    const { fetch, requests } = fakeService();

    await geoplateformeGeocoder({ cacheFile, fetch })(["Chez Paulette, 76000 Rouen"]);

    expect(requests).toHaveLength(1);
  });

  it("starts from an empty cache when the file is unreadable", async () => {
    await mkdir(dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, "{not json");
    const { fetch, requests } = fakeService();

    const { places } = await geoplateformeGeocoder({ cacheFile, fetch })(["76100 Rouen"]);

    expect(requests).toHaveLength(1);
    expect(places.get("76100 Rouen")?.insee).toBe("76540");
    expect(JSON.parse(await readFile(cacheFile, "utf8"))).toBeTruthy();
  });

  it("asks once per distinct address", async () => {
    const { fetch, requests } = fakeService();
    await geoplateformeGeocoder({ cacheFile, fetch })(["76100 Rouen", "76100 Rouen", "76100  rouen"]);
    expect(requests).toHaveLength(1);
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

describe("addressesToGeocode", () => {
  it("lists the addresses of places without position, sessions held elsewhere included", () => {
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
    ];

    expect(addressesToGeocode(events)).toEqual(["42 Rue Henri II Plantagenêt, 76100 Rouen", "76690 Clères"]);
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

  it("keeps a sector known without position, and adds the geocoded position", () => {
    const [located] = withGeocodedPlaces(
      [event({ address: "42 Rue Henri II Plantagenêt, 76100 Rouen", sector: "rive-droite" })],
      places,
    );
    expect(located).toMatchObject({ lat: 49.42621, sector: "rive-droite" });
  });
});
