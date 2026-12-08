"use client";

import { useEffect, useState } from "react";
import { Reveal } from "./reveal";

interface DeckSlide {
  num: string;
  headline: string;
  body: string;
}

const COVER_SLIDE: DeckSlide = {
  num: "01",
  headline: "4 things we learned from 40 lost deals",
  body: "Swipe →",
};

const DECK_SLIDES: ReadonlyArray<DeckSlide> = [
  COVER_SLIDE,
  {
    num: "02",
    headline: "Buyers rarely leave over missing features.",
    body: "In 28 of 40 calls, prospects didn’t understand what changed in their week after buying.",
  },
  {
    num: "03",
    headline: "Your pricing page isn’t a math puzzle.",
    body: "Cutting three vague tiers down to one clear offer cut back-and-forth emails in half.",
  },
  {
    num: "04",
    headline: "Write down the objection while it still stings.",
    body: "The sharpest posts come from the call that ended five minutes ago—not a Friday calendar.",
  },
];

export function DarkShowcase() {
  const [slideIdx, setSlideIdx] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const currentSlide = DECK_SLIDES[slideIdx] ?? COVER_SLIDE;

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setSlideIdx((prev) => (prev >= DECK_SLIDES.length - 1 ? 0 : prev + 1));
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [slideIdx, isPaused]);

  function prevSlide() {
    setSlideIdx((prev) => (prev <= 0 ? DECK_SLIDES.length - 1 : prev - 1));
  }

  function nextSlide() {
    setSlideIdx((prev) => (prev >= DECK_SLIDES.length - 1 ? 0 : prev + 1));
  }

  return (
    <div>
      <Reveal variant="up">
        <div className="max-w-3xl space-y-5">
          <h2 className="serif-display text-4xl sm:text-6xl text-white leading-[1.04] text-balance">
            Stop losing Tuesday nights to Canva.
          </h2>
          <p className="text-base sm:text-lg text-white/75 leading-relaxed">
            Most founders don’t have a photo library or time to nudge text
            boxes. Once your post is written, BrandToPost creates clean
            editorial artwork or a swipeable carousel built around your exact
            point—with zero templates and zero fake AI faces.
          </p>
        </div>
      </Reveal>

      {/* Wide 3-Up Visual Gallery */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-7 mt-14">
        {/* Card 1: Editorial Still-Life Photography */}
        <Reveal variant="up" delayMs={0}>
          <div className="group space-y-3.5 transition-transform duration-500 hover:-translate-y-1.5">
            <div className="relative aspect-[4/5] rounded-2xl overflow-hidden">
              <img
                src="/landing/still-life-stone.jpg"
                alt="Minimalist ceramic architectural blocks on travertine stone"
                className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-white/85 via-white/35 to-transparent"
              />
              <div className="absolute inset-0 p-7 flex flex-col justify-between">
                <h3 className="serif-display text-3xl sm:text-[34px] leading-[1.05] text-[#111111] max-w-[78%] text-balance">
                  We cut three pricing tiers down to one. Upgrades rose 31%.
                </h3>
                <span className="text-xs font-medium text-neutral-700">
                  Arjun Mehta
                </span>
              </div>
            </div>
            <p className="text-sm text-white/70">
              Editorial still-life — composed around your headline.
            </p>
          </div>
        </Reveal>

        {/* Card 2: Pure-White Editorial Ink Sketch (Vector SVG, zero beige JPEG tint) */}
        <Reveal variant="up" delayMs={130}>
          <div className="group space-y-3.5 transition-transform duration-500 hover:-translate-y-1.5">
            <div
              className="aspect-[4/5] rounded-2xl bg-white text-[#111111] p-7 flex flex-col justify-between overflow-hidden"
              style={{ backgroundColor: "#FFFFFF" }}
            >
              <h3 className="serif-display text-3xl sm:text-[34px] leading-[1.05] text-[#111111] text-balance">
                Most roadmaps fail in the calendar, not the codebase.
              </h3>

              <div className="my-4 flex items-center justify-center">
                <svg
                  aria-label="Minimalist ink drawing of a tangled thought unspooling into one straight line"
                  viewBox="0 0 320 120"
                  fill="none"
                  className="w-full h-auto transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                >
                  <defs>
                    <linearGradient
                      id="cardInkGradient"
                      x1="12"
                      y1="60"
                      x2="308"
                      y2="60"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#111111" />
                      <stop offset="60%" stopColor="#111111" />
                      <stop offset="100%" stopColor="#134E8E" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M16 62 C26 18, 60 18, 56 60 C52 100, 18 96, 28 50 C38 14, 88 22, 84 62 C80 102, 48 96, 60 44 C72 10, 118 28, 116 60 C114 92, 86 96, 94 56 C102 22, 138 36, 152 60 L298 60"
                    stroke="url(#cardInkGradient)"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="300" cy="60" r="4.5" fill="#134E8E" />
                </svg>
              </div>

              <span className="text-xs font-medium text-neutral-600">
                Maya Lin
              </span>
            </div>
            <p className="text-sm text-white/70">
              Editorial ink sketch — for ideas where stock photos feel fake.
            </p>
          </div>
        </Reveal>

        {/* Card 3: Interactive 4-Slide Carousel (Auto-Flipping) */}
        <Reveal variant="up" delayMs={260}>
          <div
            className="space-y-3.5 transition-transform duration-500 hover:-translate-y-1.5"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onFocus={() => setIsPaused(true)}
            onBlur={() => setIsPaused(false)}
          >
            {slideIdx === 0 ? (
              <div
                key={slideIdx}
                className="landing-card-swap group relative aspect-[4/5] rounded-2xl overflow-hidden"
              >
                <img
                  src="/landing/still-life-dark-notebook.jpg"
                  alt="Closed linen notebook and brass pen on dark slate desk"
                  className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-br from-[#111111]/85 via-[#111111]/40 to-transparent"
                />
                <div className="absolute inset-0 p-7 flex flex-col justify-between">
                  <div className="space-y-3 max-w-[82%]">
                    <h3 className="serif-display text-3xl sm:text-[34px] leading-[1.05] text-white text-balance">
                      {COVER_SLIDE.headline}
                    </h3>
                    <span className="inline-block text-xs font-medium text-white/80">
                      {COVER_SLIDE.body}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      {DECK_SLIDES.map((s, idx) => (
                        <button
                          key={s.num}
                          type="button"
                          onClick={() => setSlideIdx(idx)}
                          aria-label={`Go to slide ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === slideIdx
                              ? "w-5 bg-white"
                              : "w-1.5 bg-white/35 hover:bg-white/60"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={prevSlide}
                        aria-label="Previous carousel slide"
                        className="w-8 h-8 rounded-full border border-white/25 bg-black/30 hover:bg-white/15 text-white flex items-center justify-center transition-colors"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        onClick={nextSlide}
                        aria-label="Next carousel slide"
                        className="w-8 h-8 rounded-full border border-white/25 bg-black/30 hover:bg-white/15 text-white flex items-center justify-center transition-colors"
                      >
                        ›
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div
                key={slideIdx}
                className="landing-card-swap aspect-[4/5] rounded-2xl bg-[#1A1A1A] border border-white/15 p-7 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-xs text-white/60">
                  <span>Slide {currentSlide.num}</span>
                  <span>40 lost deals</span>
                </div>

                <div className="space-y-4">
                  <h3 className="serif-display text-3xl sm:text-[34px] leading-[1.06] text-white text-balance">
                    {currentSlide.headline}
                  </h3>
                  <p className="text-sm sm:text-[15px] leading-relaxed text-white/75">
                    {currentSlide.body}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-4 border-t border-white/10">
                  <div className="flex items-center gap-1.5">
                    {DECK_SLIDES.map((s, idx) => (
                      <button
                        key={s.num}
                        type="button"
                        onClick={() => setSlideIdx(idx)}
                        aria-label={`Go to slide ${idx + 1}`}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === slideIdx
                            ? "w-5 bg-white"
                            : "w-1.5 bg-white/30 hover:bg-white/60"
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={prevSlide}
                      aria-label="Previous carousel slide"
                      className="w-8 h-8 rounded-full border border-white/25 hover:bg-white/15 text-white flex items-center justify-center transition-colors"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      onClick={nextSlide}
                      aria-label="Next carousel slide"
                      className="w-8 h-8 rounded-full border border-white/25 hover:bg-white/15 text-white flex items-center justify-center transition-colors"
                    >
                      ›
                    </button>
                  </div>
                </div>
              </div>
            )}

            <p className="text-sm text-white/70">
              Multi-slide LinkedIn carousel — click ‹ › to flip through.
            </p>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
