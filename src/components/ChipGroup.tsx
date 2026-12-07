"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface ChipOption<T> {
  value: T;
  label: ReactNode;
  /** Tabs only: sized to its label instead of sharing the width with the others (an icon tab). */
  narrow?: boolean;
}

interface Props<T> {
  label: string;
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** "tabs": a segmented tab bar; "chips": a scrollable row of filter chips. */
  variant: "tabs" | "chips";
  /** Tabs only: id prefix for the tabs, and the id of the panel they control. */
  idPrefix?: string;
  panelId?: string;
  /** Chips only: shown first in the scrollable row, outside the radio group (e.g. a toggle). */
  leading?: ReactNode;
}

/** Filter chip style; `selectedColors` empty for an unselected chip. */
export const chipClass = (selectedColors: string) =>
  `h-9 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-bold tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    selectedColors || "border-line text-ink hover:border-ink-3"
  }`;

/** One tab stop, arrow keys move the selection (WAI-ARIA tabs / radio group pattern). */
export default function ChipGroup<T>({ label, options, value, onChange, variant, idPrefix, panelId, leading }: Props<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const tabs = variant === "tabs";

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

  const group = (
    <div
      role={tabs ? "tablist" : "radiogroup"}
      aria-label={label}
      onKeyDown={onKeyDown}
      className={tabs ? "flex gap-0.5 rounded-full bg-surface p-1 sm:inline-flex sm:min-w-[36rem] sm:gap-1" : "flex gap-2"}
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
            role={tabs ? "tab" : "radio"}
            id={tabs && idPrefix ? `${idPrefix}-${String(option.value)}` : undefined}
            aria-controls={tabs ? panelId : undefined}
            aria-selected={tabs ? selected : undefined}
            aria-checked={tabs ? undefined : selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={
              tabs
                ? `inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-[13px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm ${
                    option.narrow ? "shrink-0 px-2.5 sm:px-3" : "min-w-0 flex-auto px-1"
                  } ${selected ? "bg-accent text-accent-ink" : "text-ink hover:bg-surface-2"}`
                : chipClass(selected ? "border-ink bg-ink text-bg" : "")
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );

  if (tabs) return group;
  return (
    <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:-mx-8 sm:px-8">
      {leading}
      {group}
    </div>
  );
}
