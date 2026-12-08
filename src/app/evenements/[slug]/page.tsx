import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { alt as siteImageAlt, contentType as siteImageType, size as siteImageSize } from "@/app/opengraph-image";
import EventPage from "@/components/EventPage";
import SiteFooter from "@/components/SiteFooter";
import { loadEvents } from "@/lib/data";
import { parisToday } from "@/lib/dates";
import { eventPath, eventSlug, findEventBySlug, pageDescription } from "@/lib/event-page";

export const dynamic = "force-static";
// Only the build's events have a page: any other slug is a 404, never rendered on demand.
export const dynamicParams = false;

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  const { events } = await loadEvents();
  return events.map((e) => ({ slug: eventSlug(e) }));
}

async function pageEvent(params: Props["params"]) {
  const { slug } = await params;
  const { events, generated_at } = await loadEvents();
  const event = findEventBySlug(events, slug);
  if (!event) notFound();
  return { event, generatedAt: generated_at, buildDay: parisToday(new Date(generated_at)) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { event, buildDay } = await pageEvent(params);
  const title = `${event.title} · Rouen/Sorties`;
  const description = pageDescription(event, buildDay);
  // Relative to the layout's metadataBase, production even on previews: search engines index production only.
  const url = eventPath(event);
  return {
    title,
    description,
    alternates: { canonical: url },
    // Replaces the layout's openGraph as a whole, inherited site image included: locale, type and image are repeated.
    openGraph: {
      url,
      title,
      description,
      locale: "fr_FR",
      type: "website",
      images: [{ url: "/opengraph-image", alt: siteImageAlt, ...siteImageSize, type: siteImageType }],
    },
  };
}

export default async function EventRoute({ params }: Props) {
  const { event, generatedAt, buildDay } = await pageEvent(params);

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      <header className="flex h-[4.5rem] items-center pt-2">
        <Link href="/" className="headline text-2xl tracking-wide">
          Rouen<span className="text-accent">/</span>Sorties
        </Link>
      </header>
      <main className="mx-auto w-full max-w-[34rem] flex-1 pt-3 pb-16">
        <EventPage event={event} buildDay={buildDay} />
        <Link
          href="/"
          className="mt-6 flex h-13 items-center justify-center gap-2 rounded-full border border-line font-bold text-ink transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Tout l&apos;agenda
        </Link>
      </main>
      <SiteFooter generatedAt={generatedAt} />
    </div>
  );
}
