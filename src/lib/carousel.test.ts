import { describe, expect, it } from "vitest";
import { carouselEdges, pageTarget } from "./carousel";

/** Cards 224px wide with a 20px gap, as on desktop: starts at 0, 244, 488… */
const cards = (count: number) => Array.from({ length: count }, (_, i) => ({ start: i * 244, end: i * 244 + 224 }));

describe("pageTarget", () => {
  it("next brings the first card not fully visible to the start", () => {
    // 1000px show cards 0 to 3 whole (card 3 ends at 956), card 4 is cut.
    expect(pageTarget(cards(12), { scrollLeft: 0, viewport: 1000, maxScroll: 1908 }, "next")).toBe(976);
  });

  it("previous brings the cards before the first visible one into view, the last of them at the end", () => {
    // From the end, card 8 is the first whole card: cards 4 to 7 (976 to 1932) fit in 1000px before it.
    expect(pageTarget(cards(12), { scrollLeft: 1908, viewport: 1000, maxScroll: 1908 }, "previous")).toBe(976);
  });

  it("next stops at the end of the row, where the last card start cannot reach the left", () => {
    // From card 4, card 8 (1952) is the first cut, but the row only scrolls to 1908.
    expect(pageTarget(cards(12), { scrollLeft: 976, viewport: 1000, maxScroll: 1908 }, "next")).toBe(1908);
  });

  it("next stays put when no card is cut", () => {
    // 12 cards end at 2908: from 1908, the last 1000px show them all.
    expect(pageTarget(cards(12), { scrollLeft: 1908, viewport: 1000, maxScroll: 1908 }, "next")).toBe(1908);
  });

  it("moves by one card when a card is wider than the viewport", () => {
    expect(pageTarget(cards(12), { scrollLeft: 244, viewport: 200, maxScroll: 2708 }, "next")).toBe(488);
    expect(pageTarget(cards(12), { scrollLeft: 244, viewport: 200, maxScroll: 2708 }, "previous")).toBe(0);
  });
});

describe("carouselEdges", () => {
  it("tells the start and the end apart, tolerating a fractional scroll position", () => {
    const size = { scrollWidth: 3000, clientWidth: 1000 };
    expect(carouselEdges({ ...size, scrollLeft: 0 })).toEqual({ atStart: true, atEnd: false });
    expect(carouselEdges({ ...size, scrollLeft: 976 })).toEqual({ atStart: false, atEnd: false });
    expect(carouselEdges({ ...size, scrollLeft: 1999.5 })).toEqual({ atStart: false, atEnd: true });
  });

  it("is at both ends when every card fits", () => {
    expect(carouselEdges({ scrollWidth: 800, clientWidth: 1000, scrollLeft: 0 })).toEqual({ atStart: true, atEnd: true });
  });
});
