"use client";

import { useEffect, useState } from "react";
import { SimProgressBar } from "./sim-progress-bar";

type InspSignalKey = "outliers" | "gems" | "top";

const SIGNAL_ORDER: ReadonlyArray<{
  key: InspSignalKey;
  label: string;
  dotColor: string;
}> = [
  { key: "outliers", label: "Outliers", dotColor: "bg-rose-500" },
  { key: "gems", label: "Hidden gems", dotColor: "bg-sky-500" },
  { key: "top", label: "Top performers", dotColor: "bg-amber-500" },
];

const NEXT_SIGNAL: Record<InspSignalKey, InspSignalKey> = {
  outliers: "gems",
  gems: "top",
  top: "outliers",
};

const INSP_TOPICS = ["All", "B2B SaaS", "Founder Growth", "Product & AI"] as const;

const SIGNAL_REMIX_PREVIEW: Record<
  InspSignalKey,
  {
    sourceAuthor: string;
    sourceMultiplier: string;
    skeletonNote: string;
    remixedDraft: string;
  }
> = {
  outliers: {
    sourceAuthor: "Elena Verna",
    sourceMultiplier: "4.8× outlier",
    skeletonNote: "Contrarian before/after hook + metric delta in line 2",
    remixedDraft:
      "“We deleted 4 onboarding steps on Tuesday instead of adding another product tour. Activation jumped 24% by Friday—using your Story Vault proof.”",
  },
  gems: {
    sourceAuthor: "Samira Khan",
    sourceMultiplier: "3.1× hidden gem",
    skeletonNote: "3-step diagnostic playbook + specific engineering fix",
    remixedDraft:
      "“3 checks we ran before touching a line of homepage code: 1. Read 6 lost-deal notes. 2. Cut 3 vague pricing tiers to 1. 3. Measured demo bookings (+38%).”",
  },
  top: {
    sourceAuthor: "Devon Brooks",
    sourceMultiplier: "3.6× top performer",
    skeletonNote: "Swipeable cover thesis + crisp pricing lesson",
    remixedDraft:
      "“Why 90-second post-call voice notes outperformed 14 untouched ChatGPT drafts—and booked 6 founder demos in 7 days.”",
  },
};

export function InspirationPanelShowcase() {
  const [signal, setSignal] = useState<InspSignalKey>("outliers");
  const [topic, setTopic] = useState<(typeof INSP_TOPICS)[number]>("All");
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [simTick, setSimTick] = useState<number>(0);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setSignal((prev) => NEXT_SIGNAL[prev]);
      setSimTick((t) => t + 1);
    }, 4600);
    return () => window.clearTimeout(timer);
  }, [signal, isPaused]);

  function selectSignal(next: InspSignalKey) {
    setSignal(next);
    setSimTick((t) => t + 1);
  }

  const remix = SIGNAL_REMIX_PREVIEW[signal];

  return (
    <div
      className="rounded-2xl border border-[#C2D7DC] bg-[#F6FBFB] shadow-[0_28px_80px_-34px_rgba(15,27,36,0.14)] overflow-hidden text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Row 1 Header */}
      <div className="px-6 py-4 border-b border-[#C2D7DC] bg-[#E1F0EC] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 flex-1 min-w-[220px]">
          <span className="text-[17px] font-semibold text-[#0F1B24] tracking-tight shrink-0">
            Inspiration
          </span>
          <div className="hidden sm:flex items-center gap-2 rounded-full bg-[#F6FBFB] border border-[#C2D7DC] px-3.5 py-1.5 text-xs text-[#5F7785] w-60">
            <span>Search posts or creators</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-xl border border-[#C2D7DC] bg-[#F6FBFB] font-medium text-[#0F1B24]">
            Last 30 days
          </span>
          <span className="px-3 py-1.5 rounded-xl border border-[#C2D7DC] bg-[#F6FBFB] font-medium text-[#0F1B24]">
            Highest Outlier
          </span>
          <span className="px-3 py-1.5 rounded-xl border border-[#C2D7DC] bg-[#F6FBFB] font-medium text-[#374E5C] inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#0D9488] shrink-0" />
            <span>Tracked (14/30)</span>
          </span>
        </div>
      </div>

      {/* Row 2 Topics & Auto-Simulating Signal Pills */}
      <div className="px-6 py-3 border-b border-[#C2D7DC] bg-[#EAF4F2] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {INSP_TOPICS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTopic(t)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                topic === t
                  ? "bg-[#0D9488] text-white border-[#0D9488]"
                  : "bg-[#F8FCFD] text-[#374E5C] border-[#C2D7DC] hover:border-[#0D9488]/60"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {SIGNAL_ORDER.map((item) => {
            const active = signal === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => selectSignal(item.key)}
                className={`relative overflow-hidden px-3 py-1 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? "bg-[#F8FCFD] border-[#0D9488] text-[#0F1B24] shadow-2xs"
                    : "bg-[#F8FCFD] border-[#C2D7DC] text-[#374E5C] hover:border-[#0D9488]/60"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${item.dotColor}`} />
                <span>{item.label}</span>
                {active ? (
                  <SimProgressBar
                    durationMs={4600}
                    paused={isPaused}
                    cycleKey={`insp-${signal}-${simTick}`}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Column Visual Creator Feed */}
      <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-5 bg-[#EAF4F2]">
        {/* Card 1: Compare-Card Media */}
        <div
          className={`rounded-xl border bg-[#F8FCFD] p-4 flex flex-col justify-between gap-4 transition-all duration-300 ${
            signal === "outliers"
              ? "border-[#0D9488] shadow-[0_18px_45px_-26px_rgba(13,148,136,0.30)]"
              : "border-[#C2D7DC]"
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#0F1B24]">
                  Elena Verna
                </div>
                <div className="text-[10.5px] text-[#5F7785]">
                  Growth Advisor
                </div>
              </div>
              <span className="text-[10.5px] font-mono text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                4.8× outlier
              </span>
            </div>

            <p className="text-xs text-[#374E5C] leading-relaxed">
              Most B2B teams add onboarding tooltips when activation drops. We
              deleted 4 steps instead.
            </p>

            {/* Compare-Card Visual */}
            <div className="rounded-xl bg-[#0F1B24] text-white p-3.5 space-y-2.5">
              <div className="serif-display text-lg leading-tight">
                Simplifying wins activation.
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-white/10 p-2.5">
                  <div className="text-[9px] font-mono uppercase text-white/65">
                    ✕ Old Way
                  </div>
                  <div className="text-[11px] font-semibold mt-0.5">
                    8-step signup
                  </div>
                </div>
                <div className="rounded-lg bg-[#EBF4F6] text-[#0F1B24] p-2.5">
                  <div className="text-[9px] font-mono uppercase text-[#0D9488] font-semibold">
                    ✓ New Way
                  </div>
                  <div className="text-[11px] font-semibold mt-0.5">
                    +24% activation
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#C2D7DC] flex items-center justify-between text-[11px]">
            <span className="text-[#5F7785]">1.4k reactions · 186 comments</span>
            <button
              type="button"
              onClick={() => selectSignal("outliers")}
              className="font-medium text-[#0D9488] hover:underline"
            >
              Remix structure →
            </button>
          </div>
        </div>

        {/* Card 2: Carousel-Preview Media */}
        <div
          className={`rounded-xl border bg-[#F8FCFD] p-4 flex flex-col justify-between gap-4 transition-all duration-300 ${
            signal === "top"
              ? "border-[#0D9488] shadow-[0_18px_45px_-26px_rgba(13,148,136,0.30)]"
              : "border-[#C2D7DC]"
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#0F1B24]">
                  Devon Brooks
                </div>
                <div className="text-[10.5px] text-[#5F7785]">
                  B2B Founder
                </div>
              </div>
              <span className="text-[10.5px] font-mono text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                3.6× outlier
              </span>
            </div>

            <p className="text-xs text-[#374E5C] leading-relaxed">
              Your pricing page shouldn’t feel like a math test. Here is what
              happened after cutting tiers:
            </p>

            {/* Luminous Ocean-Teal Carousel Cover (Zero Purple) */}
            <div className="rounded-xl bg-gradient-to-br from-[#0F766E] via-[#0D9488] to-[#0EA5E9] text-white p-4 min-h-[132px] flex flex-col justify-between">
              <div className="flex items-center justify-between text-[9.5px] font-mono uppercase opacity-85">
                <span>Field Notes</span>
                <span>6 Slides</span>
              </div>
              <div className="serif-display text-xl leading-[1.12]">
                Why we cut 3 pricing tiers down to 1
              </div>
              <div className="text-[10px] opacity-85 pt-2 border-t border-white/25 flex justify-between">
                <span>Devon Brooks</span>
                <span>Swipe PDF →</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#C2D7DC] flex items-center justify-between text-[11px]">
            <span className="text-[#5F7785]">930 reactions · 112 comments</span>
            <button
              type="button"
              onClick={() => selectSignal("top")}
              className="font-medium text-[#0D9488] hover:underline"
            >
              Remix structure →
            </button>
          </div>
        </div>

        {/* Card 3: Steps-Card Media */}
        <div
          className={`rounded-xl border bg-[#F8FCFD] p-4 flex flex-col justify-between gap-4 transition-all duration-300 ${
            signal === "gems"
              ? "border-[#0D9488] shadow-[0_18px_45px_-26px_rgba(13,148,136,0.30)]"
              : "border-[#C2D7DC]"
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#0F1B24]">
                  Samira Khan
                </div>
                <div className="text-[10.5px] text-[#5F7785]">
                  Engineering Lead
                </div>
              </div>
              <span className="text-[10.5px] font-mono text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                3.1× gem
              </span>
            </div>

            <p className="text-xs text-[#374E5C] leading-relaxed">
              Before spending 3 months on a redesign, run this 30-minute audit on
              your call recordings:
            </p>

            {/* Clean Studio Steps Plate */}
            <div className="rounded-xl bg-[#E1F0EC] border border-[#C2D7DC] p-3.5 space-y-2">
              <div className="font-mono text-[9px] uppercase tracking-wider text-[#0D9488] font-semibold">
                Playbook
              </div>
              <div className="serif-display text-lg leading-tight text-[#0F1B24]">
                3 fixes before rewriting your homepage
              </div>
              <div className="divide-y divide-[#C2D7DC] border-t border-[#C2D7DC] text-[11px]">
                <div className="py-1.5 flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-[#0D9488] text-white font-mono text-[9px] flex items-center justify-center shrink-0">
                    01
                  </span>
                  <span className="text-[#0F1B24]">Pull 6 lost-deal quotes</span>
                </div>
                <div className="py-1.5 flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-[#F43F5E] text-white font-mono text-[9px] flex items-center justify-center shrink-0">
                    02
                  </span>
                  <span className="text-[#0F1B24]">Rewrite top 4 objections</span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#C2D7DC] flex items-center justify-between text-[11px]">
            <span className="text-[#5F7785]">612 reactions · 74 comments</span>
            <button
              type="button"
              onClick={() => selectSignal("gems")}
              className="font-medium text-[#0D9488] hover:underline"
            >
              Remix structure →
            </button>
          </div>
        </div>
      </div>

      {/* Live Bottom 1-Click Structure Remix Preview */}
      <div
        key={`remix-${signal}`}
        className="landing-card-swap px-6 py-4 border-t border-[#C2D7DC] bg-[#E1F0EC] flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-mono uppercase tracking-wider text-[#0D9488] font-semibold">
              1-Click Structure Remix Preview
            </span>
            <span className="text-[#84A9B4]">·</span>
            <span className="text-[#374E5C]">
              From {remix.sourceAuthor} ({remix.sourceMultiplier}) ·{" "}
              {remix.skeletonNote}
            </span>
          </div>
          <p className="text-xs sm:text-[13.5px] font-medium text-[#0F1B24]">
            {remix.remixedDraft}
          </p>
        </div>
      </div>
    </div>
  );
}

type CreatorKey = "own" | "sahil" | "hormozi" | "katelyn";

const CREATOR_ORDER: ReadonlyArray<CreatorKey> = [
  "own",
  "sahil",
  "hormozi",
  "katelyn",
];

const NEXT_CREATOR: Record<CreatorKey, CreatorKey> = {
  own: "sahil",
  sahil: "hormozi",
  hormozi: "katelyn",
  katelyn: "own",
};

interface CreatorSpec {
  key: CreatorKey;
  name: string;
  initials: string;
  avatarBg: string;
  tag: string;
  url: string;
  sourceMeta: string;
  isDefault?: boolean;
  stats: {
    avgChars: string;
    rhythm: string;
    hookMax: string;
    clean: string;
  };
  hooks: [string, string];
  rhythmRules: [string, string];
  guardrails: [string, string];
  sample: string;
}

const CREATOR_SPECS: Record<CreatorKey, CreatorSpec> = {
  own: {
    key: "own",
    name: "Arjun Mehta",
    initials: "AM",
    avatarBg: "#111111",
    tag: "My own voice",
    url: "https://www.linkedin.com/in/arjunmehta",
    sourceMeta: "Trained on your 42 original posts",
    isDefault: true,
    stats: {
      avgChars: "680 chars",
      rhythm: "1–2 lines / block",
      hookMax: "≤ 145 chars",
      clean: "100% clean",
    },
    hooks: [
      "Open mid-story right inside a real customer call",
      "Pair line 1 observation with a concrete number in line 2",
    ],
    rhythmRules: [
      "Short conversational sentences—no throat-clearing",
      "White space every 1–2 lines for effortless mobile skimming",
    ],
    guardrails: [
      "Zero “In today’s fast-paced world” or corporate buzzwords",
      "Never fabricate metrics or stories not in My Brain",
    ],
    sample:
      "A founder showed me 14 ChatGPT drafts sitting untouched in his folder.\nEvery single one sounded like a press release.\n\nWe switched him to a 90-second voice note right after sales calls—and he booked 6 demos in 7 days.",
  },
  sahil: {
    key: "sahil",
    name: "Sahil Bloom",
    initials: "SB",
    avatarBg: "#0D9488",
    tag: "Cloned · High-clarity lists",
    url: "https://www.linkedin.com/in/sahilbloom",
    sourceMeta: "10 original posts analyzed · structure only",
    stats: {
      avgChars: "820 chars",
      rhythm: "Crisp numbered steps",
      hookMax: "≤ 120 chars",
      clean: "100% clean",
    },
    hooks: [
      "Open with a sharp contrast statement about high performers",
      "Bridge immediately into a numbered breakdown",
    ],
    rhythmRules: [
      "Symmetrical 1-line setups before each bulleted takeaway",
      "Clean closing 1-liner that summarizes the whole lesson",
    ],
    guardrails: [
      "Structure & pacing only—never copies Sahil’s personal facts",
      "Blocks fluff intros and stacked hashtag blocks",
    ],
    sample:
      "The sharpest founders I talk to don’t write faster.\nThey capture better—before the insight cools down.\n\n3 habits behind it:\n1. Record a 2-minute note right after tough calls.\n2. Ban generic templates.\n3. Let the finished story shape the visual.",
  },
  hormozi: {
    key: "hormozi",
    name: "Alex Hormozi",
    initials: "AH",
    avatarBg: "#7C2D12",
    tag: "Cloned · Direct & punchy",
    url: "https://www.linkedin.com/in/alexhormozi",
    sourceMeta: "10 original posts analyzed · structure only",
    stats: {
      avgChars: "540 chars",
      rhythm: "1-sentence punches",
      hookMax: "≤ 110 chars",
      clean: "100% clean",
    },
    hooks: [
      "Lead with a blunt observation buyers silently agree with",
      "Prove it in the very next line with hard numbers",
    ],
    rhythmRules: [
      "Short declarative sentences with high rhythm contrast",
      "Zero adjectives where a concrete number does the work",
    ],
    guardrails: [
      "Structure only—strictly anchored to your real Story Vault",
      "Blocks clickbait exaggeration and empty hype words",
    ],
    sample:
      "If your posts sound like AI, buyers scroll past.\n\nTalk for 90 seconds after your next sales call instead. One honest story beats ten polished templates—every time.",
  },
  katelyn: {
    key: "katelyn",
    name: "Katelyn Bourgoin",
    initials: "KB",
    avatarBg: "#0F766E",
    tag: "Cloned · Buyer psychology",
    url: "https://www.linkedin.com/in/katebour",
    sourceMeta: "10 original posts analyzed · structure only",
    stats: {
      avgChars: "760 chars",
      rhythm: "Hook -> Buyer shift",
      hookMax: "≤ 140 chars",
      clean: "100% clean",
    },
    hooks: [
      "Ask a crisp question about why buyers act counter-intuitively",
      "Ground the answer in one real product change",
    ],
    rhythmRules: [
      "Story hook -> buyer psychology insight -> actionable takeaway",
      "Warm, peer-to-peer operator tone",
    ],
    guardrails: [
      "Structure only—never borrows someone else’s case study",
      "Zero robotic transition phrases or corporate jargon",
    ],
    sample:
      "Why do buyers ignore polished company announcements yet DM founders after a messy, honest story?\n\nBecause people trust lived trade-offs. When we rewrote 4 homepage objections from real call recordings, demo bookings jumped 38%.",
  },
};

export function CreatorStylePanelShowcase() {
  const [activeKey, setActiveKey] = useState<CreatorKey>("own");
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [simTick, setSimTick] = useState<number>(0);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setActiveKey((prev) => NEXT_CREATOR[prev]);
      setSimTick((t) => t + 1);
    }, 4800);
    return () => window.clearTimeout(timer);
  }, [activeKey, isPaused]);

  function selectCreator(next: CreatorKey) {
    setActiveKey(next);
    setSimTick((t) => t + 1);
  }

  const spec = CREATOR_SPECS[activeKey];

  return (
    <div
      className="rounded-2xl border border-[#CBDCC7] bg-[#F6FBFB] shadow-[0_28px_80px_-34px_rgba(15,27,36,0.14)] overflow-hidden text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Top Header */}
      <div className="px-6 py-4 border-b border-[#CBDCC7] bg-[#E6EFE4] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[16px] font-semibold text-[#0F1B24]">
            Writing Styles
          </span>
          <span className="hidden sm:inline text-xs text-[#5F7785]">
            Pick your default voice or clone any creator’s exact structure
          </span>
        </div>
        <div className="text-xs text-[#5F7785]">
          Active voice:{" "}
          <span className="font-semibold text-[#0F1B24]">{spec.name}</span>
        </div>
      </div>

      {/* Clone URL Strip */}
      <div className="px-6 py-4 border-b border-[#CBDCC7] bg-[#E3EFE3] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex-1 flex items-center gap-2.5 bg-[#F8FCFD] border border-[#CBDCC7] rounded-lg px-3.5 py-2 text-xs">
          <span className="w-2 h-2 rounded-full bg-[#0D9488] shrink-0" />
          <span className="font-mono text-[#0F1B24] truncate">{spec.url}</span>
          <span className="ml-auto text-[11px] font-medium text-emerald-700 shrink-0">
            Compiled ✓
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-lg bg-[#F8FCFD] border border-[#CBDCC7] text-[#374E5C] font-medium">
            180 ICP Creators Pre-Cached ($0 instant)
          </span>
        </div>
      </div>

      {/* 2-Pane Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Creator Directory Rail */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#CBDCC7] p-4 space-y-4 bg-[#E3EFE3]">
          <div className="space-y-1">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F7785]">
              My Personal Voice
            </div>
            {(["own"] as const).map((key) => {
              const item = CREATOR_SPECS[key];
              const active = activeKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectCreator(key)}
                  className={`relative overflow-hidden w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? "bg-[#F8FCFD] border border-[#0D9488]/45 shadow-2xs"
                      : "hover:bg-[#D5E5D6]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                      style={{ backgroundColor: item.avatarBg }}
                    >
                      {item.initials}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F1B24] truncate">
                        {item.name}
                      </div>
                      <div className="text-[10.5px] text-[#5F7785] truncate">
                        {item.tag}
                      </div>
                    </div>
                  </div>
                  <span className="text-[9.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                    Default
                  </span>
                  {active ? (
                    <SimProgressBar
                      durationMs={4800}
                      paused={isPaused}
                      cycleKey={`cr-${activeKey}-${simTick}`}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F7785]">
              Cloned &amp; 180 ICP Creators
            </div>
            {CREATOR_ORDER.filter((k) => k !== "own").map((key) => {
              const item = CREATOR_SPECS[key];
              const active = activeKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectCreator(key)}
                  className={`relative overflow-hidden w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? "bg-[#F8FCFD] border border-[#0D9488]/45 shadow-2xs"
                      : "hover:bg-[#D5E5D6]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                      style={{ backgroundColor: item.avatarBg }}
                    >
                      {item.initials}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F1B24] truncate">
                        {item.name}
                      </div>
                      <div className="text-[10.5px] text-[#5F7785] truncate">
                        {item.tag}
                      </div>
                    </div>
                  </div>
                  {active ? (
                    <SimProgressBar
                      durationMs={4800}
                      paused={isPaused}
                      cycleKey={`cr-${activeKey}-${simTick}`}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Editorial Voice Spec Canvas */}
        <div className="lg:col-span-8 p-6 bg-[#F6FBFB]">
          <div key={activeKey} className="landing-card-swap space-y-5">
            {/* Identity Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <span
                  className="w-11 h-11 rounded-full text-white text-sm font-semibold flex items-center justify-center shrink-0"
                  style={{ backgroundColor: spec.avatarBg }}
                >
                  {spec.initials}
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="serif-display text-2xl font-medium text-[#0F1B24] leading-tight">
                      {spec.name}
                    </h3>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0D9488]/10 border border-[#0D9488]/25 px-2 py-0.5 text-[10px] font-mono text-[#0D9488]">
                      Voice DNA
                    </span>
                  </div>
                  <div className="text-xs text-[#5F7785]">
                    {spec.sourceMeta}
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Quantitative Mobile Layout Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[#CBDCC7]">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5F7785]">
                  Avg Post Length
                </div>
                <div className="font-mono text-sm font-semibold text-[#0F1B24] mt-1">
                  {spec.stats.avgChars}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5F7785]">
                  Mobile Rhythm
                </div>
                <div className="font-mono text-sm font-semibold text-[#0F1B24] mt-1">
                  {spec.stats.rhythm}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5F7785]">
                  Opening Hook
                </div>
                <div className="font-mono text-sm font-semibold text-[#0F1B24] mt-1">
                  {spec.stats.hookMax}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5F7785]">
                  Anti-Slop Lock
                </div>
                <div className="font-mono text-sm font-semibold text-emerald-700 mt-1">
                  {spec.stats.clean}
                </div>
              </div>
            </div>

            {/* 3-Column Voice Rules */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
              <div className="space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#5F7785]">
                  Opening Hooks
                </div>
                <ul className="space-y-1.5 text-[#374E5C] leading-relaxed">
                  {spec.hooks.map((h) => (
                    <li key={h} className="flex gap-1.5">
                      <span className="text-[#0D9488]">•</span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#5F7785]">
                  Body &amp; Rhythm
                </div>
                <ul className="space-y-1.5 text-[#374E5C] leading-relaxed">
                  {spec.rhythmRules.map((r) => (
                    <li key={r} className="flex gap-1.5">
                      <span className="text-[#0EA5E9]">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-rose-700">
                  Hard Guardrails
                </div>
                <ul className="space-y-1.5 text-[#374E5C] leading-relaxed">
                  {spec.guardrails.map((g) => (
                    <li key={g} className="flex gap-1.5">
                      <span className="text-[#E11D48]">✕</span>
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Live Sample Opening */}
            <div className="rounded-xl bg-[#E6EFE4] border border-[#CBDCC7] p-4 space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#5F7785]">
                Your Story Written in {spec.name}’s Structure
              </div>
              <p className="text-xs sm:text-[13px] text-[#0F1B24] whitespace-pre-line leading-relaxed">
                {spec.sample}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
