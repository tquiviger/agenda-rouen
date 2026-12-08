import type { MetadataRoute } from "next";
import { loadEvents } from "@/lib/data";
import { productionOrigin } from "@/lib/site-url";
import { sitemapEntries } from "@/lib/sitemap";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { events, generated_at } = await loadEvents();
  // Production even on previews: search engines index production only.
  return sitemapEntries(events, productionOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL), generated_at);
}
