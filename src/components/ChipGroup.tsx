"use client";

import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export interface ChipOption<T> {
  value: T;
  label: ReactNode;
  count?: number;
  style?: CSSProperties;
  /** Extra classes applied when the chip is selected (e.g. category colors). */
  selectedClassName?: string;
}

interface Props<T> {
  label: string;
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Horizontally scrollable radio group: one tab stop, arrow keys move the selection. */
export default function ChipGroup<T>({ label, options, value, onChange }: Props<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    let next: number | undefined;
    if (step) next = (selectedIndex + step + options.length) % options.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = options.length - 1;
    if (next === undefined) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:-mx-6 sm:px-6"
    >
      {options.map((option, i) => {
        const selected = i === selectedIndex;
        return (
          <button
            key={String(option.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            style={selected ? option.style : undefined}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              selected
                ? (option.selectedClassName ?? "bg-ink text-bg")
                : "border border-line bg-surface text-ink-2 hover:border-ink-3/50 hover:text-ink"
            }`}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={`tabular-nums ${selected ? "opacity-70" : "text-ink-3"}`}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
