import { describe, expect, it } from "vitest";
import { eventStructuredData, jsonLdScript } from "./structured-data";
import type { Event } from "./types";

// 2026-12-08 is a Tuesday.
const BUILD_DAY = "2026-12-08";
const ORIGIN = "https://agenda-rouen.vercel.app";

// Reduced from the production file of December 8, 2026.
function event(overrides: Partial<Event> = {}): Event {
  return {
    id: "3f2a9c1b7d4e8f60",
    title: "Hervé Vilard",
    description: "L'artiste revient sur scène avec ses plus grands succès.",
    date_start: "2026-12-12",
    date_end: null,
    time: "20:00",
    location: "Théâtre à l'Ouest",
    address: "26 Quai Gaston-Boulet, 76000 Rouen",
    category: "musique",
    urls: [],
    image_id: "",
    sources: ["jds"],
    ...overrides,
  };
}

describe("eventStructuredData", () => {
  it("describes a one-day event with a time in Paris winter time", () => {
    expect(eventStructuredData(event(), BUILD_DAY, ORIGIN)).toEqual([
      {
        "@context": "https://schema.org",
        "@type": "Event",
        name: "Hervé Vilard",
        description: "L'artiste revient sur scène avec ses plus grands succès.",
        url: "https://agenda-rouen.vercel.app/evenements/herve-vilard-3f2a9c1b7d4e8f60",
        startDate: "2026-12-12T20:00:00+01:00",
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        location: {
          "@type": "Place",
          name: "Théâtre à l'Ouest",
          address: {
            "@type": "PostalAddress",
            streetAddress: "26 Quai Gaston-Boulet",
            postalCode: "76000",
            addressLocality: "Rouen",
            addressCountry: "FR",
          },
        },
      },
    ]);
  });

  const first = (e: Event) => eventStructuredData(e, BUILD_DAY, ORIGIN)[0];

  it("uses the summer offset in summer, and the right one on the day the clocks change", () => {
    expect(first(event({ date_start: "2027-07-14", time: "22:30" })).startDate).toBe("2027-07-14T22:30:00+02:00");
    // Clocks go back at 3:00 on October 31, 2027.
    expect(first(event({ date_start: "2027-10-31", time: "01:30" })).startDate).toBe("2027-10-31T01:30:00+02:00");
    expect(first(event({ date_start: "2027-10-31", time: "20:00" })).startDate).toBe("2027-10-31T20:00:00+01:00");
  });

  it("ends a one-day event at the end of its session", () => {
    const e = event({ sessions: [{ date: "2026-12-12", start: "20:00", end: "22:30" }] });
    expect(first(e)).toMatchObject({ startDate: "2026-12-12T20:00:00+01:00", endDate: "2026-12-12T22:30:00+01:00" });
  });

  it("takes the single session of the day whatever the event's time, as the page does", () => {
    // Merged with a JDS card, the event's time may come from another source.
    const e = event({ time: "19:30", sessions: [{ date: "2026-12-12", start: "20:00", end: "22:30" }] });
    expect(first(e)).toMatchObject({ startDate: "2026-12-12T20:00:00+01:00", endDate: "2026-12-12T22:30:00+01:00" });
  });

  it("ends a session that ends before it starts on the next day", () => {
    const e = event({ time: "23:00", sessions: [{ date: "2026-12-12", start: "23:00", end: "04:00" }] });
    expect(first(e).endDate).toBe("2026-12-13T04:00:00+01:00");
  });

  it("ends a session on its end_date", () => {
    const e = event({ time: "22:00", sessions: [{ date: "2026-12-12", start: "22:00", end: "23:00", end_date: "2026-12-13" }] });
    expect(first(e).endDate).toBe("2026-12-13T23:00:00+01:00");
  });

  it("leaves the end out when the session ends at its start, as the calendar export does", () => {
    const e = event({ sessions: [{ date: "2026-12-12", start: "20:00", end: "20:00" }] });
    expect(first(e)).not.toHaveProperty("endDate");
  });

  it("gives the day alone for a time out of range, rather than failing the build", () => {
    expect(first(event({ time: "25:00" })).startDate).toBe("2026-12-12");
    const e = event({ sessions: [{ date: "2026-12-12", start: "20:00", end: "12:60" }] });
    expect(first(e)).toMatchObject({ startDate: "2026-12-12T20:00:00+01:00" });
    expect(first(e)).not.toHaveProperty("endDate");
  });

  it("keeps a session that started the day before the build and ends on it", () => {
    const e = event({
      continuous: false,
      sessions: [
        { date: "2026-12-06", start: "22:00", end: "02:00" },
        { date: "2026-12-07", start: "23:00", end: "04:00" },
        { date: "2026-12-07", start: "20:00", end: "23:00", end_date: "2026-12-08" },
        { date: "2026-12-12", start: "20:00", end: "" },
      ],
    });
    expect(eventStructuredData(e, BUILD_DAY, ORIGIN).map((d) => d.startDate)).toEqual([
      "2026-12-07T23:00:00+01:00",
      "2026-12-07T20:00:00+01:00",
      "2026-12-12T20:00:00+01:00",
    ]);
  });

  it("gives a one-day event without time its day", () => {
    expect(first(event({ time: "" }))).toMatchObject({ startDate: "2026-12-12", endDate: "2026-12-12" });
  });

  it("gives a continuous event one Event, from its first to its last day, without times", () => {
    const expo = event({
      title: "Exposition : Enfants et alcools",
      date_start: "2026-04-13",
      date_end: "2027-01-04",
      time: "13:30",
      continuous: true,
      sessions: [
        { date: "2026-12-09", start: "13:30", end: "18:15" },
        { date: "2026-12-10", start: "13:30", end: "18:15" },
      ],
      sessions_until: "2027-01-06",
    });
    const data = eventStructuredData(expo, BUILD_DAY, ORIGIN);
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ startDate: "2026-04-13", endDate: "2027-01-04" });
  });

  it("gives an event with sessions one Event per session from the build day, each at its session's place", () => {
    const ateliers = event({
      title: "Ateliers de conversation en français",
      date_start: "2026-12-01",
      date_end: "2026-12-19",
      time: "10:00",
      location: "Bibliothèque Madeleine-Riffaud",
      address: "Rue François Couperin, 76000 Rouen",
      continuous: false,
      sessions: [
        { date: "2026-12-01", start: "10:00", end: "11:00" },
        { date: "2026-12-08", start: "10:00", end: "11:00" },
        {
          date: "2026-12-19",
          start: "10:30",
          end: "11:30",
          location: "Bibliothèque Aretha-Franklin",
          address: "65 Avenue de Bretagne, 76100 Rouen",
        },
      ],
      sessions_until: "2027-01-06",
    });
    const data = eventStructuredData(ateliers, BUILD_DAY, ORIGIN);
    expect(data.map((d) => [d.startDate, d.endDate, d.location.name, d.location.address.postalCode])).toEqual([
      ["2026-12-08T10:00:00+01:00", "2026-12-08T11:00:00+01:00", "Bibliothèque Madeleine-Riffaud", "76000"],
      ["2026-12-19T10:30:00+01:00", "2026-12-19T11:30:00+01:00", "Bibliothèque Aretha-Franklin", "76100"],
    ]);
    expect(data.every((d) => d.name === "Ateliers de conversation en français")).toBe(true);
  });

  it("gives nothing for an event without address, and drops a session held at a place without one", () => {
    expect(eventStructuredData(event({ location: "", address: "" }), BUILD_DAY, ORIGIN)).toEqual([]);
    const series = event({
      continuous: false,
      sessions: [
        { date: "2026-12-12", start: "20:00", end: "" },
        { date: "2026-12-13", start: "20:00", end: "", location: "Rouen", address: "" },
      ],
    });
    expect(eventStructuredData(series, BUILD_DAY, ORIGIN).map((d) => d.startDate)).toEqual(["2026-12-12T20:00:00+01:00"]);
  });

  it("offers a free event at 0 EUR", () => {
    expect(first(event({ free: true }))).toMatchObject({
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: 0, priceCurrency: "EUR", url: first(event()).url },
    });
    expect(first(event({ free: false }))).not.toHaveProperty("offers");
    expect(first(event({ free: false }))).not.toHaveProperty("isAccessibleForFree");
  });

  it("links the 1200 px WebP image, and none without image", () => {
    expect(first(event({ image_id: "e3f6ca1d9863b5b0" })).image).toBe(
      "https://agenda-rouen.vercel.app/img/e3f6ca1d9863b5b0-1200.webp",
    );
    expect(first(event())).not.toHaveProperty("image");
  });

  it("reads the postal address of a place without street", () => {
    expect(first(event({ location: "Musée des Beaux-Arts de Rouen", address: "76100 Rouen" })).location).toEqual({
      "@type": "Place",
      name: "Musée des Beaux-Arts de Rouen",
      address: { "@type": "PostalAddress", postalCode: "76100", addressLocality: "Rouen", addressCountry: "FR" },
    });
  });

  it("reads OpenAgenda addresses, which repeat the commune around the postal code", () => {
    const address = (text: string) => first(event({ address: text })).location.address;
    expect(address("185, rue Eau-de-Robec, Rouen, 76000, Rouen")).toEqual({
      "@type": "PostalAddress",
      streetAddress: "185, rue Eau-de-Robec",
      postalCode: "76000",
      addressLocality: "Rouen",
      addressCountry: "FR",
    });
    expect(address("Saint-Jacques-sur-Darnétal, 1, passage de la chaudière, 76160, Saint-Jacques-sur-Darnétal")).toEqual({
      "@type": "PostalAddress",
      streetAddress: "1, passage de la chaudière",
      postalCode: "76160",
      addressLocality: "Saint-Jacques-sur-Darnétal",
      addressCountry: "FR",
    });
    expect(address("Rouen, 76000, Rouen")).not.toHaveProperty("streetAddress");
    expect(address("Place de la cathédrale Rouen 76000, 76000, Rouen").streetAddress).toBe("Place de la cathédrale");
    expect(address("Av. de l'Université CS 70012, 76800 Saint-Étienne-du-Rouvray")).toMatchObject({
      streetAddress: "Av. de l'Université CS 70012",
      postalCode: "76800",
    });
    expect(address("76037 Rouen Cedex 1")).toMatchObject({ postalCode: "76037", addressLocality: "Rouen" });
  });

  it("does not take a BP, CS or Cedex number after the commune for the postal code", () => {
    const address = (text: string) => first(event({ address: text })).location.address;
    expect(address("12 rue X, 76000 Rouen, BP 40123")).toEqual({
      "@type": "PostalAddress",
      streetAddress: "12 rue X",
      postalCode: "76000",
      addressLocality: "Rouen",
      addressCountry: "FR",
    });
    expect(address("12 rue X, 76000 Rouen, CS 70012")).toMatchObject({ postalCode: "76000", streetAddress: "12 rue X" });
    expect(address("12 rue X, 76037 Rouen Cedex 40123")).toMatchObject({ postalCode: "76037", addressLocality: "Rouen" });
  });

  it("reads the street after the commune when the address starts with the postal code", () => {
    expect(first(event({ address: "76000 Rouen, 12 rue Jeanne d'Arc" })).location.address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "12 rue Jeanne d'Arc",
      postalCode: "76000",
      addressLocality: "Rouen",
      addressCountry: "FR",
    });
  });

  it("keeps the street alone when organizers write the commune or another postal code in it", () => {
    const street = (text: string) => first(event({ address: text })).location.address.streetAddress;
    expect(street("2167 rue des Andelys 76520 LA NEUVILLE CHANT D'OISEL, 76520, La Neuville-Chant-d'Oisel")).toBe(
      "2167 rue des Andelys",
    );
    expect(street("Hangar 105, allée François-Mitterrand, 76000 Rouen, 76100, Rouen")).toBe(
      "Hangar 105, allée François-Mitterrand",
    );
    expect(street("10, Rue Saint-Julien\nMaison Saint Sever, 76100 Rouen, France")).toBe(
      "10, Rue Saint-Julien Maison Saint Sever",
    );
  });

  it("keeps an address without postal code as its street", () => {
    expect(first(event({ address: "Place du Vieux-Marché" })).location.address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "Place du Vieux-Marché",
      addressCountry: "FR",
    });
  });

  it("leaves the place unnamed when its name is only the commune or the address", () => {
    expect(first(event({ location: "Rouen", address: "76000 Rouen" })).location).not.toHaveProperty("name");
    expect(first(event({ location: "Roumare", address: "76480 Roumare" })).location).not.toHaveProperty("name");
    const metropole = "Métropole Rouen Normandie";
    expect(first(event({ location: metropole, address: `${metropole}, 76000, Rouen` })).location).not.toHaveProperty("name");
  });
});

describe("jsonLdScript", () => {
  it("escapes < so a title cannot close the script", () => {
    const text = jsonLdScript([{ name: "</script><script>alert(1)</script>" }]);
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual([{ name: "</script><script>alert(1)</script>" }]);
  });
});
