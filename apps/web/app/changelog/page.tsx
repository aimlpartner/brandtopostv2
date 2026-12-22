import type { Metadata } from "next";
import Link from "next/link";
import {
  APP_VERSION_TAG,
  CHANGELOG_RELEASES,
  LATEST_RELEASE,
} from "@/lib/changelog";
import { Reveal } from "../_components/landing/reveal";
import { ChangelogFeed } from "./_components/changelog-feed";

export const metadata: Metadata = {
  title: "Changelog | BrandToPost",
  description:
    "Track every release, new feature, improvement, and fix shipped to BrandToPost — starting with our v1.0.0 launch drop.",
  alternates: {
    types: {
      "application/rss+xml": "/changelog/rss.xml",
    },
  },
  openGraph: {
    title: "Changelog | BrandToPost",
    description:
      "Built in the open, shipped continuously. Follow every versioned release and improvement across BrandToPost.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Changelog | BrandToPost",
    description:
      "Follow every release, feature drop, and improvement shipped to BrandToPost.",
  },
};

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "BrandToPost Changelog",
  description:
    "Public release notes and Semantic Versioning history for BrandToPost.",
  url: "https://brandtopost.com/changelog",
  isPartOf: {
    "@type": "WebSite",
    name: "BrandToPost",
    url: "https://brandtopost.com/",
  },
  about: {
    "@type": "SoftwareApplication",
    name: "BrandToPost",
    softwareVersion: LATEST_RELEASE.version,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
  },
};

export default function ChangelogPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#0A0A0A]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />

      {/* Sticky Pure White Header */}
      <header className="sticky top-0 z-30 h-16 w-full bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#0562EF]/15">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3 sm:gap-6">
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={28}
              height={28}
              className="w-7 h-7 object-contain shrink-0 rounded-lg"
            />
            <span className="font-display text-sm sm:text-base font-semibold text-[#0A0A0A]">
              BrandToPost
            </span>
          </Link>

          <div className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-medium shrink-0">
            <Link
              href="/"
              className="hidden sm:inline-block text-[#0A0A0A]/70 hover:text-[#0562EF] transition-colors whitespace-nowrap"
            >
              ← Back to site
            </Link>
            <Link
              href="/login"
              className="text-[#0A0A0A]/70 hover:text-[#0562EF] transition-colors whitespace-nowrap"
            >
              Log in
            </Link>
            <Link
              href="/waitlist"
              className="rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-3.5 sm:px-5 py-2 sm:py-2.5 transition whitespace-nowrap"
            >
              Join early access
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="bg-[#FFFFFF] pt-14 pb-12 sm:pt-20 sm:pb-16 border-b border-[#0562EF]/15">
          <div className="max-w-6xl mx-auto px-6 space-y-8">
            <div className="max-w-3xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#EEF4FF] border border-[#0562EF]/20 px-3.5 py-1">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0562EF] opacity-60" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#0562EF]" />
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                  PRODUCT CHANGELOG · CURRENTLY {APP_VERSION_TAG}
                </span>
              </div>

              <h1 className="font-display font-semibold text-4xl sm:text-6xl lg:text-[64px] leading-[1] text-[#0A0A0A] text-balance">
                Built in the open.{" "}
                <span className="text-[#0562EF]">Shipped continuously.</span>
              </h1>

              <p className="max-w-2xl text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                Every new feature drop, workflow refinement, and fix—versioned
                transparently so you can track how BrandToPost evolves week over
                week.
              </p>
            </div>

            {/* Version Metadata Strip */}
            <div className="flex flex-wrap items-center gap-x-8 gap-y-4 pt-2 border-t border-[#0562EF]/12 text-xs sm:text-sm">
              <div className="space-y-0.5">
                <span className="block font-mono text-[11px] uppercase tracking-wider text-[#64748B]">
                  Latest version
                </span>
                <span className="font-mono font-semibold text-[#0A0A0A]">
                  {LATEST_RELEASE.tag}
                </span>
              </div>

              <div className="space-y-0.5">
                <span className="block font-mono text-[11px] uppercase tracking-wider text-[#64748B]">
                  Latest drop
                </span>
                <time
                  dateTime={LATEST_RELEASE.date}
                  className="font-mono font-medium text-[#0A0A0A]"
                >
                  {LATEST_RELEASE.displayDate}
                </time>
              </div>

              <div className="space-y-0.5">
                <span className="block font-mono text-[11px] uppercase tracking-wider text-[#64748B]">
                  Total releases
                </span>
                <span className="font-mono font-medium text-[#0A0A0A]">
                  {CHANGELOG_RELEASES.length}
                </span>
              </div>

              <div className="sm:ml-auto">
                <a
                  href="/changelog/rss.xml"
                  className="inline-flex items-center gap-2 rounded-full border border-[#0562EF]/25 hover:border-[#0562EF] bg-[#FFFFFF] px-4 py-2 font-mono text-xs font-medium text-[#0562EF] transition-colors"
                >
                  <svg
                    aria-hidden="true"
                    className="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M4 11a9 9 0 0 1 9 9" />
                    <path d="M4 4a16 16 0 0 1 16 16" />
                    <circle cx="5" cy="19" r="1" />
                  </svg>
                  <span>RSS Feed</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Release Timeline */}
        <section className="bg-[#FFFFFF] py-14 sm:py-20">
          <div className="max-w-6xl mx-auto px-6">
            <ChangelogFeed releases={CHANGELOG_RELEASES} />
          </div>
        </section>

        {/* Full-Bleed #0562EF Bottom CTA */}
        <section className="bg-[#0562EF] text-[#FFFFFF] py-20 sm:py-28 text-center">
          <div className="max-w-6xl mx-auto px-6">
            <Reveal variant="up">
              <div className="max-w-3xl mx-auto">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/80">
                  BUILDING WITH OUR EARLY USERS
                </p>
                <h2 className="mt-4 font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Help shape what drops next.
                </h2>
                <p className="mt-5 text-base sm:text-lg text-[#FFFFFF]/85 leading-relaxed">
                  Early-access founders and teams directly influence our next
                  minor and patch releases. Tell us which content workflows you
                  want us to sharpen next.
                </p>
                <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
                  <Link
                    href="/waitlist"
                    className="inline-flex items-center justify-center rounded-full bg-[#FFFFFF] hover:bg-[#FFFFFF]/90 text-[#0562EF] font-semibold px-7 py-4 text-sm sm:text-base transition shadow-sm"
                  >
                    Join early access →
                  </Link>
                  <Link
                    href="/"
                    className="inline-flex items-center justify-center rounded-full border border-[#FFFFFF]/35 hover:border-[#FFFFFF] text-[#FFFFFF] font-medium px-7 py-4 text-sm sm:text-base transition"
                  >
                    Explore BrandToPost →
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* Seamless #0562EF Footer */}
      <footer className="bg-[#0562EF] text-[#FFFFFF]/80 border-t border-[#FFFFFF]/20 py-10">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5">
            <img
              src="/b2plogo-inverse.png"
              alt="BrandToPost logo"
              width={20}
              height={20}
              className="w-5 h-5 object-contain shrink-0 rounded"
            />
            <span>BrandToPost · Your AI marketing companion. You stay the boss.</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/" className="hover:text-[#FFFFFF] transition-colors">
              Home
            </Link>
            <Link
              href="/changelog"
              className="text-[#FFFFFF] font-medium transition-colors"
            >
              Changelog
            </Link>
            <a
              href="/changelog/rss.xml"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              RSS
            </a>
            <Link
              href="/waitlist"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Waitlist
            </Link>
            <Link
              href="/login"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Log in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
