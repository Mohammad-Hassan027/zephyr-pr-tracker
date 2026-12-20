import "./globals.css";
import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Syne } from "next/font/google";
import { QueryProvider } from "@/lib/query-client";
import { getSiteOrigin } from "@/lib/site-url";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const syne = Syne({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const baseUrl = getSiteOrigin();

export const metadata: Metadata = {
  metadataBase: baseUrl ? new URL(baseUrl) : undefined,
  title: {
    default: "ZEPHYR 2027 | Official Techfest & Registration Platform — TCET Mumbai",
    template: "%s | ZEPHYR 2027 · TCET",
  },
  description:
    "Official Zephyr 2027 technical festival portal and event registration platform by TSDW at Thakur College of Engineering & Technology (TCET), Mumbai.",
  openGraph: {
    type: "website",
    siteName: "ZEPHYR 2027 — TCET",
    title: "ZEPHYR 2027 | Official Techfest & Registration Platform",
    description:
      "Explore 61+ technical competitions, hackathons, robotics arenas, esports, and workshops across 16 student chapters at TCET Mumbai.",
  },
  twitter: {
    card: "summary_large_image",
    title: "ZEPHYR 2027 | TCET Mumbai",
    description:
      "Official Zephyr 2027 technical festival & event registration platform.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${syne.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink font-sans antialiased selection:bg-accent/20 selection:text-ink">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
