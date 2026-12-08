import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Event images are encoded at build (src/pipeline/images.ts): keep the optimizer and its quota out.
  images: { unoptimized: true },
  async headers() {
    return [
      // A copied image's name changes with its source URL, widths and formats.
      {
        source: "/img/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // Open data, replaced by each daily build: keep browser copies short-lived.
      {
        source: "/events.json",
        headers: [
          { key: "Cache-Control", value: "public, max-age=300" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
      // Category calendars, replaced by each daily build; set here since a prerendered handler's own header may be lost.
      {
        source: "/calendriers/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600" }],
      },
      // The week's events feed, replaced by each daily build, like the calendars.
      {
        source: "/rss.xml",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600" }],
      },
      // Security headers on all routes
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self)",
          },
        ],
      },
      // Service worker must never be cached and needs scope permission
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
