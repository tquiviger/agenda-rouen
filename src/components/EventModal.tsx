"use client";

import { CalendarDays, CalendarPlus, Check, Clock, ExternalLink, MapPin, Navigation, Share2, Star, X } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import EventImage from "@/components/EventImage";
import { starClass } from "@/components/SaveButton";
import { effectiveDay, formatNextDates, formatTodayStatus, formatWhen, placeOn } from "@/lib/agenda";
import { downloadIcs, slugify } from "@/lib/download";
import { clockInstant, googleCalendarUrl } from "@/lib/google-calendar";
import { buildIcs } from "@/lib/ics";
import { CATEGORY_LABELS, type Event } from "@/lib/types";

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

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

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
        <EventDetails key={event.id} event={event} today={today} time={time} onClose={onClose} saved={saved} onToggleSave={onToggleSave} />
      )}
    </dialog>
  );
}

function EventDetails({ event, today, time, onClose, saved, onToggleSave }: Omit<Props, "event" | "open"> & { event: Event }) {
  const [shareState, setShareState] = useState<"idle" | "copied" | "failed">("idle");
  const mainUrl = event.urls[0];
  const status = formatTodayStatus(event, today);
  const nextDates = formatNextDates(event, today);
  const { location, address } = placeOn(event, effectiveDay(event, today));
  const place = [location, address].filter(Boolean).join(", ");
  const mapsUrl = place
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.includes("Rouen") ? place : `${place}, Rouen`)}`
    : null;

  const saveButton = (
    <ActionButton onClick={() => onToggleSave(event)} pressed={saved} icon={<Star className={starClass(saved)} aria-hidden />}>
      Garder
    </ActionButton>
  );
  // Alone, "Garder" would stretch over a whole row: it joins the calendar row, which takes the icon-over-label style.
  const saveAlone = !mapsUrl && !mainUrl;
  const calendarClass = saveAlone ? ACTION_CLASS : CALENDAR_CLASS;

  const refreshGoogleUrl = (e: MouseEvent<HTMLAnchorElement>) => {
    e.currentTarget.href = googleCalendarUrl(event);
  };

  const share = async () => {
    if (!mainUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: event.title, url: mainUrl });
        return;
      } catch (err) {
        // The user closed the share sheet; any other failure falls back to copying the link.
        if ((err as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(mainUrl);
      setShareState("copied");
    } catch {
      setShareState("failed");
    }
    setTimeout(() => setShareState("idle"), 2500);
  };

  return (
    <article>
      <div className="relative">
        <EventImage event={event} showLabel sizes="(min-width: 640px) 34rem, 100vw" className="aspect-[16/10] w-full" />
        <div className="absolute inset-x-0 top-2 flex justify-center sm:hidden" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-white/70" />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-bg text-ink transition hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div className="space-y-5 p-5 sm:p-7">
        <div className="space-y-3">
          <span className="label-caps inline-block rounded-lg bg-surface-2 px-2.5 py-1 text-xs">
            {CATEGORY_LABELS[event.category]}
          </span>
          <h2 id="event-dialog-title" className="headline text-4xl sm:text-5xl">
            {event.title}
          </h2>
        </div>

        <dl className="space-y-3 text-sm">
          <DetailRow icon={<Clock className="size-[1.125rem]" aria-hidden />} label="Date">
            {nextDates.dates.length ? (
              <ul className="space-y-0.5">
                {nextDates.dates.map((line, i) => (
                  <li key={line} className={i === 0 ? "font-semibold text-accent" : "font-medium text-ink"}>
                    {line}
                  </li>
                ))}
                {nextDates.more && <li className="text-ink-3">{nextDates.more}</li>}
              </ul>
            ) : (
              <span className="font-semibold text-accent">{formatWhen(event, today)}</span>
            )}
            {status && <span className="block text-ink-2">{status}</span>}
          </DetailRow>
          {location && (
            <DetailRow icon={<MapPin className="size-[1.125rem]" aria-hidden />} label="Lieu">
              <span className="font-medium text-ink">{location}</span>
              {address && address !== location && <span className="block text-ink-3">{address}</span>}
            </DetailRow>
          )}
        </dl>

        {event.description && <p className="leading-relaxed text-ink-2">{event.description}</p>}

        <div className="space-y-3 border-t border-line pt-5">
          {mainUrl && (
            <a
              href={mainUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-accent font-extrabold text-accent-ink transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Voir sur {hostname(mainUrl)}
              <ExternalLink className="size-4" aria-hidden />
            </a>
          )}
          {!saveAlone && (
            <div className="flex gap-2 *:flex-1">
              {saveButton}
              {mapsUrl ? (
                <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={ACTION_CLASS}>
                  <Navigation className="size-5" aria-hidden />
                  Itinéraire
                </a>
              ) : null}
              {mainUrl && (
                <ActionButton
                  onClick={share}
                  icon={shareState === "copied" ? <Check className="size-5" aria-hidden /> : <Share2 className="size-5" aria-hidden />}
                >
                  {{ idle: "Partager", copied: "Lien copié", failed: "Copie impossible" }[shareState]}
                </ActionButton>
              )}
            </div>
          )}
          <div className="flex gap-2 *:flex-1">
            {saveAlone && saveButton}
            {/* Render cannot read the device clock: the href follows useNow, then each click rebuilds it at the real
                instant, the one the .ics download uses, so both pick the same session. */}
            <a
              href={googleCalendarUrl(event, clockInstant({ today, time }))}
              onClick={refreshGoogleUrl}
              onAuxClick={refreshGoogleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={calendarClass}
            >
              <CalendarPlus className="size-5 shrink-0" aria-hidden />
              <span className="inline-flex items-center gap-1 text-center">
                Google Agenda
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </span>
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
            <button
              type="button"
              onClick={() => downloadIcs(buildIcs(event), slugify(event.title))}
              className={calendarClass}
            >
              <CalendarDays className="size-5 shrink-0" aria-hidden />
              Autre agenda (.ics)
            </button>
          </div>
          {event.urls.length > 1 && (
            <p className="text-center text-xs text-ink-3">
              Aussi sur{" "}
              {event.urls.slice(1).map((url, i) => (
                <span key={url}>
                  {i > 0 && ", "}
                  <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">
                    {hostname(url)}
                  </a>
                </span>
              ))}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

const ACTION_CLASS =
  "flex flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2 px-1 py-3 text-center text-xs font-medium text-ink-2 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent";

const CALENDAR_CLASS =
  "flex items-center justify-center gap-2 rounded-2xl bg-surface-2 px-2 py-3 text-xs font-medium text-ink-2 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent";

interface ActionProps {
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
  /** Toggle buttons only. */
  pressed?: boolean;
}

function ActionButton({ onClick, icon, children, pressed }: ActionProps) {
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed} className={ACTION_CLASS}>
      {icon}
      {children}
    </button>
  );
}

function DetailRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="mt-0.5 text-accent">
        {icon}
        <span className="sr-only">{label}</span>
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
