import Link from "next/link";
import Magazine from "@/components/Magazine";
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
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      <main className="flex-1 pb-16">
        <Magazine events={events} buildDay={parisToday(generatedAt)} />
      </main>
      <footer className="flex flex-col gap-2 border-t border-line-soft py-8 text-sm text-ink-3 sm:flex-row sm:justify-between">
        <p>Sources : OpenAgenda (Métropole Rouen Normandie, Ville de Rouen, Bibliothèques) et JDS.</p>
        <p>
          <Link href="/calendriers" className="underline underline-offset-4 hover:text-ink">
            Abonnez-vous aux sorties dans votre agenda
          </Link>
        </p>
        <p>
          Mis à jour le <time dateTime={generated_at}>{UPDATED_FORMAT.format(generatedAt)}</time>
        </p>
      </footer>
    </div>
  );
}
