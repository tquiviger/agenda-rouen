import { readFileSync } from "node:fs";
import * as cheerio from "cheerio";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeEvents } from "../merge";
import { createJdsSource, dayUrl, parseDateText, parseDayPage, parseDetailPage } from "./jds";

const read = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");
const fixture = read("jds-day.html");
const expoDetail = read("jds-detail-expo.html");
const cineclubDetail = read("jds-detail-cineclub.html");

describe("dayUrl", () => {
  it("uses unaccented French month names", () => {
    expect(dayUrl("2026-12-12")).toBe(
      "https://www.jds.fr/rouen/agenda/agenda-du-jour/samedi-12-decembre-2026-12-12-2026_JPJ",
    );
    expect(dayUrl("2027-08-01")).toContain("/dimanche-1-aout-2027-1-8-2027_JPJ");
  });
});

describe("parseDateText", () => {
  it("parses a single date", () => {
    expect(parseDateText("Le 12/12/2026", "2026-12-08")).toEqual({ start: "2026-12-12", end: null });
  });

  it("parses an arrow range", () => {
    expect(parseDateText("08/12/2026 → 31/12/2026", "2026-12-08")).toEqual({
      start: "2026-12-08",
      end: "2026-12-31",
    });
  });

  it("parses a Du/au range", () => {
    expect(parseDateText("Du 18/03/2026 au 04/11/2026", "2026-03-20")).toEqual({
      start: "2026-03-18",
      end: "2026-11-04",
    });
  });

  it("starts Jusqu'au events the day before the page day (already running)", () => {
    expect(parseDateText("Jusqu'au 27/12/2026", "2026-12-12")).toEqual({
      start: "2026-12-11",
      end: "2026-12-27",
    });
  });

  it("rejects unknown or invalid formats", () => {
    expect(parseDateText("Tous les samedis", "2026-12-12")).toBeNull();
    expect(parseDateText("Le 31/02/2026", "2026-12-12")).toBeNull();
  });
});

describe("parseDayPage", () => {
  const events = parseDayPage(fixture, "2026-12-12");

  it("parses every card of a real JDS page", () => {
    expect(events.map((e) => e.title)).toEqual([
      "Marché de Noël de Rouen 2026",
      "Cité Immersive Vikings",
      "Quevilly - Aubagne (Football National 1)",
      'Exposition "De proche en proche, trouver son nom"',
    ]);
  });

  it("extracts all fields", () => {
    expect(events[2]).toMatchObject({
      date_start: "2026-12-12",
      date_end: null,
      location: "Stade Robert Diochon - Le Petit-Quevilly",
      raw_category: "Matchs à Rouen",
      source: "jds",
    });
    expect(events[2].url).toMatch(/^https:\/\/www\.jds\.fr\/.+_A$/);
    expect(events[2].image_url).toMatch(/^https:\/\/www\.jds\.fr\/medias\//);
    expect(events[0].description).not.toBe("");
  });

  it("drops the leading \"Description :\" label", () => {
    expect(events[3].description).toMatch(/^Une exposition de Marianne Mispelaëre/);
  });

  it("returns nothing when the list markup is gone", () => {
    expect(parseDayPage("<html><body><p>Refonte du site</p></body></html>", "2026-12-12")).toEqual([]);
  });
});

describe("parseDetailPage", () => {
  it("reads the real start, the venue and its address from an exhibition page", () => {
    expect(parseDetailPage(expoDetail)).toEqual({
      date_start: "2026-10-13",
      date_end: "2027-01-17",
      location: "Tour des Archives de Rouen",
      address: "42 Rue Henri II Plantagenêt, 76100 Rouen",
      image_url: "https://www.jds.fr/medias/image/expositions-1-127052-1200-630.webp",
    });
  });

  it("reads the time of a one-day event and splits a venue from its street at the comma", () => {
    expect(parseDetailPage(cineclubDetail)).toEqual({
      date_start: "2026-12-08",
      date_end: null,
      time: "20:00",
      location: "Maison Pour Tous",
      address: "2 Rue du Sergent Major Tiremberg, 76300 Sotteville-lès-Rouen",
      image_url:
        "https://www.jds.fr/medias/image/d88acb5db3fc9718bcf7698d9f19083c2a1459026665dc83-1165866-1200-630.webp",
    });
  });

  it("splits at the line break first and keeps the street as written", () => {
    const twoNumbers = expoDetail.replace("42 Rue Henri II Plantagen", "40, 42 Rue Henri II Plantagen");
    expect(parseDetailPage(twoNumbers)).toMatchObject({
      location: "Tour des Archives de Rouen",
      address: "40, 42 Rue Henri II Plantagenêt, 76100 Rouen",
    });
  });

  it("reads Event subtypes, as JDS types its shows", () => {
    for (const type of ["ComedyEvent", "Festival", ["MusicEvent", "Thing"]]) {
      const subtyped = cineclubDetail.replace('"@type":"Event"', `"@type":${JSON.stringify(type)}`);
      expect(parseDetailPage(subtyped)).toMatchObject({ date_start: "2026-12-08", location: "Maison Pour Tous" });
    }
  });

  it("fails on a page without a readable Event block", () => {
    const withoutEvent = expoDetail.replaceAll('"@type":"Event"', '"@type":"Thing"');
    expect(parseDetailPage(withoutEvent)).toBeNull();
    expect(parseDetailPage(fixture)).toBeNull();
  });
});

describe("jds source", () => {
  const window = { today: "2026-12-12", days: 1 };
  const listed = parseDayPage(fixture, window.today);
  const [marche, , quevilly] = listed;
  afterEach(() => vi.restoreAllMocks());

  const fakeFetch = (pages: Record<string, string | number>) => async (url: string) => {
    const page = pages[url] ?? 404;
    return typeof page === "number" ? new Response("", { status: page }) : new Response(page);
  };

  /** The real day page with its cards repeated under distinct links, to reach the failure threshold. */
  function dayPageWithCopies(copies: number): string {
    const $ = cheerio.load(fixture);
    const list = $("ul.list-articles-v2");
    const cards = list.children("li").toArray();
    for (let i = 1; i < copies; i++) {
      for (const card of cards) {
        const copy = $(card).clone();
        copy.find('a[href$="_A"]').each((_, a) => {
          $(a).attr("href", ($(a).attr("href") ?? "").replace(/_A$/, `-${i}_A`));
        });
        list.append(copy);
      }
    }
    return $.html();
  }

  const detailsFor = (html: string, detail: string) =>
    Object.fromEntries(parseDayPage(html, window.today).map((e) => [e.url, detail]));

  it("completes each day-list card with its detail page", async () => {
    const source = createJdsSource(
      fakeFetch({ [dayUrl(window.today)]: fixture, ...detailsFor(fixture, expoDetail), [quevilly.url]: cineclubDetail }),
    );
    const events = await source.scrape(window);

    expect(events.find((e) => e.url === marche.url)).toMatchObject({
      title: marche.title,
      description: marche.description,
      date_start: "2026-10-13",
      date_end: "2027-01-17",
      time: "",
      location: "Tour des Archives de Rouen",
      address: "42 Rue Henri II Plantagenêt, 76100 Rouen",
      image_url: "https://www.jds.fr/medias/image/expositions-1-127052-1200-630.webp",
      raw_category: marche.raw_category,
    });
    expect(events.find((e) => e.url === quevilly.url)).toMatchObject({
      date_start: "2026-12-08",
      date_end: null,
      time: "20:00",
      location: "Maison Pour Tous",
    });
  });

  it("keeps the time only for a one-day event", async () => {
    const overSeveralDays = cineclubDetail.replace('"endDate":"2026-12-08"', '"endDate":"2026-12-20"');
    const source = createJdsSource(
      fakeFetch({ [dayUrl(window.today)]: fixture, ...detailsFor(fixture, overSeveralDays) }),
    );
    const events = await source.scrape(window);
    expect(events[0]).toMatchObject({ date_start: "2026-12-08", date_end: "2026-12-20", time: "" });
  });

  it("keeps the day-list data of an event whose detail page fails, and warns", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dayPage = dayPageWithCopies(3);
    const source = createJdsSource(
      fakeFetch({ [dayUrl(window.today)]: dayPage, ...detailsFor(dayPage, expoDetail), [quevilly.url]: 500 }),
    );
    const events = await source.scrape(window);

    expect(events).toHaveLength(12);
    expect(events.find((e) => e.url === quevilly.url)).toEqual(quevilly);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("1 detail page(s)"), [expect.stringContaining(quevilly.url)]);
  });

  it("fails when more than 10% of the detail pages fail", async () => {
    const dayPage = dayPageWithCopies(3);
    const source = createJdsSource(
      fakeFetch({
        [dayUrl(window.today)]: dayPage,
        ...detailsFor(dayPage, expoDetail),
        [quevilly.url]: 500,
        [marche.url]: fixture,
      }),
    );
    await expect(source.scrape(window)).rejects.toThrow(/2\/12 detail pages failed/);
  });

  it("gives an event the same id whether its detail page answers or not", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const dayPage = dayPageWithCopies(3);
    const pages = { [dayUrl(window.today)]: dayPage, ...detailsFor(dayPage, expoDetail) };
    const ids = async (pages: Record<string, string | number>) => {
      const raw = await createJdsSource(fakeFetch(pages)).scrape(window);
      return mergeEvents(raw, new Map()).find((e) => e.urls.includes(marche.url))?.id;
    };
    const withDetail = await ids(pages);
    const withoutDetail = await ids({ ...pages, [marche.url]: 404 });

    expect(withDetail).toBeDefined();
    expect(withDetail).toBe(withoutDetail);
  });
});
