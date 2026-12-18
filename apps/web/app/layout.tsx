import type { Metadata } from "next";
import {
  Instrument_Serif,
  Inter,
  JetBrains_Mono,
} from "next/font/google";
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

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BrandToPost | Turn Your Ideas Into Content That Sounds Like You",
  description:
    "Turn your expertise, voice notes and everyday ideas into consistent brand-aware content. Create, repurpose and plan content with BrandToPost.",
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
      className={`${spaceGrotesk.variable} ${inter.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-ink font-sans">
        <ServiceWorkerCleanup />
        {children}
      </body>
    </html>
  );
}
