import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";

/** Size messaging apps and social networks expect for a large preview (1.91:1). */
export const OG_SIZE = { width: 1200, height: 630 };

/** Site tokens from globals.css, for every next/og image (icons included): Satori does not read CSS variables. */
export const OG_COLORS = { bg: "#0d0d0f", ink: "#f2f2f2", ink3: "#a3a3ac", line: "#34343c", accent: "#d7ff3b" };

/**
 * Satori takes neither WOFF2 nor variable axes, so these are static Archivo instances (OFL) cut from the
 * variable font, Latin only: "Archivo" weight 900 is the `headline` style (width 68), weight 600 the normal width.
 */
async function ogFonts() {
  const dir = join(process.cwd(), "assets/fonts");
  const [black, semiBold] = await Promise.all([
    readFile(join(dir, "Archivo-Black.ttf")),
    readFile(join(dir, "Archivo-SemiBold.ttf")),
  ]);
  return [
    { name: "Archivo", data: black, weight: 900 as const, style: "normal" as const },
    { name: "Archivo", data: semiBold, weight: 600 as const, style: "normal" as const },
  ];
}

/** A 1200x630 PNG with the site fonts. Text outside Latin-1 renders as missing glyphs. */
export async function ogImageResponse(element: ReactElement): Promise<ImageResponse> {
  return new ImageResponse(element, { ...OG_SIZE, fonts: await ogFonts() });
}
