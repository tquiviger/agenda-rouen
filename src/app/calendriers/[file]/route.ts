import { loadEvents } from "@/lib/data";
import { buildCategoryFeed, categoryOfSlug, FEED_CATEGORIES, feedSlug } from "@/lib/feeds";

// Written at build from data/events.json, like the page; any other file is a 404.
export const dynamic = "force-static";
export const dynamicParams = false;

export const generateStaticParams = (): { file: string }[] =>
  FEED_CATEGORIES.map((c) => ({ file: `${feedSlug(c)}.ics` }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  const { file } = await params;
  const category = categoryOfSlug(file.replace(/\.ics$/, ""));
  if (!category) return new Response("Not found", { status: 404 });
  return new Response(buildCategoryFeed(await loadEvents(), category), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // Replaced by each daily build; calendar servers poll on their own schedule.
      "Cache-Control": "public, max-age=3600",
    },
  });
}
