import { distanceKm, sessionPlace, type MapPoint, type Position } from "./agenda";
import type { Event, Located } from "./types";

export const ROUEN_CENTER: Position = { lat: 49.4431, lng: 1.0993 };
/** Farther from Rouen (Le Havre is still in FRAME_AREA), the visitor's dot is shown but not framed. */
const USER_FRAME_KM = 15;
/** About 70 km around Rouen: a source's misplaced point (a namesake commune far away) is shown but not framed. */
const FRAME_AREA = { south: 48.8, north: 50.1, west: 0, east: 2.2 };

const inFrameArea = (p: Position) =>
  p.lat >= FRAME_AREA.south && p.lat <= FRAME_AREA.north && p.lng >= FRAME_AREA.west && p.lng <= FRAME_AREA.east;

const placesAt = (e: Event, { lat, lng }: Position): Located[] =>
  [e, ...(e.sessions ?? []).map((s) => sessionPlace(e, s))].filter((place) => place.lat === lat && place.lng === lng);

/** An unknown sector (unknown commune, Rouen without postal code) is not "Hors métropole". */
const horsMetropole = (p: MapPoint) =>
  p.events.every(({ event }) => placesAt(event, p).every((place) => place.sector === "hors-metropole"));

/**
 * Positions the map view fits, the visitor's included. The points left out stay on the map, seen by zooming out.
 * "Près de moi" (a `user`) keeps Hors métropole points: the visitor may live there, the list then starts with them.
 */
export function framedPositions(points: MapPoint[], user?: Position): Position[] {
  const near = points.filter(inFrameArea);
  const choices = user ? [near, points] : [near.filter((p) => !horsMetropole(p)), near, points];
  const framed = choices.find((list) => list.length) ?? [];
  return [
    ...framed.map(({ lat, lng }) => ({ lat, lng })),
    ...(user && distanceKm(user, ROUEN_CENTER) <= USER_FRAME_KM ? [user] : []),
  ];
}
