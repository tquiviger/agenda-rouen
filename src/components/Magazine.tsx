"use client";

import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import ChipGroup, { type ChipOption } from "@/components/ChipGroup";
import { CarouselCard, EventRow, HeroCard } from "@/components/EventCards";
import EventModal from "@/components/EventModal";
import SearchBar from "@/components/SearchBar";
import { buildTab, formatShortDate, limitSections, TABS, upcomingSummary, type Tab } from "@/lib/agenda";
import { CATEGORIES, CATEGORY_LABELS, type Category, type Event } from "@/lib/types";
import { useToday } from "@/lib/use-today";

const PAGE_SIZE = 20;

const PERIOD_LABELS: Record<Tab, string> = {
  today: "aujourd'hui",
  weekend: "ce week-end",
  upcoming: "dans les semaines suivantes",
  ongoing: "en cours",
};

interface Props {
  events: Event[];
  buildDay: string;
}

export default function Magazine({ events, buildDay }: Props) {
  const today = useToday(buildDay);
  const [tab, setTab] = useState<Tab>("today");
  const [category, setCategory] = useState<Category | null>(null);
  const [free, setFree] = useState(false);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [paging, setPaging] = useState({ key: "", limit: PAGE_SIZE });
  const [selected, setSelected] = useState<Event | null>(null);
  const [open, setOpen] = useState(false);

  const filters = useMemo(() => ({ category, query: deferredQuery, free }), [category, deferredQuery, free]);
  const content = useMemo(() => buildTab(events, tab, filters, today), [events, tab, filters, today]);
  const upcoming = useMemo(() => upcomingSummary(events, filters, today), [events, filters, today]);
  // Chips only offer categories that have something in the current tab (search and free filter included).
  const presentCategories = useMemo(() => {
    const all = buildTab(events, tab, { category: null, query: deferredQuery, free }, today);
    return new Set([...all.featured, ...all.sections.flatMap((s) => s.events)].map((e) => e.category));
  }, [events, tab, deferredQuery, free, today]);

  const filterKey = `${tab}|${category}|${free}|${deferredQuery}|${today}`;
  const limit = paging.key === filterKey ? paging.limit : PAGE_SIZE;
  const visible = limitSections(content.sections, limit);
  const [hero, ...carousel] = content.featured;

  const categoryOptions: ChipOption<Category | null>[] = [
    { value: null, label: "Tout" },
    // The selected category stays listed so the active filter remains visible and removable.
    ...CATEGORIES.filter((c) => presentCategories.has(c) || c === category).map((c) => ({
      value: c,
      label: CATEGORY_LABELS[c],
    })),
  ];

  const openEvent = (event: Event) => {
    setSelected(event);
    setOpen(true);
  };

  const searchTerm = deferredQuery.trim();
  const hasContent = content.featured.length > 0 || content.sections.length > 0;
  const filtered = category !== null || free || searchTerm !== "";
  const emptyLabel = `Rien ${free ? "de gratuit " : ""}${PERIOD_LABELS[tab]}${
    searchTerm ? ` pour « ${searchTerm} »` : category ? ` en ${CATEGORY_LABELS[category]}` : ""
  }`;

  return (
    <>
      <header className="flex h-[4.5rem] items-center justify-between gap-4 pt-2">
        <Link href="/" prefetch={false} className="headline shrink-0 text-2xl tracking-wide">
          Rouen<span className="text-accent">/</span>Sorties
        </Link>
        <SearchBar value={query} onChange={setQuery} />
      </header>

      <div className="mt-3 space-y-3">
        <ChipGroup
          variant="tabs"
          label="Période"
          options={TABS}
          value={tab}
          onChange={setTab}
          idPrefix="period-tab"
          panelId="period-panel"
        />
        <ChipGroup
          variant="chips"
          label="Catégorie"
          options={categoryOptions}
          value={category}
          onChange={setCategory}
          leading={
            <>
              <button
                type="button"
                aria-pressed={free}
                onClick={() => setFree(!free)}
                className={`h-9 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-bold tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  free ? "border-accent bg-accent text-accent-ink" : "border-line text-ink hover:border-ink-3"
                }`}
              >
                Gratuit
              </button>
              <span aria-hidden className="my-1.5 w-px shrink-0 bg-line" />
            </>
          }
        />
      </div>

      <div role="tabpanel" id="period-panel" aria-labelledby={`period-tab-${tab}`}>
        <p className="sr-only" aria-live="polite">
          {content.total === 0 ? "Aucun événement" : `${content.total} événement${content.total > 1 ? "s" : ""}`}
          {searchTerm && ` pour « ${searchTerm} »`}
        </p>

        {searchTerm && content.total > 0 && (
          <p className="mt-5 text-sm text-ink-3">
            {content.total} résultat{content.total > 1 ? "s" : ""} pour « {searchTerm} »
          </p>
        )}

        {!hero && hasContent && (
          <p className="mt-6 text-ink-2">{emptyLabel}.</p>
        )}

        {!hasContent && (
          <div className="flex flex-col items-start gap-4 py-14">
            <p className="headline max-w-md text-3xl">{emptyLabel}</p>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setCategory(null);
                  setFree(false);
                  setQuery("");
                }}
                className="h-11 rounded-full bg-accent px-5 text-sm font-extrabold text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>
        )}

        {hero && (
          <div className="mt-5 sm:mt-8">
            <HeroCard key={hero.id} event={hero} today={today} from={content.featuredFrom} onOpen={openEvent} />
          </div>
        )}

        {carousel.length > 0 && (
          <section aria-labelledby="next-title" className="mt-9">
            <h2 id="next-title" className="headline mb-3 text-lg tracking-wider sm:text-xl">
              À suivre
            </h2>
            <div className="scrollbar-none -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 sm:-mx-8 sm:scroll-px-8 sm:gap-5 sm:px-8">
              {carousel.map((event) => (
                <CarouselCard key={event.id} event={event} today={today} from={content.featuredFrom} onOpen={openEvent} />
              ))}
            </div>
          </section>
        )}

        {visible.sections.map((section) => (
          <section key={section.id} aria-labelledby={`section-${section.id}`} className="mt-9">
            <h2 id={`section-${section.id}`} className="headline text-lg tracking-wider sm:text-xl">
              {section.title}
            </h2>
            <ul className="grid lg:grid-cols-2 lg:gap-x-10">
              {section.events.map((event) => (
                <EventRow key={event.id} event={event} today={today} from={section.from} onOpen={openEvent} />
              ))}
            </ul>
          </section>
        ))}

        {visible.hidden > 0 && (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={() => setPaging({ key: filterKey, limit: limit + PAGE_SIZE })}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-5 text-sm font-bold transition-colors hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Afficher plus <span className="font-normal text-ink-3">({visible.hidden})</span>
              <ChevronDown className="size-4" aria-hidden />
            </button>
          </div>
        )}

        {tab !== "upcoming" && upcoming.lastDay && (
          <button
            type="button"
            onClick={() => {
              setTab("upcoming");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="mt-10 flex min-h-22 w-full items-center justify-between gap-4 rounded-3xl border border-line bg-surface px-5 py-4 text-left transition-colors hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span className="flex flex-col gap-1">
              <span className="headline text-2xl">Les semaines suivantes</span>
              <span className="text-[13px] text-ink-3">
                {upcoming.count} sortie{upcoming.count > 1 ? "s" : ""} jusqu&apos;au {formatShortDate(upcoming.lastDay, today)}
              </span>
            </span>
            <ArrowRight className="size-6 shrink-0 text-accent" aria-hidden />
          </button>
        )}
      </div>

      <EventModal event={selected} open={open} today={today} onClose={() => setOpen(false)} />
    </>
  );
}
