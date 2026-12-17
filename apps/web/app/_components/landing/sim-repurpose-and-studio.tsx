"use client";

import { useState } from "react";
import {
  OriginalPostBody,
  SafeAvatar,
  type RealCreatorStyleDto,
  type RealFeedPostDto,
} from "./real-feed-data";
import {
  SimBrowserFrame,
  SimCursor,
  useChoreographedSim,
  type SimStep,
} from "./sim-engine";

/* -------------------------------------------------------------------------- */
/* 1. REAL FAST FEED + 180-CREATOR STYLES + MULTI-FORMAT CAROUSEL (SEC 6)     */
/* -------------------------------------------------------------------------- */

const CAROUSEL_SLIDES = [
  {
    num: "1 / 4",
    kicker: "FIELD NOTES · PDF DECK",
    headline: "Customers don’t always need 20 more features.",
    body: "They need to understand how your product fixes the problem already on their desk.",
  },
  {
    num: "2 / 4",
    kicker: "SLIDE 02 · THE TRAP",
    headline: "Feature checklists confuse busy buyers.",
    body: "When every competitor lists the same 14 capabilities, buyers default to whoever explains the outcome clearest.",
  },
  {
    num: "3 / 4",
    kicker: "SLIDE 03 · THE FIX",
    headline: "Lead with the objection you heard on Tuesday.",
    body: "Pull the exact sentence a customer used on a call and answer it above the fold.",
  },
  {
    num: "4 / 4",
    kicker: "SLIDE 04 · TAKEAWAY",
    headline: "Clarity compounds across every channel.",
    body: "One recorded insight becomes a LinkedIn post, swipeable PDF deck, and email note in minutes.",
  },
] as const;

type RepTab = "inspiration" | "styles" | "formats";
type VisualFmt = "single" | "pdf_deck" | "text_only";

export function InspirationAndRepurposeSim({
  realFeedPosts,
  realCreators,
}: {
  realFeedPosts: ReadonlyArray<RealFeedPostDto>;
  realCreators: ReadonlyArray<RealCreatorStyleDto>;
}) {
  const [tab, setTab] = useState<RepTab>("inspiration");
  const [topicFilter, setTopicFilter] = useState<string>("All");
  const [signal, setSignal] = useState<"all" | "outliers">("all");
  const [creatorIdx, setCreatorIdx] = useState<number>(0);
  const [visualFmt, setVisualFmt] = useState<VisualFmt>("single");
  const [slideIdx, setSlideIdx] = useState<number>(0);

  const visibleCreators = realCreators.slice(0, 5);
  const activeCreator = visibleCreators[creatorIdx] ?? visibleCreators[0];
  const pickCreator = visibleCreators[2] ?? visibleCreators[1] ?? visibleCreators[0];

  const filteredPosts = realFeedPosts
    .filter((p) => (topicFilter === "All" ? true : p.topic === topicFilter))
    .filter((p) => (signal === "outliers" ? p.outlier >= 7 : true))
    .slice(0, 3);

  function resetAll() {
    setTab("inspiration");
    setTopicFilter("All");
    setSignal("all");
    setCreatorIdx(0);
    setVisualFmt("single");
    setSlideIdx(0);
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "rep-outliers",
      label: "Real fast feed",
      targetId: "rep-outliers",
      cursorLabel: "Filter 7×+ LinkedIn outliers",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1300,
      onEnter: () => {
        setTab("inspiration");
        setTopicFilter("All");
        setSignal("all");
      },
      onClick: () => setSignal("outliers"),
    },
    {
      id: "rep-remix",
      label: "Remix structure",
      targetId: "rep-remix-btn",
      cursorLabel: "Remix proven post structure",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1300,
      onEnter: () => setTab("inspiration"),
      onClick: () => {
        setTab("styles");
        setCreatorIdx(0);
      },
    },
    {
      id: "rep-style-pick",
      label: "180 Creators",
      targetId: "rep-style-pick-2",
      cursorLabel: `Clone ${pickCreator?.name ?? "creator"} cadence`,
      holdBeforeClickMs: 760,
      holdAfterClickMs: 2200,
      onEnter: () => setTab("styles"),
      onClick: () => setCreatorIdx(Math.min(2, visibleCreators.length - 1)),
    },
    {
      id: "rep-tab-format",
      label: "Switch format",
      targetId: "rep-tab-format",
      cursorLabel: "Open Multi-Format Preview",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 900,
      onClick: () => {
        setTab("formats");
        setVisualFmt("single");
        setSlideIdx(0);
      },
    },
    {
      id: "rep-vis-pdf",
      label: "PDF Carousel",
      targetId: "rep-vis-pdf",
      cursorLabel: "Convert to Multi-Slide PDF",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1100,
      onEnter: () => setTab("formats"),
      onClick: () => {
        setVisualFmt("pdf_deck");
        setSlideIdx(0);
      },
    },
    {
      id: "rep-slide-next",
      label: "Swipe slides",
      targetId: "rep-slide-next",
      cursorLabel: "Preview next carousel slide",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 2100,
      onEnter: () => {
        setTab("formats");
        setVisualFmt("pdf_deck");
      },
      onClick: () =>
        setSlideIdx((prev) => (prev + 1) % CAROUSEL_SLIDES.length),
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });
  const currentSlide = CAROUSEL_SLIDES[slideIdx] ?? CAROUSEL_SLIDES[0];

  const urlPath =
    tab === "inspiration"
      ? "inspiration"
      : tab === "styles"
        ? "styles"
        : "posts?format=carousel";

  return (
    <SimBrowserFrame
      urlPath={urlPath}
      surface="on-white"
      steps={steps}
      activeStepIdx={sim.stepIdx}
      isPaused={sim.isPaused}
      userPaused={sim.userPaused}
      onJumpStep={sim.jumpToStep}
      onResume={sim.resumeDemo}
      onReplay={sim.replayDemo}
      stageRef={sim.stageRef}
      stageHandlers={sim.stageHandlers}
      minHeightClass="min-h-[610px]"
      cursorSlot={
        <SimCursor
          cursor={sim.cursor}
          phase={sim.phase}
          ripple={sim.ripple}
          label={sim.activeCursorLabel}
          hidden={sim.isPaused || sim.reducedMotion}
        />
      }
    >
      {/* Top Switcher Bar */}
      <div className="min-h-14 px-5 sm:px-6 py-2.5 border-b border-[#E2E8F0] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
            {tab === "inspiration"
              ? "Inspiration · Fast Feed"
              : tab === "styles"
                ? "Writing Styles"
                : "Format & Visual Studio"}
          </span>
          <div className="inline-flex flex-wrap bg-[#EEF4FF] p-0.5 rounded-lg border border-[#D9E4F7]">
            <button
              type="button"
              onClick={() => setTab("inspiration")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                tab === "inspiration"
                  ? "bg-[#0562EF] text-white"
                  : "text-[#334155]"
              }`}
            >
              Real Fast Feed (60)
            </button>
            <button
              type="button"
              onClick={() => setTab("styles")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                tab === "styles"
                  ? "bg-[#0562EF] text-white"
                  : "text-[#334155]"
              }`}
            >
              Writing Styles (180 Creators)
            </button>
            <button
              type="button"
              data-sim-target="rep-tab-format"
              onClick={() => setTab("formats")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                tab === "formats"
                  ? "bg-[#0562EF] text-white"
                  : "text-[#334155]"
              } ${sim.activeTargetId === "rep-tab-format" ? "sim-target-active" : ""}`}
            >
              Format &amp; Carousel
            </button>
          </div>
        </div>
        <span className="hidden lg:inline text-xs text-[#64748B]">
          Live LinkedIn outliers &amp; real compiled creator structures
        </span>
      </div>

      {/* TAB 1: REAL FAST FEED INSPIRATION */}
      {tab === "inspiration" ? (
        <div className="flex-1 flex flex-col sim-pop-in bg-[#FFFFFF]">
          <div className="px-5 sm:px-6 py-3 border-b border-[#E2E8F0] bg-[#F7F9FC] flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                "All",
                "Artificial Intelligence",
                "Business Strategy",
                "Marketing",
              ].map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setTopicFilter(topic)}
                  className={`px-2.5 py-1 rounded-full border text-[11.5px] font-medium transition-colors cursor-pointer ${
                    topicFilter === topic
                      ? "bg-[#0562EF] text-white border-[#0562EF]"
                      : "bg-white text-[#334155] border-[#E2E8F0] hover:border-[#0562EF]"
                  }`}
                >
                  {topic}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-sim-target="rep-outliers"
                onClick={() =>
                  setSignal((s) => (s === "outliers" ? "all" : "outliers"))
                }
                className={`px-3 py-1 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  signal === "outliers"
                    ? "bg-[#0A0A0A] text-white border-[#0A0A0A]"
                    : "bg-white text-[#334155] border-[#E2E8F0]"
                } ${sim.activeTargetId === "rep-outliers" ? "sim-target-active" : ""}`}
              >
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                <span>Outliers (7×+)</span>
              </button>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#E2E8F0] bg-white text-[#334155] font-medium">
                <span className="w-2 h-2 rounded-full bg-[#0562EF]" />
                <span>Live Seed · 60 Posts</span>
              </span>
            </div>
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
            {filteredPosts.map((post, idx) => (
              <article
                key={post.id}
                className={`rounded-2xl bg-[#FFFFFF] border overflow-hidden flex flex-col justify-between transition-all ${
                  idx === 0 && signal === "outliers"
                    ? "border-[#0562EF] shadow-[0_14px_38px_-20px_rgba(5,98,239,0.28)]"
                    : "border-[#E2E8F0]"
                }`}
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SafeAvatar
                        src={post.avatar}
                        name={post.author}
                        sizeClass="w-9 h-9"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#0A0A0A] truncate leading-tight">
                          {post.author}
                        </div>
                        <div className="text-[10.5px] text-[#64748B] truncate mt-0.5">
                          {post.role} · {post.dateLabel}
                        </div>
                      </div>
                    </div>
                    <span className="w-5 h-5 rounded bg-[#0562EF] text-white flex items-center justify-center shrink-0 text-[10px] font-bold">
                      in
                    </span>
                  </div>

                  <OriginalPostBody
                    fullText={post.full}
                    mediaImg={
                      post.mediaKind === "candid-photo"
                        ? post.mediaImg
                        : undefined
                    }
                    author={post.author}
                    textClampWithPhoto="line-clamp-6"
                    textClampTextOnly="line-clamp-12"
                    photoHeightClass="h-44"
                  />
                </div>

                <div>
                  <div className="px-4 py-2 flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className="font-medium text-[#334155]">
                      {post.likes.toLocaleString()} reactions
                    </span>
                    <span>
                      {post.comments.toLocaleString()} comments · {post.reposts}{" "}
                      reposts
                    </span>
                  </div>
                  <div className="px-4 py-2.5 border-t border-[#E2E8F0] bg-[#F7F9FC]/60 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[10.5px] font-semibold text-[#0562EF] bg-[#EEF4FF] border border-[#D9E4F7] px-2 py-0.5 rounded-full shrink-0">
                        {post.outlier.toFixed(1)}×
                      </span>
                      <span className="text-[#64748B] truncate">
                        {post.topic}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-sim-target={idx === 0 ? "rep-remix-btn" : undefined}
                      onClick={() => setTab("styles")}
                      className={`font-semibold text-[#0562EF] hover:underline px-1.5 py-0.5 rounded shrink-0 cursor-pointer ${
                        idx === 0 && sim.activeTargetId === "rep-remix-btn"
                          ? "sim-target-active bg-[#EEF4FF]"
                          : ""
                      }`}
                    >
                      Remix →
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {/* TAB 2: REAL 180-CREATOR WRITING STYLES */}
      {tab === "styles" && activeCreator ? (
        <div className="flex-1 flex flex-col sim-pop-in bg-[#FFFFFF]">
          <div className="px-5 sm:px-6 py-3.5 border-b border-[#E2E8F0] bg-[#F7F9FC] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex-1 min-w-[220px] flex items-center gap-2 bg-white border border-[#E2E8F0] rounded-lg px-3 py-2">
              <span className="w-2 h-2 rounded-full bg-[#0562EF]" />
              <span className="font-mono text-[#0A0A0A] truncate">
                {activeCreator.sourceUrl}
              </span>
              <span className="ml-auto text-emerald-700 font-medium shrink-0">
                VoiceProfile v6 ✓
              </span>
            </div>
            <span className="px-3 py-1.5 rounded-lg bg-[#EEF4FF] border border-[#D9E4F7] font-medium text-[#0562EF]">
              180 Real ICP Creators Pre-Compiled
            </span>
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] px-1">
                Real Compiled Creators (Pick Any)
              </div>
              {visibleCreators.map((c, idx) => {
                const active = creatorIdx === idx;
                const targetId = `rep-style-pick-${idx}`;
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-sim-target={targetId}
                    onClick={() => setCreatorIdx(idx)}
                    className={`w-full text-left px-3 py-2 rounded-xl border flex items-center gap-2.5 transition-colors cursor-pointer ${
                      active
                        ? "bg-[#EEF4FF] border-[#0562EF] shadow-2xs"
                        : "bg-white border-[#E2E8F0] hover:bg-[#F7F9FC]"
                    } ${sim.activeTargetId === targetId ? "sim-target-active" : ""}`}
                  >
                    <SafeAvatar
                      src={c.avatarUrl}
                      name={c.name}
                      initials={c.initials}
                      bg={c.avatarBg}
                      sizeClass="w-8 h-8"
                      textClass="text-[10px]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0A0A0A] truncate">
                        {c.name}
                      </div>
                      <div className="text-[10.5px] text-[#64748B] truncate">
                        {c.shortTag}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 rounded-2xl bg-[#F7F9FC] border border-[#E2E8F0] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <SafeAvatar
                    src={activeCreator.avatarUrl}
                    name={activeCreator.name}
                    initials={activeCreator.initials}
                    bg={activeCreator.avatarBg}
                    sizeClass="w-11 h-11"
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl font-semibold text-[#0A0A0A] leading-tight">
                      {activeCreator.name}
                    </h3>
                    <p className="text-xs text-[#64748B] truncate">
                      {activeCreator.headline}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#0A0A0A] text-white px-3 py-1 font-mono text-[10.5px] shrink-0">
                  🔒 Facts: yours only
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-[#E2E8F0] text-xs">
                <div>
                  <div className="text-[10px] uppercase text-[#64748B]">
                    Avg Length
                  </div>
                  <div className="font-mono font-semibold text-[#0A0A0A] mt-0.5">
                    {activeCreator.avgChars.toLocaleString()} chars
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#64748B]">
                    1-Line Pacing
                  </div>
                  <div className="font-mono font-semibold text-[#0A0A0A] mt-0.5">
                    {activeCreator.oneLinePct}% lines
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#64748B]">
                    Hook Max
                  </div>
                  <div className="font-mono font-semibold text-[#0562EF] mt-0.5">
                    ≤ {activeCreator.hookMaxChars}ch
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#64748B]">
                    Posts Analyzed
                  </div>
                  <div className="font-mono font-semibold text-emerald-700 mt-0.5">
                    {activeCreator.postsAnalyzedCount} real posts
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#0562EF]">
                    Compiled Signature Moves
                  </div>
                  <ul className="space-y-1 text-[#334155]">
                    {activeCreator.signatureMoves.slice(0, 2).map((mv) => (
                      <li key={mv} className="flex gap-1.5 leading-snug">
                        <span className="text-[#0562EF]">•</span>
                        <span>{mv}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
                    Hard Guardrails
                  </div>
                  <ul className="space-y-1 text-[#334155]">
                    {activeCreator.hardRules.slice(0, 2).map((rule) => (
                      <li key={rule} className="flex gap-1.5 leading-snug">
                        <span className="text-rose-600">✕</span>
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-[#E2E8F0] p-4 text-xs leading-relaxed text-[#0A0A0A] whitespace-pre-line">
                {activeCreator.samplePost.length > 310
                  ? `${activeCreator.samplePost.slice(0, 310).trimEnd()}…`
                  : activeCreator.samplePost}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 3: FORMAT & CAROUSEL SWITCHER */}
      {tab === "formats" ? (
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 items-start sim-pop-in bg-[#FFFFFF]">
          {/* Left: Exact Posts Studio Visual Picker Popover */}
          <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F7F9FC] text-xs font-semibold text-[#0A0A0A]">
              Visual &amp; Format Picker
            </div>
            <div className="divide-y divide-[#E2E8F0]">
              {[
                {
                  key: "single" as const,
                  label: "Single Visual (AI Art-Directed)",
                  desc: "Clean 4:5 editorial still-life, ink sketch, or vector plate",
                },
                {
                  key: "pdf_deck" as const,
                  label: "Multi-Slide PDF (Carousel)",
                  desc: "Swipeable searchable LinkedIn vector PDF deck locked to brand fonts",
                  target: "rep-vis-pdf",
                },
                {
                  key: "text_only" as const,
                  label: "Text only",
                  desc: "Plain words with crisp mobile pacing — zero filler graphics",
                },
              ].map((opt) => {
                const selected = visualFmt === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    data-sim-target={opt.target}
                    onClick={() => setVisualFmt(opt.key)}
                    className={`w-full px-4 py-3 text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                      selected ? "bg-[#EEF4FF]" : "hover:bg-[#F7F9FC]"
                    } ${opt.target && sim.activeTargetId === opt.target ? "sim-target-active" : ""}`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#0A0A0A]">
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        {opt.desc}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#0562EF]">
                      {selected ? "✓" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Live LinkedIn Mobile Preview */}
          <div className="lg:col-span-7">
            <div className="li-mobile-card bg-white border border-[#E0DFDC] rounded-xl overflow-hidden shadow-sm max-w-lg mx-auto">
              <div className="px-4 pt-3.5 pb-2.5 flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white text-xs font-semibold flex items-center justify-center">
                  AM
                </span>
                <div>
                  <div className="text-[13.5px] font-semibold text-[#000000e6]">
                    Arjun Mehta · 1st
                  </div>
                  <div className="text-[11.5px] text-[#00000099]">
                    Managing Partner @ Northstar · 1h · 🌐
                  </div>
                </div>
              </div>
              <div className="px-4 pb-3 text-[13px] leading-[1.45] text-[#000000e6]">
                Customers rarely ask for 20 more features. They want clarity on
                the problem slowing them down right now.
              </div>

              {visualFmt === "single" ? (
                <div className="border-y border-[#E0DFDC] bg-[#FAF7F2]">
                  <div className="h-36 overflow-hidden">
                    <img
                      src="/landing/still-life-stone.jpg"
                      alt="Northstar Consulting editorial visual"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                  <div className="px-5 py-4 flex items-end justify-between gap-4 border-t border-[#E6DFD3]">
                    <div
                      style={{
                        fontFamily:
                          'var(--font-instrument-serif), Georgia, "Times New Roman", serif',
                      }}
                      className="text-[24px] sm:text-[27px] text-[#1C1917] leading-[1.08] max-w-[78%]"
                    >
                      Clarity beats a longer feature list.
                    </div>
                    <span className="text-[10.5px] text-[#78716C] shrink-0">
                      Northstar
                    </span>
                  </div>
                </div>
              ) : null}

              {visualFmt === "pdf_deck" ? (
                <div className="relative h-56 border-y border-[#E0DFDC] bg-[#F7F3EB] text-[#19332A] p-6 flex flex-col justify-between sim-pop-in">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.14em] text-[#5C6E66]">
                    <span className="font-semibold">{currentSlide.kicker}</span>
                    <span style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
                      {currentSlide.num}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <div className="w-7 h-[2px] bg-[#B45338]" />
                    <h4
                      style={{
                        fontFamily:
                          'var(--font-instrument-serif), Georgia, "Times New Roman", serif',
                      }}
                      className="text-[28px] sm:text-[32px] font-normal leading-[1.08] text-[#19332A]"
                    >
                      {currentSlide.headline}
                    </h4>
                    <p
                      style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                      className="text-xs sm:text-[13px] text-[#4A5E55] leading-relaxed"
                    >
                      {currentSlide.body}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#E2D9C8]">
                    <div className="flex items-center gap-1.5">
                      {CAROUSEL_SLIDES.map((s, idx) => (
                        <button
                          key={s.num}
                          type="button"
                          onClick={() => setSlideIdx(idx)}
                          aria-label={`Slide ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === slideIdx
                              ? "w-5 bg-[#19332A]"
                              : "w-1.5 bg-[#19332A]/25"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSlideIdx(
                            (prev) =>
                              (prev - 1 + CAROUSEL_SLIDES.length) %
                              CAROUSEL_SLIDES.length
                          )
                        }
                        className="w-7 h-7 rounded-full border border-[#19332A]/25 hover:bg-[#19332A]/10 text-[#19332A] text-xs flex items-center justify-center cursor-pointer"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        data-sim-target="rep-slide-next"
                        onClick={() =>
                          setSlideIdx(
                            (prev) => (prev + 1) % CAROUSEL_SLIDES.length
                          )
                        }
                        className={`w-7 h-7 rounded-full bg-[#19332A] text-[#F7F3EB] font-bold text-xs flex items-center justify-center cursor-pointer ${
                          sim.activeTargetId === "rep-slide-next"
                            ? "sim-target-active"
                            : ""
                        }`}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {visualFmt === "text_only" ? (
                <div className="px-4 pb-4 text-[13px] leading-[1.5] text-[#000000cc] space-y-2 border-b border-[#EBEBEB]">
                  <p>
                    Before building the next roadmap item, ask your last three
                    buyers how they explain your service to a peer.
                  </p>
                  <p>Fix that one sentence first.</p>
                </div>
              ) : null}

              <div className="px-2 py-2 grid grid-cols-4 text-[#00000099] text-[11px] font-semibold text-center">
                <div>Like</div>
                <div>Comment</div>
                <div>Repost</div>
                <div>Send</div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </SimBrowserFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. POSTS STUDIO + ANTI-SLOP EDITOR MODAL (SECTION 7, #studio)              */
/* -------------------------------------------------------------------------- */

const DIRTY_DRAFT = `In today's fast-paced world, clarity is a true game-changer for B2B service firms.

We rewrote 4 homepage objections directly from 6 client calls—and demo bookings jumped 38% in two weeks.

Read our full breakdown at https://northstar.co/clarity-sprint`;

const CLEAN_DRAFT = `Most B2B service firms don't have a traffic problem. They have a clarity problem.

We rewrote 4 homepage objections directly from 6 real client calls—and demo bookings jumped 38% in two weeks.

Same offer. Plain English. Zero extra ad spend.`;

export function PostsStudioSim() {
  const [topic, setTopic] = useState<string>("");
  const [proof, setProof] = useState<string>("");
  const [mentionBrand, setMentionBrand] = useState<boolean>(false);
  const [genState, setGenState] = useState<"idle" | "generating" | "ready">(
    "idle"
  );
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const [draftCleaned, setDraftCleaned] = useState<boolean>(false);
  const [firstComment, setFirstComment] = useState<string>("");
  const [toast, setToast] = useState<string | null>(null);

  function resetAll() {
    setTopic("");
    setProof("");
    setMentionBrand(false);
    setGenState("idle");
    setEditorOpen(false);
    setDraftCleaned(false);
    setFirstComment("");
    setToast(null);
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "ps-idea",
      label: "Pick idea",
      targetId: "ps-idea-1",
      cursorLabel: "Load grounded brand idea",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1100,
      onEnter: () => {
        setEditorOpen(false);
        setToast(null);
      },
      onClick: () => {
        setTopic("Why clarity beats adding 20 more features");
        setProof("+38% demo bookings from 6 client calls");
      },
    },
    {
      id: "ps-brand",
      label: "Weave brand",
      targetId: "ps-mention-brand",
      cursorLabel: "Enable subtle company weave",
      holdBeforeClickMs: 680,
      holdAfterClickMs: 950,
      onClick: () => setMentionBrand(true),
    },
    {
      id: "ps-generate",
      label: "Generate post",
      targetId: "ps-generate",
      cursorLabel: "Generate copy + 4:5 visual",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 1950,
      onClick: () => {
        setGenState("generating");
        window.setTimeout(() => {
          setGenState("ready");
        }, 720);
      },
    },
    {
      id: "ps-edit",
      label: "Inspect linter",
      targetId: "ps-edit-copy",
      cursorLabel: "Open Post Editor & Anti-Slop",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1550,
      onEnter: () => setGenState("ready"),
      onClick: () => {
        setDraftCleaned(false);
        setFirstComment("");
        setEditorOpen(true);
      },
    },
    {
      id: "ps-clean",
      label: "Auto-clean",
      targetId: "ps-autoclean",
      cursorLabel: "Strip clichés & move link",
      holdBeforeClickMs: 800,
      holdAfterClickMs: 1550,
      onEnter: () => setEditorOpen(true),
      onClick: () => {
        setDraftCleaned(true);
        setFirstComment(
          "Full clarity sprint breakdown here: https://northstar.co/clarity-sprint"
        );
      },
    },
    {
      id: "ps-save",
      label: "Save clean draft",
      targetId: "ps-save-edit",
      cursorLabel: "Save clean post",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 2300,
      onEnter: () => {
        setEditorOpen(true);
        setDraftCleaned(true);
      },
      onClick: () => {
        setEditorOpen(false);
        setToast("Cleaned AI clichés, formatting & links");
      },
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });
  const bodyDisplay = draftCleaned ? CLEAN_DRAFT : DIRTY_DRAFT;

  return (
    <SimBrowserFrame
      urlPath="posts"
      surface="on-white"
      steps={steps}
      activeStepIdx={sim.stepIdx}
      isPaused={sim.isPaused}
      userPaused={sim.userPaused}
      onJumpStep={sim.jumpToStep}
      onResume={sim.resumeDemo}
      onReplay={sim.replayDemo}
      stageRef={sim.stageRef}
      stageHandlers={sim.stageHandlers}
      minHeightClass="min-h-[620px]"
      cursorSlot={
        <SimCursor
          cursor={sim.cursor}
          phase={sim.phase}
          ripple={sim.ripple}
          label={sim.activeCursorLabel}
          hidden={sim.isPaused || sim.reducedMotion}
        />
      }
    >
      {/* Authentic Posts Studio Header */}
      <div className="h-14 px-5 sm:px-6 border-b border-[#E2E8F0] bg-[#FFFFFF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-5">
          <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
            Posts
          </span>
          <div className="flex items-center gap-4 text-xs">
            <span className="font-semibold text-[#0562EF] border-b-2 border-[#0562EF] pb-0.5">
              All (2)
            </span>
            <span className="text-[#64748B]">Drafts</span>
            <span className="text-[#64748B]">Planned</span>
            <span className="text-[#64748B]">Scheduled</span>
          </div>
        </div>
        <span className="hidden sm:inline text-xs font-medium text-[#334155]">
          Record 2-min voice note →
        </span>
      </div>

      {/* Main Composer + LinkedIn Mobile Feed */}
      <div className="flex-1 px-5 sm:px-7 py-5 space-y-6 relative bg-[#FFFFFF]">
        {/* OPEN FULL-WIDTH COMPOSER */}
        <div className="pb-5 border-b border-[#E2E8F0] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-[13px] font-semibold text-[#0A0A0A]">
                New post
              </span>
              <div className="inline-flex bg-[#EEF4FF] p-0.5 rounded-lg text-xs border border-[#D9E4F7]">
                <span className="px-2.5 py-1 rounded-md bg-[#0562EF] text-white font-medium">
                  Guided (AI)
                </span>
                <span className="px-2.5 py-1 text-[#334155] font-medium">
                  Write Manually
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[#64748B] text-[11px]">
                Ideas for Northstar:
              </span>
              <button
                type="button"
                data-sim-target="ps-idea-1"
                onClick={() => {
                  setTopic("Why clarity beats adding 20 more features");
                  setProof("+38% demo bookings from 6 client calls");
                }}
                className={`px-2.5 py-1 rounded-full text-xs transition-colors cursor-pointer ${
                  topic
                    ? "bg-[#0562EF] text-white font-medium"
                    : "bg-[#EEF4FF] text-[#334155] hover:text-[#0562EF]"
                } ${sim.activeTargetId === "ps-idea-1" ? "sim-target-active" : ""}`}
              >
                Why clarity beats feature lists
              </button>
              <span className="hidden sm:inline px-2.5 py-1 rounded-full bg-[#F7F9FC] border border-[#E2E8F0] text-[#334155] text-xs">
                Client objection teardown
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
            <div className="lg:col-span-2">
              <div className="text-[11px] font-medium text-[#64748B] mb-1">
                Post type
              </div>
              <div className="clean-input rounded-lg px-3 py-2 text-xs text-[#0A0A0A] flex items-center justify-between">
                <span>Story / Lesson</span>
                <span className="text-[#64748B]">▾</span>
              </div>
            </div>
            <div className="lg:col-span-5">
              <div className="text-[11px] font-medium text-[#64748B] mb-1">
                Topic or core point
              </div>
              <input
                type="text"
                readOnly
                value={topic}
                placeholder="What happened or what do you want to say?"
                className="clean-input w-full rounded-lg px-3 py-2 text-xs text-[#0A0A0A] placeholder:text-[#64748B]"
              />
            </div>
            <div className="lg:col-span-3">
              <div className="text-[11px] font-medium text-[#64748B] mb-1">
                Real number or example
              </div>
              <input
                type="text"
                readOnly
                value={proof}
                placeholder="e.g., a real number or quote"
                className="clean-input w-full rounded-lg px-3 py-2 text-xs text-[#0A0A0A] placeholder:text-[#64748B]"
              />
            </div>
            <div className="lg:col-span-2">
              <button
                type="button"
                data-sim-target="ps-generate"
                onClick={() => setGenState("ready")}
                className={`w-full py-2 px-3 bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  sim.activeTargetId === "ps-generate" ? "sim-target-active" : ""
                }`}
              >
                {genState === "generating" ? "Designing…" : "Generate Post →"}
              </button>
            </div>
          </div>

          {/* Quiet Controls Strip */}
          <div className="flex flex-wrap items-center gap-5 text-xs text-[#334155]">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[#64748B]">Voice:</span>
              <span className="w-5 h-5 rounded-full bg-[#0A0A0A] text-white text-[9px] font-semibold inline-flex items-center justify-center">
                AM
              </span>
              <strong className="text-[#0A0A0A]">Arjun Mehta</strong>
            </span>
            <span>
              <span className="text-[#64748B]">Visual:</span>{" "}
              <strong className="text-[#0A0A0A]">Auto (Best for post)</strong>
            </span>
            <label
              data-sim-target="ps-mention-brand"
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md cursor-pointer ${
                sim.activeTargetId === "ps-mention-brand"
                  ? "sim-target-active bg-[#EEF4FF]"
                  : ""
              }`}
            >
              <input
                type="checkbox"
                checked={mentionBrand}
                onChange={(e) => setMentionBrand(e.target.checked)}
                className="accent-[#0562EF]"
              />
              <span className="font-medium text-[#0A0A0A]">
                Mention Northstar
              </span>
            </label>
          </div>
        </div>

        {/* BELOW: LINKEDIN MOBILE FEED CARDS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {genState === "generating" ? (
            <div className="li-mobile-card bg-white border border-[#0562EF]/40 rounded-xl p-6 flex flex-col items-center justify-center gap-3 min-h-[280px] sim-pop-in">
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EEF4FF] border border-[#D9E4F7] text-xs font-medium text-[#0562EF]">
                <span className="w-2 h-2 rounded-full bg-[#0562EF] animate-ping" />
                <span>Writing in Arjun’s voice &amp; designing 4:5 plate…</span>
              </span>
              <div className="w-48 h-1.5 rounded-full bg-[#EEF4FF] overflow-hidden">
                <div className="h-full w-3/4 bg-[#0562EF] rounded-full transition-all" />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sim-pop-in">
              <div className="px-1 flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#0A0A0A]">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      draftCleaned ? "bg-emerald-600" : "bg-amber-500"
                    }`}
                  />
                  <span>
                    {draftCleaned
                      ? "Clean · Ready to schedule"
                      : "Draft · 2 Anti-Slop tips"}
                  </span>
                </span>
                <span className="text-[#64748B]">Arjun Mehta</span>
              </div>

              <div className="li-mobile-card bg-white border border-[#E0DFDC] rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
                <div className="px-3.5 pt-3 pb-2 flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    AM
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#000000e6]">
                      Arjun Mehta{" "}
                      <span className="font-normal text-[11.5px] text-[#00000099]">
                        · 1st
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[#00000099] truncate">
                      Founder @ Northstar · Just now · 🌐
                    </div>
                  </div>
                </div>
                <div className="px-3.5 pb-2.5 text-[12.5px] leading-[1.45] text-[#000000e6] whitespace-pre-line">
                  {bodyDisplay}
                </div>
                {firstComment ? (
                  <div className="px-3.5 py-1.5 bg-[#F7F9FC] border-t border-[#EBEBEB] text-[10.5px] text-[#334155] truncate sim-pop-in">
                    <span className="font-semibold text-[#0562EF]">
                      Auto 1st Comment (+1m):
                    </span>{" "}
                    {firstComment}
                  </div>
                ) : null}
                <div className="px-1 py-1.5 border-t border-[#EBEBEB] grid grid-cols-4 text-[#00000099] text-[10.5px] font-semibold text-center">
                  <div>Like</div>
                  <div>Comment</div>
                  <div>Repost</div>
                  <div>Send</div>
                </div>
              </div>

              <div className="px-1 flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-sim-target="ps-edit-copy"
                  onClick={() => setEditorOpen(true)}
                  className={`text-xs font-medium text-[#0A0A0A] hover:text-[#0562EF] px-2 py-1 rounded-md cursor-pointer ${
                    sim.activeTargetId === "ps-edit-copy"
                      ? "sim-target-active bg-[#EEF4FF]"
                      : ""
                  }`}
                >
                  Edit copy
                </button>
                <span className="px-3.5 py-1.5 bg-[#0562EF] text-white text-xs font-medium rounded-lg">
                  Schedule
                </span>
              </div>
            </div>
          )}

          {/* Card 2 */}
          <div className="hidden md:flex flex-col gap-2">
            <div className="px-1 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0A0A0A]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                <span>Scheduled · Thu 9:30 AM</span>
              </span>
              <span className="text-[#64748B]">4:5 Editorial Plate</span>
            </div>
            <div className="li-mobile-card bg-white border border-[#E0DFDC] rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
              <div className="px-3.5 pt-3 pb-2 flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  AM
                </span>
                <div>
                  <div className="text-[13.5px] font-semibold text-[#000000e6]">
                    Arjun Mehta · 1st
                  </div>
                  <div className="text-[11.5px] text-[#00000099]">
                    Queued to publish · 🌐
                  </div>
                </div>
              </div>
              <div className="px-3.5 pb-2.5 text-[12.5px] leading-[1.42] text-[#000000e6]">
                Cutting three vague consulting packages down to one clear sprint
                doubled discovery calls…
              </div>
              <div className="border-t border-[#E0DFDC] bg-[#1C1917]">
                <div className="h-20 overflow-hidden">
                  <img
                    src="/landing/still-life-dark-notebook.jpg"
                    alt="Editorial visual"
                    className="w-full h-full object-cover object-center opacity-90"
                  />
                </div>
                <div className="px-3.5 py-2.5 bg-[#FAF7F2] border-t border-[#E6DFD3]">
                  <span
                    style={{
                      fontFamily:
                        'var(--font-instrument-serif), Georgia, "Times New Roman", serif',
                    }}
                    className="text-[19px] leading-tight text-[#1C1917]"
                  >
                    One clear offer beats three vague tiers.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* POST EDITOR MODAL */}
        {editorOpen ? (
          <div className="absolute inset-0 z-30 bg-[#0A0A0A]/35 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="sim-pop-in bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden">
              <div className="h-12 px-5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-sm font-semibold text-[#0A0A0A]">
                    Edit Post
                  </span>
                  {draftCleaned ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
                      Anti-Slop: Clean
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                      Anti-Slop: 2 fixes
                    </span>
                  )}
                  <span className="font-mono text-[11px] text-[#64748B]">
                    Fold: 86/210ch · fits above fold
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="text-xs text-[#64748B] hover:text-[#0A0A0A] cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-5 space-y-3.5">
                <div className="clean-input rounded-xl p-3.5 text-[13px] leading-relaxed text-[#0A0A0A] whitespace-pre-line bg-[#F7F9FC]">
                  {bodyDisplay}
                </div>

                {!draftCleaned ? (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                    <div className="font-semibold">
                      Detected LinkedIn reach killers:
                    </div>
                    <ul className="list-disc list-inside text-[11.5px] space-y-0.5">
                      <li>
                        Banned AI clichés found: “In today’s fast-paced world”,
                        “game-changer”
                      </li>
                      <li>
                        External URL inside post body (throttles feed reach)
                      </li>
                    </ul>
                    <button
                      type="button"
                      data-sim-target="ps-autoclean"
                      onClick={() => {
                        setDraftCleaned(true);
                        setFirstComment(
                          "Full clarity sprint breakdown here: https://northstar.co/clarity-sprint"
                        );
                      }}
                      className={`mt-1 underline font-semibold text-amber-950 px-1.5 py-0.5 rounded cursor-pointer ${
                        sim.activeTargetId === "ps-autoclean"
                          ? "sim-target-active bg-amber-100"
                          : ""
                      }`}
                    >
                      Auto-clean now
                    </button>
                  </div>
                ) : null}

                <div>
                  <div className="text-[11px] font-medium text-[#334155] mb-1">
                    Auto First Comment (posted +1 min via bundle.social)
                  </div>
                  <div className="clean-input rounded-lg px-3 py-2 text-xs text-[#0A0A0A] bg-white">
                    {firstComment || "Drop your link or lead magnet here…"}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                <span className="text-xs text-[#64748B]">
                  Human review before publishing
                </span>
                <button
                  type="button"
                  data-sim-target="ps-save-edit"
                  onClick={() => {
                    setEditorOpen(false);
                    setToast("Cleaned AI clichés, formatting & links");
                  }}
                  className={`px-4 py-1.5 rounded-lg bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs font-semibold cursor-pointer ${
                    sim.activeTargetId === "ps-save-edit"
                      ? "sim-target-active"
                      : ""
                  }`}
                >
                  Save changes
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {toast ? (
          <div className="sim-pop-in absolute bottom-4 right-4 z-30 bg-[#0A0A0A] text-white px-4 py-2 rounded-xl shadow-lg text-xs font-medium">
            ✓ {toast}
          </div>
        ) : null}
      </div>
    </SimBrowserFrame>
  );
}
