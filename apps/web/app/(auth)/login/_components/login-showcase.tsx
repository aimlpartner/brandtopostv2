"use client";

import { useEffect, useState } from "react";

interface ShowcaseSlide {
  id: string;
  indexLabel: string;
  title: string;
  tabLabel: string;
  caption: string;
}

const SLIDES: readonly ShowcaseSlide[] = [
  {
    id: "founder-post",
    indexLabel: "01 / 03",
    title: "Founder post",
    tabLabel: "01 Founder post",
    caption:
      "A 90-second voice note shaped into a plain-spoken LinkedIn post in the author’s own phrasing.",
  },
  {
    id: "brand-carousel",
    indexLabel: "02 / 03",
    title: "Brand carousel",
    tabLabel: "02 Brand carousel",
    caption:
      "Multi-slide PDF decks styled in each customer’s own typography, paper tone, and brand palette.",
  },
  {
    id: "visual-post",
    indexLabel: "03 / 03",
    title: "Editorial visual",
    tabLabel: "03 Editorial visual",
    caption:
      "Quiet, publication-grade visuals that look like your brand—never a template.",
  },
];

const LINKEDIN_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const EDITORIAL_SERIF =
  'var(--font-instrument-serif), Georgia, "Times New Roman", serif';
const BOOK_SERIF = 'Georgia, "Times New Roman", serif';

const WAVE_BARS = [6, 11, 8, 15, 10, 14, 7, 12, 9, 13, 6, 10];

export function LoginShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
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
      aria-label="Examples of customer posts created in BrandToPost"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative w-full h-full min-h-[560px] lg:min-h-[680px] rounded-3xl lg:rounded-[28px] bg-[#F3F4F6] border border-[#E4E7EC] text-[#111827] overflow-hidden flex flex-col justify-between p-6 sm:p-10 select-none"
    >
      {/* Subtle architectural top bar */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs text-[#6B7280]">
          <span className="font-mono text-[11px] text-[#111827]">
            {activeSlide.indexLabel}
          </span>
          <span aria-hidden="true" className="text-[#CBD5E1]">
            ·
          </span>
          <span className="font-medium text-[#374151]">
            {activeSlide.title}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous example"
            className="w-8 h-8 rounded-full border border-[#D8DEE8] bg-white hover:border-[#111827] text-[#374151] hover:text-[#111827] text-xs transition-colors flex items-center justify-center cursor-pointer"
          >
            ←
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next example"
            className="w-8 h-8 rounded-full border border-[#D8DEE8] bg-white hover:border-[#111827] text-[#374151] hover:text-[#111827] text-xs transition-colors flex items-center justify-center cursor-pointer"
          >
            →
          </button>
        </div>
      </div>

      {/* Center Stage */}
      <div className="relative z-10 flex-1 flex items-center justify-center my-6">
        {/* SLIDE 1: Authentic LinkedIn Post in Native LinkedIn Typography */}
        <div
          className={`w-full max-w-[460px] transition-all duration-500 ${
            activeIndex === 0
              ? "opacity-100 translate-y-0 relative"
              : "opacity-0 translate-y-3 pointer-events-none absolute inset-0 flex items-center justify-center"
          }`}
        >
          <div className="w-full space-y-3">
            {/* Quiet source voice memo chip */}
            <div className="inline-flex items-center gap-2.5 rounded-full bg-white border border-[#E4E7EC] px-3.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
              <span className="w-5 h-5 rounded-full bg-[#111827] text-white flex items-center justify-center shrink-0">
                <svg
                  className="w-2.5 h-2.5 ml-0.5"
                  viewBox="0 0 12 12"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M2.5 1.8L10 6L2.5 10.2V1.8Z" />
                </svg>
              </span>
              <div className="flex items-center gap-[2px] h-4" aria-hidden="true">
                {WAVE_BARS.map((h, i) => (
                  <span
                    key={i}
                    className="w-[2px] rounded-full bg-[#9CA3AF]"
                    style={{ height: `${h}px` }}
                  />
                ))}
              </div>
              <span className="text-[11px] text-[#4B5563] font-medium">
                1:34 voice memo
              </span>
              <span className="hidden sm:inline text-[11px] text-[#9CA3AF]">
                · After Friday customer call
              </span>
            </div>

            {/* Real LinkedIn Feed Card */}
            <article
              style={{ fontFamily: LINKEDIN_FONT }}
              className="rounded-xl bg-white border border-[#E0DFDC] shadow-[0_18px_46px_-22px_rgba(15,23,42,0.18)] overflow-hidden text-[#191919]"
            >
              <div className="p-4 sm:p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-[#2F3E46] text-[#F7F9F8] text-xs font-semibold flex items-center justify-center shrink-0 tracking-tight">
                      ML
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 leading-tight">
                        <span className="text-[14px] font-semibold text-[#191919] truncate">
                          Maya Lin
                        </span>
                        <span className="text-[12px] text-[#666666]">· 1st</span>
                      </div>
                      <div className="text-[12px] text-[#666666] truncate mt-0.5">
                        Co-founder at Northstar Ops
                      </div>
                      <div className="text-[11px] text-[#666666] mt-0.5">
                        2h · Edited
                      </div>
                    </div>
                  </div>
                  <span className="text-[#666666] text-sm leading-none px-1">
                    •••
                  </span>
                </div>

                <div className="text-[13.5px] leading-[1.48] text-[#191919] space-y-3">
                  <p>
                    Three customers asked us the same question this week before
                    signing.
                  </p>
                  <p>Not about pricing. Not about integrations.</p>
                  <p>
                    They asked: &ldquo;Who actually picks up if our billing sync
                    breaks on a Friday night?&rdquo;
                  </p>
                  <p>
                    We spend months polishing feature matrices when half of B2B
                    buying still comes down to whether someone believes
                    you&rsquo;ll be there when things go sideways.
                  </p>
                  <p>
                    Starting Monday, we&rsquo;re putting our on-call
                    engineer&rsquo;s SLA right on the pricing page.
                  </p>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-2.5 border-t border-[#EBEBEB] flex items-center justify-between text-[12px] text-[#666666]">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex -space-x-1">
                    <span className="w-4 h-4 rounded-full bg-[#378FE9] border border-white inline-block" />
                    <span className="w-4 h-4 rounded-full bg-[#6DAE4F] border border-white inline-block" />
                    <span className="w-4 h-4 rounded-full bg-[#DF704D] border border-white inline-block" />
                  </span>
                  <span>412</span>
                </div>
                <span>47 comments · 18 reposts</span>
              </div>

              <div className="px-3 py-2 border-t border-[#EBEBEB] grid grid-cols-4 text-center text-[12px] font-semibold text-[#5E5E5E]">
                <span>Like</span>
                <span>Comment</span>
                <span>Repost</span>
                <span>Send</span>
              </div>
            </article>
          </div>
        </div>

        {/* SLIDE 2: Customer Brand PDF Carousel (Customer's Own Serif & Forest/Paper Palette) */}
        <div
          className={`w-full max-w-[460px] transition-all duration-500 ${
            activeIndex === 1
              ? "opacity-100 translate-y-0 relative"
              : "opacity-0 translate-y-3 pointer-events-none absolute inset-0 flex items-center justify-center"
          }`}
        >
          <div className="w-full space-y-3">
            {/* Horizontal LinkedIn Document Viewer Track */}
            <div className="relative flex items-stretch gap-3 overflow-hidden rounded-2xl">
              {/* Slide 1 (Primary Customer Brand Slide) */}
              <div className="w-[82%] shrink-0 rounded-2xl bg-[#F7F3EB] border border-[#E2D9C8] p-6 sm:p-7 min-h-[370px] flex flex-col justify-between shadow-[0_18px_44px_-22px_rgba(25,51,42,0.22)]">
                <div className="flex items-center justify-between gap-2 text-[10.5px] tracking-[0.16em] uppercase text-[#5C6E66]">
                  <span style={{ fontFamily: LINKEDIN_FONT }} className="font-semibold">
                    Kestrel Advisory
                  </span>
                  <span style={{ fontFamily: BOOK_SERIF }}>01 / 05</span>
                </div>

                <div className="my-auto py-6 space-y-4">
                  <div className="w-8 h-[2px] bg-[#B45338]" />
                  <h2
                    style={{ fontFamily: EDITORIAL_SERIF }}
                    className="text-[34px] sm:text-[40px] leading-[1.06] font-normal text-[#19332A] tracking-[-0.01em]"
                  >
                    Why most B2B onboarding flows lose buyers in the first four
                    minutes.
                  </h2>
                  <p
                    style={{ fontFamily: BOOK_SERIF }}
                    className="text-[13.5px] leading-[1.55] text-[#4A5E55]"
                  >
                    Notes from auditing 38 self-serve signups this quarter.
                  </p>
                </div>

                <div
                  style={{ fontFamily: LINKEDIN_FONT }}
                  className="pt-4 border-t border-[#E2D9C8] flex items-center justify-between text-[11.5px] text-[#4A5E55]"
                >
                  <span>David Park · Principal</span>
                  <span className="font-medium text-[#19332A]">Swipe →</span>
                </div>
              </div>

              {/* Slide 2 Peeking Cleanly to the Right */}
              <div
                aria-hidden="true"
                className="w-[34%] shrink-0 rounded-2xl bg-[#EFE9DD] border border-[#E2D9C8] p-5 min-h-[370px] flex flex-col justify-between opacity-90"
              >
                <span
                  style={{ fontFamily: BOOK_SERIF }}
                  className="text-[11px] text-[#5C6E66]"
                >
                  02
                </span>
                <div className="my-auto space-y-3">
                  <div className="w-5 h-[2px] bg-[#B45338]" />
                  <div
                    style={{ fontFamily: EDITORIAL_SERIF }}
                    className="text-[24px] leading-[1.12] text-[#19332A]"
                  >
                    Stop asking for a card before the first win.
                  </div>
                </div>
                <span
                  style={{ fontFamily: LINKEDIN_FONT }}
                  className="text-[10.5px] text-[#6B7B73]"
                >
                  Kestrel
                </span>
              </div>
            </div>

            {/* Quiet native document footer */}
            <div
              style={{ fontFamily: LINKEDIN_FONT }}
              className="flex items-center justify-between px-1 text-[11.5px] text-[#6B7280]"
            >
              <span>Kestrel_Onboarding_Audit.pdf · 5 pages</span>
              <span>Custom brand font &amp; palette</span>
            </div>
          </div>
        </div>

        {/* SLIDE 3: Authentic Editorial Visual Post (Customer's Own Photo + Ivory Print Band + Serif) */}
        <div
          className={`w-full max-w-[440px] transition-all duration-500 ${
            activeIndex === 2
              ? "opacity-100 translate-y-0 relative"
              : "opacity-0 translate-y-3 pointer-events-none absolute inset-0 flex items-center justify-center"
          }`}
        >
          <div className="w-full space-y-3">
            <article className="rounded-2xl overflow-hidden bg-[#FAF7F2] border border-[#E6DFD3] shadow-[0_20px_50px_-22px_rgba(28,25,23,0.22)]">
              <div className="h-[220px] sm:h-[245px] w-full overflow-hidden bg-[#E7E2D8]">
                <img
                  src="/landing/morning-call-coffee.jpg"
                  alt="Morning notebook and coffee beside an editorial visual post"
                  className="w-full h-full object-cover object-center"
                />
              </div>

              <div className="p-6 sm:p-7 space-y-4">
                <div
                  style={{ fontFamily: LINKEDIN_FONT }}
                  className="text-[10px] uppercase tracking-[0.18em] text-[#78716C] font-medium"
                >
                  Clara Morales · Positioning Notes
                </div>

                <blockquote
                  style={{ fontFamily: EDITORIAL_SERIF }}
                  className="text-[29px] sm:text-[33px] leading-[1.1] font-normal text-[#1C1917] tracking-[-0.01em]"
                >
                  &ldquo;Good positioning isn&rsquo;t louder. It just sounds
                  like you know who you&rsquo;re talking to.&rdquo;
                </blockquote>

                <div
                  style={{ fontFamily: LINKEDIN_FONT }}
                  className="pt-3.5 border-t border-[#E6DFD3] flex items-center justify-between text-[11.5px] text-[#78716C]"
                >
                  <span>ateliergrain.co</span>
                  <span
                    style={{ fontFamily: BOOK_SERIF }}
                    className="text-[#1C1917] italic"
                  >
                    No. 14
                  </span>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>

      {/* Calm bottom bar: caption + minimalist switcher */}
      <div className="relative z-10 space-y-4">
        <p className="text-[13px] text-[#4B5563] max-w-md leading-relaxed">
          {activeSlide.caption}
        </p>

        <div className="grid grid-cols-3 gap-3">
          {SLIDES.map((slide, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className="group text-left space-y-2 py-1 cursor-pointer"
              >
                <div className="h-[2px] w-full rounded-full bg-[#D8DEE8] overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-[#111827] transition-all duration-300 ${
                      isActive
                        ? "w-full opacity-100"
                        : "w-0 opacity-0 group-hover:w-1/2 group-hover:opacity-45"
                    }`}
                  />
                </div>
                <span
                  className={`block text-[11.5px] font-medium transition-colors ${
                    isActive
                      ? "text-[#111827]"
                      : "text-[#6B7280] group-hover:text-[#374151]"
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
