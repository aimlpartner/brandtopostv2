"use client";

import { useState } from "react";
import {
  SimBrowserFrame,
  SimCursor,
  useChoreographedSim,
  type SimStep,
} from "./sim-engine";

/* -------------------------------------------------------------------------- */
/* 1. MY BRAIN & COMPANY BRAND DNA SIMULATION (SECTION 4, #brand-dna)         */
/* -------------------------------------------------------------------------- */

type BrainChapter =
  | "identity"
  | "voice"
  | "beliefs"
  | "stories"
  | "pillars"
  | "guardrails"
  | "notes";

const BRAIN_CHAPTERS: ReadonlyArray<{ key: BrainChapter; label: string }> = [
  { key: "identity", label: "01 · Identity & Story Arc" },
  { key: "voice", label: "02 · Voice Fingerprint (v6)" },
  { key: "beliefs", label: "03 · Beliefs & Contrarian" },
  { key: "stories", label: "04 · Story & Proof Vault" },
  { key: "pillars", label: "05 · Pillars & My Readers" },
  { key: "guardrails", label: "06 · Hard Guardrails" },
  { key: "notes", label: "07 · Notes & Sources (.md)" },
];

const INITIAL_STORIES = [
  {
    id: "st1",
    category: "Call Story",
    detail: "-18% churn",
    title: "Enterprise VP skipped our roadmap slide for a 9-min onboarding loom",
    lesson: "Fix day one before pitching month six.",
  },
  {
    id: "st2",
    category: "Mistake",
    detail: "3 tiers → 1 offer",
    title: "Cut three confusing consulting packages down to one fixed sprint",
    lesson: "Buyers delay when pricing feels like a math puzzle.",
  },
];

const ADDED_STORY = {
  id: "st3",
  category: "Real Win",
  detail: "+38% demo bookings",
  title: "Rewrote 4 homepage sections directly from 6 customer call quotes",
  lesson: "Same product, clearer words—zero ad spend added.",
};

export function BrainAndBrandDnaSim() {
  const [surfaceTab, setSurfaceTab] = useState<"personal" | "company">(
    "personal"
  );
  const [chapter, setChapter] = useState<BrainChapter>("identity");
  const [goalDmSelected, setGoalDmSelected] = useState<boolean>(false);
  const [storyAdded, setStoryAdded] = useState<boolean>(false);
  const [strictMetricsRule, setStrictMetricsRule] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  function resetAll() {
    setSurfaceTab("personal");
    setChapter("identity");
    setGoalDmSelected(false);
    setStoryAdded(false);
    setStrictMetricsRule(false);
    setToast(null);
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "brain-goal",
      label: "Identity & goals",
      targetId: "brain-goal-dm",
      cursorLabel: "Toggle LinkedIn goal",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1450,
      onEnter: () => {
        setSurfaceTab("personal");
        setChapter("identity");
        setToast(null);
      },
      onClick: () => {
        setGoalDmSelected(true);
        setToast("Saved Personal Identity & re-indexed Brain chapter");
      },
    },
    {
      id: "brain-voice",
      label: "Voice fingerprint",
      targetId: "brain-ch-voice",
      cursorLabel: "Inspect Voice Fingerprint (v6)",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 2200,
      onEnter: () => {
        setSurfaceTab("personal");
        setToast(null);
      },
      onClick: () => {
        setChapter("voice");
      },
    },
    {
      id: "brain-stories",
      label: "Story vault",
      targetId: "brain-ch-stories",
      cursorLabel: "Open Story & Proof Vault",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 1200,
      onEnter: () => setSurfaceTab("personal"),
      onClick: () => setChapter("stories"),
    },
    {
      id: "brain-add-story",
      label: "Save real proof",
      targetId: "brain-save-story",
      cursorLabel: "Save verified client win",
      holdBeforeClickMs: 760,
      holdAfterClickMs: 2000,
      onEnter: () => {
        setSurfaceTab("personal");
        setChapter("stories");
      },
      onClick: () => {
        setStoryAdded(true);
        setToast("Saved Real Win to Story & Proof Vault");
      },
    },
    {
      id: "brain-guardrails",
      label: "Hard guardrails",
      targetId: "brain-ch-guardrails",
      cursorLabel: "Open Hard Guardrails",
      holdBeforeClickMs: 680,
      holdAfterClickMs: 950,
      onEnter: () => {
        setSurfaceTab("personal");
        setToast(null);
      },
      onClick: () => setChapter("guardrails"),
    },
    {
      id: "brain-rule-toggle",
      label: "Block clichés",
      targetId: "brain-toggle-rule",
      cursorLabel: "Lock anti-fabrication rule",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1900,
      onEnter: () => {
        setSurfaceTab("personal");
        setChapter("guardrails");
      },
      onClick: () => {
        setStrictMetricsRule(true);
        setToast("Hard guardrail enforced across all drafts");
      },
    },
    {
      id: "brain-company",
      label: "Company Brand",
      targetId: "brain-tab-company",
      cursorLabel: "View Company Brand DNA",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 2500,
      onEnter: () => setToast(null),
      onClick: () => setSurfaceTab("company"),
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });
  const visibleStories = storyAdded
    ? [ADDED_STORY, ...INITIAL_STORIES]
    : INITIAL_STORIES;

  return (
    <SimBrowserFrame
      urlPath={surfaceTab === "personal" ? "brain" : "company"}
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
      minHeightClass="min-h-[590px]"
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
      {/* Top Authentic Studio Header */}
      <div className="h-14 px-5 sm:px-6 border-b border-[#E2E8F0] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[15px] font-semibold text-[#0A0A0A] shrink-0">
            {surfaceTab === "personal" ? "My Brain" : "Company Brand"}
          </span>
          <div className="inline-flex bg-[#EEF4FF] p-0.5 rounded-lg border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setSurfaceTab("personal")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                surfaceTab === "personal"
                  ? "bg-[#0A0A0A] text-[#FFFFFF]"
                  : "text-[#334155] hover:text-[#0A0A0A]"
              }`}
            >
              My Brain (Personal)
            </button>
            <button
              type="button"
              data-sim-target="brain-tab-company"
              onClick={() => setSurfaceTab("company")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                surfaceTab === "company"
                  ? "bg-[#0A0A0A] text-[#FFFFFF]"
                  : "text-[#334155] hover:text-[#0A0A0A]"
              } ${sim.activeTargetId === "brain-tab-company" ? "sim-target-active" : ""}`}
            >
              <span>Company Brand</span>
              <span className="text-[9.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 rounded">
                On
              </span>
            </button>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs">
          <span className="px-3 py-1.5 bg-[#EEF4FF] border border-[#D9E4F7] rounded-lg font-medium text-[#0562EF]">
            Claude MCP Ready ✓
          </span>
          <span className="px-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg font-medium text-[#0A0A0A]">
            Sync Channels
          </span>
        </div>
      </div>

      {/* Main 2-Pane Personal Brain OR Company Brand OS */}
      {surfaceTab === "personal" ? (
        <div className="flex-1 flex flex-col md:flex-row min-h-[534px] relative">
          {/* Inner 220px Personal Brain Chapter Rail */}
          <aside className="md:w-[224px] shrink-0 border-b md:border-b-0 md:border-r border-[#E2E8F0] bg-[#FFFFFF] p-3.5 sm:p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E8F0]">
                <div className="relative shrink-0">
                  <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-[#FFFFFF] text-xs font-semibold flex items-center justify-center">
                    AM
                  </span>
                  <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white flex items-center justify-center shadow-xs">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#0562EF] block" />
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#0A0A0A] truncate">
                    Arjun Mehta
                  </div>
                  <div className="font-mono text-[10px] text-emerald-700 truncate">
                    Personal DNA: 94%
                  </div>
                </div>
              </div>

              <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible">
                <div className="hidden md:block px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                  My Brain Pages
                </div>
                {BRAIN_CHAPTERS.map((ch) => {
                  const selected = chapter === ch.key;
                  const targetKey = `brain-ch-${ch.key}`;
                  return (
                    <button
                      key={ch.key}
                      type="button"
                      data-sim-target={targetKey}
                      onClick={() => setChapter(ch.key)}
                      className={`text-left px-2.5 py-2 rounded-lg text-xs whitespace-nowrap transition-colors cursor-pointer ${
                        selected
                          ? "font-semibold bg-[#EEF4FF] text-[#0A0A0A]"
                          : "font-medium text-[#334155] hover:bg-[#EEF4FF]/60 hover:text-[#0A0A0A]"
                      } ${sim.activeTargetId === targetKey ? "sim-target-active" : ""}`}
                    >
                      {ch.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden md:block pt-3.5 border-t border-[#E2E8F0] text-[11px] text-[#64748B] space-y-1">
              <div className="flex justify-between">
                <span>Posts analyzed</span>
                <span className="font-mono text-[#0A0A0A]">42</span>
              </div>
              <div className="flex justify-between">
                <span>Saved stories</span>
                <span className="font-mono text-[#0A0A0A]">
                  {storyAdded ? 15 : 14}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Hard rules</span>
                <span className="font-mono text-[#0A0A0A]">
                  {strictMetricsRule ? "9 active" : "8 active"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Contrarian takes</span>
                <span className="font-mono text-[#0A0A0A]">6</span>
              </div>
            </div>
          </aside>

          {/* Right Full-Width Editorial Canvas */}
          <div className="flex-1 px-6 sm:px-8 py-6 bg-[#FFFFFF] min-w-0">
            {/* PAGE 01: IDENTITY */}
            {chapter === "identity" ? (
              <div className="space-y-6 sim-pop-in">
                <div className="pb-4 border-b border-[#E2E8F0] flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                      Page 01 / 07
                    </div>
                    <h3 className="font-display font-semibold text-3xl font-medium text-[#0A0A0A] mt-0.5">
                      Personal Identity &amp; Story Arc
                    </h3>
                    <p className="text-xs text-[#64748B] mt-1">
                      Your ICP, competitors, voice, target market &amp; industry
                      — usable across BrandToPost and inside Claude via MCP.
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700">
                    Always active across all posts
                  </span>
                </div>

                <div className="pb-5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <span className="w-12 h-12 rounded-full bg-[#0A0A0A] text-[#FFFFFF] text-sm font-semibold flex items-center justify-center shrink-0">
                      AM
                    </span>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#0A0A0A]">
                          Arjun Mehta
                        </span>
                        <span className="font-mono text-[11px] text-[#64748B]">
                          linkedin.com/in/arjunmehta
                        </span>
                      </div>
                      <div className="text-xs text-[#334155] mt-0.5">
                        Managing Partner @ Northstar Consulting · Helping B2B
                        service firms scale cleanly
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-5 gap-y-1 text-xs">
                    <div>
                      <span className="text-[#64748B]">Archetype:</span>{" "}
                      <span className="font-medium text-[#0A0A0A]">
                        Operator
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Cadence:</span>{" "}
                      <span className="font-medium text-[#0A0A0A]">
                        3× / week
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-1.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Personal Bio &amp; Perspective
                    </div>
                    <p className="text-[13px] text-[#0A0A0A] leading-relaxed">
                      11 years advising 5–40 person B2B service firms. I write
                      about operational clarity, real client trade-offs, and why
                      repeatable systems beat noisy ad spend.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                      What I Want LinkedIn to Do For Me (Tap to Toggle)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        {
                          label: "Inbound buyer & client DMs",
                          active: goalDmSelected,
                          target: "brain-goal-dm",
                          onClick: () => setGoalDmSelected((v) => !v),
                        },
                        {
                          label: "High-trust peer & operator network",
                          active: true,
                        },
                        {
                          label: "Podcast & speaking invites",
                          active: false,
                        },
                        {
                          label: "Recruiting A-player builders",
                          active: false,
                        },
                      ].map((g) => (
                        <button
                          key={g.label}
                          type="button"
                          data-sim-target={g.target}
                          onClick={g.onClick}
                          className={`px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                            g.active
                              ? "bg-[#0A0A0A] text-[#FFFFFF] border-[#0A0A0A]"
                              : "bg-[#FFFFFF] text-[#334155] border-[#E2E8F0] hover:border-[#0A0A0A]"
                          } ${g.target && sim.activeTargetId === g.target ? "sim-target-active" : ""}`}
                        >
                          {g.active ? `✓ ${g.label}` : g.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* PAGE 02: VOICE FINGERPRINT */}
            {chapter === "voice" ? (
              <div className="space-y-6 sim-pop-in">
                <div className="pb-4 border-b border-[#E2E8F0]">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                    Page 02 / 07
                  </div>
                  <h3 className="font-display font-semibold text-3xl font-medium text-[#0A0A0A] mt-0.5">
                    Voice Fingerprint (v6)
                  </h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    Compiled automatically from your 42 original posts &amp;
                    voice transcripts.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
                  <div className="space-y-3.5 text-xs">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Voice Calibration Axes
                    </div>
                    {[
                      {
                        left: "Academic",
                        right: "Direct Operator (92%)",
                        pct: "92%",
                      },
                      {
                        left: "Soft & Neutral",
                        right: "Sharp Point of View (76%)",
                        pct: "76%",
                      },
                      {
                        left: "Long Dense Essays",
                        right: "Tight Mobile Pacing (88%)",
                        pct: "88%",
                      },
                    ].map((axis) => (
                      <div key={axis.right}>
                        <div className="flex justify-between text-[#334155] mb-1">
                          <span>{axis.left}</span>
                          <span className="font-medium text-[#0A0A0A]">
                            {axis.right}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#EEF4FF] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#0A0A0A]"
                            style={{ width: axis.pct }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Hook &amp; Rhythm Rules (Paired Do / Don’t)
                    </div>
                    <ul className="space-y-2 text-xs text-[#334155]">
                      <li>
                        <strong className="text-[#0A0A0A]">Do:</strong> Open
                        cold inside the exact scene or claim within 12 words.
                      </li>
                      <li>
                        <strong className="text-[#0A0A0A]">Do:</strong> Use
                        natural contractions and concrete numbers instead of
                        vague claims.
                      </li>
                      <li>
                        <strong className="text-red-800">Don’t:</strong> Never
                        open with warm-up throat-clearing or engagement bait.
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-[#E2E8F0] p-4 space-y-1.5 text-xs">
                  <div className="font-mono text-[10px] text-[#64748B]">
                    EXEMPLAR #01 · FEW-SHOT VOICE ANCHOR
                  </div>
                  <p className="text-[#0A0A0A] leading-relaxed">
                    “Most business owners don’t have a marketing problem. They
                    answer great client questions every week—and never turn them
                    into posts.”
                  </p>
                </div>
              </div>
            ) : null}

            {/* PAGE 04: STORY & PROOF VAULT */}
            {chapter === "stories" ? (
              <div className="space-y-5 sim-pop-in">
                <div className="pb-4 border-b border-[#E2E8F0]">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                    Page 04 / 07
                  </div>
                  <h3 className="font-display font-semibold text-3xl font-medium text-[#0A0A0A] mt-0.5">
                    Personal Story &amp; Lived Proof Vault
                  </h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    Your real wins, mistakes, and customer moments — the AI
                    pulls from here instead of making up fake anecdotes.
                  </p>
                </div>

                {/* Add Story Strip */}
                <div className="pb-4 border-b border-[#E2E8F0] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Capture a Real Moment or Win
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {["Call Story", "Real Win", "Mistake", "Build Log"].map(
                        (cat) => (
                          <span
                            key={cat}
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium ${
                              cat === "Real Win"
                                ? "bg-[#0A0A0A] text-[#FFFFFF]"
                                : "bg-[#EEF4FF] text-[#334155]"
                            }`}
                          >
                            {cat}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-6 clean-input rounded-lg px-3 py-2 text-xs text-[#0A0A0A]">
                      Rewrote 4 homepage sections from 6 customer calls
                    </div>
                    <div className="sm:col-span-3 clean-input rounded-lg px-3 py-2 text-xs font-mono text-emerald-700">
                      +38% demo bookings
                    </div>
                    <button
                      type="button"
                      data-sim-target="brain-save-story"
                      onClick={() => {
                        setStoryAdded(true);
                        setToast("Saved Real Win to Story & Proof Vault");
                      }}
                      className={`sm:col-span-3 px-3 py-2 bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF] text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        sim.activeTargetId === "brain-save-story"
                          ? "sim-target-active"
                          : ""
                      }`}
                    >
                      {storyAdded ? "✓ Saved" : "+ Save story"}
                    </button>
                  </div>
                </div>

                {/* Story Rows */}
                <div className="divide-y divide-[#E2E8F0]/80">
                  {visibleStories.map((st) => (
                    <div
                      key={st.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sim-pop-in"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-[#EEF4FF] text-[10px] font-medium text-[#0A0A0A]">
                            {st.category}
                          </span>
                          <span className="font-mono text-xs font-semibold text-emerald-700">
                            {st.detail}
                          </span>
                        </div>
                        <div className="text-[13px] font-semibold text-[#0A0A0A]">
                          {st.title}
                        </div>
                        <div className="text-xs text-[#334155]">
                          Lesson: {st.lesson}
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full border border-[#E2E8F0] bg-white text-xs font-medium text-[#0A0A0A] shrink-0 self-start sm:self-center">
                        Draft post →
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* PAGE 06: HARD GUARDRAILS */}
            {chapter === "guardrails" ? (
              <div className="space-y-5 sim-pop-in">
                <div className="pb-4 border-b border-[#E2E8F0]">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                    Page 06 / 07
                  </div>
                  <h3 className="font-display font-semibold text-3xl font-medium text-[#0A0A0A] mt-0.5">
                    Hard Guardrails (“Not For Me”)
                  </h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    Deterministic anti-slop rules enforced mechanically on every
                    draft before you ever see it.
                  </p>
                </div>

                <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0] text-xs">
                  {[
                    {
                      title: "Auto-move external URLs to First Comment (+1m)",
                      sub: "Prevents LinkedIn feed reach throttling automatically",
                      on: true,
                    },
                    {
                      title: "Never invent unverified metrics or client stories",
                      sub: "Strict lock to Story & Proof Vault facts only",
                      on: strictMetricsRule,
                      target: "brain-toggle-rule",
                      onToggle: () => setStrictMetricsRule((v) => !v),
                    },
                    {
                      title: "Strip AI hype clichés & emoji bullet walls",
                      sub: "Runs deterministic linter on Guided AI + Manual drafts",
                      on: true,
                    },
                  ].map((rule) => (
                    <div
                      key={rule.title}
                      className="py-3.5 flex items-center justify-between gap-4"
                    >
                      <div>
                        <div className="font-semibold text-[#0A0A0A]">
                          {rule.title}
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {rule.sub}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.on}
                        aria-label={rule.title}
                        data-sim-target={rule.target}
                        onClick={rule.onToggle}
                        className={`toggle-track shrink-0 ${rule.on ? "on" : ""} ${
                          rule.target && sim.activeTargetId === rule.target
                            ? "sim-target-active"
                            : ""
                        }`}
                      >
                        <span className="toggle-thumb" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Hard Anti-Slop Blocklist
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "delve into",
                      "game-changer",
                      "in today's fast-paced world",
                      "unlock exponential value",
                      "tapestry",
                      "thrilled to announce",
                    ].map((phrase) => (
                      <span
                        key={phrase}
                        className="px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-800 font-mono text-[11px]"
                      >
                        ✕ “{phrase}”
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {/* FALLBACK FOR OTHER CLICKED CHAPTERS */}
            {chapter !== "identity" &&
            chapter !== "voice" &&
            chapter !== "stories" &&
            chapter !== "guardrails" ? (
              <div className="space-y-4 sim-pop-in">
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                  My Brain · Active Memory Chapter
                </div>
                <h3 className="font-display font-semibold text-3xl text-[#0A0A0A]">
                  {BRAIN_CHAPTERS.find((c) => c.key === chapter)?.label}
                </h3>
                <p className="text-xs sm:text-sm text-[#334155] leading-relaxed max-w-xl">
                  Indexed directly into every companion draft, daily channel
                  research brief, and Claude MCP query—so your marketing stays
                  sharp without re-explaining your business.
                </p>
              </div>
            ) : null}
          </div>

          {toast ? (
            <div className="sim-pop-in absolute bottom-4 right-4 z-30 bg-[#0A0A0A] text-[#FFFFFF] px-4 py-2 rounded-xl shadow-lg text-xs font-medium">
              ✓ {toast}
            </div>
          ) : null}
        </div>
      ) : (
        /* COMPANY BRAND DNA OS VIEW */
        <div className="flex-1 flex flex-col md:flex-row min-h-[534px] sim-pop-in">
          <aside className="md:w-[224px] shrink-0 border-b md:border-b-0 md:border-r border-[#E2E8F0] bg-[#FFFFFF] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E8F0]">
                <div className="w-9 h-9 rounded-lg bg-[#0562EF] text-white font-display font-semibold text-lg font-semibold flex items-center justify-center shrink-0">
                  N
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#0A0A0A] truncate">
                    Northstar Consulting
                  </div>
                  <div className="font-mono text-[10px] text-emerald-700">
                    DNA Completeness: 96%
                  </div>
                </div>
              </div>
              <div className="space-y-1 text-xs">
                {[
                  "01 · Overview & Positioning",
                  "02 · ICP & Buyer Pains",
                  "03 · Visual Kit & Colors",
                  "04 · Verified Proof Stats",
                  "05 · Soft & 1st-Comment CTAs",
                ].map((label, idx) => (
                  <div
                    key={label}
                    className={`px-2.5 py-2 rounded-lg ${
                      idx === 0
                        ? "bg-[#EEF4FF] font-semibold text-[#0A0A0A]"
                        : "text-[#334155]"
                    }`}
                  >
                    {label}
                  </div>
                ))}
              </div>
            </div>
            <div className="hidden md:block pt-3 border-t border-[#E2E8F0] text-[11px] text-[#64748B] space-y-1">
              <div className="flex justify-between">
                <span>Crawled pages</span>
                <span className="font-mono text-[#0A0A0A]">12</span>
              </div>
              <div className="flex justify-between">
                <span>Verified stats</span>
                <span className="font-mono text-[#0A0A0A]">9</span>
              </div>
              <div className="flex justify-between">
                <span>Last sync</span>
                <span className="font-mono text-emerald-700">Synced ✓</span>
              </div>
            </div>
          </aside>

          <div className="flex-1 p-6 sm:p-8 space-y-6 bg-[#FFFFFF]">
            <div className="pb-4 border-b border-[#E2E8F0] flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                  Company Brand DNA · Synced from northstar.co
                </div>
                <h3 className="font-display font-semibold text-3xl text-[#0A0A0A] mt-0.5">
                  Overview &amp; Visual Identity Kit
                </h3>
              </div>
              <span className="text-xs font-medium text-emerald-700">
                ✓ Auto-applied to AI Co-Writer &amp; Team Posts
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Category &amp; One-Liner
                </div>
                <p className="text-[13.5px] font-medium text-[#0A0A0A] leading-relaxed">
                  Operational clarity &amp; positioning sprints for 5–40 person
                  B2B service firms that want inbound trust without hype.
                </p>
              </div>
              <div className="space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Locked Visual Palette (4:5 Plates &amp; PDF Decks)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { hex: "#0562EF", name: "Primary" },
                    { hex: "#0A0A0A", name: "Ink" },
                    { hex: "#EEF4FF", name: "Surface" },
                    { hex: "#FFFFFF", name: "Paper" },
                  ].map((sw) => (
                    <div
                      key={sw.hex}
                      className="flex items-center gap-1.5 bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-1.5"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span className="font-mono text-[11px] text-[#0A0A0A]">
                        {sw.hex}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <div className="font-mono text-[10px] uppercase text-[#64748B]">
                  Crawled Sources
                </div>
                <div className="font-medium text-[#0A0A0A] mt-1">
                  /about · /services · /case-studies
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-[#64748B]">
                  Display / Body Fonts
                </div>
                <div className="font-medium text-[#0A0A0A] mt-1">
                  Space Grotesk · Inter
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-[#64748B]">
                  Brand Weave Rule
                </div>
                <div className="font-medium text-[#0562EF] mt-1">
                  Subtle story tie-in · Never pitchy
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </SimBrowserFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. CALLING ASSISTANT SIMULATION (SECTION 5, #calling-assistant)            */
/* -------------------------------------------------------------------------- */

const VC_CALL_DAYS = [
  { id: "m", short: "M", label: "Monday" },
  { id: "t", short: "T", label: "Tuesday" },
  { id: "w", short: "W", label: "Wednesday" },
  { id: "th", short: "T", label: "Thursday" },
  { id: "f", short: "F", label: "Friday" },
  { id: "sa", short: "S", label: "Saturday" },
  { id: "su", short: "S", label: "Sunday" },
] as const;

export function VoiceCaptureStudioSim() {
  const [mode, setMode] = useState<"self" | "call" | "link">("self");
  const [subState, setSubState] = useState<"ready" | "live" | "result">("ready");
  const [promptIdx, setPromptIdx] = useState<number>(1);
  const [activeDays, setActiveDays] = useState<Record<string, boolean>>({
    m: true,
    t: false,
    w: true,
    th: false,
    f: true,
    sa: false,
    su: false,
  });
  const [linkMinted, setLinkMinted] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  function resetAll() {
    setMode("self");
    setSubState("ready");
    setPromptIdx(1);
    setActiveDays({
      m: true,
      t: false,
      w: true,
      th: false,
      f: true,
      sa: false,
      su: false,
    });
    setLinkMinted(false);
    setToast(null);
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "vc-pick",
      label: "Pick focus",
      targetId: "vc-topic-0",
      cursorLabel: "Pick a check-in focus",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1100,
      onEnter: () => {
        setMode("self");
        setSubState("ready");
        setToast(null);
      },
      onClick: () => setPromptIdx(0),
    },
    {
      id: "vc-start",
      label: "Live check-in",
      targetId: "vc-start",
      cursorLabel: "Start feedback check-in",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 2200,
      onClick: () => setSubState("live"),
    },
    {
      id: "vc-finish",
      label: "3 post angles",
      targetId: "vc-finish",
      cursorLabel: "Update Brain & draft 3 posts",
      holdBeforeClickMs: 820,
      holdAfterClickMs: 2200,
      onEnter: () => {
        setMode("self");
        setSubState("live");
      },
      onClick: () => setSubState("result"),
    },
    {
      id: "vc-call-tab",
      label: "Call schedule",
      targetId: "vc-tab-call",
      cursorLabel: "Open Scheduled Calling Assistant",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1000,
      onClick: () => setMode("call"),
    },
    {
      id: "vc-day-thu",
      label: "Pick your days",
      targetId: "vc-day-th",
      cursorLabel: "Add Thursday 8:15 AM check-in",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 1900,
      onEnter: () => setMode("call"),
      onClick: () => {
        setActiveDays((prev) => ({ ...prev, th: true }));
        setToast("Saved your calling schedule (optional pre-call summary on)");
      },
    },
    {
      id: "vc-link-tab",
      label: "Guest link",
      targetId: "vc-tab-link",
      cursorLabel: "Send no-login partner link",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1000,
      onEnter: () => setToast(null),
      onClick: () => setMode("link"),
    },
    {
      id: "vc-mint-link",
      label: "Share link",
      targetId: "vc-mint-link",
      cursorLabel: "Mint private input link",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 2300,
      onEnter: () => setMode("link"),
      onClick: () => {
        setLinkMinted(true);
        setToast("Private partner link created & copied!");
      },
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });

  return (
    <SimBrowserFrame
      urlPath="voice"
      surface="on-blue"
      steps={steps}
      activeStepIdx={sim.stepIdx}
      isPaused={sim.isPaused}
      userPaused={sim.userPaused}
      onJumpStep={sim.jumpToStep}
      onResume={sim.resumeDemo}
      onReplay={sim.replayDemo}
      stageRef={sim.stageRef}
      stageHandlers={sim.stageHandlers}
      minHeightClass="min-h-[600px]"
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
      {/* Top Header + Authentic 3-Mode Switcher */}
      <div className="min-h-14 px-5 sm:px-6 py-2.5 border-b border-[#E2E8F0] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[15px] font-semibold text-[#0A0A0A]">
            Calling Assistant
          </span>
          <div className="inline-flex flex-wrap bg-[#EEF4FF] p-0.5 rounded-lg border border-[#E2E8F0]/80">
            <button
              type="button"
              onClick={() => setMode("self")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === "self"
                  ? "bg-[#0A0A0A] text-[#FFFFFF]"
                  : "text-[#334155] hover:text-[#0A0A0A]"
              }`}
            >
              Quick Check-In
            </button>
            <button
              type="button"
              data-sim-target="vc-tab-call"
              onClick={() => setMode("call")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === "call"
                  ? "bg-[#0A0A0A] text-[#FFFFFF]"
                  : "text-[#334155] hover:text-[#0A0A0A]"
              } ${sim.activeTargetId === "vc-tab-call" ? "sim-target-active" : ""}`}
            >
              <span>Scheduled Call</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            </button>
            <button
              type="button"
              data-sim-target="vc-tab-link"
              onClick={() => setMode("link")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === "link"
                  ? "bg-[#0A0A0A] text-[#FFFFFF]"
                  : "text-[#334155] hover:text-[#0A0A0A]"
              } ${sim.activeTargetId === "vc-tab-link" ? "sim-target-active" : ""}`}
            >
              Ask a Teammate
            </button>
          </div>
        </div>
        <span className="hidden xl:inline text-xs font-medium text-emerald-700">
          Your schedule · Nothing forced
        </span>
      </div>

      {/* 2-Pane Split Matching voice-studio.tsx */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-[544px] relative">
        {/* Left Saved Check-Ins Rail */}
        <aside className="hidden lg:flex w-[248px] shrink-0 border-r border-[#E2E8F0] bg-[#FFFFFF] p-4 flex-col justify-between">
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setMode("self");
                setSubState("ready");
              }}
              className="w-full py-2 px-3 rounded-lg border border-[#E2E8F0] bg-white hover:border-[#0A0A0A] text-xs font-medium text-[#0A0A0A] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>+</span>
              <span>New quick check-in</span>
            </button>

            <button
              type="button"
              onClick={() => setMode("call")}
              className="w-full text-left py-2.5 px-2 border-y border-[#E2E8F0]/80 hover:bg-[#EEF4FF]/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A0A0A]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                  <span>Scheduled Call (+1 US)</span>
                </div>
                <div className="text-[11px] text-[#64748B] mt-0.5 truncate">
                  Your cadence · Pre-call brief on
                </div>
              </div>
              <span className="text-[11px] text-[#0562EF] font-medium">
                Edit
              </span>
            </button>

            <div className="space-y-1">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                Recent Check-Ins (3)
              </div>
              {[
                {
                  title: "Why clarity beats ad spend",
                  source: "Quick Check-In",
                  dur: "01:48",
                  active: mode === "self" && subState === "result",
                },
                {
                  title: "Weekly sync · Client objection",
                  source: "Scheduled Call",
                  dur: "02:04",
                  active: false,
                },
                {
                  title: "Rohan (CTO) · Scaling fix",
                  source: "Partner Link",
                  dur: "01:32",
                  active: false,
                },
              ].map((rec) => (
                <button
                  key={rec.title}
                  type="button"
                  onClick={() => {
                    setMode("self");
                    setSubState("result");
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                    rec.active
                      ? "bg-[#EEF4FF] text-[#0A0A0A]"
                      : "hover:bg-[#EEF4FF]/60 text-[#334155]"
                  }`}
                >
                  <div className="text-xs font-semibold text-[#0A0A0A] truncate">
                    {rec.title}
                  </div>
                  <div className="text-[10.5px] text-[#64748B] mt-0.5 flex justify-between">
                    <span>{rec.source}</span>
                    <span className="font-mono">{rec.dur}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] space-y-1.5 text-[11px] text-[#64748B]">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em]">
              How It Learns
            </div>
            <div className="flex gap-2">
              <span className="font-mono text-[#0A0A0A]">01</span>
              <span>Optional summary before the call</span>
            </div>
            <div className="flex gap-2">
              <span className="font-mono text-[#0A0A0A]">02</span>
              <span>Share feedback on your schedule</span>
            </div>
            <div className="flex gap-2">
              <span className="font-mono text-[#0A0A0A]">03</span>
              <span>Updates Brain &amp; drafts for approval</span>
            </div>
          </div>
        </aside>

        {/* Right Editorial Companion Canvas */}
        <div className="flex-1 px-6 sm:px-9 py-7 bg-[#FFFFFF] min-w-0">
          {/* MODE 1: QUICK CHECK-IN */}
          {mode === "self" ? (
            <div className="max-w-3xl">
              {subState === "ready" ? (
                <div className="space-y-6 sim-pop-in">
                  <div className="pb-5 border-b border-[#E2E8F0] space-y-1.5">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                      Calling Assistant · Feedback &amp; Learning Loop
                    </div>
                    <h3 className="font-display font-semibold text-3xl sm:text-4xl font-medium text-[#0A0A0A] leading-tight">
                      Steer your companion in two minutes.
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#334155] leading-relaxed">
                      Share quick feedback on what’s working, react to a client
                      conversation, or shape an upcoming campaign. Your Brain
                      learns and drafts 3 posts for your approval.
                    </p>
                  </div>

                  <div className="divide-y divide-[#E2E8F0]/80 border-y border-[#E2E8F0]">
                    {[
                      {
                        title:
                          "A question a customer asked that revealed unclear positioning",
                        desc: "Best for educational & authority-building posts",
                      },
                      {
                        title:
                          "An opinion about marketing budgets most small businesses get wrong",
                        desc: "Best for contrarian hooks that earn replies",
                      },
                    ].map((p, idx) => {
                      const selected = promptIdx === idx;
                      const isTarget = sim.activeTargetId === `vc-topic-${idx}`;
                      return (
                        <button
                          key={p.title}
                          type="button"
                          data-sim-target={`vc-topic-${idx}`}
                          onClick={() => setPromptIdx(idx)}
                          className={`w-full text-left py-3.5 px-2.5 flex items-start justify-between gap-3 cursor-pointer ${
                            selected ? "bg-[#EEF4FF]/70" : "hover:bg-[#EEF4FF]/35"
                          } ${isTarget ? "sim-target-active rounded-lg" : ""}`}
                        >
                          <div className="flex items-start gap-3">
                            <span
                              className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                selected
                                  ? "border-[#0A0A0A] bg-[#0A0A0A]"
                                  : "border-[#64748B]/60 bg-white"
                              }`}
                            >
                              {selected ? (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#FFFFFF]" />
                              ) : null}
                            </span>
                            <div>
                              <div className="text-[13px] font-semibold text-[#0A0A0A]">
                                {p.title}
                              </div>
                              <div className="text-xs text-[#64748B] mt-0.5">
                                {p.desc}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-[#64748B]">
                            0{idx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    data-sim-target="vc-start"
                    onClick={() => setSubState("live")}
                    className={`px-6 py-3 rounded-full bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                      sim.activeTargetId === "vc-start" ? "sim-target-active" : ""
                    }`}
                  >
                    <span>●</span>
                    <span>Start Talking</span>
                  </button>
                </div>
              ) : null}

              {subState === "live" ? (
                <div className="space-y-6 sim-pop-in">
                  <div className="pb-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                      <span className="text-xs font-semibold text-[#0A0A0A]">
                        Listening to your mic
                      </span>
                      <div className="flex items-center gap-1 h-4 px-1 rec-active">
                        <span className="eq-bar w-0.5 h-3 bg-[#0A0A0A]/50 rounded-full" />
                        <span className="eq-bar w-0.5 h-4 bg-[#0562EF] rounded-full" />
                        <span className="eq-bar w-0.5 h-2.5 bg-[#0A0A0A]/50 rounded-full" />
                        <span className="eq-bar w-0.5 h-4 bg-[#0A0A0A]/75 rounded-full" />
                        <span className="eq-bar w-0.5 h-3 bg-[#0562EF] rounded-full" />
                      </div>
                      <span className="font-mono text-xs text-[#64748B]">
                        01:24
                      </span>
                    </div>
                    <button
                      type="button"
                      data-sim-target="vc-finish"
                      onClick={() => setSubState("result")}
                      className={`px-4 py-1.5 rounded-full bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF] text-xs font-semibold cursor-pointer ${
                        sim.activeTargetId === "vc-finish"
                          ? "sim-target-active"
                          : ""
                      }`}
                    >
                      Finish &amp; Generate 3 Posts →
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                      Question 2 of 3 · Answer out loud
                    </div>
                    <div className="font-display font-semibold text-3xl text-[#0A0A0A] leading-snug">
                      What four basics should a founder tighten before spending
                      another dollar on ads?
                    </div>
                  </div>

                  <div className="py-2.5 border-y border-[#E2E8F0] flex flex-wrap gap-4 text-xs">
                    <span className="font-semibold uppercase text-[10.5px] text-[#64748B]">
                      Captured so far:
                    </span>
                    <span className="text-emerald-700 font-medium">
                      ✓ Real moment
                    </span>
                    <span className="text-emerald-700 font-medium">
                      ✓ Clear positioning angle
                    </span>
                    <span className="text-emerald-700 font-medium">
                      ✓ Actionable takeaway
                    </span>
                  </div>

                  <div className="space-y-3 text-[13px] leading-relaxed">
                    <div className="flex gap-3">
                      <span className="font-mono text-[11px] font-semibold text-[#0A0A0A] w-20 shrink-0">
                        You
                      </span>
                      <p className="text-[#0A0A0A]">
                        “People think they need to spend thousands on marketing.
                        But usually the biggest issue is customers can’t repeat
                        what makes them different in one sentence.”
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {subState === "result" ? (
                <div className="space-y-5 sim-pop-in">
                  <div className="pb-4 border-b border-[#E2E8F0]">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-emerald-700">
                      ✓ Transcribed &amp; Filler-Free
                    </div>
                    <h3 className="font-display font-semibold text-3xl text-[#0A0A0A] mt-0.5">
                      Why clarity beats a bigger marketing budget
                    </h3>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
                    {[
                      {
                        label: "STORY / LESSON",
                        hook: "Before spending more on marketing, ask yourself one question:",
                        body: "Can your customers explain why they should choose you? More marketing won’t fix a message people don’t understand.",
                      },
                      {
                        label: "CONTRARIAN TAKE",
                        hook: "Most marketing budgets don’t fail on the channel. They fail on clarity.",
                        body: "If a buyer can’t repeat what makes you different in one sentence, extra ads won’t save the quarter.",
                      },
                      {
                        label: "HOW-TO CHECKLIST",
                        hook: "Tighten four answers before launching your next campaign:",
                        body: "1. What problem do you solve? 2. Who is it for? 3. What proof backs it up? 4. Why your approach?",
                      },
                    ].map((a) => (
                      <div
                        key={a.label}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="font-mono text-[10px] font-semibold text-[#0562EF]">
                            {a.label}
                          </div>
                          <div className="text-[13.5px] font-semibold text-[#0A0A0A]">
                            {a.hook}
                          </div>
                          <p className="text-xs text-[#334155]">{a.body}</p>
                        </div>
                        <span className="px-3.5 py-1.5 rounded-full bg-[#0A0A0A] text-[#FFFFFF] text-xs font-medium shrink-0 self-start sm:self-center">
                          Open in Posts →
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* MODE 2: SCHEDULED CALLING ASSISTANT */}
          {mode === "call" ? (
            <div className="max-w-2xl space-y-6 sim-pop-in">
              <div className="pb-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-[#0A0A0A]">
                    Scheduled Calling Assistant
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Calls only on the schedule you set, with an optional
                    pre-call summary—serving as a calm feedback &amp; learning
                    loop.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold shrink-0">
                  On
                </span>
              </div>

              <div className="divide-y divide-[#E2E8F0] border-b border-[#E2E8F0] text-xs">
                <div className="py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-[#0A0A0A]">
                      US phone number
                    </div>
                    <div className="text-[11px] text-emerald-700 mt-0.5">
                      ✓ Verified (+1 US)
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="clean-input rounded-lg px-2.5 py-1.5 font-mono text-[#0A0A0A] bg-[#EEF4FF]/50">
                      +1 US
                    </span>
                    <span className="clean-input rounded-lg px-3 py-1.5 font-mono text-[#0A0A0A] bg-white">
                      (415) 555-0148
                    </span>
                  </div>
                </div>

                <div className="py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-[#0A0A0A]">
                      Your chosen days · 08:15 AM ET
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      Pick only the days you want a quick feedback call—pause
                      anytime
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {VC_CALL_DAYS.map((d) => {
                      const on = Boolean(activeDays[d.id]);
                      const targetId = `vc-day-${d.id}`;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          aria-label={d.label}
                          data-sim-target={targetId}
                          onClick={() =>
                            setActiveDays((prev) => ({
                              ...prev,
                              [d.id]: !prev[d.id],
                            }))
                          }
                          className={`w-7 h-7 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                            on
                              ? "bg-[#0A0A0A] text-[#FFFFFF] border-[#0A0A0A]"
                              : "bg-white text-[#334155] border-[#E2E8F0]"
                          } ${sim.activeTargetId === targetId ? "sim-target-active" : ""}`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="py-4 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#0A0A0A]">
                    Pre-call summary
                  </span>
                  <span className="text-[#334155]">
                    Optional email summary sent before the call
                  </span>
                </div>

                <div className="py-4 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#0A0A0A]">
                    Before publishing
                  </span>
                  <span className="font-medium text-[#0562EF]">
                    Always waits for your approval (1-click edit or skip)
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {/* MODE 3: ASK A TEAMMATE (/v/[token]) */}
          {mode === "link" ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start sim-pop-in">
              <div className="xl:col-span-7 space-y-4">
                <div className="pb-4 border-b border-[#E2E8F0]">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                    No-Login Partner &amp; Executive Input Links
                  </div>
                  <h3 className="font-display font-semibold text-3xl text-[#0A0A0A] mt-0.5">
                    Collect a quick perspective from a partner or teammate.
                  </h3>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Who are you asking?
                  </div>
                  <div className="clean-input rounded-lg px-3.5 py-2 text-xs text-[#0A0A0A] bg-white">
                    Rohan (CTO)
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                    2 questions they will see on their phone
                  </div>
                  <div className="clean-input rounded-lg px-3.5 py-2.5 text-xs text-[#0A0A0A] bg-white leading-relaxed whitespace-pre-line">
                    {
                      "1. What was the trickiest scaling bottleneck we fixed this sprint?\n2. What advice would you give another CTO hitting the same wall?"
                    }
                  </div>
                </div>

                <button
                  type="button"
                  data-sim-target="vc-mint-link"
                  onClick={() => {
                    setLinkMinted(true);
                    setToast("Private phone link created & copied!");
                  }}
                  className={`px-5 py-2.5 rounded-full bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF] text-xs font-semibold transition-colors cursor-pointer ${
                    sim.activeTargetId === "vc-mint-link"
                      ? "sim-target-active"
                      : ""
                  }`}
                >
                  Create 2-Min Phone Link →
                </button>

                {linkMinted ? (
                  <div className="pt-3 border-t border-[#E2E8F0] space-y-2 sim-pop-in">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                      ✓ Private Phone Link Ready to Share
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg bg-white border border-[#E2E8F0]">
                      <span className="font-mono text-xs text-[#0A0A0A] truncate">
                        https://brandtopost.com/v/r8k2m9
                      </span>
                      <span className="text-xs font-semibold text-[#0562EF] shrink-0">
                        Copied ✓
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Right Authentic Mobile Phone Preview */}
              <div className="xl:col-span-5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#64748B] mb-2 text-center">
                  What They See On Their Phone
                </div>
                <div className="mx-auto max-w-[265px] rounded-[28px] border-[5px] border-[#0A0A0A] bg-white p-4 shadow-sm space-y-3.5">
                  <div className="w-10 h-1 rounded-full bg-[#C2D7DC] mx-auto" />
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-mono uppercase tracking-wider text-[#0562EF]">
                      BrandToPost · 2-Min Voice Note
                    </div>
                    <div className="text-sm font-semibold text-[#0A0A0A]">
                      Hi Rohan (CTO),
                    </div>
                    <p className="text-[11px] text-[#334155] leading-relaxed">
                      Arjun asked for a quick 2-minute voice answer. No login
                      needed.
                    </p>
                  </div>
                  <div className="py-2.5 border-y border-[#E2E8F0]/80 text-[11.5px] text-[#0A0A0A] leading-relaxed space-y-1">
                    <div>1. Trickiest scaling bottleneck fixed this sprint?</div>
                    <div>2. Advice for another CTO hitting that wall?</div>
                  </div>
                  <div className="w-full py-2.5 rounded-full bg-[#0A0A0A] text-[#FFFFFF] text-xs font-semibold text-center">
                    ● Tap to Record Answer
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {toast ? (
          <div className="sim-pop-in absolute bottom-4 right-4 z-30 bg-[#0A0A0A] text-[#FFFFFF] px-4 py-2 rounded-xl shadow-lg text-xs font-medium">
            ✓ {toast}
          </div>
        ) : null}
      </div>
    </SimBrowserFrame>
  );
}
