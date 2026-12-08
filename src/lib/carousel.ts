/** A card's span in scroll coordinates: `start` is the scrollLeft that snaps it to the start. */
export type CardSpan = { start: number; end: number };

/** The scrolled position and the width a card must fit in to be fully visible. */
export type CarouselView = { scrollLeft: number; viewport: number };

export type Direction = "previous" | "next";

/** scrollLeft is fractional on zoomed or high-density screens. */
const TOLERANCE = 1;

/** The scrollLeft one page away, on a card start so snap-x has nothing to correct. */
export function pageTarget(cards: CardSpan[], { scrollLeft, viewport }: CarouselView, direction: Direction): number {
  // A card wider than the viewport is its own page: the target must still move, by one card at least.
  if (direction === "previous") {
    const before = cards.filter((c) => c.start < scrollLeft - TOLERANCE);
    const first = before.find((c) => c.start >= scrollLeft - viewport - TOLERANCE) ?? before.at(-1);
    return first ? first.start : scrollLeft;
  }
  const right = scrollLeft + viewport;
  const cut = cards.find((c) => c.end > right + TOLERANCE && c.start > scrollLeft + TOLERANCE);
  return cut ? cut.start : scrollLeft;
}

export type CarouselEdges = { atStart: boolean; atEnd: boolean };

export function carouselEdges({ scrollLeft, scrollWidth, clientWidth }: { scrollLeft: number; scrollWidth: number; clientWidth: number }): CarouselEdges {
  return { atStart: scrollLeft <= TOLERANCE, atEnd: scrollLeft >= scrollWidth - clientWidth - TOLERANCE };
}
