"use client";

import { useSyncExternalStore } from "react";
import { parisNow } from "./dates";

function subscribe(onChange: () => void) {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
}

/**
 * Now in Paris: `today` (YYYY-MM-DD) and `time` (HH:MM). The page is prerendered at build time, so the server
 * snapshot is the build day with no time (nothing counts as over); the client switches to the real clock after
 * hydration and ticks every minute.
 */
export function useNow(buildDay: string): { today: string; time: string } {
  // A string snapshot: useSyncExternalStore compares snapshots by identity.
  const now = useSyncExternalStore(subscribe, () => parisNow(), () => buildDay);
  return { today: now.slice(0, 10), time: now.slice(11) };
}
