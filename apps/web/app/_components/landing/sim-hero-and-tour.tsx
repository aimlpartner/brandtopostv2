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
  SimWorkspaceSidebar,
  useChoreographedSim,
  type SimNavKey,
  type SimStep,
} from "./sim-engine";

/* -------------------------------------------------------------------------- */
/* 1. HERO END-TO-END WORKSPACE SIMULATION                                    */
/* -------------------------------------------------------------------------- */

const HERO_VOICE_TOPICS = [
  {
    id: "t1",
    title: "Something that happened on a customer or team call",
    desc: "Best for authentic founder stories & buyer trust",
  },
  {
    id: "t2",
    title: "A strong opinion most people in my industry get wrong",
    desc: "Best for contrarian takes that spark real debate",
  },
  {
    id: "t3",
    title: "A real win, mistake, or fix from this week",
    desc: "Best for practical breakdowns & swipeable carousels",
  },
] as const;

const HERO_EXTRACTED_ANGLES = [
  {
    id: "a1",
    label: "STORY / LESSON",
    hook: "An enterprise VP skipped our entire 2026 roadmap slide yesterday.",
    body: "She opened the 9-minute onboarding teardown we sent in March instead. Copying two steps cut their churn 18%.",
  },
  {
    id: "a2",
    label: "CONTRARIAN TAKE",
    hook: "Most founders ship new features to hide a leaky first ten minutes.",
    body: "Before adding another tab to the sidebar, fix the moment a new buyer decides whether they trust your product.",
  },
  {
    id: "a3",
    label: "HOW-TO STEPS",
    hook: "The 3-step onboarding audit we ran after 6 enterprise renewal calls:",
    body: "1. Watch the first 10 minutes silently. 2. Cut fields that only serve internal reporting. 3. Send a 9-minute setup loom.",
  },
] as const;

export function HeroWorkspaceSim() {
  const [nav, setNav] = useState<SimNavKey>("voice");
  const [voiceStage, setVoiceStage] = useState<"ready" | "live" | "result">(
    "ready"
  );
  const [selectedTopic, setSelectedTopic] = useState<number>(1);
  const [scheduleModalOpen, setScheduleModalOpen] = useState<boolean>(false);
  const [isScheduled, setIsScheduled] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  function resetAll() {
    setNav("voice");
    setVoiceStage("ready");
    setSelectedTopic(1);
    setScheduleModalOpen(false);
    setIsScheduled(false);
    setToast(null);
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "pick-topic",
      label: "Pick check-in",
      targetId: "hero-topic-0",
      cursorLabel: "Pick a feedback check-in focus",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1100,
      onEnter: () => {
        setNav("voice");
        setVoiceStage("ready");
        setScheduleModalOpen(false);
        setToast(null);
      },
      onClick: () => {
        setSelectedTopic(0);
      },
    },
    {
      id: "start-talking",
      label: "Start check-in",
      targetId: "hero-start-talk",
      cursorLabel: "Start optional companion check-in",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 2400,
      onClick: () => {
        setVoiceStage("live");
      },
    },
    {
      id: "finish-generate",
      label: "Extract 3 posts",
      targetId: "hero-finish-talk",
      cursorLabel: "Finish & extract 3 drafts",
      holdBeforeClickMs: 850,
      holdAfterClickMs: 2100,
      onEnter: () => {
        setNav("voice");
        setVoiceStage("live");
      },
      onClick: () => {
        setVoiceStage("result");
      },
    },
    {
      id: "open-posts",
      label: "Open in Posts",
      targetId: "hero-open-posts",
      cursorLabel: "Open draft in Posts studio",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 2200,
      onEnter: () => {
        setNav("voice");
        setVoiceStage("result");
      },
      onClick: () => {
        setNav("posts");
        setScheduleModalOpen(false);
      },
    },
    {
      id: "open-schedule",
      label: "Schedule post",
      targetId: "hero-schedule-btn",
      cursorLabel: "Open LinkedIn scheduler",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1750,
      onEnter: () => {
        setNav("posts");
        setIsScheduled(false);
      },
      onClick: () => {
        setScheduleModalOpen(true);
      },
    },
    {
      id: "confirm-schedule",
      label: "Queued live",
      targetId: "hero-confirm-schedule",
      cursorLabel: "Confirm + Auto 1st Comment",
      holdBeforeClickMs: 800,
      holdAfterClickMs: 2500,
      onEnter: () => {
        setNav("posts");
        setScheduleModalOpen(true);
      },
      onClick: () => {
        setScheduleModalOpen(false);
        setIsScheduled(true);
        setToast("Scheduled to LinkedIn via bundle.social!");
      },
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });
  const urlPath = nav === "posts" ? "posts" : "voice";

  return (
    <div className="space-y-3">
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
        minHeightClass="min-h-[580px]"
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
        <div className="flex flex-1 min-h-[580px]">
          <SimWorkspaceSidebar
            activeNav={nav}
            activeTargetId={sim.activeTargetId}
            scheduledCount={isScheduled ? 5 : 4}
            onSelectNav={(next) => {
              if (next === "voice" || next === "posts") {
                setNav(next);
              }
            }}
          />

          {/* Main Studio Area */}
          <div className="flex-1 flex flex-col min-w-0 relative bg-[#FFFFFF]">
            {nav === "voice" ? (
              <div className="flex-1 flex flex-col">
                {/* Authentic Calling Assistant Header */}
                <div className="h-14 px-5 sm:px-6 border-b border-[#E2E8F0] bg-[#FFFFFF] flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                      Calling Assistant
                    </span>
                    <div className="inline-flex bg-[#EEF4FF] p-0.5 rounded-lg border border-[#D9E4F7]">
                      <button
                        type="button"
                        onClick={() => setVoiceStage("ready")}
                        className="px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-[#0562EF] text-[#FFFFFF]"
                      >
                        Quick Check-In
                      </button>
                      <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium text-[#334155]">
                        Scheduled Call
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      </span>
                      <span className="hidden md:inline-flex px-2.5 py-1 text-[11.5px] font-medium text-[#334155]">
                        Guest Input Link
                      </span>
                    </div>
                  </div>
                  <span className="hidden sm:inline text-xs font-medium text-emerald-700">
                    Your schedule · Nothing forced
                  </span>
                </div>

                {/* Calling Assistant Canvas */}
                <div className="flex-1 p-5 sm:p-7">
                  {voiceStage === "ready" ? (
                    <div className="max-w-3xl space-y-6 sim-pop-in">
                      <div className="pb-4 border-b border-[#E2E8F0] space-y-1">
                        <div className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#0562EF] font-semibold">
                          Calling Assistant · Feedback &amp; Learning Loop
                        </div>
                        <h3 className="font-display text-3xl sm:text-4xl font-semibold text-[#0A0A0A] leading-tight">
                          Brief your companion on your schedule.
                        </h3>
                        <p className="text-xs sm:text-[13px] text-[#334155] leading-relaxed">
                          Not a forced daily interview. Pick a focus or review
                          your optional pre-call summary, hit{" "}
                          <strong>Start Check-In</strong>, and let your
                          companion sharpen your Brand Brain and draft 3
                          approval-ready posts.
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                          Step 1 · What do you want to talk about?
                        </div>
                        <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
                          {HERO_VOICE_TOPICS.map((t, idx) => {
                            const selected = selectedTopic === idx;
                            const isTarget =
                              sim.activeTargetId === `hero-topic-${idx}`;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                data-sim-target={`hero-topic-${idx}`}
                                onClick={() => setSelectedTopic(idx)}
                                className={`w-full text-left py-3 px-2.5 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                                  selected
                                    ? "bg-[#EEF4FF]"
                                    : "hover:bg-[#F7F9FC]"
                                } ${isTarget ? "sim-target-active rounded-lg" : ""}`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span
                                    className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                      selected
                                        ? "border-[#0562EF] bg-[#0562EF]"
                                        : "border-[#94A3B8] bg-white"
                                    }`}
                                  >
                                    {selected ? (
                                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                    ) : null}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-semibold text-[#0A0A0A]">
                                      {t.title}
                                    </div>
                                    <div className="text-[11.5px] text-[#64748B] mt-0.5">
                                      {t.desc}
                                    </div>
                                  </div>
                                </div>
                                <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                                  0{idx + 1}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 pt-1">
                        <button
                          type="button"
                          data-sim-target="hero-start-talk"
                          onClick={() => setVoiceStage("live")}
                          className={`px-6 py-2.5 rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs sm:text-[13px] font-semibold inline-flex items-center gap-2 transition-colors shadow-sm cursor-pointer ${
                            sim.activeTargetId === "hero-start-talk"
                              ? "sim-target-active"
                              : ""
                          }`}
                        >
                          <svg
                            className="w-4 h-4"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                            <line x1="12" x2="12" y1="19" y2="22" />
                          </svg>
                          <span>Start Check-In</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoiceStage("result")}
                          className="text-xs text-[#334155] hover:text-[#0562EF] underline underline-offset-4 cursor-pointer"
                        >
                          See an example completed check-in →
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {voiceStage === "live" ? (
                    <div className="max-w-3xl space-y-6 sim-pop-in">
                      <div className="pb-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                          <span className="text-xs font-semibold text-[#0A0A0A]">
                            Listening to your mic
                          </span>
                          <div className="flex items-center gap-1 h-4 px-1 rec-active">
                            <span className="eq-bar w-0.5 h-3 bg-[#0A0A0A]/45 rounded-full" />
                            <span className="eq-bar w-0.5 h-4 bg-[#0562EF] rounded-full" />
                            <span className="eq-bar w-0.5 h-2.5 bg-[#0A0A0A]/45 rounded-full" />
                            <span className="eq-bar w-0.5 h-4 bg-[#0562EF] rounded-full" />
                            <span className="eq-bar w-0.5 h-3 bg-[#0A0A0A]/55 rounded-full" />
                          </div>
                          <span className="font-mono text-xs text-[#64748B]">
                            01:18
                          </span>
                          <span className="hidden sm:inline font-mono text-[10px] text-[#0562EF] bg-[#EEF4FF] px-2 py-0.5 rounded">
                            LiveKit · Real-time
                          </span>
                        </div>

                        <button
                          type="button"
                          data-sim-target="hero-finish-talk"
                          onClick={() => setVoiceStage("result")}
                          className={`px-4 py-1.5 rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs font-semibold transition-colors cursor-pointer ${
                            sim.activeTargetId === "hero-finish-talk"
                              ? "sim-target-active"
                              : ""
                          }`}
                        >
                          Finish &amp; Generate 3 Posts →
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#0562EF] font-semibold">
                          Question 2 of 3 · Answer out loud
                        </div>
                        <div className="font-display text-2xl sm:text-3xl font-semibold text-[#0A0A0A] leading-snug">
                          What surprised you most on that enterprise renewal
                          call?
                        </div>
                      </div>

                      <div className="py-2.5 border-y border-[#E2E8F0] flex flex-wrap items-center gap-4 text-xs">
                        <span className="text-[10.5px] uppercase tracking-wider font-semibold text-[#64748B]">
                          Captured so far:
                        </span>
                        <span className="text-emerald-700 font-medium">
                          ✓ Real moment
                        </span>
                        <span className="text-emerald-700 font-medium">
                          ✓ Specific number (-18% churn)
                        </span>
                        <span className="text-emerald-700 font-medium">
                          ✓ Clear takeaway
                        </span>
                      </div>

                      <div className="space-y-3 text-[13px] leading-relaxed">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                          Live Transcript
                        </div>
                        <div className="flex gap-3">
                          <span className="text-[11px] font-mono font-semibold text-[#0562EF] w-20 shrink-0 mt-0.5">
                            Companion
                          </span>
                          <p className="text-[#334155]">
                            What happened when you showed the Q3 roadmap slide?
                          </p>
                        </div>
                        <div className="flex gap-3">
                          <span className="text-[11px] font-mono font-semibold text-[#0A0A0A] w-20 shrink-0 mt-0.5">
                            You
                          </span>
                          <p className="text-[#0A0A0A] font-medium">
                            She literally skipped the roadmap slide. She opened
                            the 9-minute onboarding teardown we sent in March
                            and told me copying two setup steps cut their team
                            churn 18%.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {voiceStage === "result" ? (
                    <div className="max-w-3xl space-y-5 sim-pop-in">
                      <div className="pb-4 border-b border-[#E2E8F0] flex flex-wrap items-end justify-between gap-3">
                        <div>
                          <div className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-emerald-700">
                            ✓ Transcribed &amp; Filler-Free
                          </div>
                          <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#0A0A0A] mt-0.5">
                            Enterprise Renewal Call · Onboarding &gt; Roadmap
                          </h3>
                          <div className="text-xs text-[#64748B] mt-0.5">
                            Arjun Mehta · Browser Mic · 1m 24s · 3 LinkedIn
                            posts extracted
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setVoiceStage("ready")}
                          className="px-3 py-1.5 rounded-full border border-[#E2E8F0] bg-white text-xs font-medium text-[#0A0A0A] cursor-pointer"
                        >
                          + Record another
                        </button>
                      </div>

                      <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
                        {HERO_EXTRACTED_ANGLES.map((angle, idx) => (
                          <div
                            key={angle.id}
                            className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1 flex-1 min-w-0">
                              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0562EF]">
                                {angle.label}
                              </div>
                              <div className="text-[13.5px] font-semibold text-[#0A0A0A] leading-snug">
                                {angle.hook}
                              </div>
                              <p className="text-xs text-[#334155] leading-relaxed">
                                {angle.body}
                              </p>
                            </div>
                            <button
                              type="button"
                              data-sim-target={
                                idx === 0 ? "hero-open-posts" : undefined
                              }
                              onClick={() => setNav("posts")}
                              className={`px-4 py-1.5 rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs font-medium shrink-0 self-start sm:self-center transition-colors cursor-pointer ${
                                idx === 0 &&
                                sim.activeTargetId === "hero-open-posts"
                                  ? "sim-target-active"
                                  : ""
                              }`}
                            >
                              Open in Posts →
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              /* AUTHENTIC POSTS STUDIO VIEW */
              <div className="flex-1 flex flex-col sim-pop-in">
                <div className="h-14 px-5 sm:px-6 border-b border-[#E2E8F0] bg-[#FFFFFF] flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-4">
                    <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                      Posts
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-semibold text-[#0562EF] border-b-2 border-[#0562EF] pb-0.5">
                        All (2)
                      </span>
                      <span className="text-[#64748B]">Drafts</span>
                      <span className="text-[#64748B]">Planned</span>
                      <span className="text-[#64748B]">Scheduled</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNav("voice");
                      setVoiceStage("ready");
                    }}
                    className="text-xs font-medium text-[#334155] hover:text-[#0562EF] cursor-pointer"
                  >
                    Open Calling Assistant →
                  </button>
                </div>

                <div className="p-5 sm:p-6 space-y-5 flex-1">
                  {/* Compact Composer Bar */}
                  <div className="pb-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-semibold text-[#0A0A0A]">
                        New post
                      </span>
                      <span className="px-2.5 py-1 rounded-md bg-[#0562EF] text-white text-[11px] font-medium">
                        Guided (AI)
                      </span>
                      <span className="text-[#64748B]">
                        Voice:{" "}
                        <strong className="text-[#0A0A0A]">Arjun Mehta</strong>
                      </span>
                      <span className="text-[#64748B]">
                        Visual:{" "}
                        <strong className="text-[#0A0A0A]">
                          Auto (4:5 Plate)
                        </strong>
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-700">
                      ✓ Brand DNA + Story Vault applied
                    </span>
                  </div>

                  {/* 2 Authentic LinkedIn Mobile Feed Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                    {/* Card 1 */}
                    <div className="flex flex-col gap-2">
                      <div className="px-1 flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#0A0A0A]">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isScheduled ? "bg-emerald-600" : "bg-[#0562EF]"
                            }`}
                          />
                          <span>
                            {isScheduled
                              ? "Scheduled · Tue 9:30 AM"
                              : "Ready to review"}
                          </span>
                        </span>
                        <span className="text-[#64748B]">My own voice</span>
                      </div>

                      <div className="li-mobile-card bg-white border border-[#E0DFDC] rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
                        <div className="px-3.5 pt-3 pb-2 flex items-start gap-2.5">
                          <div className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                            AM
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 leading-[1.2]">
                              <span className="text-[13.5px] font-semibold text-[#000000e6] truncate">
                                Arjun Mehta
                              </span>
                              <span className="text-[11.5px] text-[#00000099]">
                                · 1st
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[#00000099] truncate mt-0.5">
                              Founder @ Northstar · Helping B2B teams grow clearly
                            </div>
                            <div className="text-[11px] text-[#00000099]">
                              1h · 🌐
                            </div>
                          </div>
                        </div>

                        <div className="px-3.5 pb-2.5 text-[12.5px] leading-[1.45] text-[#000000e6] space-y-1.5">
                          <p className="font-medium">
                            An enterprise VP skipped our entire 2026 roadmap
                            slide yesterday.
                          </p>
                          <p>
                            She pulled up the 9-minute onboarding teardown we
                            sent in March—copying two setup steps cut their team
                            churn 18%.
                          </p>
                        </div>

                        <div className="border-y border-[#E0DFDC] bg-[#FAF7F2] overflow-hidden">
                          <div className="h-24 overflow-hidden">
                            <img
                              src="/landing/still-life-stone.jpg"
                              alt="Editorial still-life visual"
                              className="w-full h-full object-cover object-center"
                            />
                          </div>
                          <div className="px-4 py-3 border-t border-[#E6DFD3] flex items-end justify-between gap-2">
                            <div
                              style={{
                                fontFamily:
                                  'var(--font-display), var(--font-inter), sans-serif',
                              }}
                              className="text-[20px] text-[#1C1917] leading-[1.1]"
                            >
                              Fix day one before you pitch month six.
                            </div>
                            <span className="text-[10px] text-[#78716C] shrink-0">
                              Northstar
                            </span>
                          </div>
                        </div>

                        {isScheduled ? (
                          <div className="px-3.5 py-1.5 bg-[#F7F9FC] border-b border-[#EBEBEB] text-[10.5px] text-[#334155] truncate">
                            <span className="font-semibold text-[#0562EF]">
                              Auto 1st Comment (+1m):
                            </span>{" "}
                            Full 9-minute onboarding teardown link below.
                          </div>
                        ) : null}

                        <div className="px-1 py-1.5 grid grid-cols-4 text-[#00000099] text-[10.5px] font-semibold text-center">
                          <div>Like</div>
                          <div>Comment</div>
                          <div>Repost</div>
                          <div>Send</div>
                        </div>
                      </div>

                      <div className="px-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#334155]">
                          Edit copy
                        </span>
                        {isScheduled ? (
                          <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                            Scheduled ✓
                          </span>
                        ) : (
                          <button
                            type="button"
                            data-sim-target="hero-schedule-btn"
                            onClick={() => setScheduleModalOpen(true)}
                            className={`px-3.5 py-1.5 bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                              sim.activeTargetId === "hero-schedule-btn"
                                ? "sim-target-active"
                                : ""
                            }`}
                          >
                            Schedule
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Card 2 */}
                    <div className="hidden md:flex flex-col gap-2">
                      <div className="px-1 flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#0A0A0A]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#64748B]" />
                          <span>Draft · Angle #2</span>
                        </span>
                        <span className="text-[#64748B]">Multi-Slide PDF</span>
                      </div>

                      <div className="li-mobile-card bg-white border border-[#E0DFDC] rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
                        <div className="px-3.5 pt-3 pb-2 flex items-start gap-2.5">
                          <div className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                            AM
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 leading-[1.2]">
                              <span className="text-[13.5px] font-semibold text-[#000000e6] truncate">
                                Arjun Mehta
                              </span>
                              <span className="text-[11.5px] text-[#00000099]">
                                · 1st
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[#00000099] truncate mt-0.5">
                              Founder @ Northstar · Helping B2B teams grow clearly
                            </div>
                            <div className="text-[11px] text-[#00000099]">
                              Draft · 🌐
                            </div>
                          </div>
                        </div>

                        <div className="px-3.5 pb-2.5 text-[12.5px] leading-[1.45] text-[#000000e6] space-y-1.5">
                          <p className="font-medium">
                            The 3-step onboarding audit we ran after 6 renewal
                            calls:
                          </p>
                          <p className="text-[#00000099]">
                            Swipe through the exact checklist we use before
                            shipping anything new…
                          </p>
                        </div>

                        <div className="relative h-36 border-y border-[#E0DFDC] overflow-hidden bg-[#F7F3EB] p-4 flex flex-col justify-between text-[#19332A]">
                          <div className="flex items-center justify-between text-[9.5px] uppercase tracking-[0.14em] text-[#5C6E66]">
                            <span className="font-semibold">Northstar</span>
                            <span style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
                              01 / 05
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            <div className="w-6 h-[2px] bg-[#B45338]" />
                            <div
                              style={{
                                fontFamily:
                                  'var(--font-display), var(--font-inter), sans-serif',
                              }}
                              className="text-[22px] leading-[1.1] max-w-[88%]"
                            >
                              3 checks before building another feature
                            </div>
                          </div>
                          <span className="text-[10px] text-[#4A5E55]">
                            Swipe →
                          </span>
                        </div>

                        <div className="px-1 py-1.5 grid grid-cols-4 text-[#00000099] text-[10.5px] font-semibold text-center">
                          <div>Like</div>
                          <div>Comment</div>
                          <div>Repost</div>
                          <div>Send</div>
                        </div>
                      </div>

                      <div className="px-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#334155]">
                          Edit copy
                        </span>
                        <span className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-medium text-[#0A0A0A]">
                          Save as Planned
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SchedulePostModal Overlay */}
            {scheduleModalOpen ? (
              <div className="absolute inset-0 z-30 bg-[#0A0A0A]/35 backdrop-blur-[1px] flex items-center justify-center p-4">
                <div className="sim-pop-in bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
                    <span className="font-display text-sm font-semibold text-[#0A0A0A]">
                      Schedule to LinkedIn
                    </span>
                    <button
                      type="button"
                      onClick={() => setScheduleModalOpen(false)}
                      className="text-xs text-[#64748B] hover:text-[#0A0A0A] cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="p-5 space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg bg-[#F7F9FC] border border-[#E2E8F0] p-2.5">
                        <div className="text-[10px] text-[#64748B] uppercase font-mono">
                          Date
                        </div>
                        <div className="font-semibold text-[#0A0A0A] mt-0.5">
                          Tue, May 19, 2026
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#EEF4FF] border border-[#D9E4F7] p-2.5">
                        <div className="text-[10px] text-[#0562EF] uppercase font-mono font-semibold">
                          Peak Window
                        </div>
                        <div className="font-semibold text-[#0562EF] mt-0.5">
                          09:30 AM ET
                        </div>
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#F7F9FC] border border-[#E2E8F0] p-3 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#0A0A0A]">
                          Auto First Comment (+1 min)
                        </span>
                        <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                          Active
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        Drops your teardown link in comment #1 via bundle.social
                        so reach is never throttled.
                      </p>
                    </div>
                  </div>
                  <div className="px-5 py-3.5 border-t border-[#E2E8F0] flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setScheduleModalOpen(false)}
                      className="px-3.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-medium text-[#0A0A0A] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-sim-target="hero-confirm-schedule"
                      onClick={() => {
                        setScheduleModalOpen(false);
                        setIsScheduled(true);
                        setToast("Scheduled to LinkedIn via bundle.social!");
                      }}
                      className={`px-4 py-1.5 rounded-lg bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs font-semibold transition-colors cursor-pointer ${
                        sim.activeTargetId === "hero-confirm-schedule"
                          ? "sim-target-active"
                          : ""
                      }`}
                    >
                      Confirm Schedule →
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {toast ? (
              <div className="sim-pop-in absolute bottom-4 right-4 z-30 bg-[#0A0A0A] text-white px-4 py-2 rounded-xl shadow-xl text-xs font-medium border border-white/10">
                ✓ {toast}
              </div>
            ) : null}
          </div>
        </div>
      </SimBrowserFrame>

      <p className="text-center text-xs text-[#0A0A0A]/50">
        Live interactive walkthrough of the real BrandToPost workspace — hover
        or click anywhere inside to try it yourself.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. FULL WORKSPACE SIDEBAR TOUR WITH REAL FAST FEED & REAL CREATORS         */
/* -------------------------------------------------------------------------- */

type TourScreen =
  | "voice"
  | "posts"
  | "inspiration"
  | "styles"
  | "calendar"
  | "brain";

const TOUR_ROUTE: Record<TourScreen, string> = {
  voice: "voice",
  posts: "posts",
  inspiration: "inspiration",
  styles: "styles",
  calendar: "calendar",
  brain: "brain",
};

export function FullWorkspaceTourSim({
  realFeedPosts,
  realCreators,
}: {
  realFeedPosts: ReadonlyArray<RealFeedPostDto>;
  realCreators: ReadonlyArray<RealCreatorStyleDto>;
}) {
  const [screen, setScreen] = useState<TourScreen>("voice");
  const [voiceMode, setVoiceMode] = useState<"self" | "call">("self");
  const [mentionBrand, setMentionBrand] = useState<boolean>(false);
  const [inspFilter, setInspFilter] = useState<"all" | "outliers">("all");
  const [selectedCreatorIdx, setSelectedCreatorIdx] = useState<number>(0);
  const [calView, setCalView] = useState<"month" | "week">("month");
  const [brainChapter, setBrainChapter] = useState<"identity" | "stories">(
    "identity"
  );

  const featuredCreators = realCreators.slice(0, 4);
  const activeCreator =
    featuredCreators[selectedCreatorIdx] ?? featuredCreators[0];
  const targetCreator = featuredCreators[1] ?? featuredCreators[0];

  const featuredFeed =
    inspFilter === "outliers"
      ? realFeedPosts.filter((p) => p.outlier >= 7).slice(0, 2)
      : realFeedPosts.slice(0, 2);

  function resetAll() {
    setScreen("voice");
    setVoiceMode("self");
    setMentionBrand(false);
    setInspFilter("all");
    setSelectedCreatorIdx(0);
    setCalView("month");
    setBrainChapter("identity");
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "tour-voice",
      label: "Calling Assistant",
      targetId: "tour-voice-call",
      cursorLabel: "View Scheduled Calling Assistant",
      holdBeforeClickMs: 780,
      holdAfterClickMs: 2000,
      onEnter: () => {
        setScreen("voice");
        setVoiceMode("self");
      },
      onClick: () => setVoiceMode("call"),
    },
    {
      id: "tour-nav-posts",
      label: "Posts Studio",
      targetId: "nav-posts",
      cursorLabel: "Open Posts Studio",
      holdBeforeClickMs: 650,
      holdAfterClickMs: 850,
      onClick: () => setScreen("posts"),
    },
    {
      id: "tour-posts-brand",
      label: "Brand Weave",
      targetId: "tour-posts-brand",
      cursorLabel: "Weave Company Brand naturally",
      holdBeforeClickMs: 680,
      holdAfterClickMs: 2000,
      onEnter: () => setScreen("posts"),
      onClick: () => setMentionBrand(true),
    },
    {
      id: "tour-nav-insp",
      label: "Inspiration",
      targetId: "nav-inspiration",
      cursorLabel: "Open Real Outlier Fast Feed",
      holdBeforeClickMs: 650,
      holdAfterClickMs: 800,
      onClick: () => setScreen("inspiration"),
    },
    {
      id: "tour-insp-outliers",
      label: "9.9× Outliers",
      targetId: "tour-insp-outliers",
      cursorLabel: "Filter 9.9× real outlier posts",
      holdBeforeClickMs: 650,
      holdAfterClickMs: 2100,
      onEnter: () => setScreen("inspiration"),
      onClick: () => setInspFilter("outliers"),
    },
    {
      id: "tour-nav-styles",
      label: "Writing Styles",
      targetId: "nav-styles",
      cursorLabel: "Open 180-Creator Library",
      holdBeforeClickMs: 650,
      holdAfterClickMs: 800,
      onClick: () => setScreen("styles"),
    },
    {
      id: "tour-style-pick",
      label: "Clone Structure",
      targetId: "tour-style-pick-1",
      cursorLabel: `Apply ${targetCreator?.name ?? "creator"} style`,
      holdBeforeClickMs: 700,
      holdAfterClickMs: 2200,
      onEnter: () => setScreen("styles"),
      onClick: () => setSelectedCreatorIdx(1),
    },
    {
      id: "tour-nav-cal",
      label: "Calendar",
      targetId: "nav-calendar",
      cursorLabel: "Open Content Calendar",
      holdBeforeClickMs: 650,
      holdAfterClickMs: 800,
      onClick: () => setScreen("calendar"),
    },
    {
      id: "tour-cal-week",
      label: "Week Planner",
      targetId: "tour-cal-week",
      cursorLabel: "Switch to Week planner",
      holdBeforeClickMs: 680,
      holdAfterClickMs: 2000,
      onEnter: () => setScreen("calendar"),
      onClick: () => setCalView("week"),
    },
    {
      id: "tour-nav-brain",
      label: "My Brain",
      targetId: "nav-brain",
      cursorLabel: "Inspect My Brain",
      holdBeforeClickMs: 650,
      holdAfterClickMs: 800,
      onClick: () => setScreen("brain"),
    },
    {
      id: "tour-brain-stories",
      label: "Story Vault",
      targetId: "tour-brain-stories",
      cursorLabel: "Open Story & Proof Vault",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 2100,
      onEnter: () => setScreen("brain"),
      onClick: () => setBrainChapter("stories"),
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });

  const mobileTabs: ReadonlyArray<{ key: TourScreen; label: string }> = [
    { key: "voice", label: "Assistant" },
    { key: "posts", label: "Posts" },
    { key: "inspiration", label: "Research" },
    { key: "styles", label: "Formats" },
    { key: "calendar", label: "Calendar" },
    { key: "brain", label: "My Brain" },
  ];

  return (
    <div className="space-y-3">
      <SimBrowserFrame
        urlPath={TOUR_ROUTE[screen]}
        surface="on-white"
        steps={[
          { id: "v", label: "Assistant" },
          { id: "p", label: "Posts" },
          { id: "i", label: "Research" },
          { id: "s", label: "Formats" },
          { id: "c", label: "Calendar" },
          { id: "b", label: "My Brain" },
        ]}
        activeStepIdx={
          screen === "voice"
            ? 0
            : screen === "posts"
              ? 1
              : screen === "inspiration"
                ? 2
                : screen === "styles"
                  ? 3
                  : screen === "calendar"
                    ? 4
                    : 5
        }
        isPaused={sim.isPaused}
        userPaused={sim.userPaused}
        onJumpStep={(groupIdx) => {
          const map = [0, 1, 3, 5, 7, 9];
          sim.jumpToStep(map[groupIdx] ?? 0);
        }}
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
        {/* Mobile Horizontal Nav */}
        <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto px-3 py-2.5 bg-[#F7F9FC] border-b border-[#E2E8F0]">
          {mobileTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setScreen(t.key)}
              className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                screen === t.key
                  ? "bg-[#0562EF] text-white"
                  : "text-[#334155]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-1 min-h-[600px]">
          <SimWorkspaceSidebar
            activeNav={screen}
            activeTargetId={sim.activeTargetId}
            onSelectNav={(k) => {
              if (
                k === "voice" ||
                k === "posts" ||
                k === "inspiration" ||
                k === "styles" ||
                k === "calendar" ||
                k === "brain"
              ) {
                setScreen(k);
              }
            }}
          />

          <div className="flex-1 flex flex-col min-w-0 bg-[#FFFFFF]">
            {/* 1. CALLING ASSISTANT */}
            {screen === "voice" ? (
              <div className="flex-1 flex flex-col sim-pop-in">
                <div className="h-14 px-6 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                      Calling Assistant
                    </span>
                    <div className="inline-flex bg-[#EEF4FF] p-0.5 rounded-lg border border-[#D9E4F7]">
                      <button
                        type="button"
                        onClick={() => setVoiceMode("self")}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                          voiceMode === "self"
                            ? "bg-[#0562EF] text-white"
                            : "text-[#334155]"
                        }`}
                      >
                        Quick Check-In
                      </button>
                      <button
                        type="button"
                        data-sim-target="tour-voice-call"
                        onClick={() => setVoiceMode("call")}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                          voiceMode === "call"
                            ? "bg-[#0562EF] text-white"
                            : "text-[#334155]"
                        } ${sim.activeTargetId === "tour-voice-call" ? "sim-target-active" : ""}`}
                      >
                        <span>Scheduled Call</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      </button>
                    </div>
                  </div>
                  <span className="hidden sm:inline text-xs font-medium text-emerald-700">
                    On your schedule
                  </span>
                </div>

                <div className="p-6 sm:p-8 flex-1">
                  {voiceMode === "self" ? (
                    <div className="max-w-2xl space-y-5">
                      <h3 className="font-display text-3xl font-semibold text-[#0A0A0A]">
                        Feedback &amp; learning loop—only when you want it.
                      </h3>
                      <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
                        Hop on a quick browser check-in, schedule your calling
                        assistant with an optional pre-call summary, or collect
                        input from a partner—nothing is ever forced.
                      </p>
                      <div className="rounded-xl bg-[#F7F9FC] border border-[#E2E8F0] p-4 space-y-2.5 text-xs">
                        <div className="font-mono text-[10.5px] uppercase text-emerald-700">
                          ✓ Latest check-in · 01:42 · Brain updated + 3 drafts
                        </div>
                        <div className="font-semibold text-[#0A0A0A]">
                          “Why our enterprise renewal skipped the roadmap slide”
                        </div>
                        <p className="text-[#334155]">
                          Captured your feedback, updated your Brand Brain, and
                          queued 3 approval-ready drafts in your voice.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="max-w-2xl space-y-5 sim-pop-in">
                      <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
                        <div>
                          <h3 className="font-display text-lg font-semibold text-[#0A0A0A]">
                            Scheduled Calling Assistant (US +1)
                          </h3>
                          <p className="text-xs text-[#64748B] mt-0.5">
                            User-set cadence · Optional summary before the call
                            · Feedback &amp; learning loop
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                          Your schedule ✓
                        </span>
                      </div>
                      <div className="divide-y divide-[#E2E8F0] text-xs">
                        <div className="py-3 flex items-center justify-between">
                          <span className="font-medium text-[#0A0A0A]">
                            Verified Phone
                          </span>
                          <span className="font-mono text-emerald-700">
                            +1 (415) 555-0148 ✓
                          </span>
                        </div>
                        <div className="py-3 flex items-center justify-between">
                          <span className="font-medium text-[#0A0A0A]">
                            Your Schedule
                          </span>
                          <span className="font-medium text-[#0A0A0A]">
                            Mon, Thu · 08:15 AM ET (skip anytime)
                          </span>
                        </div>
                        <div className="py-3 flex items-center justify-between">
                          <span className="font-medium text-[#0A0A0A]">
                            Pre-Call Summary &amp; Approval
                          </span>
                          <span className="text-[#0562EF] font-medium">
                            Optional brief before call · You approve every post
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* 2. POSTS STUDIO */}
            {screen === "posts" ? (
              <div className="flex-1 flex flex-col sim-pop-in">
                <div className="h-14 px-6 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                      Posts
                    </span>
                    <span className="text-xs text-[#64748B]">
                      Guided (AI) · Mobile Fold Linter · Auto Visuals
                    </span>
                  </div>
                  <label
                    data-sim-target="tour-posts-brand"
                    className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#F7F9FC] border border-[#E2E8F0] text-xs font-medium text-[#0A0A0A] cursor-pointer ${
                      sim.activeTargetId === "tour-posts-brand"
                        ? "sim-target-active"
                        : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={mentionBrand}
                      onChange={(e) => setMentionBrand(e.target.checked)}
                      className="accent-[#0562EF]"
                    />
                    <span>Mention Northstar</span>
                  </label>
                </div>

                <div className="p-6 flex-1 grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                  <div className="li-mobile-card bg-white border border-[#E0DFDC] rounded-xl overflow-hidden shadow-xs">
                    <div className="px-3.5 pt-3 pb-2 flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-full bg-[#0A0A0A] text-white text-xs font-semibold flex items-center justify-center">
                        AM
                      </span>
                      <div>
                        <div className="text-[13px] font-semibold text-[#000000e6]">
                          Arjun Mehta · 1st
                        </div>
                        <div className="text-[11px] text-[#00000099]">
                          Founder @ Northstar · 1h · 🌐
                        </div>
                      </div>
                    </div>
                    <div className="px-3.5 pb-3 text-[12.5px] leading-[1.45] text-[#000000e6] space-y-2">
                      <p className="font-medium">
                        Most business owners don’t have a marketing problem.
                        They have a clarity problem.
                      </p>
                      <p>
                        We rewrote four homepage objections from six real client
                        calls—and demo bookings climbed 38% in two weeks.
                      </p>
                      {mentionBrand ? (
                        <p className="text-[#0562EF] font-medium border-l-2 border-[#0562EF] pl-2.5 sim-pop-in">
                          It’s the exact positioning sprint we run inside
                          Northstar Consulting before touching ad spend.
                        </p>
                      ) : null}
                    </div>
                    <div className="border-t border-[#E0DFDC] bg-[#FAF7F2]">
                      <div className="h-20 overflow-hidden">
                        <img
                          src="/landing/still-life-stone.jpg"
                          alt="Editorial visual"
                          className="w-full h-full object-cover object-center"
                        />
                      </div>
                      <div className="px-3.5 py-2.5 border-t border-[#E6DFD3]">
                        <div
                          style={{
                            fontFamily:
                              'var(--font-display), var(--font-inter), sans-serif',
                          }}
                          className="text-[19px] leading-tight text-[#1C1917]"
                        >
                          Same product. Clearer words. +38% demos.
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F7F9FC] border border-[#E2E8F0] p-4 space-y-3 text-xs">
                    <div className="font-mono text-[10.5px] uppercase text-[#0562EF] font-semibold">
                      Live Mobile Fold &amp; Anti-Slop Checks
                    </div>
                    <div className="divide-y divide-[#E2E8F0]">
                      <div className="py-2 flex justify-between">
                        <span className="text-[#64748B]">Anti-Slop Linter</span>
                        <span className="font-semibold text-emerald-700">
                          0 clichés · Clean ✓
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-[#64748B]">Mobile Fold</span>
                        <span className="font-mono text-[#0A0A0A]">
                          92 / 210ch ✓
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-[#64748B]">Company Blend</span>
                        <span className="font-medium text-[#0562EF]">
                          {mentionBrand ? "Subtle mention ON" : "Personal only"}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-[#64748B]">Visual Format</span>
                        <span className="font-medium text-[#0A0A0A]">
                          4:5 Editorial Plate
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 3. REAL FAST FEED INSPIRATION */}
            {screen === "inspiration" ? (
              <div className="flex-1 flex flex-col sim-pop-in">
                <div className="h-14 px-6 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                      Inspiration
                    </span>
                    <span className="hidden sm:inline text-xs text-[#64748B]">
                      Real LinkedIn Outlier Fast Feed (60 live posts)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInspFilter("all")}
                      className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                        inspFilter === "all"
                          ? "bg-[#0562EF] text-white border-[#0562EF]"
                          : "bg-white text-[#334155] border-[#E2E8F0]"
                      }`}
                    >
                      All posts
                    </button>
                    <button
                      type="button"
                      data-sim-target="tour-insp-outliers"
                      onClick={() => setInspFilter("outliers")}
                      className={`px-3 py-1 rounded-full text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer ${
                        inspFilter === "outliers"
                          ? "bg-[#0562EF] text-white border-[#0562EF]"
                          : "bg-white text-[#334155] border-[#E2E8F0]"
                      } ${sim.activeTargetId === "tour-insp-outliers" ? "sim-target-active" : ""}`}
                    >
                      <span className="w-2 h-2 rounded-full bg-rose-500" />
                      <span>Outliers (7×+)</span>
                    </button>
                  </div>
                </div>

                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                  {featuredFeed.map((post) => (
                    <article
                      key={post.id}
                      className={`rounded-2xl bg-[#FFFFFF] border overflow-hidden flex flex-col justify-between transition-all ${
                        inspFilter === "outliers"
                          ? "border-[#0562EF] shadow-md"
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
                          textClampTextOnly="line-clamp-10"
                          photoHeightClass="h-40"
                        />
                      </div>
                      <div>
                        <div className="px-4 py-2 flex items-center justify-between text-[11px] text-[#64748B]">
                          <span className="font-medium text-[#334155]">
                            {post.likes.toLocaleString()} reactions
                          </span>
                          <span>
                            {post.comments.toLocaleString()} comments ·{" "}
                            {post.reposts} reposts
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
                          <span className="font-semibold text-[#0562EF] shrink-0">
                            Remix →
                          </span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 4. REAL 180-CREATOR WRITING STYLES */}
            {screen === "styles" && activeCreator ? (
              <div className="flex-1 flex flex-col sim-pop-in">
                <div className="h-14 px-6 border-b border-[#E2E8F0] flex items-center justify-between">
                  <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                    Writing Styles
                  </span>
                  <span className="text-xs text-[#64748B]">
                    180 Real Compiled LinkedIn Creators · Structure Only
                  </span>
                </div>
                <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5 flex-1">
                  <div className="md:col-span-4 space-y-2">
                    {featuredCreators.map((creator, idx) => {
                      const active = idx === selectedCreatorIdx;
                      const targetId = `tour-style-pick-${idx}`;
                      return (
                        <button
                          key={creator.id}
                          type="button"
                          data-sim-target={targetId}
                          onClick={() => setSelectedCreatorIdx(idx)}
                          className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-2.5 cursor-pointer transition-colors ${
                            active
                              ? "bg-[#EEF4FF] border-[#0562EF]"
                              : "bg-white border-[#E2E8F0] hover:bg-[#F7F9FC]"
                          } ${sim.activeTargetId === targetId ? "sim-target-active" : ""}`}
                        >
                          <SafeAvatar
                            src={creator.avatarUrl}
                            name={creator.name}
                            initials={creator.initials}
                            bg={creator.avatarBg}
                            sizeClass="w-8 h-8"
                            textClass="text-[10px]"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0A0A0A] truncate">
                              {creator.name}
                            </div>
                            <div className="text-[10.5px] text-[#64748B] truncate">
                              {creator.shortTag}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="md:col-span-8 rounded-xl bg-[#F7F9FC] border border-[#E2E8F0] p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-display text-2xl font-semibold text-[#0A0A0A] block">
                          {activeCreator.name}
                        </span>
                        <span className="text-[11px] text-[#64748B] line-clamp-1">
                          {activeCreator.headline}
                        </span>
                      </div>
                      <span className="text-[10.5px] font-mono text-[#0562EF] bg-[#EEF4FF] border border-[#D9E4F7] px-2.5 py-0.5 rounded-full shrink-0">
                        🔒 Facts: yours only
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3 text-xs border-y border-[#E2E8F0] py-3">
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
                          Hook Max
                        </div>
                        <div className="font-mono font-semibold text-[#0A0A0A] mt-0.5">
                          ≤ {activeCreator.hookMaxChars}ch
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-[#64748B]">
                          1-Line Pacing
                        </div>
                        <div className="font-mono font-semibold text-[#0562EF] mt-0.5">
                          {activeCreator.oneLinePct}% lines
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[#0562EF] font-semibold">
                        Real Compiled Voice Pattern ·{" "}
                        {activeCreator.postsAnalyzedCount} Posts Analyzed
                      </div>
                      <p className="text-xs text-[#334155] leading-relaxed whitespace-pre-line line-clamp-5">
                        {activeCreator.samplePost}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 5. CALENDAR */}
            {screen === "calendar" ? (
              <div className="flex-1 flex flex-col sim-pop-in">
                <div className="h-14 px-6 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                  <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                    Calendar
                  </span>
                  <div className="inline-flex bg-[#EEF4FF] border border-[#D9E4F7] rounded-lg p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setCalView("month")}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        calView === "month"
                          ? "bg-white text-[#0A0A0A] shadow-2xs"
                          : "text-[#334155]"
                      }`}
                    >
                      Month
                    </button>
                    <button
                      type="button"
                      data-sim-target="tour-cal-week"
                      onClick={() => setCalView("week")}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        calView === "week"
                          ? "bg-white text-[#0A0A0A] shadow-2xs"
                          : "text-[#334155]"
                      } ${sim.activeTargetId === "tour-cal-week" ? "sim-target-active" : ""}`}
                    >
                      Week
                    </button>
                  </div>
                </div>
                <div className="p-6 flex-1">
                  {calView === "month" ? (
                    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden grid grid-cols-5 divide-x divide-[#E2E8F0]">
                      {["MON 18", "TUE 19", "WED 20", "THU 21", "FRI 22"].map(
                        (d, idx) => (
                          <div key={d} className="p-3 min-h-[210px] space-y-2">
                            <div className="font-mono text-[10px] text-[#64748B]">
                              {d}
                            </div>
                            {idx === 1 ? (
                              <div className="rounded-lg border border-[#D9E4F7] bg-[#EEF4FF] p-2 text-[11px] space-y-1">
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-600 mr-1" />
                                <span className="font-semibold text-[#0A0A0A]">
                                  09:30 AM
                                </span>
                                <div className="text-[#334155]">
                                  Onboarding &gt; Roadmap
                                </div>
                              </div>
                            ) : null}
                            {idx === 3 ? (
                              <div className="rounded-lg border border-dashed border-[#94A3B8] bg-[#F7F9FC] p-2 text-[11px] space-y-1">
                                <span className="font-mono text-[10px] text-[#64748B]">
                                  Planned slot
                                </span>
                                <div className="text-[#0A0A0A] font-medium">
                                  Pricing tier teardown
                                </div>
                              </div>
                            ) : null}
                          </div>
                        )
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sim-pop-in">
                      {[
                        {
                          day: "TUE 19",
                          status: "Scheduled",
                          time: "09:30 AM",
                          title: "Onboarding teardown cut churn 18%",
                          dashed: false,
                        },
                        {
                          day: "WED 20",
                          status: "Planned",
                          time: "Idea slot",
                          title: "Why clarity beats a 20-feature list",
                          dashed: true,
                        },
                        {
                          day: "FRI 22",
                          status: "Scheduled",
                          time: "08:30 AM",
                          title: "3-step homepage objection audit",
                          dashed: false,
                        },
                      ].map((card) => (
                        <div
                          key={card.day}
                          className={`rounded-xl p-4 space-y-2 text-xs ${
                            card.dashed
                              ? "border border-dashed border-[#94A3B8] bg-[#F7F9FC]"
                              : "border border-[#E2E8F0] bg-white shadow-xs"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] text-[#64748B]">
                              {card.day}
                            </span>
                            <span
                              className={`text-[10px] font-medium px-2 py-0.5 rounded ${
                                card.dashed
                                  ? "bg-[#EEF4FF] text-[#334155]"
                                  : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              }`}
                            >
                              {card.status}
                            </span>
                          </div>
                          <div className="font-semibold text-[#0A0A0A]">
                            {card.title}
                          </div>
                          <div className="font-mono text-[10.5px] text-[#64748B]">
                            {card.time} · Auto 1st Comment
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* 6. MY BRAIN */}
            {screen === "brain" ? (
              <div className="flex-1 flex flex-col sim-pop-in">
                <div className="h-14 px-6 border-b border-[#E2E8F0] flex items-center justify-between">
                  <span className="font-display text-[15px] font-semibold text-[#0A0A0A]">
                    My Brain · 7 chapters
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setBrainChapter("identity")}
                      className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                        brainChapter === "identity"
                          ? "bg-[#EEF4FF] text-[#0562EF]"
                          : "text-[#64748B]"
                      }`}
                    >
                      01 · Identity
                    </button>
                    <button
                      type="button"
                      data-sim-target="tour-brain-stories"
                      onClick={() => setBrainChapter("stories")}
                      className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                        brainChapter === "stories"
                          ? "bg-[#EEF4FF] text-[#0562EF]"
                          : "text-[#64748B]"
                      } ${sim.activeTargetId === "tour-brain-stories" ? "sim-target-active" : ""}`}
                    >
                      04 · Story &amp; Proof Vault
                    </button>
                  </div>
                </div>
                <div className="p-6 space-y-4">
                  {brainChapter === "identity" ? (
                    <div className="space-y-3 max-w-2xl">
                      <div className="font-mono text-[10.5px] uppercase text-[#0562EF] font-semibold">
                        Page 01 / 07
                      </div>
                      <h3 className="font-display text-3xl font-semibold text-[#0A0A0A]">
                        Personal Identity &amp; Story Arc
                      </h3>
                      <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
                        Arjun Mehta · Founder @ Northstar Consulting · Direct,
                        practical operator tone anchored to lived client work.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 sim-pop-in">
                      <div className="font-mono text-[10.5px] uppercase text-[#0562EF] font-semibold">
                        Page 04 / 07 · Story &amp; Proof Vault
                      </div>
                      <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0] text-xs">
                        {[
                          {
                            cat: "Call Story",
                            metric: "-18% churn",
                            title:
                              "Enterprise VP skipped roadmap slide for 9-minute onboarding teardown",
                          },
                          {
                            cat: "Real Win",
                            metric: "+38% demos",
                            title:
                              "Rewrote 4 homepage sections straight from 6 customer call recordings",
                          },
                        ].map((s) => (
                          <div
                            key={s.title}
                            className="py-3.5 flex items-center justify-between gap-4"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-[#EEF4FF] text-[10px] font-medium text-[#0562EF]">
                                  {s.cat}
                                </span>
                                <span className="font-mono font-semibold text-emerald-700">
                                  {s.metric}
                                </span>
                              </div>
                              <div className="font-semibold text-[#0A0A0A]">
                                {s.title}
                              </div>
                            </div>
                            <span className="px-3 py-1 rounded-full border border-[#E2E8F0] bg-white font-medium text-[#0A0A0A] shrink-0">
                              Draft post →
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </SimBrowserFrame>
    </div>
  );
}
