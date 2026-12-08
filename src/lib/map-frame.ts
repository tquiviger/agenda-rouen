import { distanceKm, sessionPlace, type MapPoint, type Position } from "./agenda";
import type { Event, Located } from "./types";

export const ROUEN: Position = { lat: 49.4431, lng: 1.0993 };
/** Farther from Rouen (Le Havre is still in FRAME_AREA), the visitor's dot is shown but not framed. */
const USER_FRAME_KM = 15;
/** About 70 km around Rouen: a source's misplaced point (a namesake commune far away) is shown but not framed. */
const FRAME_AREA = { south: 48.8, north: 50.1, west: 0, east: 2.2 };

const inFrameArea = (p: Position) =>
  p.lat >= FRAME_AREA.south && p.lat <= FRAME_AREA.north && p.lng >= FRAME_AREA.west && p.lng <= FRAME_AREA.east;

/** The places of an event at `position`: its own, or those of its sessions held elsewhere. */
const placesAt = (e: Event, { lat, lng }: Position): Located[] =>
  [e, ...(e.sessions ?? []).map((s) => sessionPlace(e, s))].filter((place) => place.lat === lat && place.lng === lng);

/** Every event of the point is held there in "Hors métropole". An unknown sector is mostly Rouen without postal code. */
const outsideMetropole = (p: MapPoint) =>
  p.events.every(({ event }) => placesAt(event, p).every((place) => place.sector === "hors-metropole"));

/**
 * Positions the map view fits: the points of the Métropole around Rouen, else all those around Rouen, else all of
 * them. The others stay on the map, seen by zooming out. The visitor's position ("Près de moi") is added within
 * USER_FRAME_KM of Rouen. Empty when there is nothing to frame.
 */
export function framedPositions(points: MapPoint[], user?: Position): Position[] {
  const near = points.filter(inFrameArea);
  const framed = [near.filter((p) => !outsideMetropole(p)), near, points].find((list) => list.length) ?? [];
  return [
    ...framed.map(({ lat, lng }) => ({ lat, lng })),
    ...(user && distanceKm(user, ROUEN) <= USER_FRAME_KM ? [user] : []),
  ];
}
