import { categoryStyle } from "@/components/CategoryBadge";
import EventImage from "@/components/EventImage";
import { formatUntil } from "@/lib/agenda";
import { CATEGORY_CONFIG, type Event } from "@/lib/types";

interface Props {
  event: Event;
  onOpen: (event: Event) => void;
  priority?: boolean;
}

function CategoryLabel({ event }: { event: Event }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="cat-dot size-2 rounded-full" style={categoryStyle(event.category)} aria-hidden />
      {CATEGORY_CONFIG[event.category].label}
    </span>
  );
}

/** Compact row on mobile, vertical card from `sm` up. */
export function AgendaCard({ event, onOpen, priority }: Props) {
  return (
    <article className="cv-auto">
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="group flex w-full gap-3.5 rounded-2xl p-2 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent sm:h-full sm:flex-col sm:gap-0 sm:overflow-hidden sm:border sm:border-line sm:bg-surface sm:p-0 sm:hover:border-ink-3/40 sm:hover:shadow-lg sm:hover:shadow-black/5"
      >
        <div className="size-24 shrink-0 overflow-hidden rounded-xl sm:aspect-[3/2] sm:size-auto sm:w-full sm:rounded-none">
          <EventImage
            event={event}
            priority={priority}
            thumbOnMobile
            className="size-full transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 py-0.5 sm:p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-3">
            {event.time && <span className="tabular-nums text-ink">{event.time.replace(":", "h")}</span>}
            {event.time && <span aria-hidden>·</span>}
            <CategoryLabel event={event} />
          </div>
          <h3 className="line-clamp-2 text-[0.95rem] font-semibold leading-snug text-ink sm:text-base">
            {event.title}
          </h3>
          {event.location && <p className="line-clamp-1 text-sm text-ink-3">{event.location}</p>}
        </div>
      </button>
    </article>
  );
}

/** Fixed-width card for the horizontal "En ce moment" row. */
export function OngoingCard({ event, onOpen, today }: Props & { today: string }) {
  const until = formatUntil(event, today);
  return (
    <article className="w-56 shrink-0 snap-start sm:w-72">
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left transition hover:shadow-lg hover:shadow-black/5 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <div className="relative aspect-[3/2] w-full overflow-hidden sm:aspect-[4/3]">
          <EventImage event={event} showLabel className="size-full transition-transform duration-500 group-hover:scale-[1.03]" />
          <span
            className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-semibold backdrop-blur-md ${
              until === "Derniers jours" ? "bg-accent text-accent-ink" : "bg-black/55 text-white"
            }`}
          >
            {until}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-1 p-4">
          <div className="text-xs font-medium text-ink-3">
            <CategoryLabel event={event} />
          </div>
          <h3 className="line-clamp-2 font-semibold leading-snug text-ink">{event.title}</h3>
          {event.location && <p className="line-clamp-1 text-sm text-ink-3">{event.location}</p>}
        </div>
      </button>
    </article>
  );
}
