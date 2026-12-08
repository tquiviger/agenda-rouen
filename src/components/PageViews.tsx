"use client";

import { Analytics } from "@vercel/analytics/react";
import { usePathname } from "next/navigation";
import { withoutSearchText } from "@/lib/analytics";

/**
 * Vercel Web Analytics, page views only: one view on load and one per path change. Route and path are both the pathname:
 * the `/next` wrapper builds its route from the query too, so an empty param (`?utm_content=`) made a route `/[utm_content]`
 * and Magazine's URL rewrite then sent a second view. Passing a route also turns off the script's history tracking, so
 * filter changes (pushState/replaceState on the same path) send nothing. A client component because `beforeSend` is a function.
 */
export default function PageViews() {
  const pathname = usePathname();
  return <Analytics framework="next" route={pathname} path={pathname} beforeSend={withoutSearchText} />;
}
