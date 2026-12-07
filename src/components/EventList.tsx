"use client";

import { ChevronDown, SearchX } from "lucide-react";
import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { categoryStyle } from "@/components/CategoryBadge";
import ChipGroup, { type ChipOption } from "@/components/ChipGroup";
import { AgendaCard, OngoingCard } from "@/components/EventCard";
import EventModal from "@/components/EventModal";
import SearchBar from "@/components/SearchBar";
import {
  buildAgenda,
  countByCategory,
  DATE_FILTERS,
  filterByDateAndQuery,
  formatDayHeading,
  limitDays,
  type DateFilter,
} from "@/lib/agenda";
import { CATEGORIES, CATEGORY_CONFIG, type Category, type Event } from "@/lib/types";
import { useToday } from "@/lib/use-today";

const PAGE_SIZE = 36;
const ONGOING_PREVIEW = 12;
/** Cards above the fold on desktop get eager, high-priority images. */
const PRIORITY_CARDS = 4;

interface Props {
  events: Event[];
  buildDay: string;
}

export default function EventList({ events, buildDay }: Props) {
  const today = useToday(buildDay);
  const [date, setDate] = useState<DateFilter>("all");
  const [category, setCategory] = useState<Category | null>(null);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [paging, setPaging] = useState({ key: "", limit: PAGE_SIZE });
  const [ongoingExpandedFor, setOngoingExpandedFor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Event | null>(null);
  const [open, setOpen] = useState(false);

  const filterKey = `${date}|${category}|${deferredQuery}|${today}`;
  const limit = paging.key === filterKey ? paging.limit : PAGE_SIZE;

  const { days, longRunning, total } = useMemo(
    () => buildAgenda(events, { date, category, query: deferredQuery }, today),
    [events, date, category, deferredQuery, today],
  );
  const counts = useMemo(
    () => countByCategory(filterByDateAndQuery(events, { date, query: deferredQuery }, today)),
    [events, date, deferredQuery, today],
  );
  const visible = limitDays(days, limit);
  const ongoingExpanded = ongoingExpandedFor === filterKey;
  const ongoingShown = ongoingExpanded ? longRunning : longRunning.slice(0, ONGOING_PREVIEW);

  const categoryOptions: ChipOption<Category | null>[] = [
    { value: null, label: "Toutes", count: Object.values(counts).reduce((a, b) => a + b, 0) },
    // The selected category stays listed (with 0) so the active filter remains visible and removable.
    ...CATEGORIES.filter((c) => counts[c] || c === category).map((c) => ({
      value: c,
      label: CATEGORY_CONFIG[c].label,
      count: counts[c] ?? 0,
      style: categoryStyle(c),
      selectedClassName: "cat",
    })),
  ];

  const openEvent = (event: Event) => {
    setSelected(event);
    setOpen(true);
  };

  const ongoingSection = longRunning.length > 0 && (
    <section aria-labelledby="ongoing-title" className="mt-8">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="ongoing-title" className="font-display text-2xl sm:text-3xl">
          En ce moment
        </h2>
        <span className="hidden text-sm text-ink-3 sm:inline">Expositions et événements au long cours</span>
      </div>
      <div className="scrollbar-none -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6">
        {ongoingShown.map((event) => (
          <OngoingCard key={event.id} event={event} onOpen={openEvent} today={today} />
        ))}
        {!ongoingExpanded && longRunning.length > ONGOING_PREVIEW && (
          <button
            type="button"
            onClick={() => setOngoingExpandedFor(filterKey)}
            className="flex w-40 shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line text-sm font-semibold text-ink-2 transition hover:border-ink-3/50 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            Tout voir
            <span className="font-normal text-ink-3">{longRunning.length - ONGOING_PREVIEW} de plus</span>
          </button>
        )}
      </div>
    </section>
  );

  return (
    <>
      <section aria-label="Filtres" className="space-y-3">
        <SearchBar value={query} onChange={setQuery} />
        <ChipGroup label="Période" options={DATE_FILTERS} value={date} onChange={setDate} />
        <ChipGroup label="Catégorie" options={categoryOptions} value={category} onChange={setCategory} />
      </section>

      <p className="mt-6 text-sm text-ink-3" aria-live="polite">
        {total === 0 ? "Aucun événement" : `${total} événement${total > 1 ? "s" : ""}`}
        {deferredQuery.trim() && ` pour « ${deferredQuery.trim()} »`}
      </p>

      {total === 0 && (
        <div className="flex flex-col items-center gap-3 py-20 text-center">
          <SearchX className="size-10 text-ink-3" aria-hidden />
          <p className="text-lg font-semibold">Rien ne correspond à ces critères</p>
          <button
            type="button"
            onClick={() => {
              setDate("all");
              setCategory(null);
              setQuery("");
            }}
            className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-medium text-ink-2 hover:text-ink"
          >
            Réinitialiser les filtres
          </button>
        </div>
      )}

      {visible.days.length === 0 && ongoingSection}

      {visible.days.map((group, i) => (
        <Fragment key={group.day}>
          <section aria-labelledby={`day-${group.day}`} className="mt-8">
            <h2
              id={`day-${group.day}`}
              className="sticky top-0 z-10 -mx-4 mb-2 bg-bg px-4 py-2.5 font-display text-2xl sm:-mx-6 sm:mb-4 sm:px-6 sm:text-3xl"
            >
              {formatDayHeading(group.day, today)}
            </h2>
            <div className="-mx-2 grid gap-1 sm:mx-0 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
              {group.events.map((event, j) => (
                <AgendaCard key={event.id} event={event} onOpen={openEvent} priority={i === 0 && j < PRIORITY_CARDS} />
              ))}
            </div>
          </section>
          {i === 0 && ongoingSection}
        </Fragment>
      ))}

      {visible.hidden > 0 && (
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={() => setPaging({ key: filterKey, limit: limit + PAGE_SIZE })}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-sm font-semibold text-ink transition hover:border-ink-3/50 focus-visible:outline-2 focus-visible:outline-accent"
          >
            Afficher plus
            <span className="font-normal text-ink-3">({visible.hidden} restants)</span>
            <ChevronDown className="size-4" aria-hidden />
          </button>
        </div>
      )}

      <EventModal event={selected} open={open} today={today} onClose={() => setOpen(false)} />
    </>
  );
}
