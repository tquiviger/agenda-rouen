import type { CSSProperties } from "react";
import { CATEGORY_CONFIG, type Category } from "@/lib/types";

export function categoryStyle(category: Category): CSSProperties {
  const { hue, muted } = CATEGORY_CONFIG[category];
  return { "--h": hue, "--c": muted ? 0.15 : 1 } as CSSProperties;
}

export default function CategoryBadge({ category, className = "" }: { category: Category; className?: string }) {
  return (
    <span
      className={`cat inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}
      style={categoryStyle(category)}
    >
      {CATEGORY_CONFIG[category].label}
    </span>
  );
}
