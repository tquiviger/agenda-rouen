import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import PageViews from "@/components/PageViews";
import ServiceWorkerRegistration from "@/components/ServiceWorkerRegistration";
import { RSS_PATH, RSS_TITLE } from "@/lib/rss";
import { productionOrigin } from "@/lib/site-url";

/** Variable width axis: `.headline` uses it for the condensed display style. */
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  // Absolute og:image URLs: messaging apps do not resolve relative ones.
  metadataBase: new URL(productionOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL)),
  title: "Rouen/Sorties · Que faire à Rouen ?",
  description:
    "Concerts, spectacles, expositions, sport et sorties à Rouen et dans la métropole, ce soir, ce week-end et les semaines suivantes.",
  manifest: "/manifest.json",
  // Lets feed readers and browser extensions find the feed from any page.
  alternates: { types: { "application/rss+xml": [{ url: RSS_PATH, title: RSS_TITLE }] } },
  applicationName: "Rouen/Sorties",
  appleWebApp: { capable: true, title: "Rouen/Sorties", statusBarStyle: "black-translucent" },
  openGraph: {
    url: "/",
    title: "Rouen/Sorties",
    description: "Que faire à Rouen ? Tous les événements de la métropole, mis à jour chaque jour.",
    locale: "fr_FR",
    type: "website",
  },
  // Next.js infers it from opengraph-image today; explicit so a default change does not shrink previews.
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0d0d0f",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={archivo.variable}>
      <body className="font-sans antialiased">
        <ServiceWorkerRegistration />
        {children}
        <PageViews />
      </body>
    </html>
  );
}
