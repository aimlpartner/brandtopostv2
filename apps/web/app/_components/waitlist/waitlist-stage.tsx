"use client";

import { useEffect, useState } from "react";

type OutputFormat = "post" | "carousel" | "visual";

interface VoiceScenario {
  id: string;
  label: string;
  duration: string;
  accentColor: string;
  badgeColor: string;
  quoteLead: string;
  quoteHighlight: string;
  quoteTail: string;
  postHook: string;
  postBody: string;
  carouselTitle: string;
  carouselKicker: string;
  carouselGradient: string;
  visualImage: string;
  visualCaption: string;
  visualAccent: string;
}

const SCENARIOS: readonly VoiceScenario[] = [
  {
    id: "post-call",
    label: "Post-call insight",
    duration: "01:42",
    accentColor: "#2DD4BF",
    badgeColor: "#38BDF8",
    quoteLead:
      "We just finished onboarding a 40-person fintech team and noticed nobody opened the 18-page handbook—",
    quoteHighlight:
      "they only cared about the 3-minute voice walk-through we recorded right after kickoff.",
    quoteTail: " That single clip cut support tickets in half.",
    postHook: "Stop shipping 18-page onboarding docs nobody reads.",
    postBody:
      "Today we watched a 40-person team skip our entire PDF guide—and finish setup twice as fast using a 3-minute voice memo recorded right after their kickoff call. Clear spoken context beats polished static manuals every single time.",
    carouselKicker: "SLIDE 01 / 05 · FIELD NOTE",
    carouselTitle: "Why 3-minute voice memos beat 18-page playbooks.",
    carouselGradient: "from-[#0F766E] via-[#0D9488] to-[#0EA5E9]",
    visualImage: "/landing/morning-call-coffee.jpg",
    visualCaption:
      "Three minutes of honest context right after the call—zero polish required.",
    visualAccent: "#2DD4BF",
  },
  {
    id: "morning-walk",
    label: "Morning walk take",
    duration: "02:08",
    accentColor: "#FB7185",
    badgeColor: "#FBBF24",
    quoteLead:
      "Most founder content sounds identical because everyone opens a blank doc at 8am and writes for an algorithm. ",
    quoteHighlight:
      "Your sharpest point of view usually shows up mid-sentence when you are explaining a hard tradeoff out loud.",
    quoteTail: " Keep that rhythm—don't sanitize it into corporate prose.",
    postHook: "Blank docs flatten strong opinions.",
    postBody:
      "Your best writing rarely starts inside a text editor. It happens mid-sentence while you're explaining a tough product tradeoff on a walk. Keep the spoken rhythm intact—the edges are what make people trust the voice behind the screen.",
    carouselKicker: "SLIDE 01 / 06 · VOICE DNA",
    carouselTitle: "Never open a blank composer at 8 a.m. again.",
    carouselGradient: "from-[#E11D48] via-[#F43F5E] to-[#F59E0B]",
    visualImage: "/landing/still-life-stone.jpg",
    visualCaption:
      "Keep the sharpest line from your walk—cut the robotic filler forever.",
    visualAccent: "#FBBF24",
  },
  {
    id: "launch-story",
    label: "Launch story",
    duration: "01:55",
    accentColor: "#34D399",
    badgeColor: "#38BDF8",
    quoteLead:
      "We killed six dashboard widgets before launch day because every customer asked the exact same thing: ",
    quoteHighlight:
      "show me the finished post, let me tweak one word, and send it to my channels while I'm still in motion.",
    quoteTail: " Less control surface meant 3× faster shipping.",
    postHook: "We deleted six features 48 hours before launch.",
    postBody:
      "Nobody wanted another knob-filled AI studio. Every early customer asked for one quiet flow: speak for two minutes, inspect a draft that genuinely sounds like them, and queue it across their social channels without losing momentum.",
    carouselKicker: "SLIDE 01 / 04 · SHIPPING LOG",
    carouselTitle: "Six screens deleted. One studio workflow that sticks.",
    carouselGradient: "from-[#047857] via-[#10B981] to-[#0EA5E9]",
    visualImage: "/landing/ink-unspool.jpg",
    visualCaption:
      "Speak once. Ship written posts, carousels, and art-directed visuals together.",
    visualAccent: "#34D399",
  },
];

const EQ_BARS = [16, 28, 22, 36, 26, 40, 20, 34, 24, 38, 18, 30, 25, 35, 19, 27];

export function WaitlistStage() {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [format, setFormat] = useState<OutputFormat>("post");
  const [isPlaying, setIsPlaying] = useState(true);

  const scenario = SCENARIOS[scenarioIdx] ?? SCENARIOS[0]!;

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setFormat((prev) =>
        prev === "post" ? "carousel" : prev === "carousel" ? "visual" : "post"
      );
    }, 4800);
    return () => clearInterval(timer);
  }, [isPlaying]);

  return (
    <div
      id="live-preview"
      className="relative w-full max-w-6xl mx-auto rounded-[28px] bg-[#0B151E] text-[#F6FBFB] border border-white/10 shadow-[0_38px_90px_-28px_rgba(7,14,20,0.65)] overflow-hidden"
    >
      {/* Dynamic scenario glow wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          backgroundImage:
            scenarioIdx === 0
              ? "radial-gradient(circle at 16% 14%, rgba(45,212,191,0.18), transparent 42%), radial-gradient(circle at 88% 82%, rgba(14,165,233,0.16), transparent 44%)"
              : scenarioIdx === 1
                ? "radial-gradient(circle at 18% 16%, rgba(244,63,94,0.18), transparent 44%), radial-gradient(circle at 86% 84%, rgba(245,158,11,0.16), transparent 44%)"
                : "radial-gradient(circle at 18% 14%, rgba(16,185,129,0.18), transparent 44%), radial-gradient(circle at 86% 82%, rgba(56,189,248,0.16), transparent 44%)",
        }}
      />

      {/* Top scenario toolbar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 px-6 sm:px-8 py-5 border-b border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#8CB0BA] mr-2">
            Voice Prompt
          </span>
          {SCENARIOS.map((item, idx) => {
            const active = idx === scenarioIdx;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setScenarioIdx(idx);
                  setIsPlaying(true);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  active
                    ? "bg-white/12 text-white border border-white/20"
                    : "text-[#9BBAC4] hover:text-white hover:bg-white/5 border border-transparent"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setIsPlaying((prev) => !prev)}
          className="inline-flex items-center gap-2 text-[11px] font-mono text-[#BCE3E9] hover:text-white transition-colors cursor-pointer"
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: scenario.accentColor }}
          />
          <span>{isPlaying ? "Live synthesis · Pause" : "Paused · Resume"}</span>
        </button>
      </div>

      {/* Split Kinetic Stage */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Spoken Input & Highlighted Transcript */}
        <div className="lg:col-span-5 p-6 sm:p-8 lg:border-r border-b lg:border-b-0 border-white/10 flex flex-col justify-between gap-8">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#9DD3DB]">
                01 · Raw Spoken Signal
              </span>
              <span className="text-[11px] font-mono text-[#8CB0BA]">
                {scenario.duration} min
              </span>
            </div>

            {/* Interactive Acoustic Equalizer */}
            <div className="flex items-end gap-1.5 h-12 py-1" aria-hidden="true">
              {EQ_BARS.map((height, i) => (
                <span
                  key={i}
                  className={`flex-1 max-w-[10px] rounded-full transition-all duration-300 ${
                    isPlaying ? "waitlist-wave-bar" : ""
                  }`}
                  style={{
                    height: `${height}px`,
                    animationDelay: `${(i % 6) * 0.14}s`,
                    backgroundColor:
                      i % 3 === 0
                        ? scenario.accentColor
                        : i % 3 === 1
                          ? scenario.badgeColor
                          : "rgba(255,255,255,0.28)",
                  }}
                />
              ))}
            </div>

            <blockquote className="text-sm sm:text-[15px] leading-relaxed text-[#CDE2E8]">
              &ldquo;{scenario.quoteLead}
              <mark
                className="rounded px-1 py-0.5 text-[#070E14] font-medium"
                style={{ backgroundColor: scenario.accentColor }}
              >
                {scenario.quoteHighlight}
              </mark>
              {scenario.quoteTail}&rdquo;
            </blockquote>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10 text-[11px] font-mono text-[#8CB0BA]">
            <span>Filler removed · Tone preserved</span>
            <span style={{ color: scenario.accentColor }}>→ 3 ready formats</span>
          </div>
        </div>

        {/* Right: Multi-Format Live Morph Preview */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#9DD3DB]">
              02 · Distilled Studio Output
            </span>

            <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.05] p-1 border border-white/10">
              {(
                [
                  { id: "post", label: "Editorial Post" },
                  { id: "carousel", label: "Swipe Carousel" },
                  { id: "visual", label: "Visual Card" },
                ] as const
              ).map((tab) => {
                const active = format === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFormat(tab.id);
                      setIsPlaying(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                      active
                        ? "bg-white text-[#070E14]"
                        : "text-[#A7C4CE] hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Output Canvas */}
          <div className="min-h-[290px] flex items-center">
            {format === "post" ? (
              <div className="w-full rounded-2xl bg-white/[0.04] border border-white/10 p-6 sm:p-7 space-y-4">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span style={{ color: scenario.accentColor }}>
                    VOICE MATCH · 98% VERBATIM CADENCE
                  </span>
                  <span className="text-[#8CB0BA]">FEED · SOCIAL</span>
                </div>
                <h3 className="serif-display text-[28px] sm:text-[32px] leading-[1.12] pb-1 text-white">
                  {scenario.postHook}
                </h3>
                <p className="text-sm leading-relaxed text-[#CFE4EA]">
                  {scenario.postBody}
                </p>
                <div className="pt-3 flex items-center gap-5 text-[11px] font-mono text-[#8CB0BA]">
                  <span className="text-[#34D399]">✓ Zero clichés</span>
                  <span className="text-[#38BDF8]">✓ Hook verified</span>
                  <span className="text-[#FBBF24]">✓ Cross-channel fit</span>
                </div>
              </div>
            ) : format === "carousel" ? (
              <div className="w-full py-2 flex items-center justify-center">
                <div className="relative w-full max-w-[420px]">
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-4 top-3 bottom-3 rounded-2xl bg-gradient-to-br from-[#F59E0B]/70 to-[#F43F5E]/65 -rotate-3 -translate-x-4 opacity-70"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-4 top-3 bottom-3 rounded-2xl bg-gradient-to-br from-[#0EA5E9]/70 to-[#10B981]/65 rotate-3 translate-x-4 opacity-70"
                  />
                  <div
                    className={`relative rounded-2xl bg-gradient-to-br ${scenario.carouselGradient} p-7 shadow-2xl text-white`}
                  >
                    <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/85 mb-6">
                      {scenario.carouselKicker}
                    </div>
                    <h3 className="serif-display text-[30px] leading-[1.12] pb-2 text-white">
                      {scenario.carouselTitle}
                    </h3>
                    <div className="mt-7 pt-3 border-t border-white/25 flex items-center justify-between text-[11px] font-mono text-white/90">
                      <span>Export-ready vector deck</span>
                      <span>Swipe 01 →</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-full relative rounded-2xl overflow-hidden aspect-[16/9] bg-[#13222E]">
                <img
                  src={scenario.visualImage}
                  alt={scenario.visualCaption}
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#070E14]/95 via-[#070E14]/40 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <div
                    className="text-[10px] font-mono uppercase tracking-[0.18em] mb-1.5"
                    style={{ color: scenario.visualAccent }}
                  >
                    ART-DIRECTED VISUAL CARD
                  </div>
                  <p className="serif-display text-2xl sm:text-[28px] leading-[1.14] pb-1 text-white max-w-lg">
                    {scenario.visualCaption}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
