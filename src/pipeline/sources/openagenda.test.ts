import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DateWindow } from "../types";
import { fullAddress, type OaEvent, parseOpenAgendaEvent } from "./openagenda";

const WINDOW: DateWindow = { today: "2026-12-07", days: 30 };

const sessionsFixture = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-sessions.json", import.meta.url), "utf8"),
) as { events: OaEvent[] };
const parseFixture = (title: string, window: DateWindow = WINDOW) =>
  parseOpenAgendaEvent(sessionsFixture.events.find((e) => e.title === title)!, "openagenda_metropole", window)!;

describe("OpenAgenda sessions (real fixture captured on 2026-12-07)", () => {
  it("keeps the sessions of an event with sessions, with their start and end times", () => {
    const sorcellerie = parseFixture("Sorcellerie");
    expect(sorcellerie.continuous).toBe(false);
    expect(sorcellerie.sessions).toEqual([
      { date: "2026-12-09", start: "09:30", end: "10:30" },
      { date: "2026-12-09", start: "11:30", end: "12:30" },
      { date: "2026-12-09", start: "14:00", end: "15:00" },
      { date: "2026-12-21", start: "09:30", end: "10:30" },
      { date: "2026-12-21", start: "11:30", end: "12:30" },
      { date: "2026-12-21", start: "14:00", end: "15:00" },
    ]);
  });

  it("records the last day its sessions cover, the end of the window", () => {
    expect(parseFixture("S'emparer du paysage").sessions_until).toBe("2027-01-05");
    expect(parseFixture("Sorcellerie", { today: "2026-12-22", days: 30 }).sessions_until).toBeUndefined();
  });

  it("flags as continuous a spread-out event with at least 8 session days in the window", () => {
    // Exhibition open on weekdays: 10 opening days between December 7 and 18.
    expect(parseFixture("S'emparer du paysage").continuous).toBe(true);
  });

  it("keeps an event continuous in its last days when its sessions cover 60% of its remaining days", () => {
    // Ends on December 12: 4 session days out of its 6 remaining days in the window.
    expect(parseFixture("Mirage").continuous).toBe(true);
  });

  it("flags occasional events as events with sessions, whatever their duration", () => {
    // 4 session days over 11 days; 5 sessions over 4 days, two of them on December 9.
    expect(parseFixture("Les Nuits Polaires").continuous).toBe(false);
    const concerts = parseFixture("Concerts de Noël du conservatoire");
    expect(concerts.continuous).toBe(false);
    expect(concerts.sessions?.filter((s) => s.date === "2026-12-09").map((s) => s.start)).toEqual(["17:00", "19:00"]);
  });

  it("ignores sessions outside the window", () => {
    const sorcellerie = parseFixture("Sorcellerie", { today: "2026-12-10", days: 12 });
    expect(sorcellerie.sessions?.map((s) => s.date)).toEqual(["2026-12-21", "2026-12-21", "2026-12-21"]);
  });

  it("keeps the real end time of a session ending after midnight", () => {
    const night = {
      ...sessionsFixture.events.find((e) => e.title === "Sorcellerie")!,
      timings: [{ begin: "2026-12-12T22:00:00+01:00", end: "2026-12-13T02:00:00+01:00" }],
    };
    expect(parseOpenAgendaEvent(night, "x", WINDOW)?.sessions).toEqual([
      { date: "2026-12-12", start: "22:00", end: "02:00", end_date: "2026-12-13" },
    ]);
  });

  it("keeps sessions whose timing has no end, with an empty end time", () => {
    const noEnd = {
      ...sessionsFixture.events.find((e) => e.title === "Sorcellerie")!,
      timings: [{ begin: "2026-12-09T20:00:00+01:00" }, { begin: "2026-12-12T20:00:00+01:00" }],
    };
    const event = parseOpenAgendaEvent(noEnd, "x", WINDOW)!;
    expect(event.sessions).toEqual([
      { date: "2026-12-09", start: "20:00", end: "" },
      { date: "2026-12-12", start: "20:00", end: "" },
    ]);
    expect(event.continuous).toBe(false);
  });

  it("ends the event on the day its last session starts when that session runs past midnight", () => {
    const overnight = {
      ...sessionsFixture.events.find((e) => e.title === "Sorcellerie")!,
      firstTiming: { begin: "2026-12-07T22:00:00+01:00", end: "2026-12-08T02:00:00+01:00" },
      lastTiming: { begin: "2026-12-14T22:00:00+01:00", end: "2026-12-15T02:00:00+01:00" },
      timings: [
        { begin: "2026-12-07T22:00:00+01:00", end: "2026-12-08T02:00:00+01:00" },
        { begin: "2026-12-14T22:00:00+01:00", end: "2026-12-15T02:00:00+01:00" },
      ],
    };
    const event = parseOpenAgendaEvent(overnight, "x", WINDOW)!;
    expect(event.date_end).toBe("2026-12-14");
    expect(event.continuous).toBe(false);
  });

  it("keeps the date-range behaviour when the event lists no timings", () => {
    const noTimings = { ...sessionsFixture.events.find((e) => e.title === "Sorcellerie")!, timings: [] };
    const event = parseOpenAgendaEvent(noTimings, "x", WINDOW)!;
    expect(event.sessions).toBeUndefined();
    expect(event.continuous).toBeUndefined();
    expect(event).toMatchObject({ date_start: "2026-12-09", date_end: "2026-12-21" });
  });

  it("keeps the date-range behaviour when no timing falls inside the window", () => {
    const event = parseFixture("Sorcellerie", { today: "2026-12-22", days: 30 });
    expect(event.sessions).toBeUndefined();
    expect(event.continuous).toBeUndefined();
  });

  it("does not treat a single timing over several days as an event with sessions", () => {
    const longTiming = {
      ...sessionsFixture.events.find((e) => e.title === "Sorcellerie")!,
      firstTiming: { begin: "2026-12-10T10:00:00+01:00", end: "2026-12-20T18:00:00+01:00" },
      lastTiming: { begin: "2026-12-10T10:00:00+01:00", end: "2026-12-20T18:00:00+01:00" },
      timings: [{ begin: "2026-12-10T10:00:00+01:00", end: "2026-12-20T18:00:00+01:00" }],
    };
    const event = parseOpenAgendaEvent(longTiming, "x", WINDOW)!;
    expect(event.continuous).toBeUndefined();
    expect(event.sessions).toEqual([{ date: "2026-12-10", start: "10:00", end: "18:00", end_date: "2026-12-20" }]);
  });
});

const page = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-page.json", import.meta.url), "utf8"),
) as { events: Parameters<typeof parseOpenAgendaEvent>[0][] };

describe("parseOpenAgendaEvent on a real API page", () => {
  const events = page.events.map((raw) => parseOpenAgendaEvent(raw, "openagenda_metropole", WINDOW));

  it("parses every event", () => {
    expect(events.map((e) => e?.title)).toEqual([
      "Puzzle participatif",
      "S'emparer du paysage",
      "Installations lumineuses à l'Aître Saint-Maclou",
      "Ensemble nous sommes Monet, l’incroyable défi",
      "Sorcellerie",
    ]);
  });

  it("produces valid dates, canonical URLs and real image files", () => {
    for (const e of events) {
      expect(e?.date_start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e?.url).toMatch(/^https:\/\/openagenda\.com\/.+\/events\//);
      if (e?.image_url) {
        expect(e.image_url).toMatch(/\.base\.image\.jpg$/);
      }
    }
    expect(events[0]).toMatchObject({ date_start: "2026-12-05", time: "10:00", location: "Bibliothèque Parment" });
  });

  it("keeps the place's position, to 5 decimals, and gives it its sector", () => {
    expect(events.map((e) => [e?.location, e?.lat, e?.lng, e?.sector])).toEqual([
      ["Bibliothèque Parment", 49.44296, 1.09311, "rive-droite"],
      ["Maison de l'Université", 49.45823, 1.0685, "metropole"],
      ["Aître Saint-Maclou", 49.43986, 1.09944, "rive-droite"],
      ["Porte 10 Espace d'exposition au CHU", 49.44057, 1.107, "rive-droite"],
      ["Place Saint-Sever", 49.43063, 1.08533, "rive-gauche"],
    ]);
  });

  it("keeps a summary of 6 words or more, even with a long description", () => {
    expect(events.slice(0, 3).map((e) => [e?.description, e?.summary])).toEqual([
      ["Cela fait 3 ans que notre puzzle est assemblé en moins de 10 jours.", undefined],
      [expect.stringMatching(/^Chaque jour, nous traversons des paysages/), "Automne Curieux"],
      ["Un Noël tropical et lumineux s’empare de l’Aître Saint-Maclou pour les fêtes", undefined],
    ]);
  });

  it("cuts a long description of more than 500 characters at a line or sentence end past 400, else at a word", () => {
    const sorcellerie = events.find((e) => e?.title === "Sorcellerie")!;
    expect(sorcellerie.description).toBe(
      "Sorcellerie est une quadrilogie de livres dont vous êtes le héros, publiée dans les années 80 et écrite par l’un des maîtres du genre, Steve Jackson. Guillaume Alix l’adapte en une série de quatre spectacles interactifs dans un univers entre Harry Potter et le Seigneur des Anneaux. Les spectateurs, munis d’une télécommande, votent et contrôlent un inventaire projeté sur scène et font évoluer l’histoire au gré de leurs décisions…",
    );
    const ends = ["moins de 10 jours.", "en avion ou même en…", "pour les fêtes", "en passant par Londres…", "de leurs décisions…"];
    // The description itself when it does not end as expected, so a failure shows it.
    expect(events.map((e, i) => (e?.description.endsWith(ends[i]) ? ends[i] : e?.description))).toEqual(ends);
  });
});

const base = {
  title: "Puzzle participatif",
  description: "Cela fait 3 ans que notre puzzle est assemblé en moins de 10 jours.",
  firstTiming: { begin: "2026-12-05T10:00:00.000+01:00", end: "2026-12-05T23:59:59.000+01:00" },
  lastTiming: { begin: "2027-02-06T00:00:00.000+01:00", end: "2027-02-06T18:00:00.000+01:00" },
  location: { name: "Bibliothèque Parment", address: "8 All. Eugène Delacroix", postalCode: "76000", city: "Rouen" },
  image: {
    base: "https://img.openagenda.com/main/",
    filename: "dacc660e.base.image.jpg",
    variants: [
      { filename: "dacc660e.full.image.jpg", type: "full" },
      { filename: "dacc660e.thumb.image.jpg", type: "thumbnail" },
    ],
  },
  canonicalUrl: "https://openagenda.com/rouen-bibliotheques/events/5730067_puzzle-participatif",
};

describe("parseOpenAgendaEvent edge cases", () => {
  it("maps a real-shaped event", () => {
    expect(parseOpenAgendaEvent(base, "openagenda_metropole", WINDOW)).toEqual({
      title: "Puzzle participatif",
      description: "Cela fait 3 ans que notre puzzle est assemblé en moins de 10 jours.",
      date_start: "2026-12-05",
      date_end: "2027-02-06",
      time: "10:00",
      location: "Bibliothèque Parment",
      address: "8 All. Eugène Delacroix, 76000, Rouen",
      url: "https://openagenda.com/rouen-bibliotheques/events/5730067_puzzle-participatif",
      image_url: "https://img.openagenda.com/main/dacc660e.base.image.jpg",
      source: "openagenda_metropole",
      raw_category: "",
      sector: "rive-droite",
    });
  });

  it("does not repeat the postal code and city already in the address", () => {
    const event = parseOpenAgendaEvent(
      { ...base, location: { name: "Baba Yaga", address: "166, place Henry IV, 76000 Rouen", postalCode: "76000", city: "Rouen" } },
      "x",
      WINDOW,
    );
    expect(event?.address).toBe("166, place Henry IV, 76000 Rouen");
  });

  it("only skips postal code and city when the street already ends with them", () => {
    expect(fullAddress("166, place Henry IV, 76000 Rouen", "76000", "Rouen")).toBe("166, place Henry IV, 76000 Rouen");
    expect(fullAddress("12 rue de Rouen", "76000", "Rouen")).toBe("12 rue de Rouen, 76000, Rouen");
    expect(fullAddress("3 rue Eugène Varlin", "76260", "Eu")).toBe("3 rue Eugène Varlin, 76260, Eu");
    expect(fullAddress("", "76000", "Rouen")).toBe("76000, Rouen");
  });

  it("gives a place without INSEE code its sector from its city and postal code", () => {
    const event = parseOpenAgendaEvent(
      { ...base, location: { ...base.location, latitude: 49.437949, longitude: 1.105227, insee: null } },
      "x",
      WINDOW,
    );
    expect(event).toMatchObject({ lat: 49.43795, lng: 1.10523, sector: "rive-droite" });
  });

  it("reads multilingual fields", () => {
    const event = parseOpenAgendaEvent({ ...base, title: { fr: "Concert", en: "Gig" } }, "x", WINDOW);
    expect(event?.title).toBe("Concert");
  });

  it("drops the image when only the directory prefix is given", () => {
    const event = parseOpenAgendaEvent({ ...base, image: { base: "https://img.openagenda.com/main/" } }, "x", WINDOW);
    expect(event?.image_url).toBe("");
  });

  it("falls back to registration then links, skipping anything but http(s)", () => {
    const noCanonical = { ...base, canonicalUrl: undefined };
    expect(
      parseOpenAgendaEvent(
        { ...noCanonical, registration: [{ type: "link", value: "mailto:a@b.fr" }, { type: "link", value: "https://billet.fr" }] },
        "x",
        WINDOW,
      )?.url,
    ).toBe("https://billet.fr/");
    expect(
      parseOpenAgendaEvent({ ...noCanonical, links: [{ link: "mailto:a@b.fr" }, { link: "https://site.fr" }] }, "x", WINDOW)?.url,
    ).toBe("https://site.fr/");
    expect(parseOpenAgendaEvent({ ...base, canonicalUrl: "javascript:alert(1)" }, "x", WINDOW)?.url).toBe("");
  });

  it("rejects events without title or start date", () => {
    expect(parseOpenAgendaEvent({ ...base, title: "" }, "x", WINDOW)).toBeNull();
    expect(parseOpenAgendaEvent({ ...base, firstTiming: null }, "x", WINDOW)).toBeNull();
  });
});

describe("parseOpenAgendaEvent description", () => {
  const described = (description: string, longDescription?: string) =>
    parseOpenAgendaEvent({ ...base, description, longDescription }, "x", WINDOW)!;

  it("replaces a summary of under 6 words with the long description, as plain text, and keeps the summary aside", () => {
    const event = described("Rouen Givrée", "Un spectacle **interactif** dont vous êtes le héros.  \nÀ partir de 6 ans");
    expect(event.description).toBe("Un spectacle interactif dont vous êtes le héros.\nÀ partir de 6 ans");
    expect(event.summary).toBe("Rouen Givrée");
  });

  it("keeps a short summary when there is no long description", () => {
    for (const longDescription of [undefined, "", "  \n"]) {
      const event = described("Rouen Givrée", longDescription);
      expect([event.description, event.summary]).toEqual(["Rouen Givrée", undefined]);
    }
  });

  const words = (count: number) => Array.from({ length: count }, (_, i) => `mot${i}`).join(" ");

  it("cuts at the last word before 500 characters when no line or sentence ends after the first 400", () => {
    // 15 + 10 × 5 + 72 × 6 = 497 characters, then "mot82" crosses 500.
    expect(described("Atelier", `Ouvert à tous. ${words(120)}`).description).toBe(`Ouvert à tous. ${words(82)}…`);
    // The sentence ends at 314 characters; "mot31" crosses 500.
    expect(described("Atelier", `${words(54)}. Suite ${words(120)}`).description).toBe(`${words(54)}. Suite ${words(31)}…`);
  });

  it("cuts after a question or exclamation mark written with a space before it, as French writes it", () => {
    // The question ends at 422 characters.
    expect(described("Projection", `${words(70)} des plumes ? À travers ${words(40)}`).description).toBe(`${words(70)} des plumes…`);
    expect(described("Projection", `${words(70)} des plumes\u202f! À travers ${words(40)}`).description).toBe(`${words(70)} des plumes…`);
  });

  it("ends a cut after an exclamation or a question with the ellipsis alone", () => {
    // The first line ends at 422 characters.
    expect(described("Atelier", `${words(70)} de chaleur !\nSuite : ${words(40)}`).description).toBe(`${words(70)} de chaleur…`);
  });
});

const withConditions = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-conditions.json", import.meta.url), "utf8"),
) as { events: Parameters<typeof parseOpenAgendaEvent>[0][] };

describe("parseOpenAgendaEvent price conditions (real events captured on 2026-12-07)", () => {
  const events = withConditions.events.map((raw) => parseOpenAgendaEvent(raw, "openagenda_metropole", WINDOW));

  it("marks free events, priced events, and leaves the others unknown", () => {
    expect(events.map((e) => [e?.title, e?.free])).toEqual([
      ["Puzzle participatif", true],
      ["S'emparer du paysage", true],
      ["L'Aître Saint-Maclou, un joyau mortel - Visite guidée", false],
      ["Atelier de sensibilisation à la langue des signes française", undefined],
      ["Avant Première Surprise", undefined],
    ]);
  });

  it("omits the field when unknown", () => {
    expect(events[4]).not.toHaveProperty("free");
  });
});

describe("parseOpenAgendaEvent price text (real events captured on 2026-12-07)", () => {
  const events = withConditions.events.map((raw) => parseOpenAgendaEvent(raw, "openagenda_metropole", WINDOW));

  it("keeps the source's text, and no price when it gives none", () => {
    expect(events.map((e) => e?.price)).toEqual([
      "Gratuit, sur inscription",
      "Entrée libre",
      "15h | Durée : 1h | Tarif : 7.50€ – Gratuit moins de 12 ans",
      "Sur inscription",
      undefined,
    ]);
    expect(events[4]).not.toHaveProperty("price");
  });
});

const withBooking = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-booking.json", import.meta.url), "utf8"),
) as { events: OaEvent[] };

describe("parseOpenAgendaEvent booking (real events captured on 2026-12-08)", () => {
  const events = withBooking.events.map((raw) => parseOpenAgendaEvent(raw, "openagenda_metropole", WINDOW));

  it("keeps the registration link, phone and e-mail", () => {
    expect(events.map((e) => [e?.title, e?.booking])).toEqual([
      [
        "Une nouvelle expérience au coeur du 13e siècle.",
        { url: "https://www.donjonderouen.com/event/nouvelle-experience-au-coeur-du-13e-siecle-donjon-rouen/" },
      ],
      [
        "Robinson Khoury",
        { url: "http://www.operaorchestrenormandierouen.fr/", phone: "02 35 98 74 78", email: "billetterie@oonr.fr" },
      ],
      ["Robinson Khoury", { url: "https://letincelle-rouen.fr/" }],
      ["Rencontre avec l'artiste Juliette George", { phone: "0630576513" }],
      ["Ateliers créatifs Noël", { email: "bibliotheque@laneuvillechantdoisel.fr" }],
    ]);
  });

  it("cuts a long price text", () => {
    expect(events[0]?.price).toMatch(/^À partir du 23 juin \| .* \(2 adultes et 2…$/);
  });

  it("omits the booking when the registration has nothing to link to", () => {
    const [donjon] = withBooking.events;
    const parse = (registration: OaEvent["registration"]) =>
      parseOpenAgendaEvent({ ...donjon, registration }, "openagenda_metropole", WINDOW);
    expect(parse([])).not.toHaveProperty("booking");
    expect(parse(undefined)).not.toHaveProperty("booking");
    expect(parse([{ type: "link", value: "ftp://x.fr" }, { type: "phone", value: "" }])).not.toHaveProperty("booking");
  });

  it("takes the first valid value of each type", () => {
    const [donjon] = withBooking.events;
    const event = parseOpenAgendaEvent(
      {
        ...donjon,
        registration: [
          { type: "link", value: "mailto:a@b.fr" },
          { type: "link", value: "https://billet.fr/a" },
          { type: "link", value: "https://billet.fr/b" },
          { type: "phone", value: "02 35 00 00 01" },
          { type: "phone", value: "02 35 00 00 02" },
        ],
      },
      "openagenda_metropole",
      WINDOW,
    );
    expect(event?.booking).toEqual({ url: "https://billet.fr/a", phone: "02 35 00 00 01" });
  });
});

const withCredits = JSON.parse(
  readFileSync(new URL("./__fixtures__/openagenda-credits.json", import.meta.url), "utf8"),
) as { events: OaEvent[] };

describe("parseOpenAgendaEvent image credit (real events captured on 2026-12-08)", () => {
  const events = withCredits.events.map((raw) => parseOpenAgendaEvent(raw, "openagenda_metropole", WINDOW));

  it("keeps the credit the source gives with the image", () => {
    expect(events.map((e) => [e?.title, e?.image_credit])).toEqual([
      ["S'emparer du paysage", "Claire Lebreton"],
      ["Plein les yeux !", "Studio Frank Horvat"],
      ["Puzzle participatif", undefined],
    ]);
  });

  it("omits the field when the source gives no credit", () => {
    expect(events[2]?.image_url).not.toBe("");
    expect(events[2]).not.toHaveProperty("image_credit");
  });

  it("reads a credit sent per language, and ignores one of another type", () => {
    const [credited] = withCredits.events;
    const parse = (imageCredits: unknown) =>
      parseOpenAgendaEvent({ ...credited, imageCredits } as OaEvent, "openagenda_metropole", WINDOW);
    expect(parse({ fr: "Claire Lebreton" })?.image_credit).toBe("Claire Lebreton");
    expect(parse(42)).not.toHaveProperty("image_credit");
  });

  it("gives no credit without an image", () => {
    const [credited] = withCredits.events;
    expect(parseOpenAgendaEvent({ ...credited, image: null }, "openagenda_metropole", WINDOW)).not.toHaveProperty(
      "image_credit",
    );
  });
});
