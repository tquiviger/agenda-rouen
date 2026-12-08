import EventImage from "@/components/EventImage";
import SaveButton from "@/components/SaveButton";
import { ALL_DAY, effectiveDay, formatDistance, formatKicker, placeOn, rowDistance, rowWhen, type Position } from "@/lib/agenda";
import { cardHook } from "@/lib/hook";
import type { Event } from "@/lib/types";

interface Props {
  event: Event;
  today: string;
  /** First day of the list the card is in: earlier-starting events are dated from it. */
  from: string;
  onOpen: (event: Event) => void;
  saved: boolean;
  onToggleSave: (event: Event) => void;
  /** "Près de moi" is on: the distance from there is shown. */
  origin?: Position;
}

/** "350 m" to the place the card shows, "" when the sort is off or the place has no position. */
function distanceLabel(event: Event, from: string, origin?: Position): string {
  const km = origin && rowDistance(event, from, origin);
  return km === undefined || km === null ? "" : formatDistance(km);
}

/** The featured event at the top of a tab. */
export function HeroCard({ event, today, from, onOpen, saved, onToggleSave, origin }: Props) {
  const place = [placeOn(event, effectiveDay(event, from)).location, distanceLabel(event, from, origin)].filter(Boolean).join(" · ");
  const hook = cardHook(event);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="group grid w-full gap-4 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent lg:grid-cols-[1.5fr_1fr] lg:items-end lg:gap-10"
      >
        <div className="relative h-60 overflow-hidden rounded-3xl sm:h-80 lg:h-[26rem] lg:self-start">
          <EventImage
            event={event}
            priority
            showLabel
            allowWhole
            sizes="(min-width: 1024px) 640px, 100vw"
            className="size-full transition-transform duration-500 group-hover:scale-[1.02]"
          />
        </div>
        <div className="flex flex-col gap-2 lg:pb-4">
          <span className="label-caps text-[13px] text-accent">{formatKicker(event, today, from)}</span>
          <h2 className="headline text-[2.5rem] sm:text-6xl">{event.title}</h2>
          {hook && <p className="max-w-prose text-base leading-snug text-ink-2 sm:text-lg">{hook}</p>}
          {place && <span className="text-[15px] text-ink-3 sm:text-base">{place}</span>}
        </div>
      </button>
      {/* Top right of the image: on lg it is the 1.5fr column, so 40% of the width plus the gap's share stays to its right. */}
      <SaveButton
        event={event}
        saved={saved}
        onToggle={onToggleSave}
        variant="overlay"
        className="absolute right-3 top-3 lg:right-[calc(40%+2.25rem)]"
      />
    </div>
  );
}

export function CarouselCard({ event, today, from, onOpen, saved, onToggleSave, origin }: Props) {
  const distance = distanceLabel(event, from, origin);
  const hook = cardHook(event);
  return (
    <div className="relative w-40 shrink-0 snap-start sm:w-56">
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="group flex w-full flex-col text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <div className="overflow-hidden rounded-2xl">
          {/* Box is 160px, then 224px. Cropping a 3:2 image to a square shows it 1.5x wider than the box. */}
          <EventImage
            event={event}
            showLabel
            sizes="(min-width: 640px) 336px, 240px"
            className="aspect-square w-full transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </div>
        <span className="label-caps mt-2 block text-xs text-accent">{formatKicker(event, today, from)}</span>
        <span className="mt-0.5 line-clamp-2 block font-bold leading-tight">{event.title}</span>
        {hook && <span className="mt-1 line-clamp-3 block text-[13px] leading-snug text-ink-2">{hook}</span>}
        {distance && <span className="mt-0.5 block text-[13px] text-ink-3">{distance}</span>}
      </button>
      <SaveButton event={event} saved={saved} onToggle={onToggleSave} variant="overlay" className="absolute right-1.5 top-1.5" />
    </div>
  );
}

/** Compact row: time (or end date) column, title and place, thumbnail. The day is in the section or its day heading. */
export function EventRow({ event, today, from, onOpen, saved, onToggleSave, origin }: Props) {
  const day = effectiveDay(event, from);
  const { lead, main, status } = rowWhen(event, today, day);
  const meta = [status, placeOn(event, day).location].filter(Boolean).join(" · ");
  const distance = distanceLabel(event, from, origin);
  return (
    <li className="cv-auto flex items-center gap-1 border-b border-line-soft">
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="flex min-h-[4.5rem] min-w-0 flex-1 items-center gap-3.5 py-3 text-left focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="flex w-14 shrink-0 flex-col items-center text-center leading-tight">
          {lead && <span className="text-[11px] text-ink-3">{lead}</span>}
          {/* Only a time fits the w-14 column at 16px: "Journée" and dates are 13px. A date with its year ("4 déc. 2027") wraps. */}
          <span
            className={`font-bold tabular-nums ${
              lead ? "text-[13px] text-ink-2" : main === ALL_DAY ? "text-[13px] text-accent" : "whitespace-nowrap text-accent"
            }`}
          >
            {main}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 font-bold leading-snug">{event.title}</span>
          {(meta || distance) && (
            <span className="line-clamp-1 text-[13px] text-ink-3">
              {/* First, so the one-line clamp never cuts it. */}
              {distance && <span className="font-bold text-ink-2">{distance}</span>}
              {distance && meta && " · "}
              {meta}
            </span>
          )}
        </span>
        <EventImage event={event} sizes="52px" className="size-13 shrink-0 rounded-xl" />
      </button>
      <SaveButton event={event} saved={saved} onToggle={onToggleSave} variant="row" className="-mr-2" />
    </li>
  );
}
