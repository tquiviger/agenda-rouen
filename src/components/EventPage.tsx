"use client";

import Link from "next/link";
import { useMemo } from "react";
import EventSheet from "@/components/EventSheet";
import { eventAt, isEventOver } from "@/lib/agenda";
import type { Event } from "@/lib/types";
import { useNow } from "@/lib/use-now";
import { toggleSavedEvent, useSaved } from "@/lib/use-saved";

interface Props {
  event: Event;
  buildDay: string;
}

/**
 * The fiche of an event page. Prerendered on the build day with no time; after hydration, today's sessions already over
 * leave it as they leave the agenda (`eventAt`), and an event over at the visitor's clock gets a banner.
 */
export default function EventPage({ event, buildDay }: Props) {
  const { today, time } = useNow(buildDay);
  const events = useMemo(() => [event], [event]);
  const saved = useSaved(events, today);
  const over = isEventOver(event, today, time);
  const shown = (!over && eventAt(events, event.id, today, time)) || event;

  return (
    <>
      {over && (
        <p role="status" className="mb-4 rounded-2xl bg-surface-2 px-5 py-4 text-sm text-ink">
          Cet événement est terminé.{" "}
          <Link href="/" className="font-semibold text-accent underline underline-offset-4">
            Voir les sorties à venir
          </Link>
        </p>
      )}
      <div className="overflow-hidden rounded-[1.75rem] bg-surface">
        <EventSheet
          event={shown}
          today={today}
          time={time}
          titleId="event-title"
          priority
          saved={event.id in saved}
          onToggleSave={toggleSavedEvent}
        />
      </div>
    </>
  );
}
