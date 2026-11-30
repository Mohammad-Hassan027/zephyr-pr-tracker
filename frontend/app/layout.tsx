import "./globals.css";
import { Inter, JetBrains_Mono } from "next/font/google";
import { QueryProvider } from "@/lib/query-client";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = {
  title: "Zephyr PR Tracker",
  description: "High-performance event participation & PR referral management platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-canvas text-zinc-900 font-sans antialiased selection:bg-brand-500/15 selection:text-brand-900">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
