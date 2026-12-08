import type { Filters, Tab } from "./agenda";
import { CATEGORY_LABELS, SECTOR_LABELS } from "./types";

export type ActiveFilter = { key: "category" | "free" | "sector"; label: string };

/** The filter rows, or, without them, the filters still active (from the URL) to show as removable chips. */
export type FilterControls = { rows: true } | { rows: false; active: ActiveFilter[] };

/**
 * Mes sorties with nothing listed (`listedCount`, filters ignored) hides the filter rows: they would filter nothing.
 * The search is not a chip: its field in the header already shows it and clears it.
 */
export function filterControls(tab: Tab, listedCount: number, { category, free, sector }: Filters): FilterControls {
  if (tab !== "saved" || listedCount > 0) return { rows: true };
  const active: ActiveFilter[] = [];
  if (free) active.push({ key: "free", label: "Gratuit" });
  if (category) active.push({ key: "category", label: CATEGORY_LABELS[category] });
  if (sector) active.push({ key: "sector", label: SECTOR_LABELS[sector] });
  return { rows: false, active };
}
