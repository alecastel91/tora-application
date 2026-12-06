import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { AttributionCapture } from "@/components/AttributionCapture";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { LanguageProvider } from "@/contexts/LanguageContext";

// The Google fonts are kept here instead of being fetched at build time: since
// December 2026 Google answers the build with /l/font?kit=… URLs that Next's
// Turbopack cannot resolve, and the build failed.
// Latin subset only, as before; each folder holds the font's OFL licence.
// Orbitron, Inter and Space Grotesk are variable fonts: one file, the weight
// range the site used.
const orbitron = localFont({
  variable: "--font-orbitron",
  src: [{ path: "./fonts/orbitron/Orbitron-latin.woff2", weight: "400 900", style: "normal" }],
});

const rajdhani = localFont({
  variable: "--font-rajdhani",
  src: [
    { path: "./fonts/rajdhani/Rajdhani-Light-latin.woff2", weight: "300", style: "normal" },
    { path: "./fonts/rajdhani/Rajdhani-Regular-latin.woff2", weight: "400", style: "normal" },
    { path: "./fonts/rajdhani/Rajdhani-Medium-latin.woff2", weight: "500", style: "normal" },
    { path: "./fonts/rajdhani/Rajdhani-SemiBold-latin.woff2", weight: "600", style: "normal" },
    { path: "./fonts/rajdhani/Rajdhani-Bold-latin.woff2", weight: "700", style: "normal" },
  ],
});

const inter = localFont({
  variable: "--font-inter",
  src: [{ path: "./fonts/inter/Inter-latin.woff2", weight: "300 600", style: "normal" }],
});

const spaceGrotesk = localFont({
  variable: "--font-space-grotesk",
  src: [{ path: "./fonts/space-grotesk/SpaceGrotesk-latin.woff2", weight: "400 700", style: "normal" }],
});

// Used selectively on the home tagline, the Apply CTA, and subpage subtitles.
// Falls back to Space Grotesk for any 600 weight (Supreme has no SemiBold).
const supreme = localFont({
  variable: "--font-supreme",
  src: [
    { path: "./fonts/supreme/Supreme-Light.otf", weight: "300", style: "normal" },
    { path: "./fonts/supreme/Supreme-Regular.otf", weight: "400", style: "normal" },
    { path: "./fonts/supreme/Supreme-Medium.otf", weight: "500", style: "normal" },
    { path: "./fonts/supreme/Supreme-Bold.otf", weight: "700", style: "normal" },
  ],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.torahub.io"),
  title: {
    default: "TORA - Where Music Meets",
    template: "%s — TORA",
  },
  description: "The professional network for the club music industry. Connect with artists, agents, venues, and promoters.",
  openGraph: {
    title: "TORA - Where Music Meets",
    description: "The professional network for the club music industry.",
    url: "https://www.torahub.io",
    siteName: "TORA",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TORA - Where Music Meets",
    description: "The professional network for the club music industry.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${orbitron.variable} ${rajdhani.variable} ${inter.variable} ${spaceGrotesk.variable} ${supreme.variable} font-sans antialiased`}
      >
        {/* Campaign attribution: remembers which campaign brought a visitor so
            the application they submit later can be labelled with it. Renders
            nothing — see src/lib/attribution.ts. */}
        <AttributionCapture />
        <LanguageProvider>
          {children}
        </LanguageProvider>
        <Analytics />
        {/* Plausible's documented queue stub. The tracker below is deferred, so
            without this a plausible() call made before it loads would be lost.
            No extra third-party script — it only queues into the existing one. */}
        <Script id="plausible-queue" strategy="beforeInteractive">
          {`window.plausible = window.plausible || function () { (window.plausible.q = window.plausible.q || []).push(arguments) }`}
        </Script>
        <Script
          defer
          data-domain="torahub.io"
          src="https://plausible.io/js/script.js"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
