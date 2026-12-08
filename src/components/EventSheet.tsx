"use client";

import { CalendarDays, CalendarPlus, Check, Clock, ExternalLink, Mail, MapPin, Navigation, Phone, Share2, Star, Ticket, X } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import EventImage from "@/components/EventImage";
import { starClass } from "@/components/SaveButton";
import { effectiveDay, formatNextDates, formatTodayStatus, formatWhen, placeOn } from "@/lib/agenda";
import { phoneLink, priceLabel } from "@/lib/booking";
import { downloadIcs, slugify } from "@/lib/download";
import { eventPath } from "@/lib/event-page";
import { clockInstant, googleCalendarUrl } from "@/lib/google-calendar";
import { buildIcs } from "@/lib/ics";
import { CATEGORY_LABELS, type Event } from "@/lib/types";

interface Props {
  event: Event;
  today: string;
  /** Paris "HH:MM" from `useNow`, "" before hydration. */
  time: string;
  saved: boolean;
  /** Absent once the event's last day is past: a save would be pruned at once. */
  onToggleSave?: (event: Event) => void;
  /** In the agenda's window: shows the close button. The event page has none and its title is the `h1`. */
  onClose?: () => void;
  titleId: string;
  /** For the image: the event page's is its LCP. */
  priority?: boolean;
}

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** The fiche: an event's detail, in the agenda's window and on its event page. */
export default function EventSheet({ event, today, time, saved, onToggleSave, onClose, titleId, priority = false }: Props) {
  const [shareState, setShareState] = useState<"idle" | "copied" | "failed">("idle");
  const shareReset = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(shareReset.current), []);
  const mainUrl = event.urls[0];
  const { url: bookingUrl, phone, email } = event.booking ?? {};
  const tel = phone ? phoneLink(phone) : null;
  const price = priceLabel(event);
  const status = formatTodayStatus(event, today);
  const nextDates = formatNextDates(event, today);
  const { location, address } = placeOn(event, effectiveDay(event, today));
  const place = [location, address].filter(Boolean).join(", ");
  const mapsUrl = place
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.includes("Rouen") ? place : `${place}, Rouen`)}`
    : null;
  const Title = onClose ? "h2" : "h1";

  const refreshGoogleUrl = (e: MouseEvent<HTMLAnchorElement>) => {
    e.currentTarget.href = googleCalendarUrl(event);
  };

  const share = async () => {
    // The current origin, not production: the button then also works on a preview.
    clearTimeout(shareReset.current);
    const url = `${window.location.origin}${eventPath(event)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: event.title, url });
        return;
      } catch (err) {
        // The user closed the share sheet; any other failure falls back to copying the link.
        if ((err as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareState("copied");
    } catch {
      setShareState("failed");
    }
    shareReset.current = setTimeout(() => setShareState("idle"), 2500);
  };

  return (
    <article>
      <div className="relative">
        <EventImage
          event={event}
          showLabel
          showCredit
          allowWhole
          priority={priority}
          sizes="(min-width: 640px) 34rem, 100vw"
          className="aspect-[16/10] w-full"
        />
        {onClose && (
          <>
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
          </>
        )}
      </div>

      <div className="space-y-5 p-5 sm:p-7">
        <div className="space-y-3">
          <span className="label-caps inline-block rounded-lg bg-surface-2 px-2.5 py-1 text-xs">
            {CATEGORY_LABELS[event.category]}
          </span>
          <Title id={titleId} className="headline text-4xl sm:text-5xl">
            {event.title}
          </Title>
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
          {(price || tel || email) && (
            <DetailRow icon={<Ticket className="size-[1.125rem]" aria-hidden />} label={price ? "Tarif" : "Réservation"}>
              {price && <span className="font-medium text-ink">{price}</span>}
              {(tel || email) && (
                <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
                  {tel && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="size-3.5 shrink-0" aria-hidden />
                      <span>
                        {tel.before}
                        <a href={tel.href} className={LINK_CLASS}>
                          {tel.number}
                        </a>
                        {tel.after}
                      </span>
                    </span>
                  )}
                  {email && (
                    <a href={`mailto:${email}`} className={`${CONTACT_CLASS} break-all`}>
                      <Mail className="size-3.5 shrink-0" aria-hidden />
                      {email}
                    </a>
                  )}
                </span>
              )}
            </DetailRow>
          )}
        </dl>

        {event.description && <p className="leading-relaxed whitespace-pre-line text-ink-2">{event.description}</p>}

        <div className="space-y-3 border-t border-line pt-5">
          {bookingUrl && (
            <a href={bookingUrl} target="_blank" rel="noopener noreferrer" className={MAIN_BUTTON_CLASS}>
              Réserver
              <ExternalLink className="size-4" aria-hidden />
              <span className="sr-only"> sur {hostname(bookingUrl)} (nouvel onglet)</span>
            </a>
          )}
          {mainUrl && mainUrl !== bookingUrl && (
            <a
              href={mainUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={bookingUrl ? SECONDARY_BUTTON_CLASS : MAIN_BUTTON_CLASS}
            >
              Voir sur {hostname(mainUrl)}
              <ExternalLink className="size-4" aria-hidden />
            </a>
          )}
          <div className="flex gap-2 *:flex-1">
            {onToggleSave && (
              <ActionButton onClick={() => onToggleSave(event)} pressed={saved} icon={<Star className={starClass(saved)} aria-hidden />}>
                Garder
              </ActionButton>
            )}
            {mapsUrl && (
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={ACTION_CLASS}>
                <Navigation className="size-5" aria-hidden />
                Itinéraire
              </a>
            )}
            <ActionButton
              onClick={share}
              icon={shareState === "copied" ? <Check className="size-5" aria-hidden /> : <Share2 className="size-5" aria-hidden />}
            >
              {{ idle: "Partager", copied: "Lien copié", failed: "Copie impossible" }[shareState]}
            </ActionButton>
          </div>
          <div className="flex gap-2 *:flex-1">
            {/* Render cannot read the device clock: the href follows useNow, then each click rebuilds it at the real
                instant, the one the .ics download uses, so both pick the same session. */}
            <a
              href={googleCalendarUrl(event, clockInstant({ today, time }))}
              onClick={refreshGoogleUrl}
              onAuxClick={refreshGoogleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={CALENDAR_CLASS}
            >
              <CalendarPlus className="size-5 shrink-0" aria-hidden />
              <span className="inline-flex items-center gap-1 text-center">
                Google Agenda
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </span>
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
            <button type="button" onClick={() => downloadIcs(buildIcs(event), slugify(event.title) || event.id)} className={CALENDAR_CLASS}>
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

const MAIN_BUTTON_CLASS =
  "flex h-13 w-full items-center justify-center gap-2 rounded-full bg-accent font-extrabold text-accent-ink transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const SECONDARY_BUTTON_CLASS =
  "flex h-11 w-full items-center justify-center gap-2 rounded-full bg-surface-2 text-sm font-semibold text-ink-2 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const LINK_CLASS = "underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent";

const CONTACT_CLASS = `inline-flex items-center gap-1.5 ${LINK_CLASS}`;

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
