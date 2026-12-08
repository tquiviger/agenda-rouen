"use client";

import { ArrowLeft, ArrowRight, CalendarPlus, ChevronDown, LocateFixed, Map as MapIcon, Star, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Fragment, useDeferredValue, useEffect, useEffectEvent, useMemo, useState } from "react";
import Carousel from "@/components/Carousel";
import ChipGroup, { chipClass, type ChipOption } from "@/components/ChipGroup";
import DayStrip from "@/components/DayStrip";
import { CarouselCard, EventRow, HeroCard } from "@/components/EventCards";
import EventModal from "@/components/EventModal";
import SearchBar from "@/components/SearchBar";
import {
  buildTab,
  dayGroups,
  dayOfWeek,
  dayStrip,
  eventAt,
  formatDayLong,
  formatShortDate,
  limitSections,
  mapPoints,
  nearestDays,
  otherTabMatches,
  savedEvents,
  sortByDistance,
  tabSectors,
  TABS,
  upcomingSummary,
  NO_FILTERS,
  type Tab,
} from "@/lib/agenda";
import { WINDOW_DAYS, windowLastDay } from "@/lib/dates";
import { downloadIcs } from "@/lib/download";
import { filterControls, type ActiveFilter } from "@/lib/filter-controls";
import { buildCalendar } from "@/lib/ics";
import { searchText } from "@/lib/text";
import { CATEGORIES, CATEGORY_LABELS, SECTOR_LABELS, SECTORS, type Category, type Event, type Sector } from "@/lib/types";
import { useNow } from "@/lib/use-now";
import { useNearMe } from "@/lib/use-near-me";
import { dayRollover, DEFAULT_URL_STATE, historyUpdate, parseUrlState, type UrlState, type View } from "@/lib/url-state";
import { currentSavedIds, toggleSavedEvent, useSaved } from "@/lib/use-saved";

const MAP_BOX = "mt-5 h-[calc(100dvh-16rem)] min-h-80 rounded-3xl border border-line bg-surface";

// MapLibre weighs more than the rest of the page: it is fetched only when the map opens.
const EventMap = dynamic(() => import("@/components/EventMap"), {
  ssr: false,
  loading: () => <div className={`animate-pulse ${MAP_BOX}`} />,
});

const PAGE_SIZE = 20;
/** The URL follows the search once typing pauses (Safari throttles history updates). */
const SEARCH_URL_DELAY_MS = 400;

const PERIOD_LABELS: Record<Tab, string> = {
  today: "aujourd'hui",
  weekend: "ce week-end",
  upcoming: "dans les semaines suivantes",
  ongoing: "en cours",
  saved: "dans Mes sorties",
};

/** How the empty message names a sector: "Rien sur la rive gauche ce week-end". */
const SECTOR_PHRASES: Record<Sector, string> = {
  "rive-droite": "sur la rive droite",
  "rive-gauche": "sur la rive gauche",
  metropole: "dans la métropole, hors Rouen,",
  "hors-metropole": "hors métropole",
};

interface Props {
  events: Event[];
  buildDay: string;
}

export default function Magazine({ events, buildDay }: Props) {
  const { today, time } = useNow(buildDay);
  const windowEnd = windowLastDay({ today: buildDay, days: WINDOW_DAYS });
  const bounds = useMemo(() => ({ today, windowEnd }), [today, windowEnd]);
  const [tab, setTab] = useState<Tab>("today");
  // The day picked in the "À venir" strip, null for the weeks.
  const [day, setPickedDay] = useState<string | null>(null);
  // Past midnight the picked day may leave the strip: what its link opens is kept in state (set during render, so no
  // frame shows the stale day), and the URL follows with a replace.
  const rolled = dayRollover(tab, day, bounds);
  if (rolled) {
    setTab(rolled.tab);
    setPickedDay(rolled.day);
  }
  const [category, setCategory] = useState<Category | null>(null);
  const [free, setFree] = useState(false);
  // "Ce soir", offered in Aujourd'hui only: leaving the tab turns it off.
  const [evening, setEvening] = useState(false);
  const [sector, setSector] = useState<Sector | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("list");
  const [searchOpen, setSearchOpen] = useState(false);
  const deferredQuery = useDeferredValue(query);
  const [paging, setPaging] = useState({ key: "", limit: PAGE_SIZE });
  const [selected, setSelected] = useState<Event | null>(null);
  const [open, setOpen] = useState(false);
  // Ids listed when "Mes sorties" was opened: a row un-starred there stays (star unpressed) until the tab is left.
  const [heldIds, setHeldIds] = useState<ReadonlySet<string>>(new Set());
  // The search as written in the URL, which lags behind typing.
  const [urlQuery, setUrlQuery] = useState("");
  // The URL is only written once its state has been restored, or the default state would wipe it at hydration.
  const [urlRestored, setUrlRestored] = useState(false);

  const applyUrlState = (state: UrlState) => {
    // Storage is read directly: on the restore at hydration, `useSaved` is still empty.
    if (state.tab === "saved" && tab !== "saved") setHeldIds(currentSavedIds());
    setTab(state.tab);
    setPickedDay(state.day);
    setEvening(state.evening);
    setCategory(state.category);
    setFree(state.free);
    setSector(state.sector);
    setView(state.view);
    setQuery(state.query);
    // A search cleared from outside (Back, logo, reset) collapses the field instead of leaving it open and empty.
    if (!state.query) setSearchOpen(false);
    // Written at once with the other filters, so the change makes a single history entry.
    setUrlQuery(state.query);
  };

  // The page is static: the URL state is read after hydration, and again on Back/Forward.
  const showUrl = useEffectEvent(() => {
    // Back/Forward changes the filters: the detail opened over the previous ones is closed.
    setOpen(false);
    applyUrlState(parseUrlState(window.location.search, bounds));
  });
  // Until `useNow` reads the clock (`time` empty), `today` is the build day: a `jour` link would be judged against it.
  const clockRead = time !== "";
  useEffect(() => {
    if (!clockRead) return;
    const restore = () => {
      showUrl();
      setUrlRestored(true);
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [clockRead]);

  useEffect(() => {
    if (query.trim() === urlQuery.trim()) return;
    const id = setTimeout(() => setUrlQuery(query), query.trim() ? SEARCH_URL_DELAY_MS : 0);
    return () => clearTimeout(id);
  }, [query, urlQuery]);

  useEffect(() => {
    if (!urlRestored) return;
    const { pathname, search, hash } = window.location;
    const update = historyUpdate(search, { tab, day, evening, category, free, sector, query: urlQuery, view }, bounds);
    if (!update) return;
    const url = `${pathname}${update.search}${hash}`;
    if (update.mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, [urlRestored, tab, day, evening, category, free, sector, urlQuery, view, bounds]);

  const saved = useSaved(events, today);
  const savedIds = useMemo(() => new Set(Object.keys(saved)), [saved]);
  const listedIds = useMemo(
    () => (tab === "saved" ? new Set([...heldIds, ...savedIds]) : savedIds),
    [tab, heldIds, savedIds],
  );
  // Every saved event still ahead, whatever the filters: the tab count and the export.
  const allSaved = useMemo(() => savedEvents(events, savedIds, NO_FILTERS, today, time), [events, savedIds, today, time]);

  const filters = useMemo(() => ({ category, query: deferredQuery, free, sector }), [category, deferredQuery, free, sector]);
  const { nearMe, toggle: toggleNearMe } = useNearMe();
  const origin = nearMe.status === "on" ? nearMe.origin : undefined;
  const contentOptions = useMemo(() => ({ savedIds: listedIds, day, evening }), [listedIds, day, evening]);
  const content = useMemo(() => {
    const built = buildTab(events, tab, filters, today, time, contentOptions);
    return origin ? sortByDistance(built, origin) : built;
  }, [events, tab, filters, today, time, contentOptions, origin]);
  const showMap = view === "map";
  const mapData = useMemo(() => (showMap ? mapPoints(content, tab, today) : null), [showMap, content, tab, today]);
  const upcoming = useMemo(() => upcomingSummary(events, filters, today, time), [events, filters, today, time]);
  const strip = useMemo(
    () => (tab === "upcoming" ? dayStrip(events, filters, today, time, windowEnd) : []),
    [tab, events, filters, today, time, windowEnd],
  );
  // Chips only offer categories that have something in the current tab (search and free filter included).
  const presentCategories = useMemo(() => {
    const all = buildTab(events, tab, { ...filters, category: null }, today, time, contentOptions);
    return new Set([...all.featured, ...all.sections.flatMap((s) => s.events)].map((e) => e.category));
  }, [events, tab, filters, today, time, contentOptions]);
  const presentSectors = useMemo(
    () => new Set(tabSectors(events, tab, { category, query: deferredQuery, free, sector: null }, today, time, contentOptions)),
    [events, tab, category, deferredQuery, free, today, time, contentOptions],
  );

  const filterKey = `${tab}|${day}|${evening}|${JSON.stringify(filters)}|${today}`;
  const limit = paging.key === filterKey ? paging.limit : PAGE_SIZE;
  const visible = limitSections(content.sections, limit);
  const [hero, ...carousel] = content.featured;
  const savedTab = tab === "saved";
  // What Mes sorties lists, filters ignored: an event un-starred there still counts until the tab is left.
  const listedCount = useMemo(
    () => (savedTab ? savedEvents(events, listedIds, NO_FILTERS, today, time).length : 0),
    [savedTab, events, listedIds, today, time],
  );
  const controls = filterControls(tab, listedCount, filters);

  const tabOptions: ChipOption<Tab>[] = [
    ...TABS,
    {
      value: "saved",
      narrow: true,
      label: (
        <>
          <Star className={`size-4 ${savedTab ? "fill-current" : ""}`} aria-hidden />
          <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">Mes sorties</span>
          {allSaved.length > 0 && <span className="tabular-nums">{allSaved.length}</span>}
        </>
      ),
    },
  ];

  const categoryOptions: ChipOption<Category | null>[] = [
    { value: null, label: "Tout" },
    // The selected category stays listed so the active filter remains visible and removable.
    ...CATEGORIES.filter((c) => presentCategories.has(c) || c === category).map((c) => ({
      value: c,
      label: CATEGORY_LABELS[c],
    })),
  ];

  const sectorOptions: ChipOption<Sector | null>[] = [
    { value: null, label: "Tous" },
    ...SECTORS.filter((s) => presentSectors.has(s) || s === sector).map((s) => ({ value: s, label: SECTOR_LABELS[s] })),
  ];

  // A detail left open follows the clock; once the event is over it keeps what it showed.
  const shown = selected && (eventAt(events, selected.id, today, time, sector) ?? selected);

  // A filter change also writes the pending search, so typing then clicking makes one history entry, not two.
  // Touching a tab, "À venir" included, shows it whole: a day picked there is left.
  const changeTab = (next: Tab) => {
    if (next === "saved") setHeldIds(savedIds);
    setTab(next);
    setPickedDay(null);
    setEvening(false);
    setUrlQuery(query);
  };

  const pickDay = (next: string | null) => {
    setPickedDay(next);
    setUrlQuery(query);
  };

  const changeCategory = (next: Category | null) => {
    setCategory(next);
    setUrlQuery(query);
  };

  const changeSector = (next: Sector | null) => {
    setSector(next);
    setUrlQuery(query);
  };

  const toggleView = () => {
    setView(showMap ? "list" : "map");
    setUrlQuery(query);
  };

  const toggleFree = () => {
    setFree(!free);
    setUrlQuery(query);
  };

  const resetFilters = () => applyUrlState({ ...DEFAULT_URL_STATE, tab, day, view });

  const removeFilter = (key: ActiveFilter["key"]) => {
    if (key === "category") changeCategory(null);
    else if (key === "sector") changeSector(null);
    else toggleFree();
  };

  const toggleEvening = () => {
    setEvening(!evening);
    setUrlQuery(query);
  };

  const openEvent = (event: Event) => {
    setSelected(event);
    setOpen(true);
  };

  const cardProps = (event: Event) => ({ onOpen: openEvent, saved: event.id in saved, onToggleSave: toggleSavedEvent, origin });

  // Punctuation alone is no search, as for the lists (`searchText`).
  const searchTerm = searchText(deferredQuery) ? deferredQuery.trim() : "";
  const hasContent = content.featured.length > 0 || content.sections.length > 0;
  // A string, so starring an event (a new `content`, same ids) does not count the tabs again.
  const narrowedIds = useMemo(
    () =>
      day || evening ? [...content.featured, ...content.sections.flatMap((s) => s.events)].map((e) => e.id).join(" ") : null,
    [content, day, evening],
  );
  const elsewhere = useMemo(
    () =>
      searchTerm
        ? otherTabMatches(events, tab, filters, today, time, narrowedIds === null ? null : new Set(narrowedIds.split(" ")))
        : [],
    [searchTerm, events, tab, filters, today, time, narrowedIds],
  );
  const tabLabel = (other: Exclude<Tab, "saved">) => TABS.find((t) => t.value === other)?.label;
  const elsewhereLinks = elsewhere.length > 0 && (
    <div className="flex flex-wrap items-center gap-2">
      <p className="w-full text-ink-2">Ailleurs :</p>
      {elsewhere.map(({ tab: other, count }) => (
        <button
          key={other}
          type="button"
          onClick={() => changeTab(other)}
          className="h-11 rounded-full border border-line px-5 text-sm font-bold transition-colors hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {tabLabel(other)} <span className="font-normal text-ink-3">({count})</span>
        </button>
      ))}
    </div>
  );
  const nearest = day && !hasContent ? nearestDays(strip, day) : null;
  const filtered = category !== null || free || evening || sector !== null || searchTerm !== "";
  const period = day ? `le ${formatDayLong(day, today)}` : evening ? "ce soir" : PERIOD_LABELS[tab];
  const emptyLabel = `Rien ${free ? "de gratuit " : ""}${sector ? `${SECTOR_PHRASES[sector]} ` : ""}${period}${
    searchTerm ? ` pour « ${searchTerm} »` : category ? ` en ${CATEGORY_LABELS[category]}` : ""
  }`;

  return (
    <>
      <header className="flex h-[4.5rem] items-center justify-between gap-4 pt-2">
        <Link
          href="/"
          prefetch={false}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            // Back to the default view through the state, so the URL and the filters stay in step.
            e.preventDefault();
            applyUrlState(DEFAULT_URL_STATE);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="headline shrink-0 text-2xl tracking-wide"
        >
          Rouen<span className="text-accent">/</span>Sorties
        </Link>
        <SearchBar value={query} onChange={setQuery} open={searchOpen} onOpenChange={setSearchOpen} />
      </header>

      <div className="mt-3 space-y-3">
        <ChipGroup
          variant="tabs"
          label="Période"
          options={tabOptions}
          value={tab}
          onChange={changeTab}
          idPrefix="period-tab"
          panelId="period-panel"
        />
        {!controls.rows && filtered && (
          <div className="flex flex-wrap items-center gap-2">
            {controls.active.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => removeFilter(f.key)}
                aria-label={`Retirer le filtre ${f.label}`}
                className={`${chipClass("border-ink bg-ink text-bg")} inline-flex items-center gap-1.5`}
              >
                {f.label}
                <X className="size-3.5" aria-hidden />
              </button>
            ))}
            <button type="button" onClick={resetFilters} className={chipClass("")}>
              Réinitialiser les filtres
            </button>
          </div>
        )}
        {controls.rows && (
          <ChipGroup
            variant="chips"
            label="Catégorie"
            options={categoryOptions}
            value={category}
            onChange={changeCategory}
            leading={
              <>
                {tab === "today" && (
                  <button
                    type="button"
                    aria-pressed={evening}
                    onClick={toggleEvening}
                    className={`${chipClass(evening ? "border-accent bg-accent text-accent-ink" : "")} whitespace-nowrap`}
                  >
                    Ce soir
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={free}
                  onClick={toggleFree}
                  className={chipClass(free ? "border-accent bg-accent text-accent-ink" : "")}
                >
                  Gratuit
                </button>
                <span aria-hidden className="my-1.5 w-px shrink-0 bg-line" />
              </>
            }
          />
        )}
        {controls.rows && (
          <ChipGroup
            variant="chips"
            label="Secteur"
            options={sectorOptions}
            value={sector}
            onChange={changeSector}
            leading={
              <>
                <button
                  type="button"
                  onClick={toggleView}
                  aria-pressed={showMap}
                  className={`${chipClass(showMap ? "border-accent bg-accent text-accent-ink" : "")} inline-flex items-center gap-1.5`}
                >
                  <MapIcon className="size-4" aria-hidden />
                  Carte
                </button>
                <button
                  type="button"
                  onClick={toggleNearMe}
                  aria-pressed={nearMe.status === "on"}
                  aria-busy={nearMe.status === "locating"}
                  className={`${chipClass(nearMe.status === "on" ? "border-accent bg-accent text-accent-ink" : "")} inline-flex items-center gap-1.5 whitespace-nowrap`}
                >
                  <LocateFixed className={`size-4 ${nearMe.status === "locating" ? "animate-pulse" : ""}`} aria-hidden />
                  Près de moi
                </button>
                <span aria-hidden className="my-1.5 w-px shrink-0 bg-line" />
              </>
            }
          />
        )}
        <p aria-live="polite" className="text-sm text-ink-2 empty:hidden">
          {nearMe.status === "off" && nearMe.error}
        </p>
      </div>

      <div role="tabpanel" id="period-panel" aria-labelledby={`period-tab-${tab}`}>
        <p className="sr-only" aria-live="polite">
          {content.total === 0 ? "Aucun événement" : `${content.total} événement${content.total > 1 ? "s" : ""}`}
          {searchTerm && ` pour « ${searchTerm} »`}
        </p>

        {strip.length > 0 && (
          <div className="mt-5">
            <DayStrip days={strip} value={day} onChange={pickDay} today={today} />
          </div>
        )}

        {searchTerm && content.total > 0 && (
          <p className="mt-5 text-sm text-ink-3">
            {content.total} résultat{content.total > 1 ? "s" : ""} pour « {searchTerm} »
          </p>
        )}

        {!hero && hasContent && !savedTab && (
          <p className="mt-6 text-ink-2">{emptyLabel}.</p>
        )}

        {hasContent && elsewhere.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-ink-3">
            Aussi :
            {elsewhere.map(({ tab: other, count }, i) => (
              <Fragment key={other}>
                {i > 0 && <span aria-hidden>·</span>}
                <button
                  type="button"
                  onClick={() => changeTab(other)}
                  className="inline-flex min-h-11 items-center font-bold text-ink-2 underline decoration-line underline-offset-4 hover:decoration-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {tabLabel(other)} {count}
                </button>
              </Fragment>
            ))}
          </p>
        )}

        {savedTab && allSaved.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-3">
              {allSaved.length} sortie{allSaved.length > 1 ? "s" : ""} gardée{allSaved.length > 1 ? "s" : ""} sur cet appareil
            </p>
            <button
              type="button"
              onClick={() => downloadIcs(buildCalendar(allSaved), "mes-sorties")}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-5 text-sm font-bold transition-colors hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <CalendarPlus className="size-4" aria-hidden />
              Tout ajouter à l&apos;agenda
            </button>
          </div>
        )}

        {!hasContent && savedTab && allSaved.length === 0 && (
          <div className="flex flex-col items-start gap-3 py-14">
            <p className="headline max-w-md text-3xl">Aucune sortie gardée</p>
            <p className="max-w-md text-ink-2">
              Touchez l&apos;étoile d&apos;une sortie pour la retrouver ici et l&apos;ajouter à votre agenda.
            </p>
            {elsewhereLinks}
          </div>
        )}

        {!hasContent && (!savedTab || allSaved.length > 0) && (
          <div className="flex flex-col items-start gap-4 py-14">
            <p className="headline max-w-md text-3xl">{emptyLabel}</p>
            {nearest && (nearest.before || nearest.after) && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="w-full text-ink-2">Les jours les plus proches :</p>
                {[nearest.before, nearest.after].map(
                  (other) =>
                    other && (
                      <button
                        key={other.day}
                        type="button"
                        onClick={() => pickDay(other.day)}
                        className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-5 text-sm font-bold transition-colors hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {other === nearest.before && <ArrowLeft className="size-4" aria-hidden />}
                        {dayOfWeek(other.day)} {formatShortDate(other.day, today)}
                        <span className="font-normal text-ink-3">({other.count})</span>
                        {other === nearest.after && <ArrowRight className="size-4" aria-hidden />}
                      </button>
                    ),
                )}
              </div>
            )}
            {elsewhereLinks}
            {filtered && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-11 rounded-full bg-accent px-5 text-sm font-extrabold text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>
        )}

        {mapData && hasContent && (
          <>
            <EventMap className={MAP_BOX} points={mapData.points} onOpen={openEvent} origin={origin} />
            {mapData.unlocated > 0 && (
              <p className="mt-3 text-sm text-ink-3">
                {mapData.unlocated === 1
                  ? "1 événement sans position n'est pas sur la carte."
                  : `${mapData.unlocated} événements sans position ne sont pas sur la carte.`}
              </p>
            )}
          </>
        )}

        {!showMap && (
          <>
            {hero && (
              <div className="mt-5 sm:mt-8">
                <HeroCard key={hero.id} event={hero} today={today} from={content.featuredFrom} {...cardProps(hero)} />
              </div>
            )}

            {carousel.length > 0 && (
              <Carousel id="next-title" title="À suivre">
                {carousel.map((event) => (
                  <CarouselCard key={event.id} event={event} today={today} from={content.featuredFrom} {...cardProps(event)} />
                ))}
              </Carousel>
            )}

            {visible.sections.map((section) => (
              <section key={section.id} aria-labelledby={`section-${section.id}`} className="mt-9">
                <h2 id={`section-${section.id}`} className="headline text-lg tracking-wider sm:text-xl">
                  {section.title}
                </h2>
                {dayGroups(section, today).map((group) => (
                  <Fragment key={group.day ?? ""}>
                    {group.day && (
                      <h3 className="mt-5 border-b border-line pb-1.5 text-sm font-bold text-ink-2">{group.title}</h3>
                    )}
                    <ul className="grid lg:grid-cols-2 lg:gap-x-10">
                      {group.events.map((event) => (
                        <EventRow key={event.id} event={event} today={today} from={section.from} {...cardProps(event)} />
                      ))}
                    </ul>
                  </Fragment>
                ))}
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

          </>
        )}

        {tab !== "upcoming" && !savedTab && upcoming.lastDay && (
          <button
            type="button"
            onClick={() => {
              changeTab("upcoming");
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

      <EventModal
        event={shown}
        open={open}
        today={today}
        time={time}
        onClose={() => setOpen(false)}
        saved={!!shown && shown.id in saved}
        onToggleSave={toggleSavedEvent}
      />
    </>
  );
}
