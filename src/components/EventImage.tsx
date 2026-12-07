"use client";

import { useState } from "react";
import { categoryStyle } from "@/components/CategoryBadge";
import { CATEGORY_CONFIG, type Event } from "@/lib/types";

interface Props {
  event: Event;
  className?: string;
  priority?: boolean;
  /** Show the category name on the placeholder (large cards only). */
  showLabel?: boolean;
  /** Use the thumbnail below the `sm` breakpoint (compact list rows). */
  thumbOnMobile?: boolean;
}

/**
 * Remote images come from many hosts (OpenAgenda, JDS) and change daily, so they are not routed
 * through next/image: the optimizer quota would be burnt on images seen once.
 */
export default function EventImage({ event, className = "", priority = false, showLabel = false, thumbOnMobile = false }: Props) {
  const [failed, setFailed] = useState(false);

  if (!event.image_url || failed) {
    return (
      <div
        className={`cat-placeholder relative flex items-end overflow-hidden ${className}`}
        style={categoryStyle(event.category)}
        aria-hidden
      >
        {showLabel && (
          <span className="p-4 font-display text-3xl italic leading-none text-white/85">
            {CATEGORY_CONFIG[event.category].label}
          </span>
        )}
      </div>
    );
  }

  const useThumb = thumbOnMobile && event.thumb_url && event.thumb_url !== event.image_url;
  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- see component comment
    <img
      src={useThumb ? event.thumb_url : event.image_url}
      alt=""
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`bg-surface-2 object-cover ${className}`}
    />
  );

  if (!useThumb) return img;
  return (
    <picture className="contents">
      <source media="(min-width: 640px)" srcSet={event.image_url} />
      {img}
    </picture>
  );
}
