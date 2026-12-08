"use client";

import { useEffect, useRef } from "react";
import EventSheet from "@/components/EventSheet";
import type { Event } from "@/lib/types";

interface Props {
  event: Event | null;
  open: boolean;
  today: string;
  /** Paris "HH:MM" from `useNow`, "" before hydration. */
  time: string;
  onClose: () => void;
  saved: boolean;
  onToggleSave: (event: Event) => void;
}

/**
 * Native <dialog>: focus trap, Escape and inert background come from the browser.
 * `event` stays set while closing so the exit transition still has content.
 */
export default function EventModal({ event, open, today, time, onClose, saved, onToggleSave }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="event-dialog-title"
      className="event-dialog overflow-y-auto overscroll-contain bg-surface p-0 text-ink shadow-2xl backdrop:bg-transparent"
    >
      {event && (
        <EventSheet
          key={event.id}
          event={event}
          today={today}
          time={time}
          onClose={onClose}
          titleId="event-dialog-title"
          saved={saved}
          onToggleSave={onToggleSave}
        />
      )}
    </dialog>
  );
}
