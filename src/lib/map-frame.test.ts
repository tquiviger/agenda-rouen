import { describe, expect, it } from "vitest";
import type { MapPoint, Position } from "./agenda";
import { framedPositions } from "./map-frame";
import type { Event, Sector } from "./types";

const KALIF = { lat: 49.44, lng: 1.09 };
const ELBEUF = { lat: 49.29, lng: 1.01 };
const YVETOT = { lat: 49.617, lng: 0.754 };
const LE_HAVRE = { lat: 49.494, lng: 0.108 };

let seq = 0;
function event(overrides: Partial<Event> = {}): Event {
  return {
    id: `e${seq++}`,
    title: "Concert",
    description: "",
    date_start: "2026-12-09",
    date_end: null,
    time: "",
    location: "",
    address: "",
    category: "musique",
    urls: [],
    image_id: "",
    sources: ["jds"],
    ...overrides,
  };
}

/** A map point holding one event per sector given, all placed at `position`. */
function point(position: Position, ...sectors: (Sector | undefined)[]): MapPoint {
  return {
    ...position,
    location: "",
    events: sectors.map((sector) => ({ event: event({ ...position, sector }), when: "", location: "" })),
  };
}

describe("framedPositions", () => {
  it("frames the points not in Hors métropole", () => {
    const points = [point(KALIF, "rive-droite"), point(YVETOT, "hors-metropole"), point(ELBEUF, "metropole")];
    expect(framedPositions(points)).toEqual([KALIF, ELBEUF]);
  });

  it("frames every point when all are in Hors métropole, as with that sector chosen", () => {
    const points = [point(YVETOT, "hors-metropole"), point(LE_HAVRE, "hors-metropole")];
    expect(framedPositions(points)).toEqual([YVETOT, LE_HAVRE]);
  });

  it("takes the sector of the place at the point, for a series shown at a session held elsewhere", () => {
    const series = event({
      ...KALIF,
      sector: "rive-droite",
      continuous: false,
      sessions: [
        { date: "2026-12-09", start: "14:00", end: "15:00" },
        { date: "2026-12-10", start: "14:00", end: "15:00", location: "Médiathèque d'Yvetot", address: "", ...YVETOT, sector: "hors-metropole" },
      ],
    });
    const atYvetot: MapPoint = { ...YVETOT, location: "Médiathèque d'Yvetot", events: [{ event: series, when: "", location: "" }] };
    expect(framedPositions([atYvetot, point(ELBEUF, "metropole")])).toEqual([ELBEUF]);
  });

  it("frames a point unless all its events are in Hors métropole, an unknown sector not counting as such", () => {
    const points = [point(YVETOT, "hors-metropole", "metropole"), point(KALIF, undefined), point(LE_HAVRE, "hors-metropole")];
    expect(framedPositions(points)).toEqual([YVETOT, KALIF]);
  });

  it("leaves out a point far from Rouen, misplaced by its source, unless every point is", () => {
    const TOULOUSE = { lat: 43.6, lng: 1.44 };
    expect(framedPositions([point(KALIF, "rive-droite"), point(TOULOUSE, "metropole")])).toEqual([KALIF]);
    expect(framedPositions([point(LE_HAVRE, "hors-metropole"), point(TOULOUSE, "metropole")])).toEqual([LE_HAVRE]);
    expect(framedPositions([point(TOULOUSE, "metropole")])).toEqual([TOULOUSE]);
  });

  describe("près de moi", () => {
    const TOULOUSE = { lat: 43.6, lng: 1.44 };

    it("keeps the points in Hors métropole, the nearest to a visitor outside the Métropole", () => {
      const points = [point(KALIF, "rive-droite"), point(YVETOT, "hors-metropole"), point(TOULOUSE, "metropole")];
      expect(framedPositions(points, YVETOT)).toEqual([KALIF, YVETOT]);
    });

    it("adds the visitor's position near Rouen, alone when there is no point", () => {
      const BIHOREL = { lat: 49.455, lng: 1.116 };
      expect(framedPositions([point(KALIF, "rive-droite"), point(YVETOT, "hors-metropole")], BIHOREL)).toEqual([KALIF, YVETOT, BIHOREL]);
      expect(framedPositions([], BIHOREL)).toEqual([BIHOREL]);
    });

    it("leaves out the visitor's position farther than 15 km from Rouen", () => {
      expect(framedPositions([point(KALIF, "rive-droite")], YVETOT)).toEqual([KALIF]);
      expect(framedPositions([], YVETOT)).toEqual([]);
    });
  });
});
