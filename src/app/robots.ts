import type { MetadataRoute } from "next";
import { productionOrigin } from "@/lib/site-url";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${productionOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL)}/sitemap.xml`,
  };
}
