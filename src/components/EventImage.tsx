"use client";

import { useState } from "react";
import { preload } from "react-dom";
import { IMAGE_WIDTHS, imagePath, imageSrcSet } from "@/lib/images";
import { CATEGORY_LABELS, type Event } from "@/lib/types";

interface Props {
  event: Event;
  /** `sizes` attribute: the browser picks the 320 or 1200 variant from it. */
  sizes: string;
  className?: string;
  /** For the LCP image: fetched first instead of lazily. */
  priority?: boolean;
  /** Show the category name on the placeholder (large images only). */
  showLabel?: boolean;
}

/** Images were copied and encoded at build (src/pipeline/images.ts), so there is no optimizer in front of them. */
export default function EventImage({ event, sizes, className = "", priority = false, showLabel = false }: Props) {
  const [failed, setFailed] = useState(false);

  if (priority && event.image) {
    // <link> in <head>, so the LCP image starts before the parser reaches it.
    preload(imagePath(event.image, IMAGE_WIDTHS[0], "avif"), {
      as: "image",
      type: "image/avif",
      imageSrcSet: imageSrcSet(event.image, "avif"),
      imageSizes: sizes,
      fetchPriority: "high",
    });
  }

  if (!event.image || failed) {
    return (
      <div className={`flex items-end overflow-hidden bg-surface-2 ${className}`} aria-hidden>
        {showLabel && <span className="headline p-4 text-3xl text-accent">{CATEGORY_LABELS[event.category]}</span>}
      </div>
    );
  }

  return (
    <picture className="contents">
      <source type="image/avif" srcSet={imageSrcSet(event.image, "avif")} sizes={sizes} />
      <img
        src={imagePath(event.image, IMAGE_WIDTHS[0], "webp")}
        srcSet={imageSrcSet(event.image, "webp")}
        sizes={sizes}
        alt=""
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        onError={() => setFailed(true)}
        className={`bg-surface-2 object-cover ${className}`}
      />
    </picture>
  );
}
