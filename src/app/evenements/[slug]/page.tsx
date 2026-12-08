import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import sharp from "sharp";
import { alt as siteImageAlt, contentType as siteImageType, size as siteImageSize } from "@/app/opengraph-image";
import EventPage from "@/components/EventPage";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { loadEvents } from "@/lib/data";
import { parisToday } from "@/lib/dates";
import { eventPath, eventSlug, findEventBySlug, pageDescription } from "@/lib/event-page";
import { imagePath } from "@/lib/images";
import { productionOrigin } from "@/lib/site-url";
import { eventStructuredData, jsonLdScript } from "@/lib/structured-data";
import type { Event } from "@/lib/types";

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
  const { events, generated_at, sources } = await loadEvents();
  const event = findEventBySlug(events, slug);
  if (!event) notFound();
  return { event, generatedAt: generated_at, sources, buildDay: parisToday(new Date(generated_at)) };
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
      images: [await previewImage(event)],
    },
  };
}

interface OgImage {
  url: string;
  alt: string;
  width?: number;
  height?: number;
  type: string;
}

/** The event's 1200 px WebP, else the site image. Its size varies: never enlarged, any height. */
async function previewImage(event: Event): Promise<OgImage> {
  if (!event.image_id) return { url: "/opengraph-image", alt: siteImageAlt, ...siteImageSize, type: siteImageType };
  const url = imagePath(event.image_id, 1200, "webp");
  // Next.js builds and serves from the project root, as og-art.tsx reads its fonts.
  const file = path.join(process.cwd(), "public", url);
  try {
    const { width, height } = await sharp(file).metadata();
    return { url, alt: event.title, width, height, type: "image/webp" };
  } catch (err) {
    // The tags still name the file, without its size.
    console.warn(`og:image size unknown for ${event.id}: cannot read ${file}`, err);
    return { url, alt: event.title, type: "image/webp" };
  }
}

export default async function EventRoute({ params }: Props) {
  const { event, generatedAt, sources, buildDay } = await pageEvent(params);
  const structuredData = eventStructuredData(
    event,
    buildDay,
    productionOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      {structuredData.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }} />
      )}
      <SiteHeader />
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
      <SiteFooter generatedAt={generatedAt} sources={sources} />
    </div>
  );
}
