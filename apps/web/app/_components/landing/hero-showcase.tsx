"use client";

import { useEffect, useState } from "react";

type StoryTabKey = "call" | "opinion" | "milestone";

interface StoryTabMeta {
  key: StoryTabKey;
  label: string;
}

const STORY_TABS: ReadonlyArray<StoryTabMeta> = [
  { key: "call", label: "After a sales call" },
  { key: "opinion", label: "Unpopular opinion" },
  { key: "milestone", label: "Product win" },
];

const NEXT_TAB: Record<StoryTabKey, StoryTabKey> = {
  call: "opinion",
  opinion: "milestone",
  milestone: "call",
};

const TOTAL_STEPS = 50;

const SPECTRUM_BAR_COUNT = 14;

interface StorySample {
  baseSeconds: number;
  spokenQuote: string;
  authorInitials: string;
  authorName: string;
  authorRole: string;
  hookLine: string;
  bodyParagraph1: string;
  bodyParagraph2: string;
  visualKind: "stone" | "notebook" | "cobalt-carousel";
  imageSrc?: string;
  imageAlt?: string;
  plateHeadline: string;
  reactions: string;
}

const STORIES: Record<StoryTabKey, StorySample> = {
  call: {
    baseSeconds: 82,
    spokenQuote:
      "He had 14 ChatGPT drafts sitting untouched. We switched him to a 90-second voice note after calls—and he booked 6 demos.",
    authorInitials: "AM",
    authorName: "Arjun Mehta",
    authorRole: "Founder · Building in B2B",
    hookLine:
      "A founder showed me 14 ChatGPT drafts sitting untouched in his folder.",
    bodyParagraph1:
      "Every single one opened with stiff corporate fluff he would never say out loud on a call.",
    bodyParagraph2:
      "We switched him to talking for 90 seconds right after sales calls. Two honest stories later, he booked 6 demos in 7 days.",
    visualKind: "stone",
    imageSrc: "/landing/still-life-stone.jpg",
    imageAlt:
      "Minimalist ceramic architectural blocks on travertine stone",
    plateHeadline: "14 AI drafts vs. 2 real call stories.",
    reactions: "84 reactions · 19 comments",
  },
  opinion: {
    baseSeconds: 106,
    spokenQuote:
      "We checked 20 founders posting daily from templates—17 lost reach. Two real stories beat seven borrowed hooks.",
    authorInitials: "ML",
    authorName: "Maya Lin",
    authorRole: "Operator · Product & GTM",
    hookLine:
      "Posting daily from viral templates is quietly hurting your reach.",
    bodyParagraph1:
      "Buyers spot borrowed hooks in half a second—so they scroll past before line three.",
    bodyParagraph2:
      "Two honest lessons from your real week beat seven safe templates every single month.",
    visualKind: "notebook",
    imageSrc: "/landing/still-life-dark-notebook.jpg",
    imageAlt:
      "Closed linen notebook and brass pen on dark charcoal slate",
    plateHeadline: "Two real lessons beat seven templates.",
    reactions: "142 reactions · 31 comments",
  },
  milestone: {
    baseSeconds: 68,
    spokenQuote:
      "We stopped making people pick a template before writing a word. Once the post comes first, the visual designs itself.",
    authorInitials: "SK",
    authorName: "Samira Khan",
    authorRole: "Co-founder · Product Lead",
    hookLine:
      "We stopped making people pick a template before writing a single word.",
    bodyParagraph1:
      "When you force a story into a Canva box first, both the writing and layout feel stiff.",
    bodyParagraph2:
      "Once your post is right, the 4:5 visual or swipeable carousel composes itself around your exact point.",
    visualKind: "cobalt-carousel",
    plateHeadline: "Write the truth first. Design second.",
    reactions: "118 reactions · 24 comments",
  },
};

function formatMmSs(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function HeroShowcase() {
  const [activeTab, setActiveTab] = useState<StoryTabKey>("call");
  const [step, setStep] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  useEffect(() => {
    if (isPaused) return;
    const id = window.setInterval(() => {
      setStep((prev) => {
        if (prev >= TOTAL_STEPS - 1) {
          setActiveTab((curr) => NEXT_TAB[curr]);
          return 0;
        }
        return prev + 1;
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [isPaused]);

  function handleSelectTab(next: StoryTabKey) {
    setActiveTab(next);
    setStep(0);
  }

  const story = STORIES[activeTab];
  const words = story.spokenQuote.split(" ");
  const isSpeaking = step < 34;
  const activeWordCount = isSpeaking
    ? Math.min(
        words.length,
        Math.max(1, Math.round(((step + 2) / 34) * words.length))
      )
    : words.length;

  const elapsedSec = story.baseSeconds + Math.floor((step * 120) / 1000);
  const progressPct = Math.min(100, ((step + 1) / TOTAL_STEPS) * 100);
  const conduitDotTopPct = ((step % 16) / 15) * 100;

  let stageLabel = "1 · Hearing your story…";
  let stageDotClass = "bg-sky-400 animate-pulse";
  if (step >= 17 && step < 32) {
    stageLabel = "2 · Shaping in your voice…";
    stageDotClass = "bg-indigo-400 animate-pulse";
  } else if (step >= 32) {
    stageLabel = "3 · Post + 4:5 visual ready ✓";
    stageDotClass = "bg-emerald-400";
  }

  return (
    <div
      className="relative max-w-[650px] mx-auto lg:ml-auto lg:mr-0 text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Subtle Pure-White Architectural Dot Grid Backdrop */}
      <div
        aria-hidden="true"
        className="absolute -inset-6 pointer-events-none"
        style={{
          backgroundImage:
            "radial-gradient(#CBD5E1 1.1px, transparent 1.1px)",
          backgroundSize: "22px 22px",
          maskImage:
            "radial-gradient(ellipse 75% 75% at 50% 50%, black 35%, transparent 80%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 75% 75% at 50% 50%, black 35%, transparent 80%)",
        }}
      />

      <div className="relative z-10">
        {/* Stage 1: Top Obsidian Live Voice Capture Pod */}
        <div className="rounded-2xl bg-[#111111] text-white px-4 sm:px-5 py-3.5 shadow-[0_18px_40px_-15px_rgba(0,0,0,0.28)] border border-neutral-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="orb-ai w-7 h-7 rounded-full flex items-center justify-center shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white/95" />
              </div>

              {/* 14-Bar Speech Spectrum */}
              <div
                className="flex items-center gap-[3px] h-6"
                aria-hidden="true"
              >
                {Array.from({ length: SPECTRUM_BAR_COUNT }, (_, idx) => {
                  const wave = isSpeaking
                    ? 7 + Math.round(Math.abs(Math.sin(step * 0.48 + idx * 0.65)) * 15)
                    : 5 + (idx % 3);
                  return (
                    <span
                      key={idx}
                      className="w-[2.5px] rounded-full bg-[#7FB3E8] inline-block"
                      style={{
                        height: `${wave}px`,
                        opacity: isSpeaking ? 0.95 : 0.45,
                        transition: "height 120ms ease-out, opacity 200ms ease",
                      }}
                    />
                  );
                })}
              </div>

              <span className="font-mono text-[11px] text-white/65 tabular-nums pl-1">
                {formatMmSs(elapsedSec)}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/95">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${stageDotClass}`} />
              <span>{stageLabel}</span>
            </div>
          </div>

          {/* Progressive Word-by-Word Karaoke Spoken Quote */}
          <p className="text-[12.5px] sm:text-[13px] leading-snug">
            <span className="text-white/60">“</span>
            {words.map((word, idx) => {
              let colorClass = "text-white/35";
              if (idx < activeWordCount - 1 || !isSpeaking) {
                colorClass = "text-white";
              } else if (idx === activeWordCount - 1) {
                colorClass = "text-[#93C5FD] font-medium";
              }
              return (
                <span
                  key={`${activeTab}-${idx}`}
                  className={`transition-colors duration-150 ${colorClass}`}
                >
                  {word}
                  {idx < words.length - 1 ? " " : ""}
                </span>
              );
            })}
            <span className={isSpeaking ? "text-white/35" : "text-white/75"}>
              ”
            </span>
          </p>
        </div>

        {/* Stage 2: 28px Animated Conduit Bridge (Zero Card Overlap) */}
        <div className="relative h-7 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="w-px h-full bg-neutral-200 relative overflow-hidden"
          >
            <span
              className="absolute left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#134E8E]"
              style={{
                top: `${conduitDotTopPct}%`,
                transition: "top 120ms linear",
              }}
            />
          </div>
          <span className="relative z-10 rounded-full bg-white border border-neutral-200 px-3 py-0.5 text-[10.5px] font-medium text-[#134E8E] shadow-2xs">
            Filler removed · My Brain applied · 0 AI clichés
          </span>
        </div>

        {/* Stage 3: Pure-White LinkedIn Post + Uncropped 4:5 Visual Card */}
        <div
          key={`hero-card-${activeTab}`}
          className="landing-card-swap rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.10)]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5 items-center">
            {/* Left Copy Column */}
            <div className="sm:col-span-7 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#111111] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    {story.authorInitials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#111111] truncate leading-tight">
                      {story.authorName}
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate">
                      {story.authorRole}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-[#0A66C2] bg-[#0A66C2]/10 px-2 py-0.5 rounded shrink-0">
                  in
                </span>
              </div>

              <div className="li-mobile-card text-[12.5px] sm:text-[13px] leading-[1.52] space-y-2">
                <p className="font-semibold text-[#111111]">{story.hookLine}</p>
                <p className="text-neutral-600">{story.bodyParagraph1}</p>
                <p className="text-neutral-600">{story.bodyParagraph2}</p>
              </div>

              <div className="pt-2 border-t border-neutral-200 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-neutral-500">{story.reactions}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-medium text-emerald-700 shrink-0">
                  Sounds like you ✓
                </span>
              </div>
            </div>

            {/* Right True 4:5 Uncropped Visual Plate */}
            <div className="sm:col-span-5">
              {story.visualKind === "cobalt-carousel" ? (
                <div className="aspect-[4/5] w-full rounded-xl bg-[#134E8E] text-white p-4 sm:p-5 flex flex-col justify-between shadow-inner">
                  <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-wider text-white/75">
                    <span>Field Notes</span>
                    <span>5 Slides</span>
                  </div>
                  <h3 className="serif-display text-[22px] sm:text-2xl leading-[1.08] text-balance">
                    {story.plateHeadline}
                  </h3>
                  <div className="pt-2.5 border-t border-white/20 flex items-center justify-between text-[10.5px] text-white/85">
                    <span>{story.authorName}</span>
                    <span>Swipe PDF →</span>
                  </div>
                </div>
              ) : (
                <div className="relative aspect-[4/5] w-full rounded-xl overflow-hidden border border-neutral-200">
                  <img
                    src={story.imageSrc}
                    alt={story.imageAlt ?? story.plateHeadline}
                    className="landing-photo-drift w-full h-full object-cover object-bottom"
                  />
                  <div
                    aria-hidden="true"
                    className={`absolute inset-0 ${
                      story.visualKind === "stone"
                        ? "bg-gradient-to-br from-white/90 via-white/35 to-transparent"
                        : "bg-gradient-to-br from-[#111111]/85 via-[#111111]/35 to-transparent"
                    }`}
                  />
                  <div className="absolute inset-0 p-4 flex flex-col justify-between">
                    <h3
                      className={`serif-display text-[21px] sm:text-[22px] leading-[1.08] text-balance ${
                        story.visualKind === "stone"
                          ? "text-[#111111]"
                          : "text-white"
                      }`}
                    >
                      {story.plateHeadline}
                    </h3>
                    <span
                      className={`text-[10.5px] font-medium ${
                        story.visualKind === "stone"
                          ? "text-neutral-700"
                          : "text-white/75"
                      }`}
                    >
                      {story.authorName}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Stage 4: Bottom Interactive Story Switcher Pills */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div
            className="flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Sample voice stories"
          >
            {STORY_TABS.map((tab) => {
              const isActive = tab.key === activeTab;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectTab(tab.key)}
                  className={`relative overflow-hidden rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border ${
                    isActive
                      ? "bg-white border-[#111111] text-[#111111] shadow-2xs"
                      : "bg-white border-neutral-200 text-neutral-600 hover:border-neutral-400 hover:text-[#111111]"
                  }`}
                >
                  <span className="relative z-10">{tab.label}</span>
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 h-[2px] bg-[#134E8E]"
                      style={{
                        width: `${progressPct}%`,
                        transition: isPaused ? "none" : "width 120ms linear",
                      }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <span className="text-[11px] text-neutral-400">
            {isPaused ? "Paused" : "Auto-playing · Hover to pause"}
          </span>
        </div>
      </div>
    </div>
  );
}
