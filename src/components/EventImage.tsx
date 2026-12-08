"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import { IMAGE_WIDTHS, imagePath, imageSrcSet } from "@/lib/images";
import { placeholderArt } from "@/lib/placeholder";
import { CATEGORY_LABELS, type Event } from "@/lib/types";

interface Props {
  event: Event;
  /** `sizes` attribute: the browser picks the variant width from it. */
  sizes: string;
  className?: string;
  /** For the LCP image: fetched first instead of lazily. */
  priority?: boolean;
  /** Show the category name on the placeholder (large images only). */
  showLabel?: boolean;
  /** Shows the event's image credit under the image (the fiche only); never under the placeholder. */
  showCredit?: boolean;
}

/** Images were copied and encoded at build (src/pipeline/images.ts), so there is no optimizer in front of them. */
export default function EventImage({
  event,
  sizes,
  className = "",
  priority = false,
  showLabel = false,
  showCredit = false,
}: Props) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  // An image that failed before hydration fired its error event before React listened.
  useEffect(() => {
    const img = imgRef.current;
    // currentSrc stays empty while a lazy image has not started, which some engines report as complete.
    if (img?.currentSrc && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);
  const id = event.image_id;

  if (!id || failed) {
    const { Icon, tint, ink, angle } = placeholderArt(event);
    return (
      <div
        className={`relative flex items-end overflow-hidden bg-surface-2 ${className}`}
        style={{ backgroundImage: `linear-gradient(${angle}deg, ${tint}, var(--surface-2))` }}
        aria-hidden
      >
        {showLabel ? (
          <>
            <Icon
              className="absolute -right-[6%] -top-[6%] aspect-square h-[72%] w-auto opacity-30"
              style={{ color: ink }}
              strokeWidth={1.25}
            />
            <span className="headline relative p-4 text-3xl text-accent">{CATEGORY_LABELS[event.category]}</span>
          </>
        ) : (
          <Icon className="m-auto size-1/2" style={{ color: ink }} strokeWidth={1.75} />
        )}
      </div>
    );
  }

  const avifSrcSet = imageSrcSet(id, "avif");
  if (priority) {
    // <link> in <head>, so the LCP image starts before the parser reaches it.
    preload(imagePath(id, IMAGE_WIDTHS[0], "avif"), {
      as: "image",
      type: "image/avif",
      imageSrcSet: avifSrcSet,
      imageSizes: sizes,
      fetchPriority: "high",
    });
  }

  return (
    <>
      <picture className="contents">
        <source type="image/avif" srcSet={avifSrcSet} sizes={sizes} />
        <img
          src={imagePath(id, IMAGE_WIDTHS[0], "webp")}
          srcSet={imageSrcSet(id, "webp")}
          sizes={sizes}
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          onError={() => setFailed(true)}
          ref={imgRef}
          className={`bg-surface-2 object-cover ${className}`}
        />
      </picture>
      {showCredit && event.image_credit && (
        <p className="px-5 pt-2 text-right text-xs text-ink-3 sm:px-7">{`© ${event.image_credit}`}</p>
      )}
    </>
  );
}
