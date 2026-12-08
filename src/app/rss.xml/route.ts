import { loadEvents } from "@/lib/data";
import { buildRssFeed } from "@/lib/rss";
import { productionOrigin } from "@/lib/site-url";

// Written at build from data/events.json, like the page.
export const dynamic = "force-static";

export async function GET(): Promise<Response> {
  const origin = productionOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  return new Response(buildRssFeed(await loadEvents(), origin), {
    // Cache-Control is set in next.config.ts.
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
