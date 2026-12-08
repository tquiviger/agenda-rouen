import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import MissingEventNotice from "@/components/MissingEventNotice";
import SiteHeader from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Page introuvable · Rouen/Sorties",
};

/**
 * Every unknown path, events no longer in the build included. A 404, never a redirect to the agenda: search engines
 * read that as a disguised 404. No footer: it would read the events file, which a 404 rendered on demand may not have.
 */
export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      <SiteHeader />
      <main className="mx-auto w-full max-w-[34rem] flex-1 pt-6 pb-16">
        <h1 className="headline text-4xl sm:text-5xl">Page introuvable</h1>
        <p className="mt-6 text-ink-2">Cette page n&apos;existe pas ou n&apos;existe plus.</p>
        <MissingEventNotice />
        <Link
          href="/"
          className="mt-6 flex h-13 items-center justify-center gap-2 rounded-full border border-line font-bold text-ink transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Tout l&apos;agenda
        </Link>
      </main>
    </div>
  );
}
