"use client";

import Image from "next/image";
import { useState } from "react";
import { isOptimizable } from "@/lib/image-hosts";
import { CATEGORY_LABELS, type Event } from "@/lib/types";

interface Props {
  event: Event;
  className?: string;
  priority?: boolean;
  /** Load the ~200px variant (list thumbnails). */
  thumb?: boolean;
  /** Show the category name on the placeholder (large images only). */
  showLabel?: boolean;
  /** Route through the Next.js optimizer; the parent must be `relative` and sized. Use for the LCP image only. */
  optimized?: { sizes: string };
}

/**
 * Remote images change daily, so most are plain <img>: optimizing hundreds of images seen once would
 * burn the Vercel optimizer quota. Only the hero (a handful a day) is optimized, as it is the LCP.
 */
export default function EventImage({
  event,
  className = "",
  priority = false,
  thumb = false,
  showLabel = false,
  optimized,
}: Props) {
  const [failed, setFailed] = useState(false);
  const src = thumb ? event.thumb_url || event.image_url : event.image_url;

  if (!src || failed) {
    return (
      <div className={`flex items-end overflow-hidden bg-surface-2 ${className}`} aria-hidden>
        {showLabel && <span className="headline p-4 text-3xl text-accent">{CATEGORY_LABELS[event.category]}</span>}
      </div>
    );
  }

  if (optimized && isOptimizable(src)) {
    return (
      <Image
        src={src}
        alt=""
        fill
        sizes={optimized.sizes}
        priority={priority}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`bg-surface-2 object-cover ${className}`}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- see component comment
    <img
      src={src}
      alt=""
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`bg-surface-2 object-cover ${className}`}
    />
  );
}
