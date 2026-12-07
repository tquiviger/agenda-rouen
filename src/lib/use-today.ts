"use client";

import { useSyncExternalStore } from "react";
import { parisToday } from "./dates";

function subscribe(onChange: () => void) {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
}

/**
 * Today in Paris. The page is prerendered at build time, so the server snapshot is the build day;
 * the client switches to the real day after hydration (e.g. visits after midnight, before the next build).
 */
export function useToday(buildDay: string): string {
  return useSyncExternalStore(subscribe, () => parisToday(), () => buildDay);
}
