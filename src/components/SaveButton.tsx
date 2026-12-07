import { Star } from "lucide-react";
import type { Event } from "@/lib/types";

interface Props {
  event: Event;
  saved: boolean;
  onToggle: (event: Event) => void;
  /** "overlay" sits on an image; "row" at the end of a list row. */
  variant: "overlay" | "row";
  className?: string;
}

/** Star icon colors, shared with the detail's "Garder" action. */
export const starClass = (saved: boolean) => `size-5 ${saved ? "fill-accent text-accent" : ""}`;

/** Star toggle for "Mes sorties". A sibling of the card's own button, never inside it (no nested buttons). */
export default function SaveButton({ event, saved, onToggle, variant, className = "" }: Props) {
  const colors = variant === "overlay" ? "bg-bg/75 text-ink backdrop-blur-sm hover:bg-bg" : "text-ink-3 hover:text-ink";
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Garder « ${event.title} »`}
      onClick={() => onToggle(event)}
      className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-accent ${colors} ${className}`}
    >
      <Star className={starClass(saved)} aria-hidden />
    </button>
  );
}
