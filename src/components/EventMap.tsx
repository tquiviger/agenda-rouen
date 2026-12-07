"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import "./event-map.css";
import { X } from "lucide-react";
import {
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type GeoJSONSourceSpecification,
} from "maplibre-gl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { distanceKm, mapPointKey, type MapPoint, type Position } from "@/lib/agenda";
import type { Event } from "@/lib/types";

// Loaded by MapLibre from its own URL at runtime: the bundler only sees it through this reference.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

/** OpenFreeMap's public server: no key, attribution comes with its tiles. */
const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const ROUEN: [number, number] = [1.0993, 49.4431];
const MAX_FIT_ZOOM = 15;
/** Farther from Rouen (Le Havre is still in FRAME_AREA), the visitor's dot is shown but not framed. */
const USER_FRAME_KM = 15;
/** About 70 km around Rouen: a source's misplaced point (a namesake commune far away) is shown but not framed. */
const FRAME_AREA = { south: 48.8, north: 50.1, west: 0, east: 2.2 };
// MapLibre paints need literal colours: keep in step with --accent and --accent-ink in globals.css.
const ACCENT = "#d7ff3b";
const ACCENT_INK = "#0d0d0f";
const FONT = ["Noto Sans Bold"];

const LOCALE = {
  "AttributionControl.ToggleAttribution": "Afficher les crédits",
  "Map.Title": "Carte",
  "NavigationControl.ZoomIn": "Zoomer",
  "NavigationControl.ZoomOut": "Dézoomer",
  "NavigationControl.ResetBearing": "Réorienter vers le nord",
  "CooperativeGesturesHandler.MobileHelpText": "Utilisez deux doigts pour déplacer la carte",
  "CooperativeGesturesHandler.MacHelpText": "Utilisez ⌘ + molette pour zoomer sur la carte",
  "CooperativeGesturesHandler.WindowsHelpText": "Utilisez Ctrl + molette pour zoomer sur la carte",
};

interface Props {
  /** Size and frame of the map, shared with the placeholder shown while this module loads. */
  className: string;
  points: MapPoint[];
  onOpen: (event: Event) => void;
  /** The visitor's position while "Près de moi" is on. */
  origin?: Position;
}

let webGl: boolean | undefined;
// Probed once: browsers cap the number of live WebGL contexts.
const noWebGl = () => {
  if (webGl === undefined) {
    const canvas = document.createElement("canvas");
    webGl = !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  }
  return !webGl;
};


function toGeoJson(points: MapPoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: points.map((p, index) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
      properties: { index, count: p.events.length },
    })),
  };
}

const inFrameArea = (p: Position) =>
  p.lat >= FRAME_AREA.south && p.lat <= FRAME_AREA.north && p.lng >= FRAME_AREA.west && p.lng <= FRAME_AREA.east;

/**
 * Frames the points around Rouen (all of them when none is), Rouen itself when there are none. The visitor's
 * position, within USER_FRAME_KM of Rouen, is kept in the frame.
 */
function frame(map: MapLibreMap, all: Position[], animate: boolean, user?: Position) {
  const near = all.filter(inFrameArea);
  const points = [...(near.length ? near : all), ...(user && distanceKm(user, { lat: ROUEN[1], lng: ROUEN[0] }) <= USER_FRAME_KM ? [user] : [])];
  if (!points.length) {
    map.jumpTo({ center: ROUEN, zoom: 12 });
    return;
  }
  const bounds = new LngLatBounds();
  for (const p of points) bounds.extend([p.lng, p.lat]);
  map.fitBounds(bounds, { padding: 48, maxZoom: MAX_FIT_ZOOM, animate });
}

/** Adds or refreshes a GeoJSON source. Layers go on the source at creation (`addLayers`). */
function syncSource(
  map: MapLibreMap,
  id: string,
  data: GeoJSONSourceSpecification["data"],
  options: Omit<GeoJSONSourceSpecification, "type" | "data">,
  addLayers: () => void,
) {
  const source = map.getSource<GeoJSONSource>(id);
  if (source) {
    source.setData(data);
    return;
  }
  map.addSource(id, { type: "geojson", data, ...options });
  addLayers();
}

function addEventLayers(map: MapLibreMap) {
  map.addLayer({
    id: "clusters",
    type: "circle",
    source: "events",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": ACCENT,
      "circle-radius": ["step", ["get", "events"], 16, 10, 20, 50, 26],
      "circle-stroke-width": 3,
      "circle-stroke-color": ACCENT_INK,
    },
  });
  map.addLayer({
    id: "points",
    type: "circle",
    source: "events",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": ACCENT,
      "circle-radius": ["case", [">", ["get", "count"], 1], 12, 8],
      "circle-stroke-width": 2,
      "circle-stroke-color": ACCENT_INK,
    },
  });
  // Events at a point, not points in a cluster: a cluster counts its events (`clusterProperties`).
  map.addLayer({
    id: "counts",
    type: "symbol",
    source: "events",
    filter: ["any", ["has", "point_count"], [">", ["get", "count"], 1]],
    layout: {
      "text-field": ["to-string", ["coalesce", ["get", "events"], ["get", "count"]]],
      "text-font": FONT,
      "text-size": 13,
      "text-allow-overlap": true,
    },
    paint: { "text-color": ACCENT_INK },
  });
}

function addUserLayer(map: MapLibreMap) {
  // White, unlike the event points: the visitor is not a place to go.
  map.addLayer({
    id: "user",
    type: "circle",
    source: "user",
    paint: {
      "circle-color": "#ffffff",
      "circle-radius": 7,
      "circle-stroke-width": 4,
      "circle-stroke-color": ACCENT_INK,
    },
  });
}

/** The events of the tab on a map. Loaded on demand (next/dynamic): MapLibre stays out of the page's initial bundle. */
export default function EventMap({ className, points, onOpen, origin }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(noWebGl);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // Points last framed: the map is reframed when the set of places or the visitor's position changes, not on each clock tick.
  const framedRef = useRef<string | null>(null);
  // Primitives: a new position object with the same coordinates must not reframe the map.
  const userLat = origin?.lat;
  const userLng = origin?.lng;

  const selected = points.find((p) => mapPointKey(p) === selectedKey) ?? null;
  const severalPlaces = !!selected && new Set(selected.events.map((e) => e.location)).size > 1;

  const selectPoint = useEffectEvent((index: number) => {
    const point = points[index];
    if (!point) return;
    if (point.events.length === 1) onOpen(point.events[0].event);
    else setSelectedKey(mapPointKey(point));
  });

  useEffect(() => {
    if (!container.current || noWebGl()) return;
    const map = new MapLibreMap({
      container: container.current,
      style: STYLE_URL,
      center: ROUEN,
      zoom: 12,
      attributionControl: { compact: true },
      locale: LOCALE,
      // The page scrolls past the map with one finger or the wheel.
      cooperativeGestures: true,
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");

    // Fatal: the style, or a source's TileJSON, never loading. A tile, sprite or glyph in error only leaves a gap.
    // Not `isStyleLoaded()`: it is also false while tiles load.
    let ready = false;
    let styleLoaded = false;
    map.on("load", () => {
      ready = true;
      setLoaded(true);
    });
    map.on("styledata", () => (styleLoaded = true));
    map.on("error", (e) => {
      const { sourceId, tile } = e as { sourceId?: string; tile?: unknown };
      if (!ready && (!styleLoaded || (sourceId && !tile))) setFailed(true);
    });

    map.on("click", "clusters", async (e) => {
      const feature = e.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      if (clusterId === undefined || feature?.geometry.type !== "Point") return;
      const zoom = await map
        .getSource<GeoJSONSource>("events")
        ?.getClusterExpansionZoom(clusterId)
        .catch(() => undefined);
      // The map may have been removed while waiting (view or tab changed).
      if (zoom === undefined || mapRef.current !== map) return;
      map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom });
    });
    map.on("click", "points", (e) => {
      const index = e.features?.[0]?.properties?.index;
      if (typeof index === "number") selectPoint(index);
    });
    map.on("click", (e) => {
      // Before the first data the layers do not exist, and querying them is an error.
      if (!map.getLayer("points")) return;
      if (!map.queryRenderedFeatures(e.point, { layers: ["points", "clusters"] }).length) setSelectedKey(null);
    });
    for (const layer of ["clusters", "points"]) {
      map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    syncSource(
      map,
      "events",
      toGeoJson(points),
      {
        cluster: true,
        clusterRadius: 44,
        clusterMaxZoom: 14,
        clusterProperties: { events: ["+", ["get", "count"]] },
      },
      () => addEventLayers(map),
    );
    const user = userLat === undefined || userLng === undefined ? undefined : { lat: userLat, lng: userLng };
    const features = user
      ? [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [user.lng, user.lat] }, properties: {} }]
      : [];
    // Added after the events' source, so the dot is drawn above their points.
    syncSource(map, "user", { type: "FeatureCollection", features }, {}, () => addUserLayer(map));
    const framed = [...points.map(mapPointKey), user ? mapPointKey(user) : ""].join("|");
    if (framed !== framedRef.current) {
      frame(map, points, framedRef.current !== null, user);
      framedRef.current = framed;
    }
  }, [points, loaded, userLat, userLng]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div ref={container} className="size-full" />

      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-surface p-6 text-center text-ink-2">
          <p>La carte n&apos;a pas pu se charger. La liste reste disponible.</p>
        </div>
      )}

      {selected && (
        <div className="absolute inset-x-3 bottom-11 max-h-[60%] overflow-y-auto rounded-2xl border border-line bg-bg/95 p-4 shadow-lg sm:right-auto sm:w-96">
          <div className="mb-2 flex items-start justify-between gap-3">
            <p className="label-caps text-xs text-ink-3">{severalPlaces ? `${selected.events.length} événements` : selected.location}</p>
            <button
              type="button"
              onClick={() => setSelectedKey(null)}
              aria-label="Fermer"
              className="-m-2 rounded-full p-2 text-ink-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <ul className="divide-y divide-line-soft">
            {selected.events.map(({ event, when, location }) => (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() => onOpen(event)}
                  className="flex w-full flex-col gap-0.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="text-xs font-bold text-accent">{when}</span>
                  <span className="font-bold leading-snug">{event.title}</span>
                  {severalPlaces && <span className="text-[13px] text-ink-3">{location}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
