"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const ROTATING_PHRASES: readonly [string, ...string[]] = [
  "staring at a blank box.",
  "sounding like ChatGPT.",
  "losing nights to Canva.",
  "letting call stories fade.",
];

const MINI_EQ_BARS: ReadonlyArray<{ heightPx: number; delayMs: number }> = [
  { heightPx: 6, delayMs: 0 },
  { heightPx: 12, delayMs: 110 },
  { heightPx: 9, delayMs: 220 },
  { heightPx: 13, delayMs: 70 },
];

export function HeroHeadline() {
  const [phraseIdx, setPhraseIdx] = useState<number>(0);
  const [isExiting, setIsExiting] = useState<boolean>(false);

  useEffect(() => {
    let swapTimer = 0;
    const cycleTimer = window.setInterval(() => {
      setIsExiting(true);
      swapTimer = window.setTimeout(() => {
        setPhraseIdx((prev) => (prev + 1) % ROTATING_PHRASES.length);
        setIsExiting(false);
      }, 230);
    }, 2700);

    return () => {
      window.clearInterval(cycleTimer);
      if (swapTimer) window.clearTimeout(swapTimer);
    };
  }, []);

  const currentPhrase = ROTATING_PHRASES[phraseIdx] ?? ROTATING_PHRASES[0];

  return (
    <div className="space-y-6">
      {/* Live Eyebrow Pill */}
      <div className="inline-flex items-center gap-2.5 rounded-full bg-white border border-neutral-200 px-3.5 py-1.5 shadow-2xs">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
        <span className="flex items-center gap-[2.5px] h-3.5" aria-hidden="true">
          {MINI_EQ_BARS.map((bar, idx) => (
            <span
              key={idx}
              className="landing-wave-bar w-[2px] rounded-full bg-[#134E8E] inline-block"
              style={{
                height: `${bar.heightPx}px`,
                animationDelay: `${bar.delayMs}ms`,
              }}
            />
          ))}
        </span>
        <span className="text-xs font-medium text-neutral-700">
          2-min voice note → LinkedIn post + visual
        </span>
      </div>

      {/* Kinetic Headline */}
      <h1 className="serif-display text-balance text-[44px] sm:text-[54px] lg:text-[60px] xl:text-[66px] leading-[1.03] tracking-[-0.025em] text-[#111111]">
        You have plenty to say.
        <br />
        Stop{" "}
        <span className="relative inline-block">
          <em
            className="italic text-[#134E8E] inline-block"
            style={{
              opacity: isExiting ? 0 : 1,
              transform: isExiting ? "translateY(-8px)" : "translateY(0px)",
              transition: "opacity 230ms ease-out, transform 230ms ease-out",
            }}
          >
            {currentPhrase}
          </em>
          <svg
            key={phraseIdx}
            aria-hidden="true"
            viewBox="0 0 220 14"
            fill="none"
            className="absolute -bottom-1 left-0 w-full h-3 text-[#134E8E]/75 pointer-events-none"
          >
            <path
              d="M3 10.5C58 3.5 154 2.5 217 9.5"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              className="landing-ink-underline"
            />
          </svg>
        </span>
      </h1>

      {/* Value Prop Copy */}
      <p className="text-base sm:text-[17px] text-neutral-600 max-w-lg leading-relaxed">
        Talk for two minutes right after a call or on your morning walk.
        BrandToPost turns rough spoken thoughts into LinkedIn posts and visuals
        that sound unmistakably like you.
      </p>

      {/* CTA Row */}
      <div className="flex flex-wrap items-center gap-3.5 pt-1">
        <Link
          href="/login"
          className="group rounded-full bg-[#111111] hover:bg-[#134E8E] text-white px-7 py-3.5 text-sm font-medium transition-colors shadow-sm inline-flex items-center gap-2"
        >
          <span>Start writing by voice</span>
          <span className="inline-block transition-transform duration-200 group-hover:translate-x-1">
            →
          </span>
        </Link>
        <a
          href="#workspace"
          className="rounded-full bg-white hover:bg-neutral-50 text-[#111111] border border-neutral-200 px-5 py-3.5 text-sm font-medium transition-colors inline-flex items-center gap-1.5"
        >
          <span>Explore the workspace ↓</span>
        </a>
      </div>

      {/* Proof Strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-neutral-600 pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="text-emerald-600 font-semibold">✓</span>
          <span>Free browser voice capture</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-emerald-600 font-semibold">✓</span>
          <span>Trained on your real posts</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-emerald-600 font-semibold">✓</span>
          <span>0 AI clichés</span>
        </span>
      </div>
    </div>
  );
}
