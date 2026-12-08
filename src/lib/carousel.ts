/** A card's span in scroll coordinates: `start` is the scrollLeft that snaps it to the start. */
export type CardSpan = { start: number; end: number };

/** The scrolled position, the width a card must fit in to be fully visible, and the farthest scrollLeft. */
export type CarouselView = { scrollLeft: number; viewport: number; maxScroll: number };

export type Direction = "previous" | "next";

/** scrollLeft is fractional on zoomed or high-density screens. */
const TOLERANCE = 1;

/** The scrollLeft one page away, on a card start so snap-x has nothing to correct. */
export function pageTarget(cards: CardSpan[], { scrollLeft, viewport, maxScroll }: CarouselView, direction: Direction): number {
  if (direction === "previous") {
    const before = cards.filter((c) => c.start < scrollLeft - TOLERANCE);
    // at(-1): a card wider than the viewport is its own page, the target still moves by one card.
    const first = before.find((c) => c.start >= scrollLeft - viewport - TOLERANCE) ?? before.at(-1);
    return first ? first.start : scrollLeft;
  }
  const right = scrollLeft + viewport;
  // start > scrollLeft: the first card, when wider than the viewport, is cut but already at the start.
  const cut = cards.find((c) => c.end > right + TOLERANCE && c.start > scrollLeft + TOLERANCE);
  return cut ? Math.min(cut.start, maxScroll) : scrollLeft;
}

export type CarouselEdges = { atStart: boolean; atEnd: boolean };

export function carouselEdges({ scrollLeft, scrollWidth, clientWidth }: Pick<HTMLElement, "scrollLeft" | "scrollWidth" | "clientWidth">): CarouselEdges {
  return { atStart: scrollLeft <= TOLERANCE, atEnd: scrollLeft >= scrollWidth - clientWidth - TOLERANCE };
}
