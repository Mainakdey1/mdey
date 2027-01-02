import type { Metadata } from "next";
import {
  Geist,
  Geist_Mono,
  IM_Fell_English,
  Lora,
  Pixelify_Sans,
  Pinyon_Script,
  Quicksand,
} from "next/font/google";
import { OnlinePresenceProvider } from "./components/OnlinePresence";
import { SiteAudioProvider } from "./components/SiteAudio";
import VisitTracker from "./components/VisitTracker";
import { SITE_URL } from "./lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const quicksand = Quicksand({
  variable: "--font-quicksand",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const lora = Lora({
  variable: "--font-lora",
  subsets: ["latin"],
  style: ["normal", "italic"],
  weight: ["400", "500", "600"],
  display: "swap",
});

// Only used by a few papery details (the People room ledger); not preloaded.
const pinyonScript = Pinyon_Script({
  variable: "--font-pinyon",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  preload: false,
});

const imFellEnglish = IM_Fell_English({
  variable: "--font-imfell",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
});

// Chunky pixel face used by the Stardew-style portfolio page.
const pixelifySans = Pixelify_Sans({
  variable: "--font-pixel-face",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Mainak Dey",
  description:
    "The portfolio of Mainak Dey, an applied AI engineer building RAG pipelines, hybrid vector search systems and backend services.",
  applicationName: "Mainak Dey",
  authors: [{ name: "Mainak Dey", url: "https://github.com/Mainakdey1" }],
  keywords: [
    "Mainak Dey",
    "applied AI engineer",
    "RAG",
    "vector search",
    "hybrid retrieval",
    "backend engineer",
    "Python",
    "TypeScript",
    "portfolio",
  ],
  openGraph: {
    title: "Mainak Dey",
    description:
      "RAG pipelines, hybrid vector search and backend services — inside a Windows 95 desktop you can actually use.",
    siteName: "Mainak Dey",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Mainak Dey",
    description:
      "RAG pipelines, hybrid vector search and backend services — inside a Windows 95 desktop you can actually use.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${quicksand.variable} ${lora.variable} ${pinyonScript.variable} ${imFellEnglish.variable} ${pixelifySans.variable} h-full antialiased`}
      // Browser extensions (Grammarly, ColorZilla, etc.) often inject
      // attributes onto <html>/<body> before React hydrates.
      suppressHydrationWarning
    >
      <body
        className="min-h-full flex flex-col"
        suppressHydrationWarning
      >
        <SiteAudioProvider>
          <OnlinePresenceProvider>
            {children}
            <VisitTracker />
          </OnlinePresenceProvider>
        </SiteAudioProvider>
      </body>
    </html>
  );
}
