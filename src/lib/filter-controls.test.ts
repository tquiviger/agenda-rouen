import { describe, expect, it } from "vitest";
import { NO_FILTERS } from "./agenda";
import { filterControls } from "./filter-controls";

describe("filterControls", () => {
  it("hides the filter rows on an empty Mes sorties", () => {
    expect(filterControls("saved", 0, NO_FILTERS)).toEqual({ rows: false, active: [] });
  });

  it("keeps the URL filters of an empty Mes sorties as removable chips, the search left to its field", () => {
    const filters = { category: "musique", free: true, sector: "rive-gauche", query: "jazz" } as const;
    expect(filterControls("saved", 0, filters)).toEqual({
      rows: false,
      active: [
        { key: "free", label: "Gratuit" },
        { key: "category", label: "Musique" },
        { key: "sector", label: "Rouen rive gauche" },
      ],
    });
  });

  it("shows the rows once one event is saved, even when the filters leave nothing", () => {
    expect(filterControls("saved", 1, { ...NO_FILTERS, category: "musique" })).toEqual({ rows: true });
  });

  it("shows the rows on the other tabs, even with nothing to list", () => {
    expect(filterControls("today", 0, NO_FILTERS)).toEqual({ rows: true });
  });
});
