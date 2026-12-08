import { readFileSync } from "node:fs";
import * as cheerio from "cheerio";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeEvents } from "../merge";
import { createJdsSource, dayUrl, parseDateText, parseDayPage, parseDetailPage } from "./jds";

const read = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");
const fixture = read("jds-day.html");
const expoDetail = read("jds-detail-expo.html");
const cineclubDetail = read("jds-detail-cineclub.html");
const freeDetail = read("jds-detail-gratuit.html");
const pricedDetail = read("jds-detail-concert-prix.html");
const freeUrl = "https://www.jds.fr/rouen/expos/exposition-le-silence-du-trait-1829376_A";
const pricedUrl = "https://www.jds.fr/rouen/concerts/musique-classique/ca-pirouette-1647448_A";
const cineclubUrl =
  "https://www.jds.fr/rouen/spectacles/cinema/cineclub-de-decembre-a-la-maison-pour-tous-de-sotteville-les-rouen-1849181_A";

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
      free: false,
      price:
        "Gratuit pour les adhérents de la Maison Pour Tous (avec un.e invité.e par adhérent.es et par séance), 2€ pour les non adhérents",
    });
  });

  it("splits at the line break first and keeps the street as written", () => {
    const twoNumbers = expoDetail.replace("42 Rue Henri II Plantagen", "40, 42 Rue Henri II Plantagen");
    expect(parseDetailPage(twoNumbers)).toMatchObject({
      location: "Tour des Archives de Rouen",
      address: "40, 42 Rue Henri II Plantagenêt, 76100 Rouen",
    });
  });

  it("decodes HTML entities in the place name", () => {
    const encoded = cineclubDetail.replace('"name":"Maison Pour Tous ,', '"name":"Th&eacute;&acirc;tre de l&#039;&Eacute;cho ,');
    expect(parseDetailPage(encoded)?.location).toBe("Théâtre de l'Écho");
  });

  it("splits the street at a comma before a street word", () => {
    const named = cineclubDetail.replace("Maison Pour Tous , 2 Rue du Sergent Major Tiremberg", "Le 106, Quai Jean de B\\u00e9thencourt");
    expect(parseDetailPage(named)).toMatchObject({
      location: "Le 106",
      address: "Quai Jean de Béthencourt, 76300 Sotteville-lès-Rouen",
    });
  });

  it("reads the event in Paris time when JSON-LD writes another offset", () => {
    const utc = cineclubDetail.replace('"startDate":"2026-12-08T20:00:00+01:00"', '"startDate":"2026-12-08T23:30:00Z"');
    expect(parseDetailPage(utc)).toMatchObject({ date_start: "2026-12-09", time: "00:30" });
  });

  it("prefers the Event of the card's URL and reads @graph blocks", () => {
    const other = `<script type="application/ld+json">{"@graph":[{"@type":["Event", 5],"url":"https://www.jds.fr/autre_A","startDate":"2026-12-01"}]}</script>`;
    const withOther = cineclubDetail.replace("<head>", `<head>${other}`);
    expect(parseDetailPage(withOther)?.date_start).toBe("2026-12-01");
    expect(parseDetailPage(withOther, cineclubUrl)?.date_start).toBe("2026-12-08");
  });

  it("reads Event subtypes, as JDS types its shows", () => {
    for (const type of ["ComedyEvent", "Festival", ["MusicEvent", "Thing"]]) {
      const subtyped = cineclubDetail.replace('"@type":"Event"', `"@type":${JSON.stringify(type)}`);
      expect(parseDetailPage(subtyped)).toMatchObject({ date_start: "2026-12-08", location: "Maison Pour Tous" });
    }
  });

  it("reads the status in every form schema.org allows", () => {
    const scheduled = '"eventStatus":"https:\\/\\/schema.org\\/EventScheduled"';
    expect(cineclubDetail).toContain(scheduled);
    const statusOf = (json: string) => parseDetailPage(cineclubDetail.replace(scheduled, `"eventStatus":${json}`), cineclubUrl)?.status;
    expect(parseDetailPage(cineclubDetail, cineclubUrl)?.status).toBe("EventScheduled");
    expect(statusOf('"EventCancelled"')).toBe("EventCancelled");
    expect(statusOf('"http://www.schema.org/EventPostponed/"')).toBe("EventPostponed");
    expect(statusOf('"schema:EventRescheduled"')).toBe("EventRescheduled");
    expect(statusOf('"eventcancelled"')).toBe("EventCancelled");
    expect(statusOf('{"@id":"https://schema.org/EventCancelled"}')).toBe("EventCancelled");
    expect(statusOf('["https://schema.org/EventPostponed", "https://schema.org/EventScheduled"]')).toBe("EventPostponed");
  });

  it("reads the status only from the Event of the card's URL, whatever its scheme or trailing slash", () => {
    expect(parseDetailPage(cineclubDetail, cineclubUrl.replace("https:", "http:") + "/")?.status).toBe("EventScheduled");
    expect(parseDetailPage(cineclubDetail, "https://www.jds.fr/autre_A")).toMatchObject({ location: "Maison Pour Tous" });
    expect(parseDetailPage(cineclubDetail, "https://www.jds.fr/autre_A")).not.toHaveProperty("status");
    expect(parseDetailPage(cineclubDetail)).not.toHaveProperty("status");
  });

  it("reads whether the event is free from the Tarifs block, and omits it when unknown", () => {
    expect(parseDetailPage(freeDetail)?.free).toBe(true);
    expect(parseDetailPage(pricedDetail)?.free).toBe(false);
    // "Gratuit pour les adhérents" then "2€ pour les non adhérents" on the next line.
    expect(parseDetailPage(cineclubDetail)?.free).toBe(false);
    // "NC"
    expect(parseDetailPage(expoDetail)).not.toHaveProperty("free");
  });

  it("reads each paragraph of the Tarifs block apart", () => {
    const twoParagraphs = freeDetail.replace('<div class="tarifs"><p>Gratuit</p>', '<div class="tarifs"><p>Gratuit</p><p>Sur réservation</p>');
    expect(twoParagraphs).not.toBe(freeDetail);
    expect(parseDetailPage(twoParagraphs)?.free).toBe(true);
    const listed = freeDetail.replace('<div class="tarifs"><p>Gratuit</p>', '<div class="tarifs"><ul><li>Entrée libre</li><li>Enfants : atelier sur inscription</li></ul>');
    expect(parseDetailPage(listed)?.free).toBe(true);
  });

  it("keeps the Tarifs text as the price, on one line, and no price for NC", () => {
    expect(parseDetailPage(freeDetail)?.price).toBe("Gratuit");
    expect(parseDetailPage(pricedDetail)?.price).toBe("De 7€ à 38€");
    expect(parseDetailPage(cineclubDetail)?.price).toBe(
      "Gratuit pour les adhérents de la Maison Pour Tous (avec un.e invité.e par adhérent.es et par séance), 2€ pour les non adhérents",
    );
    expect(parseDetailPage(expoDetail)).not.toHaveProperty("price");
  });

  it("reads the Billetterie link as the booking, and ignores the Contacts block", () => {
    expect(parseDetailPage(pricedDetail)?.booking).toEqual({ url: "http://www.operaorchestrenormandierouen.fr/" });
    expect(parseDetailPage(freeDetail)?.booking).toEqual({
      url: "https://www.afnormandie.org/culture/saison-culturelle-grand-public/event-453-exposition-le-silence-du-trait.html",
    });
    // Contacts with a phone, an e-mail and a website, but no booking block.
    expect(parseDetailPage(cineclubDetail)).not.toHaveProperty("booking");
    expect(parseDetailPage(expoDetail)).not.toHaveProperty("booking");
  });

  it("prefers the Billetterie link of the booking block, else its first http(s) link", () => {
    const billetterie =
      '<a class="word-break-all" href="http://www.operaorchestrenormandierouen.fr" target="_blank" rel="nofollow">Billetterie</a>';
    const withSiteFirst = pricedDetail.replace(billetterie, `<a href="https://www.site.fr/">Site</a>${billetterie}`);
    expect(withSiteFirst).not.toBe(pricedDetail);
    expect(parseDetailPage(withSiteFirst)?.booking).toEqual({ url: "http://www.operaorchestrenormandierouen.fr/" });
    const renamed = pricedDetail.replace(billetterie, billetterie.replace(">Billetterie<", ">Réservation<"));
    expect(parseDetailPage(renamed)?.booking).toEqual({ url: "http://www.operaorchestrenormandierouen.fr/" });
  });

  it("keeps only an http(s) booking link", () => {
    const notWeb = pricedDetail.replace(
      'href="http://www.operaorchestrenormandierouen.fr" target="_blank" rel="nofollow">Billetterie',
      'href="mailto:billetterie@oonr.fr" target="_blank" rel="nofollow">Billetterie',
    );
    expect(notWeb).not.toBe(pricedDetail);
    expect(parseDetailPage(notWeb)).not.toHaveProperty("booking");
  });

  it("reads the credit under the detail image, without its leading ©", () => {
    expect(parseDetailPage(cineclubDetail, cineclubUrl)?.image_credit).toBe("Maison Pour Tous");
    expect(parseDetailPage(freeDetail, freeUrl)?.image_credit).toBe("Alliance Française de Normandie");
    // "&copy; ©Gilles-Brunet": JDS adds its own © to the one the organizer wrote.
    expect(parseDetailPage(pricedDetail, pricedUrl)?.image_credit).toBe("Gilles-Brunet");
    expect(parseDetailPage(expoDetail)).not.toHaveProperty("image_credit");
  });

  it("gives no credit with the image of another event's block", () => {
    const other = `<script type="application/ld+json">{"@type":"Event","url":"https://www.jds.fr/autre_A","startDate":"2026-12-01","image":"https://www.jds.fr/medias/image/autre-1-1200-630.webp"}</script>`;
    const withOther = cineclubDetail.replace("<head>", `<head>${other}`);
    expect(parseDetailPage(withOther)).toMatchObject({ image_url: "https://www.jds.fr/medias/image/autre-1-1200-630.webp" });
    expect(parseDetailPage(withOther)).not.toHaveProperty("image_credit");
    expect(parseDetailPage(withOther, cineclubUrl)?.image_credit).toBe("Maison Pour Tous");
  });

  it("gives no credit when the page gives no image to replace the list one", () => {
    const withoutLdImage = cineclubDetail.replace(/"image":\{[^}]*\}/, '"image":null');
    expect(parseDetailPage(withoutLdImage, cineclubUrl)).not.toHaveProperty("image_url");
    expect(parseDetailPage(withoutLdImage, cineclubUrl)).not.toHaveProperty("image_credit");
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

  type Page = string | number | Error;
  const fakeFetch = (pages: Record<string, Page>) => async (url: string) => {
    const page = pages[url] ?? 404;
    if (page instanceof Error) throw page;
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
    const cineclubOnListedDay = cineclubDetail.replaceAll("2026-12-08", window.today);
    const source = createJdsSource(
      fakeFetch({ [dayUrl(window.today)]: fixture, ...detailsFor(fixture, expoDetail), [quevilly.url]: cineclubOnListedDay }),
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
      date_start: window.today,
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

  it("keeps the day-list dates when the detail dates miss the listed day or end before they start", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const beforeListedDay = cineclubDetail.replace(',"endDate":"2026-12-08"', "");
    const afterListedEnd = cineclubDetail.replace('"startDate":"2026-12-08T20:00:00+01:00","endDate":"2026-12-08"', '"startDate":"2026-12-30"');
    const source = createJdsSource(
      fakeFetch({ [dayUrl(window.today)]: fixture, ...detailsFor(fixture, expoDetail), [quevilly.url]: beforeListedDay, [marche.url]: afterListedEnd }),
    );
    const events = await source.scrape(window);

    expect(events.find((e) => e.url === quevilly.url)).toMatchObject({
      date_start: quevilly.date_start,
      date_end: null,
      time: "",
      location: "Maison Pour Tous",
    });
    expect(events.find((e) => e.url === marche.url)).toMatchObject({ date_start: marche.date_start, date_end: marche.date_end });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("2 detail page(s)"), expect.any(Array));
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
        [marche.url]: new TypeError("fetch failed"),
      }),
    );
    await expect(source.scrape(window)).rejects.toThrow(/2\/12 detail pages failed/);
  });

  it("fails when most detail pages lose their Event JSON-LD", async () => {
    const source = createJdsSource(fakeFetch({ [dayUrl(window.today)]: fixture, ...detailsFor(fixture, fixture) }));
    await expect(source.scrape(window)).rejects.toThrow(/4\/4 detail pages have no Event JSON-LD/);
  });

  it("keeps cards whose detail page is gone or has no Event without counting them as failures", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dayPage = dayPageWithCopies(3);
    const [, vikings, , expo] = listed;
    const source = createJdsSource(
      fakeFetch({
        [dayUrl(window.today)]: dayPage,
        ...detailsFor(dayPage, expoDetail),
        [quevilly.url]: 404,
        [marche.url]: 410,
        [vikings.url]: fixture,
        [expo.url]: 500,
      }),
    );
    const events = await source.scrape(window);

    expect(events.find((e) => e.url === quevilly.url)).toEqual(quevilly);
    expect(events.find((e) => e.url === vikings.url)).toEqual(vikings);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("3 detail page(s) gone or without an Event"), expect.any(Array));
  });

  it("keeps the day-list data of the cards left when the detail time budget runs out", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const source = createJdsSource(fakeFetch({ [dayUrl(window.today)]: fixture, ...detailsFor(fixture, expoDetail) }), {
      detailBudgetMs: 0,
    });
    expect(await source.scrape(window)).toEqual(listed);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("time budget"));
  });

  /** The real cineclub page made the detail page of `card`, with its status and dates changed. */
  const withStatus = (status: string, card: { url: string }, dates = { start: window.today, end: window.today }) =>
    cineclubDetail
      .replace(`"url":${JSON.stringify(cineclubUrl).replaceAll("/", "\\/")}`, `"url":${JSON.stringify(card.url)}`)
      .replace("https:\\/\\/schema.org\\/EventScheduled", `https:\\/\\/schema.org\\/${status}`)
      .replace('"startDate":"2026-12-08T20:00:00+01:00"', `"startDate":"${dates.start}T20:00:00+01:00"`)
      .replace('"endDate":"2026-12-08"', `"endDate":"${dates.end}"`);

  it("drops cancelled and postponed events and logs how many", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const [, vikings, , expo] = listed;
    const source = createJdsSource(
      fakeFetch({
        [dayUrl(window.today)]: fixture,
        ...detailsFor(fixture, expoDetail),
        [quevilly.url]: withStatus("EventCancelled", quevilly),
        [vikings.url]: withStatus("EventPostponed", vikings),
      }),
    );
    const events = await source.scrape(window);

    expect(events.map((e) => e.url)).toEqual([marche.url, expo.url]);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("dropped 2 cancelled or postponed event(s)"),
      expect.arrayContaining([`EventCancelled: ${quevilly.url}`, `EventPostponed: ${vikings.url}`]),
    );
  });

  it("keeps a card whose detail page cancels another event", async () => {
    const source = createJdsSource(
      fakeFetch({
        [dayUrl(window.today)]: fixture,
        ...detailsFor(fixture, expoDetail),
        [quevilly.url]: withStatus("EventCancelled", { url: "https://www.jds.fr/autre_A" }),
      }),
    );
    const events = await source.scrape(window);

    expect(events.find((e) => e.url === quevilly.url)).toMatchObject({ location: "Maison Pour Tous" });
  });

  it("keeps a rescheduled event at its new dates", async () => {
    const source = createJdsSource(
      fakeFetch({
        [dayUrl(window.today)]: fixture,
        ...detailsFor(fixture, expoDetail),
        [quevilly.url]: withStatus("EventRescheduled", quevilly, { start: window.today, end: "2026-12-14" }),
      }),
    );
    const events = await source.scrape(window);

    expect(events.find((e) => e.url === quevilly.url)).toMatchObject({ date_start: window.today, date_end: "2026-12-14" });
    expect(events.find((e) => e.url === quevilly.url)).not.toHaveProperty("status");
  });

  it("moves a rescheduled event to new dates off the listed day, within the window", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const month = { today: window.today, days: 30 };
    const source = createJdsSource(
      fakeFetch({
        [dayUrl(window.today)]: fixture,
        ...detailsFor(fixture, expoDetail),
        [quevilly.url]: withStatus("EventRescheduled", quevilly, { start: "2026-12-20", end: "2026-12-20" }),
        [marche.url]: withStatus("EventRescheduled", marche, { start: "2027-02-20", end: "2027-02-20" }),
      }),
    );
    const events = await source.scrape(month);

    expect(events.find((e) => e.url === quevilly.url)).toMatchObject({ date_start: "2026-12-20", date_end: null, time: "20:00" });
    expect(events.find((e) => e.url === marche.url)).toMatchObject({ date_start: marche.date_start, date_end: marche.date_end });
  });

  it("gives an event the same id whether its detail page answers or not", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const dayPage = dayPageWithCopies(3);
    const pages = { [dayUrl(window.today)]: dayPage, ...detailsFor(dayPage, expoDetail) };
    const ids = async (pages: Record<string, Page>) => {
      const raw = await createJdsSource(fakeFetch(pages)).scrape(window);
      return mergeEvents(raw, new Map()).find((e) => e.urls.includes(marche.url))?.id;
    };
    const withDetail = await ids(pages);
    const withoutDetail = await ids({ ...pages, [marche.url]: 404 });

    expect(withDetail).toBeDefined();
    expect(withDetail).toBe(withoutDetail);
  });
});
