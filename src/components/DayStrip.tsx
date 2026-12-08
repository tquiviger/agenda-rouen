"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { dayOfMonth, dayOfWeek, formatDayLong, type StripDay } from "@/lib/agenda";

interface Props {
  days: StripDay[];
  /** The day picked, null while the weeks are shown. */
  value: string | null;
  onChange: (day: string | null) => void;
  today: string;
}

const countLabel = (count: number) => (count === 0 ? "aucune sortie" : count === 1 ? "1 sortie" : `${count} sorties`);

/**
 * The days of "À venir", each a toggle: touching a day picks it, touching it again goes back to the weeks. Days
 * without events are dimmed but stay clickable. One tab stop, the arrow keys move the focus (WAI-ARIA toolbar).
 */
export default function DayStrip({ days, value, onChange, today }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const indexOf = (day: string | null) => days.findIndex((d) => d.day === day);
  const pickedIndex = indexOf(value);
  const [focused, setFocused] = useState<string | null>(null);
  // The tab stop: the day last focused (toolbar pattern), else the picked day, else the first.
  const stopIndex = [indexOf(focused), pickedIndex].find((i) => i >= 0) ?? 0;

  // A day opened by a link or a nearest-day button may be out of view: scroll the strip to it, never the page.
  useEffect(() => {
    const row = strip.current;
    const button = refs.current[pickedIndex];
    if (!row || !button) return;
    const { offsetLeft: left, offsetWidth: width } = button;
    if (left >= row.scrollLeft && left + width <= row.scrollLeft + row.clientWidth) return;
    row.scrollTo({ left: left - (row.clientWidth - width) / 2, behavior: "smooth" });
  }, [pickedIndex]);

  const onKeyDown = (e: KeyboardEvent) => {
    const current = refs.current.findIndex((button) => button === document.activeElement);
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    let next: number | undefined;
    if (step) next = Math.min(days.length - 1, Math.max(0, current + step));
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = days.length - 1;
    if (next === undefined) return;
    e.preventDefault();
    refs.current[next]?.focus();
  };

  return (
    <div
      ref={strip}
      role="toolbar"
      aria-label="Choisir un jour"
      onKeyDown={onKeyDown}
      className="scrollbar-none relative -mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 sm:-mx-8 sm:px-8 lg:mx-0 lg:gap-0.5 lg:overflow-visible lg:px-0"
    >
      {days.map(({ day, count }, i) => {
        const picked = day === value;
        return (
          <button
            key={day}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            aria-pressed={picked}
            tabIndex={i === stopIndex ? 0 : -1}
            onFocus={() => setFocused(day)}
            onClick={() => onChange(picked ? null : day)}
            className={`flex h-14 w-12 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:w-auto lg:min-w-0 lg:flex-1 lg:rounded-xl ${
              picked
                ? "border-accent bg-accent text-accent-ink"
                : count === 0
                  ? "border-line-soft text-ink-3 hover:border-line"
                  : "border-line text-ink hover:border-ink-3"
            }`}
          >
            <span aria-hidden className="label-caps text-[11px] leading-none lg:text-[10px] lg:tracking-normal">
              {dayOfWeek(day)}
            </span>
            <span aria-hidden className="text-lg font-extrabold leading-none tabular-nums">
              {dayOfMonth(day)}
            </span>
            <span className="sr-only">
              {formatDayLong(day, today)}, {countLabel(count)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
