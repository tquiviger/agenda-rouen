"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { useSyncExternalStore } from "react";
import { pathSearchWords } from "@/lib/event-page";
import { urlSearch, DEFAULT_URL_STATE } from "@/lib/url-state";

const noSubscription = () => () => {};

/**
 * On a missing event page, a search of its title words in the agenda. The not-found page is prerendered once for every
 * path, so the path is read after hydration: nothing renders before, nor outside `/evenements/`.
 */
export default function EventSearchLink() {
  const words = useSyncExternalStore(
    noSubscription,
    () => pathSearchWords(window.location.pathname),
    () => null,
  );
  if (!words) return null;

  return (
    <>
      <p className="mt-4 text-ink-2">Cet événement n&apos;est plus à l&apos;agenda, ou son adresse a changé.</p>
      <Link
        href={`/${urlSearch({ ...DEFAULT_URL_STATE, query: words })}`}
        className="mt-8 flex min-h-13 items-center justify-center gap-2 rounded-full bg-accent px-5 py-3 text-center font-bold text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span>Chercher «&nbsp;{words}&nbsp;» dans l&apos;agenda</span>
      </Link>
    </>
  );
}
