import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { alt as siteImageAlt, contentType as siteImageType, size as siteImageSize } from "@/app/opengraph-image";
import MissingEventNotice from "@/components/MissingEventNotice";
import SiteHeader from "@/components/SiteHeader";

const title = "Page introuvable · Rouen/Sorties";
const description = "Cette page n'existe pas ou n'existe plus. Toutes les sorties à Rouen et dans la métropole sont dans l'agenda.";

// Next adds `noindex` to every not-found page. `openGraph` replaces the layout's whole: without its `url: "/"`, a shared
// dead link does not preview as the agenda.
export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    locale: "fr_FR",
    type: "website",
    images: [{ url: "/opengraph-image", alt: siteImageAlt, ...siteImageSize, type: siteImageType }],
  },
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
