"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { carouselEdges, pageTarget, type CarouselEdges, type Direction } from "@/lib/carousel";

const BUTTONS: { direction: Direction; label: string; Icon: typeof ChevronLeft }[] = [
  { direction: "previous", label: "Événements précédents", Icon: ChevronLeft },
  { direction: "next", label: "Événements suivants", Icon: ChevronRight },
];

/**
 * A titled horizontal row of cards. With a fine pointer (a mouse wheel scrolls vertically), buttons in the title row
 * scroll it by a page; touch screens swipe it. Each child must be one card, the snap-start element.
 */
export default function Carousel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  // null until measured: the server cannot know the width, a guess would mismatch on hydration.
  const [edges, setEdges] = useState<CarouselEdges | null>(null);
  // A click during a smooth scroll pages from where that scroll is going, not from where it is.
  const pending = useRef<number | null>(null);

  const cardCount = Children.count(children);

  const syncEdges = (el: HTMLElement) => {
    const next = carouselEdges(el);
    setEdges((prev) => (prev?.atStart === next.atStart && prev.atEnd === next.atEnd ? prev : next));
  };

  // The observer's first callback, right after observe(), is the measure after mount; later ones follow the window.
  // Cards have a fixed width, so the scroll width only changes with their count (tab and filters).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => syncEdges(el));
    observer.observe(el);
    return () => observer.disconnect();
  }, [cardCount]);

  const scroll = (direction: Direction) => {
    const el = scroller.current;
    if (!el) return;
    const style = getComputedStyle(el);
    const padLeft = parseFloat(style.scrollPaddingLeft) || 0;
    const padRight = parseFloat(style.scrollPaddingRight) || 0;
    const origin = el.getBoundingClientRect().left - el.scrollLeft + padLeft;
    const cards = [...el.children].map((card) => {
      const rect = card.getBoundingClientRect();
      return { start: rect.left - origin, end: rect.right - origin };
    });
    const view = {
      scrollLeft: pending.current ?? el.scrollLeft,
      viewport: el.clientWidth - padLeft - padRight,
      maxScroll: el.scrollWidth - el.clientWidth,
    };
    const left = pageTarget(cards, view, direction);
    if (left === view.scrollLeft) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    pending.current = reduce ? null : left;
    el.scrollTo({ left, behavior: reduce ? "instant" : "smooth" });
  };

  const scrollable = edges && !(edges.atStart && edges.atEnd);

  return (
    <section aria-labelledby={id} className="mt-9">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 id={id} className="headline text-lg tracking-wider sm:text-xl">
          {title}
        </h2>
        {/* invisible, not removed: the title row keeps its height when the buttons appear after measuring. */}
        <div className={`hidden gap-2 pointer-fine:flex ${scrollable ? "" : "invisible"}`}>
          {BUTTONS.map(({ direction, label, Icon }) => {
            const disabled = !edges || (direction === "previous" ? edges.atStart : edges.atEnd);
            return (
              // aria-disabled, not disabled: a disabled button drops the keyboard focus when the row reaches its end.
              <button
                key={direction}
                type="button"
                aria-label={label}
                aria-disabled={disabled}
                onClick={() => !disabled && scroll(direction)}
                className="grid size-9 place-items-center rounded-full border border-line text-ink transition-colors not-aria-disabled:hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-accent aria-disabled:cursor-default aria-disabled:border-line-soft aria-disabled:text-ink-3/50"
              >
                <Icon className="size-5" aria-hidden />
              </button>
            );
          })}
        </div>
      </div>
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          // For browsers without scrollend (older Safari), reaching the target also ends the pending scroll.
          if (pending.current !== null && Math.abs(el.scrollLeft - pending.current) < 1) pending.current = null;
          syncEdges(el);
        }}
        onScrollEnd={() => (pending.current = null)}
        className="scrollbar-none -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 sm:-mx-8 sm:scroll-px-8 sm:gap-5 sm:px-8"
      >
        {children}
      </div>
    </section>
  );
}
