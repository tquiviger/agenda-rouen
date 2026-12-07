import { ImageResponse } from "next/og";

/** "R/" mark in the site colors, shared by the favicon and the Apple touch icon. */
export function iconResponse(size: number, radius: number): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          background: "#0d0d0f",
          borderRadius: radius,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: size * 0.56,
          fontWeight: 900,
          letterSpacing: "-0.04em",
          color: "#f2f2f2",
        }}
      >
        R<span style={{ color: "#d7ff3b" }}>/</span>
      </div>
    ),
    { width: size, height: size },
  );
}
