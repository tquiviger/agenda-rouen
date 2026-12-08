"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

const TEXT = { idle: "Copier l’adresse", copied: "Adresse copiée", failed: "Copie impossible" };

/** `name` tells screen readers which of several buttons this is. */
export default function CopyLinkButton({ url, name }: { url: string; name: string }) {
  const [state, setState] = useState<keyof typeof TEXT>("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold text-ink transition-colors hover:border-ink-3"
    >
      {state === "copied" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">
        {TEXT[state]}
        <span className="sr-only"> : {name}</span>
      </span>
    </button>
  );
}
