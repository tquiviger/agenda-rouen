"use client";

import { Search, X } from "lucide-react";
import { useRef } from "react";

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Opened by the user. A non-empty value also expands the field (a search restored from the URL). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A search button in the header that expands into a field. */
export default function SearchBar({ value, onChange, open, onOpenChange }: Props) {
  // Closing unmounts the field; focus goes back to the search button instead of <body>.
  const returnFocus = useRef(false);
  const expanded = open || value !== "";

  const close = () => {
    onChange("");
    onOpenChange(false);
    returnFocus.current = true;
  };

  if (!expanded) {
    return (
      <button
        ref={(el) => {
          if (el && returnFocus.current) {
            returnFocus.current = false;
            el.focus();
          }
        }}
        type="button"
        aria-label="Rechercher un événement ou un lieu"
        onClick={() => onOpenChange(true)}
        className="grid size-11 shrink-0 place-items-center rounded-full border border-line text-ink transition-colors hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Search className="size-5" aria-hidden />
      </button>
    );
  }

  return (
    <div className="relative min-w-0 flex-1 sm:max-w-sm">
      <Search className="pointer-events-none absolute left-4 top-1/2 size-[1.125rem] -translate-y-1/2 text-ink-3" aria-hidden />
      <input
        // Not when a URL search expanded it: a shared link must not grab focus and open the keyboard.
        autoFocus={open}
        // Once edited, the field stays open when emptied, so deleting the last character keeps the keyboard up.
        onFocus={() => onOpenChange(true)}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && close()}
        placeholder="Concert, expo, lieu…"
        aria-label="Rechercher un événement ou un lieu"
        enterKeyHint="search"
        className="h-11 w-full rounded-full border border-line bg-surface pl-11 pr-11 text-base text-ink outline-none transition placeholder:text-ink-3 focus:border-accent [&::-webkit-search-cancel-button]:hidden"
      />
      <button
        type="button"
        onClick={close}
        aria-label="Fermer la recherche"
        className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
