import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif } from "next/font/google";
import "./globals.css";
import ServiceWorkerRegistration from "@/components/ServiceWorkerRegistration";
import { ThemeScript } from "@/components/theme";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

const instrument = Instrument_Serif({
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-instrument",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Agenda Rouen · Que faire à Rouen ?",
  description:
    "Concerts, spectacles, expositions, sport et sorties à Rouen et dans la métropole, mis à jour chaque jour.",
  manifest: "/manifest.json",
  applicationName: "Agenda Rouen",
  appleWebApp: { capable: true, title: "Agenda Rouen", statusBarStyle: "default" },
  openGraph: {
    title: "Agenda Rouen",
    description: "Que faire à Rouen ? Tous les événements de la métropole, mis à jour chaque jour.",
    locale: "fr_FR",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf9f6" },
    { media: "(prefers-color-scheme: dark)", color: "#171513" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" suppressHydrationWarning className={`${inter.variable} ${instrument.variable}`}>
      <head>
        <ThemeScript />
      </head>
      <body className="font-sans antialiased">
        <ServiceWorkerRegistration />
        {children}
      </body>
    </html>
  );
}
