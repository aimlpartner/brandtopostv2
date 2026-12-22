import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import { ServiceWorkerCleanup } from "./_components/service-worker-cleanup";
import "./globals.css";

const spaceGrotesk = localFont({
  src: "./fonts/SpaceGrotesk-Variable.woff2",
  variable: "--font-display",
  weight: "500 700",
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BrandToPost | Your AI Marketing Companion for Consultants & Founders",
  description:
    "Your AI marketing companion for consultants and founders. Build your Brand Brain (usable in Claude via MCP), get daily channel research across X, Facebook and LinkedIn, review timely campaign ideas, and schedule on your terms—you stay the boss.",
  icons: {
    icon: "/b2plogo-icon.png",
    shortcut: "/b2plogo-icon.png",
    apple: "/b2plogo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-ink font-sans">
        <ServiceWorkerCleanup />
        {children}
      </body>
    </html>
  );
}
