"use client";

import { Analytics } from "@vercel/analytics/next";
import { withoutSearchText } from "@/lib/analytics";

/**
 * Vercel Web Analytics, page views only. The Next.js component counts a view on load and on each path change: filter changes
 * (native pushState/replaceState on the same path) send nothing. A client component because `beforeSend` is a function.
 */
export default function PageViews() {
  return <Analytics beforeSend={withoutSearchText} />;
}
