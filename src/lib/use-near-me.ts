"use client";

import { useRef, useState } from "react";
import type { Position } from "./agenda";

export type NearMe =
  | { status: "off"; error?: string }
  | { status: "locating" }
  | { status: "on"; origin: Position };

const OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 };

function errorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return "Position refusée. Autorisez la localisation pour ce site dans votre navigateur pour trier par distance.";
  }
  return "Position introuvable pour le moment. Réessayez plus tard.";
}

/**
 * "Près de moi": the position is read once per activation, only on click, and kept in memory (never stored, never
 * in the URL). A second click turns the sort off and forgets it.
 */
export function useNearMe(): { nearMe: NearMe; toggle: () => void } {
  const [nearMe, setNearMe] = useState<NearMe>({ status: "off" });
  // Answers to an earlier activation (turned off meanwhile) are ignored.
  const request = useRef(0);

  const toggle = () => {
    const id = ++request.current;
    if (nearMe.status !== "off") {
      setNearMe({ status: "off" });
      return;
    }
    if (!("geolocation" in navigator)) {
      setNearMe({ status: "off", error: "Votre navigateur ne donne pas sa position." });
      return;
    }
    setNearMe({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request.current === id) setNearMe({ status: "on", origin: { lat: coords.latitude, lng: coords.longitude } });
      },
      (error) => {
        if (request.current === id) setNearMe({ status: "off", error: errorMessage(error) });
      },
      OPTIONS,
    );
  };

  return { nearMe, toggle };
}
