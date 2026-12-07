"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createSavedStore, pruneSaved, toggleSaved, type Saved } from "./saved";
import type { Event } from "./types";

const store = createSavedStore(() => window.localStorage);
const EMPTY: Saved = {};

export const toggleSavedEvent = (event: Event) => store.set(toggleSaved(store.get(), event));

/** Ids saved right now, for event handlers and effects that run before `useSaved` has read the storage. */
export const currentSavedIds = (): ReadonlySet<string> => new Set(Object.keys(store.get()));

/**
 * Saved events ("Mes sorties"). Empty during prerender and hydration (storage is read after), then the stored list,
 * pruned of what is past on `today` and kept in step with other tabs.
 */
export function useSaved(events: Event[], today: string): Saved {
  const saved = useSyncExternalStore(store.subscribe, store.get, () => EMPTY);
  useEffect(() => {
    const current = store.get();
    const pruned = pruneSaved(current, events, today);
    if (pruned !== current) store.set(pruned);
  }, [events, today]);
  return saved;
}
