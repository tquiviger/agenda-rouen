import Link from "next/link";
import { RSS_PATH } from "@/lib/rss";
import { sourcesSentence } from "@/lib/sources";
import type { SourceCounts } from "@/lib/types";

const UPDATED_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/**
 * Sources, calendar subscriptions, RSS feed and build date. `generatedAt` and `sources` are the events file's
 * `generated_at` and `sources`.
 */
export default function SiteFooter({ generatedAt, sources }: { generatedAt: string; sources: SourceCounts }) {
  const sentence = sourcesSentence(sources);
  return (
    <footer className="flex flex-col gap-2 border-t border-line-soft py-8 text-sm text-ink-3 sm:flex-row sm:justify-between">
      {sentence && <p>{sentence}</p>}
      <p>
        <Link href="/calendriers" className="underline underline-offset-4 hover:text-ink">
          Abonnez-vous aux sorties dans votre agenda
        </Link>
        {" · "}
        <a href={RSS_PATH} className="underline underline-offset-4 hover:text-ink">
          Flux RSS
        </a>
      </p>
      <p>
        Mis à jour le <time dateTime={generatedAt}>{UPDATED_FORMAT.format(new Date(generatedAt))}</time>
      </p>
    </footer>
  );
}
