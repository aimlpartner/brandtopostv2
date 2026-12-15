"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const ROTATING_PHRASES: readonly [string, ...string[]] = [
  "staring at a blank box.",
  "sounding like ChatGPT.",
  "losing nights to Canva.",
  "letting call stories fade.",
];

const MINI_EQ_BARS: ReadonlyArray<{
  heightPx: number;
  delayMs: number;
  colorClass: string;
}> = [
  { heightPx: 6, delayMs: 0, colorClass: "bg-[#0D9488]" },
  { heightPx: 12, delayMs: 110, colorClass: "bg-[#0EA5E9]" },
  { heightPx: 14, delayMs: 190, colorClass: "bg-[#10B981]" },
  { heightPx: 10, delayMs: 70, colorClass: "bg-[#F59E0B]" },
  { heightPx: 12, delayMs: 240, colorClass: "bg-[#F43F5E]" },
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
    <div className="flex flex-col items-center text-center max-w-3xl mx-auto space-y-6">
      {/* Live Eyebrow */}
      <div className="inline-flex items-center gap-2.5 rounded-full bg-[#F6FBFB]/90 backdrop-blur-md border border-[#C2D7DC] px-4 py-1.5 shadow-[0_6px_20px_-8px_rgba(13,148,136,0.20)]">
        <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse shrink-0" />
        <span className="flex items-center gap-[2.5px] h-3.5" aria-hidden="true">
          {MINI_EQ_BARS.map((bar, idx) => (
            <span
              key={idx}
              className={`landing-wave-bar w-[2px] rounded-full inline-block ${bar.colorClass}`}
              style={{
                height: `${bar.heightPx}px`,
                animationDelay: `${bar.delayMs}ms`,
              }}
            />
          ))}
        </span>
        <span className="text-xs font-medium text-[#0F1B24]">
          2-min voice note → ready-to-ship posts + visuals
        </span>
      </div>

      {/* Centered Kinetic Display Headline */}
      <h1 className="serif-display text-balance text-[46px] sm:text-[62px] lg:text-[74px] leading-[1.12] tracking-[-0.025em] text-[#0F1B24]">
        You have plenty to say.
        <br />
        Stop{" "}
        <span className="relative inline-block">
          <em
            className="italic text-[#0D9488] inline-block pb-1"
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
            className="absolute -bottom-0.5 left-0 w-full h-3 pointer-events-none"
          >
            <defs>
              <linearGradient
                id="heroUnderlineGrad"
                x1="0"
                y1="7"
                x2="220"
                y2="7"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#0D9488" />
                <stop offset="35%" stopColor="#0EA5E9" />
                <stop offset="70%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#F43F5E" />
              </linearGradient>
            </defs>
            <path
              d="M3 10.5C58 3.5 154 2.5 217 9.5"
              stroke="url(#heroUnderlineGrad)"
              strokeWidth="2.8"
              strokeLinecap="round"
              className="landing-ink-underline"
            />
          </svg>
        </span>
      </h1>

      {/* Concise Value Prop */}
      <p className="max-w-lg mx-auto text-base sm:text-[17px] text-[#374E5C] leading-relaxed">
        Talk for two minutes. Turn rough thoughts into posts and visuals that
        sound like you.
      </p>

      {/* Centered CTA Row */}
      <div className="flex flex-wrap items-center justify-center gap-3.5 pt-1">
        <Link
          href="/login"
          className="group rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white px-8 py-3.5 text-sm font-semibold transition-all shadow-[0_14px_34px_-10px_rgba(13,148,136,0.52)] inline-flex items-center gap-2"
        >
          <span>Start writing by voice</span>
          <span className="inline-block transition-transform duration-200 group-hover:translate-x-1">
            →
          </span>
        </Link>
        <a
          href="#workspace"
          className="rounded-full bg-[#F6FBFB]/90 hover:bg-[#DFECEF] text-[#0F1B24] border border-[#C2D7DC] px-6 py-3.5 text-sm font-medium transition-colors inline-flex items-center gap-1.5"
        >
          <span>Explore the workspace ↓</span>
        </a>
      </div>

      {/* Clean Unboxed Proof Strip */}
      <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-xs font-medium text-[#4A6372] pt-1">
        <span>Free browser voice capture</span>
        <span aria-hidden="true" className="text-[#9AB4BE]">
          ·
        </span>
        <span>Trained on your real voice</span>
        <span aria-hidden="true" className="text-[#9AB4BE]">
          ·
        </span>
        <span>Zero AI clichés</span>
      </div>
    </div>
  );
}
