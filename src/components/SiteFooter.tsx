import Link from "next/link";

const UPDATED_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/** Sources, calendar subscriptions and build date. `generatedAt` is the events file's `generated_at`. */
export default function SiteFooter({ generatedAt }: { generatedAt: string }) {
  return (
    <footer className="flex flex-col gap-2 border-t border-line-soft py-8 text-sm text-ink-3 sm:flex-row sm:justify-between">
      <p>Sources : OpenAgenda (Métropole Rouen Normandie, Ville de Rouen, Bibliothèques) et JDS.</p>
      <p>
        <Link href="/calendriers" className="underline underline-offset-4 hover:text-ink">
          Abonnez-vous aux sorties dans votre agenda
        </Link>
      </p>
      <p>
        Mis à jour le <time dateTime={generatedAt}>{UPDATED_FORMAT.format(new Date(generatedAt))}</time>
      </p>
    </footer>
  );
}
