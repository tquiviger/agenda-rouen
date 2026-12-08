"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { pathSearchWords } from "@/lib/event-page";
import { urlSearch, DEFAULT_URL_STATE } from "@/lib/url-state";

const noSubscription = () => () => {};

/**
 * On a missing event page, what happened and a search of its title words in the agenda; nothing outside `/evenements/`,
 * no link when the path has no title word.
 */
export default function MissingEventNotice() {
  const path = usePathname();
  // The not-found page is prerendered once, as "/_not-found": rendering the real path before hydration ends would
  // mismatch the HTML (React error 418).
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  if (!hydrated || !path.startsWith("/evenements/")) return null;
  const words = pathSearchWords(path);

  return (
    <>
      <p className="mt-4 text-ink-2">Cet événement n&apos;est plus à l&apos;agenda, ou son adresse a changé.</p>
      {words && (
        <Link
          href={`/${urlSearch({ ...DEFAULT_URL_STATE, query: words })}`}
          className="mt-8 flex min-h-13 items-center justify-center gap-2 rounded-full bg-accent px-5 py-3 text-center font-bold text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Search className="size-4 shrink-0" aria-hidden />
          <span>Chercher «&nbsp;{words}&nbsp;» dans l&apos;agenda</span>
        </Link>
      )}
    </>
  );
}
