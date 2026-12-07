import Link from "next/link";
import EventList from "@/components/EventList";
import { ThemeToggle } from "@/components/theme";
import { loadEvents } from "@/lib/data";
import { parisToday } from "@/lib/dates";

export const dynamic = "force-static";

const UPDATED_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export default async function Home() {
  const { events, generated_at } = await loadEvents();
  const generatedAt = new Date(generated_at);

  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between">
        <Link href="/" prefetch={false} className="font-display text-2xl leading-none">
          Agenda <span className="italic text-accent">Rouen</span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="flex-1 pb-16">
        <div className="pb-6 pt-3 sm:pb-10 sm:pt-14">
          <h1 className="max-w-3xl font-display text-[2.5rem] leading-[1.02] tracking-tight sm:text-7xl">
            Que faire à Rouen <span className="italic text-accent">cette semaine</span> ?
          </h1>
          <p className="mt-3 max-w-xl text-ink-2 sm:mt-4 sm:text-lg">
            Concerts, spectacles, expos et sorties dans la métropole, mis à jour chaque matin.
          </p>
        </div>
        <EventList events={events} buildDay={parisToday(generatedAt)} />
      </main>

      <footer className="flex flex-col gap-2 border-t border-line py-8 text-sm text-ink-3 sm:flex-row sm:justify-between">
        <p>
          Sources : OpenAgenda (Métropole Rouen Normandie, Ville de Rouen, Bibliothèques) et JDS.
        </p>
        <p>
          Mis à jour le <time dateTime={generated_at}>{UPDATED_FORMAT.format(generatedAt)}</time>
        </p>
      </footer>
    </div>
  );
}
