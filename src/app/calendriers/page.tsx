import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import CopyLinkButton from "@/components/CopyLinkButton";
import { loadEvents } from "@/lib/data";
import { FEED_CATEGORIES, feedLinks, feedSlug } from "@/lib/feeds";
import { productionOrigin } from "@/lib/site-url";
import { CATEGORY_LABELS } from "@/lib/types";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Calendriers · Rouen/Sorties",
  description: "Abonnez-vous aux sorties d'une catégorie dans Google Agenda, Apple Calendrier ou Outlook. Mis à jour chaque jour.",
};

const plural = (n: number) => `${n} événement${n > 1 ? "s" : ""}`;

export default async function Calendars() {
  const { events } = await loadEvents();
  // Production even on previews: a subscription must outlive the deployment it was copied from.
  const origin = productionOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 sm:px-8">
      <header className="flex h-[4.5rem] items-center pt-2">
        <Link href="/" className="headline text-2xl tracking-wide">
          Rouen<span className="text-accent">/</span>Sorties
        </Link>
      </header>
      <main className="flex-1 pb-16">
        <h1 className="headline mt-6 text-4xl sm:text-5xl">Les sorties dans votre agenda</h1>
        <div className="mt-6 space-y-3 text-ink-2">
          <p>Abonnez-vous à une catégorie : ses événements des 30 prochains jours apparaissent dans votre agenda.</p>
          <p>La liste est mise à jour chaque jour. Votre agenda la relit automatiquement, à son rythme (quelques heures pour Google Agenda).</p>
        </div>

        <section aria-labelledby="how" className="mt-8 rounded-2xl bg-surface p-5 text-sm text-ink-2">
          <h2 id="how" className="label-caps mb-3 text-ink">Comment faire</h2>
          <p>
            <strong className="text-ink">Apple Calendrier, Outlook sur ordinateur :</strong> choisissez «&nbsp;S’abonner&nbsp;»,
            puis confirmez.
          </p>
          <p className="mt-2">
            <strong className="text-ink">Google Agenda :</strong> copiez l’adresse. Sur un ordinateur, ouvrez Google Agenda,
            puis «&nbsp;Autres agendas&nbsp;», «&nbsp;+&nbsp;» et «&nbsp;À partir de l’URL&nbsp;». Collez l’adresse.
          </p>
          <p className="mt-2">
            <strong className="text-ink">Outlook sur le web :</strong> copiez l’adresse. Ouvrez «&nbsp;Ajouter un
            calendrier&nbsp;», puis «&nbsp;S’abonner à partir du web&nbsp;». Collez l’adresse.
          </p>
        </section>

        <ul className="mt-8 divide-y divide-line-soft border-y border-line-soft">
          {FEED_CATEGORIES.map((category) => {
            const { webcal, https } = feedLinks(origin, category);
            const label = CATEGORY_LABELS[category];
            const count = events.filter((e) => e.category === category).length;
            return (
              <li key={category} id={feedSlug(category)} className="py-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="headline text-2xl tracking-wider">{label}</h2>
                  <span className="text-sm text-ink-3">{plural(count)}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={webcal}
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink"
                  >
                    <CalendarPlus className="size-4" aria-hidden />
                    S’abonner<span className="sr-only"> : {label}</span>
                  </a>
                  <CopyLinkButton url={https} name={label} />
                </div>
                <p className="mt-2 text-xs break-all text-ink-3 select-all">{https}</p>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
