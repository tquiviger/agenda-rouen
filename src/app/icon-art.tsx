import { ImageResponse } from "next/og";
import { OG_COLORS } from "./og-art";

/** "R/" mark in the site colors, shared by the favicon and the Apple touch icon. */
export function iconResponse(size: number, radius: number): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          background: OG_COLORS.bg,
          borderRadius: radius,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: size * 0.56,
          fontWeight: 900,
          letterSpacing: "-0.04em",
          color: OG_COLORS.ink,
        }}
      >
        R<span style={{ color: OG_COLORS.accent }}>/</span>
      </div>
    ),
    { width: size, height: size },
  );
}
