import { endOf } from "./agenda";
import type { Event } from "./types";

/**
 * Saved events ("Mes sorties"): event id -> last day of the event when last seen. The last day lets an id
 * missing from the current build (ids can change, see the id policy under `merge.ts` in CLAUDE.md) stay stored, hidden, until it is past.
 */
export type Saved = Readonly<Record<string, string>>;

/** Bump the version when the shape changes; older entries are then ignored. */
export const SAVED_KEY = "agenda-rouen:saved:v1";

export type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseSaved(raw: string | null): Saved {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, day]) => typeof day === "string" && DAY.test(day)));
  } catch {
    return {};
  }
}

export function toggleSaved(saved: Saved, event: Event): Saved {
  if (!(event.id in saved)) return { ...saved, [event.id]: endOf(event) };
  return Object.fromEntries(Object.entries(saved).filter(([id]) => id !== event.id));
}

/** Last days refreshed from the events still published, entries past their last day dropped; the same object when unchanged. */
export function pruneSaved(saved: Saved, events: Event[], today: string): Saved {
  const byId = new Map(events.map((e) => [e.id, e]));
  const next = Object.fromEntries(
    Object.entries(saved)
      .map(([id, day]) => [id, byId.has(id) ? endOf(byId.get(id)!) : day])
      .filter(([, day]) => day >= today),
  );
  const keys = Object.keys(next);
  const unchanged = keys.length === Object.keys(saved).length && keys.every((id) => next[id] === saved[id]);
  return unchanged ? saved : next;
}

export interface SavedStore {
  get: () => Saved;
  set: (saved: Saved) => void;
  subscribe: (onChange: () => void) => () => void;
}

/**
 * localStorage when it works, else memory for the rest of the visit (private browsing, blocked storage, quota).
 * `getStorage` is called lazily so the store can be created during prerender.
 */
export function createSavedStore(getStorage: () => KeyValueStorage | null): SavedStore {
  let snapshot: Saved | null = null;
  const listeners = new Set<() => void>();

  const storage = () => {
    try {
      return getStorage();
    } catch {
      return null;
    }
  };

  const read = (): Saved => {
    try {
      return parseSaved(storage()?.getItem(SAVED_KEY) ?? null);
    } catch {
      return {};
    }
  };

  const notify = () => listeners.forEach((listener) => listener());

  // Another tab changed the list. When writes fail (memory only), this re-read drops this tab's unsaved changes: accepted.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== SAVED_KEY && e.key !== null) return;
    snapshot = read();
    notify();
  };

  return {
    get: () => (snapshot ??= read()),
    set: (saved) => {
      snapshot = saved;
      try {
        storage()?.setItem(SAVED_KEY, JSON.stringify(saved));
      } catch {
        // Kept in memory only.
      }
      notify();
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      if (listeners.size === 1 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
  };
}
