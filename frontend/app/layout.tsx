import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import { headers } from "next/headers";
import "./globals.css";
import { PhoneKeyboardFixes } from "@/components/phone-keyboard-fixes";
import Providers from "@/components/providers";

// The proxy adds a fresh script nonce to every request, and Next.js attaches it
// only to a server-rendered page. Every page therefore renders per request.
export const dynamic = "force-dynamic";

const PRODUCTION_URL = "https://hittiguess.com";
const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || PRODUCTION_URL;

export const metadata: Metadata = {
  metadataBase: new URL(appBaseUrl),
  // Browser translation rewrites text nodes under React, which then crashes on the next update.
  other: {
    google: "notranslate",
  },
  title: {
    template: "%s | hittiguess",
    default: "hittiguess | Multiplayer Music Guessing Game",
  },
  description:
    "A multiplayer music guessing game inspired by Hitster. Hear a song, guess when it was released, and build a chronological timeline with friends.",
  alternates: {
    canonical: "./",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: appBaseUrl,
    siteName: "hittiguess",
    title: "hittiguess | Multiplayer Music Guessing Game",
    description:
      "A multiplayer music guessing game inspired by Hitster. Hear a song, guess when it was released, and build a chronological timeline with friends.",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "hittiguess | Multiplayer Music Guessing Game",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "hittiguess | Multiplayer Music Guessing Game",
    description:
      "A multiplayer music guessing game inspired by Hitster. Hear a song, guess when it was released, and build a chronological timeline with friends.",
    images: ["/twitter-image"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eff1f5" },
    { media: "(prefers-color-scheme: dark)", color: "#1e1e2e" },
  ],
};

// Bundled locally so builds do not depend on Google Fonts responses.
const bungee = localFont({
  variable: "--font-bungee",
  src: [{ path: "./fonts/bungee-400.woff2", weight: "400" }],
});

const baloo2 = localFont({
  variable: "--font-baloo-2",
  src: [
    { path: "./fonts/baloo-2-700.woff2", weight: "700" },
    { path: "./fonts/baloo-2-800.woff2", weight: "800" },
  ],
});

const spaceGrotesk = localFont({
  variable: "--font-space-grotesk",
  src: [
    { path: "./fonts/space-grotesk-400.woff2", weight: "400" },
    { path: "./fonts/space-grotesk-500.woff2", weight: "500" },
    { path: "./fonts/space-grotesk-600.woff2", weight: "600" },
    { path: "./fonts/space-grotesk-700.woff2", weight: "700" },
  ],
});

// Used only by printed song card previews, not page chrome. A preload would delay
// the scripts of every page behind a font that the page does not show.
const kanit = localFont({
  variable: "--font-kanit",
  preload: false,
  src: [
    { path: "./fonts/kanit-300.woff2", weight: "300" },
    { path: "./fonts/kanit-400.woff2", weight: "400" },
    { path: "./fonts/kanit-500.woff2", weight: "500" },
    { path: "./fonts/kanit-600.woff2", weight: "600" },
  ],
});

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" dir="ltr" translate="no" suppressHydrationWarning>
      <body
        className={`${bungee.variable} ${baloo2.variable} ${spaceGrotesk.variable} ${kanit.variable} antialiased`}
      >
        <Providers nonce={nonce}>{children}</Providers>
        <PhoneKeyboardFixes />
      </body>
    </html>
  );
}
