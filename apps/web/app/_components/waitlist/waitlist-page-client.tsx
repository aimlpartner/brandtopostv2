"use client";

import { useRef } from "react";
import { WaitlistForm } from "./waitlist-form";
import { WaitlistStage } from "./waitlist-stage";

const MANIFESTO_PILLARS = [
  {
    num: "01",
    eyebrow: "Voice-first, never prompt-first",
    title: "Your real cadence beats a blank prompt box.",
    body: "Great stories happen right after a customer call or mid-walk. Speak for two minutes—never wrestle with robotic templates again.",
    bg: "bg-[#E2F0F0]",
    accent: "text-[#0D9488]",
    rule: "border-[#0D9488]/25",
  },
  {
    num: "02",
    eyebrow: "Built for every channel you own",
    title: "One conversation, native across every feed.",
    body: "Shape a single spoken moment into sharp text posts, layered swipe carousels, and editorial visual cards tailored to each platform.",
    bg: "bg-[#F6ECEB]",
    accent: "text-[#E11D48]",
    rule: "border-[#F43F5E]/25",
  },
  {
    num: "03",
    eyebrow: "Zero generic AI fingerprints",
    title: "No cliché hooks. No sterile symmetry.",
    body: "Every draft protects your exact phrasing, contrarian edge, and visual restraint—so readers instantly recognize you behind the post.",
    bg: "bg-[#E6F2F7]",
    accent: "text-[#0284C7]",
    rule: "border-[#0EA5E9]/25",
  },
] as const;

export function WaitlistPageClient() {
  const heroRef = useRef<HTMLDivElement | null>(null);

  function handlePointerMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = heroRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    el.style.setProperty("--mx", `${x.toFixed(1)}%`);
    el.style.setProperty("--my", `${y.toFixed(1)}%`);
  }

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink selection:bg-[#0D9488]/20 selection:text-ink">
      {/* Dark Atmospheric Launch Stage */}
      <div
        ref={heroRef}
        onMouseMove={handlePointerMove}
        className="relative bg-gradient-to-b from-[#070E14] via-[#0B151E] to-[#0F1B24] text-[#F6FBFB] overflow-hidden pb-24 sm:pb-32"
        style={
          {
            "--mx": "52%",
            "--my": "24%",
          } as React.CSSProperties
        }
      >
        {/* Multi-color non-purple aurora blooms + subtle pointer spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(620px circle at var(--mx) var(--my), rgba(45,212,191,0.16), transparent 60%), radial-gradient(circle at 18% 12%, rgba(14,165,233,0.22), transparent 44%), radial-gradient(circle at 84% 18%, rgba(244,63,94,0.17), transparent 42%), radial-gradient(circle at 76% 74%, rgba(245,158,11,0.14), transparent 46%)",
          }}
        />

        {/* Minimal Floating Header (NO 2px progress bar) */}
        <header className="relative z-20 max-w-6xl mx-auto px-6 h-20 flex items-center justify-between gap-6">
          <a
            href="/"
            className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.2em] uppercase text-white"
          >
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={26}
              height={26}
              className="w-6 h-6 object-contain shrink-0"
            />
            <span>BrandToPost</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-[#A7C4CE]">
            <a
              href="#live-preview"
              className="hover:text-white transition-colors"
            >
              Live Preview
            </a>
            <a href="#manifesto" className="hover:text-white transition-colors">
              Manifesto
            </a>
            <a href="#craft" className="hover:text-white transition-colors">
              Craft
            </a>
          </nav>

          <a
            href="/login"
            className="text-xs font-medium text-[#CFE9EE] hover:text-white transition-colors"
          >
            Member sign in →
          </a>
        </header>

        {/* Hero Copy + Early Access Form */}
        <section className="relative z-10 max-w-4xl mx-auto px-6 pt-10 sm:pt-16 pb-16 sm:pb-20 text-center space-y-8">
          <div className="space-y-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.24em] text-[#2DD4BF]">
              PRIVATE BETA · COHORT 01 · ACCEPTING FOUNDERS
            </p>

            <h1 className="serif-display text-[48px] sm:text-[68px] lg:text-[84px] font-normal text-white leading-[1.06] pb-2 tracking-[-0.01em]">
              Turn two minutes of talking
              <br className="hidden sm:inline" /> into an{" "}
              <em className="italic text-[#2DD4BF]">unmistakable</em> brand.
            </h1>

            <p className="text-sm sm:text-base text-[#B9D5DC] max-w-2xl mx-auto leading-relaxed">
              Speak naturally after a call or on a morning walk. BrandToPost
              distills your real stories into publish-ready posts, swipe
              carousels, and art-directed visuals—across every channel you own.
            </p>
          </div>

          <WaitlistForm />
        </section>

        {/* Interactive Kinetic Studio Stage */}
        <section className="relative z-10 px-6">
          <WaitlistStage />
        </section>
      </div>

      {/* Sunlit Multi-Color Manifesto Spread */}
      <section
        id="manifesto"
        className="relative py-20 sm:py-28 px-6 bg-paper"
        style={{
          backgroundImage:
            "radial-gradient(circle at 12% 18%, rgba(13,148,136,0.08), transparent 40%), radial-gradient(circle at 88% 80%, rgba(245,158,11,0.07), transparent 42%)",
        }}
      >
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="max-w-2xl space-y-3">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#0D9488]">
              The Anti-Slop Manifesto
            </span>
            <h2 className="serif-display text-4xl sm:text-5xl font-normal text-ink leading-[1.1] pb-1">
              Built for people with something real{" "}
              <em className="italic text-[#0D9488]">to say.</em>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {MANIFESTO_PILLARS.map((pillar) => (
              <article
                key={pillar.num}
                className={`rounded-3xl p-7 sm:p-8 border ${pillar.rule} ${pillar.bg} flex flex-col justify-between gap-8`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span
                      className={`serif-display text-4xl font-normal ${pillar.accent}`}
                    >
                      {pillar.num}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase tracking-[0.18em] ${pillar.accent}`}
                    >
                      {pillar.eyebrow}
                    </span>
                  </div>

                  <h3 className="serif-display text-[28px] leading-[1.12] pb-1 text-ink">
                    {pillar.title}
                  </h3>
                </div>

                <p className="text-sm leading-relaxed text-ink-soft">
                  {pillar.body}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Output Craft Gallery */}
      <section id="craft" className="py-16 sm:py-24 px-6 bg-[#E4F0F3]">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-2.5 max-w-xl">
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#0284C7]">
                Studio Craft Gallery
              </span>
              <h2 className="serif-display text-4xl sm:text-5xl font-normal text-ink leading-[1.1] pb-1">
                Artifacts people actually{" "}
                <em className="italic text-[#0284C7]">stop to read.</em>
              </h2>
            </div>

            <p className="text-xs sm:text-sm text-ink-soft max-w-sm leading-relaxed">
              Every cohort workspace pairs voice-to-copy distillation with
              magazine-grade visual direction right out of the box.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Card 1: Editorial Photography Cards */}
            <div className="rounded-3xl overflow-hidden bg-[#0B151E] text-white flex flex-col justify-between shadow-[0_24px_60px_-26px_rgba(15,27,36,0.35)]">
              <div className="relative aspect-[4/3] overflow-hidden">
                <img
                  src="/landing/still-life-dark-notebook.jpg"
                  alt="Editorial photography card preview"
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0B151E] via-[#0B151E]/35 to-transparent"
                />
                <span className="absolute top-4 left-4 text-[10px] font-mono uppercase tracking-[0.18em] text-[#FBBF24]">
                  STILL LIFE CARDS
                </span>
              </div>
              <div className="p-6 space-y-2">
                <h3 className="serif-display text-2xl leading-[1.14] text-white">
                  Art-directed visual storytelling
                </h3>
                <p className="text-xs leading-relaxed text-[#B9D5DC]">
                  Typography, still-life framing, and editorial lighting tuned to
                  your brand DNA.
                </p>
              </div>
            </div>

            {/* Card 2: Ocean-Teal Carousels */}
            <div className="rounded-3xl p-6 sm:p-7 bg-gradient-to-br from-[#0F766E] via-[#0D9488] to-[#0EA5E9] text-white flex flex-col justify-between shadow-[0_24px_60px_-26px_rgba(13,148,136,0.45)] min-h-[340px]">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-[#CCFBF1]">
                <span>MULTI-SLIDE DECKS</span>
                <span>01 / 06</span>
              </div>

              <div className="my-8 space-y-4">
                <div className="rounded-2xl bg-white/12 backdrop-blur-sm p-5 border border-white/20">
                  <p className="serif-display text-3xl leading-[1.12] pb-1 text-white">
                    &ldquo;Tell the messy customer story—not the sanitized press
                    release.&rdquo;
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="serif-display text-2xl leading-[1.14] text-white">
                  Swipe-ready narrative decks
                </h3>
                <p className="text-xs leading-relaxed text-[#E0F2FE]">
                  Layered vector PDF &amp; carousel frames balanced for high
                  save rates.
                </p>
              </div>
            </div>

            {/* Card 3: Daily 2-Min Voice Briefing */}
            <div className="rounded-3xl p-6 sm:p-7 bg-[#F6FBFB] border border-rule text-ink flex flex-col justify-between shadow-[0_24px_60px_-26px_rgba(15,27,36,0.12)] min-h-[340px]">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-[#E11D48]">
                <span>DAILY VOICE BRIEF</span>
                <span className="text-[#0D9488]">02:00 MAX</span>
              </div>

              <div className="my-6 space-y-4">
                <div className="flex items-end gap-1.5 h-10" aria-hidden="true">
                  {[18, 32, 22, 38, 28, 34, 20, 30, 24, 36, 16, 26].map(
                    (bar, idx) => (
                      <span
                        key={idx}
                        className="flex-1 rounded-full"
                        style={{
                          height: `${bar}px`,
                          backgroundColor:
                            idx % 4 === 0
                              ? "#0D9488"
                              : idx % 4 === 1
                                ? "#0EA5E9"
                                : idx % 4 === 2
                                  ? "#F43F5E"
                                  : "#F59E0B",
                        }}
                      />
                    )
                  )}
                </div>
                <p className="text-xs italic text-ink-soft leading-relaxed">
                  &ldquo;Quick debrief on why two enterprise deals stalled this
                  week—and the one onboarding change that unlocked both.&rdquo;
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="serif-display text-2xl leading-[1.14] text-ink">
                  Two minutes on the phone or web
                </h3>
                <p className="text-xs leading-relaxed text-ink-soft">
                  Call in or tap record after any conversation. Review finished
                  drafts in under sixty seconds.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Closing Atmospheric Cohort Callout */}
      <section className="relative bg-[#0B151E] text-[#F6FBFB] py-20 sm:py-24 px-6 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 22% 20%, rgba(13,148,136,0.22), transparent 46%), radial-gradient(circle at 82% 76%, rgba(244,63,94,0.16), transparent 46%)",
          }}
        />

        <div className="relative z-10 max-w-3xl mx-auto text-center space-y-7">
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#FBBF24]">
            COHORT 01 · WEEKLY INVITE WAVES
          </p>
          <h2 className="serif-display text-4xl sm:text-6xl font-normal text-white leading-[1.08] pb-2">
            Stop letting your best stories{" "}
            <em className="italic text-[#2DD4BF]">evaporate</em> after the call.
          </h2>
          <p className="text-sm text-[#B9D5DC] max-w-lg mx-auto leading-relaxed">
            Founding cohort members lock in early access before public launch.
            Claim your spot above in ten seconds.
          </p>
          <div className="pt-2">
            <a
              href="#request-access"
              className="inline-flex items-center justify-center px-7 py-3.5 rounded-xl bg-[#0D9488] hover:bg-[#14B8A6] text-[#041317] text-sm font-semibold transition-colors"
            >
              Claim your Cohort 01 pass ↑
            </a>
          </div>
        </div>
      </section>

      {/* Clean Minimal Footer */}
      <footer className="bg-[#070E14] text-[#8CB0BA] py-7 px-6 border-t border-white/10">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <img
              src="/b2plogo.png"
              alt="BrandToPost"
              width={20}
              height={20}
              className="w-5 h-5 object-contain"
            />
            <span className="font-medium text-white">BrandToPost</span>
            <span className="text-white/25">·</span>
            <span>Private Beta · Cohort 01</span>
          </div>

          <a
            href="/login"
            className="font-medium text-[#2DD4BF] hover:text-white transition-colors"
          >
            Existing member? Sign in →
          </a>
        </div>
      </footer>
    </div>
  );
}
