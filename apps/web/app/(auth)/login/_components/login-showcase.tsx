"use client";

import { useEffect, useState } from "react";

interface ShowcaseSlide {
  id: string;
  tag: string;
  tabLabel: string;
  caption: string;
}

const SLIDES: readonly ShowcaseSlide[] = [
  {
    id: "carousels",
    tag: "01 · Carousels",
    tabLabel: "01 Carousels",
    caption: "Spoken thoughts shaped into swipe-worthy multi-slide decks.",
  },
  {
    id: "visuals",
    tag: "02 · Editorial Visuals",
    tabLabel: "02 Visuals",
    caption: "Art-directed still-life cards ready for every feed you own.",
  },
  {
    id: "voice",
    tag: "03 · Real Voice",
    tabLabel: "03 Real Voice",
    caption: "Your natural cadence distilled—without generic AI fingerprints.",
  },
];

const EQ_HEIGHTS = [12, 22, 16, 28, 19, 32, 14, 25, 20, 29, 15, 21];

export function LoginShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [paused]);

  const activeSlide = SLIDES[activeIndex] ?? SLIDES[0]!;

  function handlePrev() {
    setActiveIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  }

  function handleNext() {
    setActiveIndex((prev) => (prev + 1) % SLIDES.length);
  }

  return (
    <section
      aria-label="BrandToPost studio showcase"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative w-full h-full min-h-[540px] lg:min-h-[680px] rounded-3xl lg:rounded-[28px] bg-[#0B151E] text-[#F6FBFB] overflow-hidden flex flex-col justify-between p-6 sm:p-10 select-none"
    >
      {/* Dynamic multi-color non-purple ambient glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          backgroundImage:
            activeIndex === 0
              ? "radial-gradient(circle at 22% 18%, rgba(13,148,136,0.34), transparent 48%), radial-gradient(circle at 86% 24%, rgba(14,165,233,0.28), transparent 46%), radial-gradient(circle at 74% 88%, rgba(245,158,11,0.22), transparent 48%), radial-gradient(circle at 12% 84%, rgba(244,63,94,0.16), transparent 44%)"
              : activeIndex === 1
                ? "radial-gradient(circle at 78% 18%, rgba(244,63,94,0.30), transparent 48%), radial-gradient(circle at 18% 30%, rgba(245,158,11,0.24), transparent 46%), radial-gradient(circle at 64% 86%, rgba(13,148,136,0.28), transparent 48%)"
                : "radial-gradient(circle at 24% 20%, rgba(16,185,129,0.30), transparent 46%), radial-gradient(circle at 84% 26%, rgba(14,165,233,0.26), transparent 46%), radial-gradient(circle at 72% 86%, rgba(245,158,11,0.20), transparent 46%)",
        }}
      />

      {/* Top micro header */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-[11px] font-mono uppercase tracking-[0.18em] text-[#9DD3DB]">
          <span className="inline-block w-2 h-2 rounded-full bg-[#2DD4BF]" />
          <span>{activeSlide.tag}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous showcase slide"
            className="w-8 h-8 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-[#E6F2F4] text-xs transition-colors flex items-center justify-center cursor-pointer"
          >
            ←
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next showcase slide"
            className="w-8 h-8 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-[#E6F2F4] text-xs transition-colors flex items-center justify-center cursor-pointer"
          >
            →
          </button>
        </div>
      </div>

      {/* Center Stage */}
      <div className="relative z-10 flex-1 flex items-center justify-center my-6">
        {/* Slide 1: Layered Multi-Slide Carousel Fan Deck */}
        <div
          className={`w-full max-w-[470px] transition-all duration-500 ${
            activeIndex === 0
              ? "opacity-100 translate-y-0 relative"
              : "opacity-0 translate-y-4 pointer-events-none absolute inset-0 flex items-center justify-center"
          }`}
        >
          <div className="relative mx-auto w-full max-w-[390px] pt-4 pb-2">
            {/* Back left amber-coral card */}
            <div
              aria-hidden="true"
              className="absolute inset-x-3 top-6 bottom-6 rounded-2xl bg-gradient-to-br from-[#F59E0B]/85 to-[#F43F5E]/80 -rotate-6 -translate-x-5 opacity-75 shadow-xl"
            />
            {/* Back right sky-emerald card */}
            <div
              aria-hidden="true"
              className="absolute inset-x-3 top-6 bottom-6 rounded-2xl bg-gradient-to-br from-[#0EA5E9]/85 to-[#10B981]/80 rotate-6 translate-x-5 opacity-75 shadow-xl"
            />

            {/* Vibrant Front Slide */}
            <div className="relative rounded-2xl bg-gradient-to-br from-[#0F766E] via-[#0D9488] to-[#0EA5E9] p-7 sm:p-8 shadow-[0_32px_70px_-18px_rgba(0,0,0,0.65)] text-[#F6FBFB]">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-[#CCFBF1]/90 mb-8">
                <span>SLIDE 01 / 06 · SWIPE DECK</span>
                <span className="text-[#FDE68A]">FOUNDER NOTE</span>
              </div>

              <h2 className="serif-display text-[30px] sm:text-[34px] font-normal leading-[1.12] pb-2 text-white">
                The 2-minute habit behind every founder post that actually{" "}
                <em className="italic text-[#FEF3C7]">travels.</em>
              </h2>

              <div className="mt-8 pt-4 border-t border-white/20 flex items-center justify-between text-[11px] text-[#E0F2FE]">
                <span>From a 1m 48s morning walk voice note</span>
                <span className="font-mono text-white">01 →</span>
              </div>
            </div>
          </div>

          {/* Floating minimal equalizer strip cleanly tucked below */}
          <div className="mt-6 flex items-center justify-center gap-3.5 text-xs text-[#BCE3E9]">
            <div className="flex items-end gap-1 h-6" aria-hidden="true">
              {EQ_HEIGHTS.map((h, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full transition-all duration-500"
                  style={{
                    height: `${Math.max(8, Math.round(h * 0.72))}px`,
                    backgroundColor:
                      i % 4 === 0
                        ? "#2DD4BF"
                        : i % 4 === 1
                          ? "#38BDF8"
                          : i % 4 === 2
                            ? "#FBBF24"
                            : "#FB7185",
                  }}
                />
              ))}
            </div>
            <span className="font-mono text-[11px] tracking-wide text-[#CFE9EE]">
              01:48 spoken → 6-slide carousel
            </span>
          </div>
        </div>

        {/* Slide 2: Editorial Still-Life Visual Card */}
        <div
          className={`w-full max-w-[460px] transition-all duration-500 ${
            activeIndex === 1
              ? "opacity-100 translate-y-0 relative"
              : "opacity-0 translate-y-4 pointer-events-none absolute inset-0 flex items-center justify-center"
          }`}
        >
          <div className="w-full">
            <div className="relative rounded-2xl overflow-hidden shadow-[0_32px_70px_-18px_rgba(0,0,0,0.7)] aspect-[4/3] bg-[#13222E]">
              <img
                src="/landing/still-life-stone.jpg"
                alt="Editorial still-life visual card generated by BrandToPost"
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#070E14]/95 via-[#070E14]/45 to-transparent"
              />

              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-7">
                <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#FB7185] mb-2">
                  VISUAL STUDIO · STILL LIFE 04
                </div>
                <p className="serif-display text-[26px] sm:text-[30px] leading-[1.12] pb-1 text-white">
                  Stop writing from blank screens. Speak the real story once—publish{" "}
                  <em className="italic text-[#FBBF24]">everywhere.</em>
                </p>
              </div>
            </div>

            {/* Subtle unboxed multi-channel strip underneath */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] font-mono text-[#CFE9EE]">
              <span className="text-[#2DD4BF]">Feed posts</span>
              <span className="text-white/25">·</span>
              <span className="text-[#38BDF8]">Carousels</span>
              <span className="text-white/25">·</span>
              <span className="text-[#FB7185]">Visual cards</span>
              <span className="text-white/25">·</span>
              <span className="text-[#FBBF24]">Audio briefs</span>
            </div>
          </div>
        </div>

        {/* Slide 3: Breakout Founder Post */}
        <div
          className={`w-full max-w-[460px] transition-all duration-500 ${
            activeIndex === 2
              ? "opacity-100 translate-y-0 relative"
              : "opacity-0 translate-y-4 pointer-events-none absolute inset-0 flex items-center justify-center"
          }`}
        >
          <div className="w-full space-y-6">
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-md p-7 sm:p-8 shadow-[0_28px_60px_-20px_rgba(0,0,0,0.6)] border border-white/10">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#9DD3DB] mb-5">
                <span>VERBATIM VOICE EXTRACTION</span>
                <span className="text-[#34D399]">READY TO PUBLISH</span>
              </div>

              <blockquote className="serif-display text-[28px] sm:text-[32px] leading-[1.14] pb-1 text-[#F6FBFB]">
                &ldquo;We stopped scheduling content brainstorms and started recording 90 seconds right after customer{" "}
                <em className="italic text-[#38BDF8]">calls.</em>&rdquo;
              </blockquote>

              <p className="mt-4 text-xs sm:text-[13px] leading-relaxed text-[#B9D5DC]">
                Captured from a quick debrief on onboarding friction. Edited only for rhythm—keeping your exact phrasing and point of view intact.
              </p>
            </div>

            {/* Floating minimal signal metrics */}
            <div className="flex flex-wrap items-center justify-between gap-4 px-2">
              <div className="flex items-baseline gap-2">
                <span className="serif-display text-3xl text-[#34D399]">3.8×</span>
                <span className="text-xs text-[#B9D5DC]">organic reach vs. scripted drafts</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="serif-display text-3xl text-[#38BDF8]">0</span>
                <span className="text-xs text-[#B9D5DC]">AI clichés</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom bar: caption + interactive switcher */}
      <div className="relative z-10 space-y-4">
        <p className="text-xs text-[#B9D5DC] max-w-md">{activeSlide.caption}</p>

        <div className="grid grid-cols-3 gap-2.5">
          {SLIDES.map((slide, idx) => {
            const isActive = idx === activeIndex;
            const barColor =
              idx === 0
                ? "bg-[#2DD4BF]"
                : idx === 1
                  ? "bg-[#FB7185]"
                  : "bg-[#34D399]";
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className="group text-left space-y-2 py-1 cursor-pointer"
              >
                <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor} ${
                      isActive ? "w-full opacity-100" : "w-0 opacity-0 group-hover:w-1/2 group-hover:opacity-60"
                    }`}
                  />
                </div>
                <span
                  className={`block text-[11px] font-mono transition-colors ${
                    isActive
                      ? "text-[#F6FBFB]"
                      : "text-[#8CB0BA] group-hover:text-[#D5EAEF]"
                  }`}
                >
                  {slide.tabLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
