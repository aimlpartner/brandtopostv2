"use client";

import { useState } from "react";
import {
  SimBrowserFrame,
  SimCursor,
  useChoreographedSim,
  type SimStep,
} from "./sim-engine";

/* -------------------------------------------------------------------------- */
/* 1. CALENDAR + ANALYTICS & MCP SIMULATION (SECTION 8, #calendar)            */
/* -------------------------------------------------------------------------- */

const ANALYTICS_BARS: ReadonlyArray<{
  label: string;
  val: string;
  pct: number;
  peak?: boolean;
}> = [
  { label: "W1", val: "6.4K", pct: 38 },
  { label: "W2", val: "8.9K", pct: 54 },
  { label: "W3", val: "7.2K", pct: 44 },
  { label: "W4", val: "16.4K", pct: 95, peak: true },
  { label: "W5", val: "11.2K", pct: 68 },
  { label: "W6", val: "13.8K", pct: 82 },
];

export function CalendarAndAnalyticsSim() {
  const [sectionTab, setSectionTab] = useState<"calendar" | "analytics">(
    "calendar"
  );
  const [calView, setCalView] = useState<"month" | "week">("month");
  const [wedScheduled, setWedScheduled] = useState<boolean>(false);
  const [planModalOpen, setPlanModalOpen] = useState<boolean>(false);
  const [fridayAdded, setFridayAdded] = useState<boolean>(false);
  const [analyticsSub, setAnalyticsSub] = useState<"analytics" | "mcp">(
    "analytics"
  );
  const [toast, setToast] = useState<string | null>(null);

  function resetAll() {
    setSectionTab("calendar");
    setCalView("month");
    setWedScheduled(false);
    setPlanModalOpen(false);
    setFridayAdded(false);
    setAnalyticsSub("analytics");
    setToast(null);
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "cal-week",
      label: "Week view",
      targetId: "cal-view-week",
      cursorLabel: "Switch to Week planner",
      holdBeforeClickMs: 760,
      holdAfterClickMs: 1200,
      onEnter: () => {
        setSectionTab("calendar");
        setCalView("month");
        setPlanModalOpen(false);
        setToast(null);
      },
      onClick: () => setCalView("week"),
    },
    {
      id: "cal-confirm",
      label: "Confirm slot",
      targetId: "cal-confirm-wed",
      cursorLabel: "Promote Planned → Scheduled",
      holdBeforeClickMs: 740,
      holdAfterClickMs: 1850,
      onEnter: () => {
        setSectionTab("calendar");
        setCalView("week");
      },
      onClick: () => {
        setWedScheduled(true);
        setToast("Scheduled to LinkedIn via bundle.social!");
      },
    },
    {
      id: "cal-plan",
      label: "Plan new post",
      targetId: "cal-plan-btn",
      cursorLabel: "Open Plan Post modal",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 1100,
      onEnter: () => {
        setSectionTab("calendar");
        setToast(null);
      },
      onClick: () => setPlanModalOpen(true),
    },
    {
      id: "cal-save-slot",
      label: "Save slot",
      targetId: "cal-save-slot",
      cursorLabel: "Save safe Planned slot",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1700,
      onEnter: () => {
        setSectionTab("calendar");
        setPlanModalOpen(true);
      },
      onClick: () => {
        setPlanModalOpen(false);
        setFridayAdded(true);
        setToast("Added Friday 09:30 AM slot to calendar");
      },
    },
    {
      id: "cal-analytics",
      label: "Analytics",
      targetId: "cal-tab-analytics",
      cursorLabel: "Check 30-day LinkedIn reach",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1950,
      onEnter: () => setToast(null),
      onClick: () => {
        setSectionTab("analytics");
        setAnalyticsSub("analytics");
      },
    },
    {
      id: "cal-mcp",
      label: "Remote MCP",
      targetId: "cal-tab-mcp",
      cursorLabel: "Connect Claude / ChatGPT MCP",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 2400,
      onEnter: () => setSectionTab("analytics"),
      onClick: () => setAnalyticsSub("mcp"),
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });

  return (
    <SimBrowserFrame
      urlPath={sectionTab === "calendar" ? "calendar" : "analytics"}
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
      {/* Top Workspace Section Header */}
      <div className="px-5 sm:px-6 pt-3.5 pb-3 border-b border-[#E2E8F0] bg-[#FFFFFF] space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="inline-flex bg-[#EEF4FF] p-0.5 rounded-lg border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setSectionTab("calendar")}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  sectionTab === "calendar"
                    ? "bg-[#0A0A0A] text-[#FFFFFF]"
                    : "text-[#334155]"
                }`}
              >
                Calendar
              </button>
              <button
                type="button"
                data-sim-target="cal-tab-analytics"
                onClick={() => setSectionTab("analytics")}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  sectionTab === "analytics"
                    ? "bg-[#0A0A0A] text-[#FFFFFF]"
                    : "text-[#334155]"
                } ${sim.activeTargetId === "cal-tab-analytics" ? "sim-target-active" : ""}`}
              >
                Analytics &amp; MCP
              </button>
            </div>
            <span className="hidden md:inline text-xs text-[#64748B]">
              {sectionTab === "calendar"
                ? "Planned slots stay inert · Scheduled posts publish via bundle.social"
                : "30-day LinkedIn reach & Free OAuth 2.1 Remote MCP"}
            </span>
          </div>

          {sectionTab === "calendar" ? (
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full border border-[#E2E8F0] bg-white text-xs font-medium text-[#0A0A0A]">
                Today
              </span>
              <span className="text-xs font-semibold text-[#0A0A0A] px-1">
                May 2026 ▾
              </span>
              <button
                type="button"
                data-sim-target="cal-plan-btn"
                onClick={() => setPlanModalOpen(true)}
                className={`px-3.5 py-1.5 rounded-full bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  sim.activeTargetId === "cal-plan-btn"
                    ? "sim-target-active"
                    : ""
                }`}
              >
                <span>+</span>
                <span>Plan</span>
              </button>
            </div>
          ) : (
            <div className="inline-flex bg-[#EEF4FF] p-0.5 rounded-lg border border-[#E2E8F0] text-xs">
              <button
                type="button"
                onClick={() => setAnalyticsSub("analytics")}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  analyticsSub === "analytics"
                    ? "bg-white text-[#0A0A0A] shadow-2xs"
                    : "text-[#334155]"
                }`}
              >
                LinkedIn Analytics
              </button>
              <button
                type="button"
                data-sim-target="cal-tab-mcp"
                onClick={() => setAnalyticsSub("mcp")}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  analyticsSub === "mcp"
                    ? "bg-white text-[#0A0A0A] shadow-2xs"
                    : "text-[#334155]"
                } ${sim.activeTargetId === "cal-tab-mcp" ? "sim-target-active" : ""}`}
              >
                Connect ChatGPT / Claude
              </button>
            </div>
          )}
        </div>

        {/* Calendar Row 2: 6-View Switcher + Legend + Timezone */}
        {sectionTab === "calendar" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center bg-[#EEF4FF] border border-[#E2E8F0]/80 rounded-xl p-1 gap-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCalView("month")}
                className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                  calView === "month"
                    ? "bg-white text-[#0A0A0A] shadow-2xs border border-[#E2E8F0]/70"
                    : "text-[#334155]"
                }`}
              >
                Month
              </button>
              <button
                type="button"
                data-sim-target="cal-view-week"
                onClick={() => setCalView("week")}
                className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                  calView === "week"
                    ? "bg-white text-[#0A0A0A] shadow-2xs border border-[#E2E8F0]/70"
                    : "text-[#334155]"
                } ${sim.activeTargetId === "cal-view-week" ? "sim-target-active" : ""}`}
              >
                Week
              </button>
              <span className="hidden sm:inline px-2.5 py-1 text-[#64748B]">
                Day
              </span>
              <span className="hidden sm:inline px-2.5 py-1 text-[#64748B]">
                Agenda
              </span>
              <span className="hidden md:inline w-px h-3.5 bg-[#C2D7DC] mx-1" />
              <span className="hidden md:inline px-2.5 py-1 text-[#64748B]">
                Status
              </span>
              <span className="hidden md:inline px-2.5 py-1 text-[#64748B]">
                List
              </span>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-[#64748B]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full border border-dashed border-[#334155] inline-block" />
                Planned
              </span>
              <span className="flex items-center gap-1.5 text-[#0A0A0A]">
                <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                Scheduled
              </span>
              <span className="hidden sm:inline">
                Times in <strong className="text-[#334155]">ET</strong>
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Main Content Body */}
      <div className="flex-1 p-5 sm:p-6 bg-[#FFFFFF] relative flex flex-col">
        {sectionTab === "calendar" ? (
          calView === "month" ? (
            <div className="flex-1 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col sim-pop-in">
              <div className="grid grid-cols-7 border-b border-[#E2E8F0] bg-[#FFFFFF]/90">
                {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => (
                  <div
                    key={d}
                    className="py-2 text-center text-[10.5px] font-semibold tracking-wider text-[#64748B]"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="flex-1 grid grid-cols-7 grid-rows-3 divide-x divide-y divide-[#E2E8F0]/80 text-xs">
                {Array.from({ length: 21 }, (_, idx) => {
                  const dayNum = idx + 10;
                  const isToday = dayNum === 19;
                  return (
                    <div
                      key={dayNum}
                      className={`p-2 min-h-[116px] flex flex-col gap-1.5 ${
                        isToday ? "bg-[#EEF4FF]/45" : "bg-white"
                      }`}
                    >
                      <span
                        className={
                          isToday
                            ? "w-6 h-6 rounded-full bg-[#0A0A0A] text-[#FFFFFF] text-[11px] font-semibold flex items-center justify-center"
                            : "text-[11px] font-medium text-[#0A0A0A]"
                        }
                      >
                        {dayNum}
                      </span>
                      {dayNum === 18 ? (
                        <div className="rounded-md bg-[#FFFFFF] border border-[#E2E8F0] px-1.5 py-1 text-[10px] truncate text-[#334155]">
                          ✓ Published · Clarity
                        </div>
                      ) : null}
                      {dayNum === 19 ? (
                        <div className="rounded-md bg-white border border-[#E2E8F0] px-1.5 py-1 text-[10px] truncate shadow-2xs">
                          <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-600 mr-1" />
                          09:30 · Onboarding
                        </div>
                      ) : null}
                      {dayNum === 20 ? (
                        <div
                          className={`rounded-md px-1.5 py-1 text-[10px] truncate ${
                            wedScheduled
                              ? "bg-white border border-[#E2E8F0]"
                              : "bg-[#FFFFFF] border border-dashed border-[#64748B]"
                          }`}
                        >
                          {wedScheduled ? "● 09:30" : "○ Planned"} · Pricing
                        </div>
                      ) : null}
                      {dayNum === 22 && fridayAdded ? (
                        <div className="rounded-md bg-[#FFFFFF] border border-dashed border-[#64748B] px-1.5 py-1 text-[10px] truncate sim-pop-in">
                          ○ 09:30 · Call Q&amp;A
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* AUTHENTIC 7-COLUMN WEEK VIEW (Matches calendar-studio.tsx) */
            <div className="flex-1 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0]/80 sim-pop-in">
              {[
                {
                  label: "MON",
                  num: 18,
                  card: {
                    status: "published" as const,
                    time: "09:00 AM",
                    title: "Why clarity beats 20 features",
                    meta: "4:5 Plate · Published ✓",
                  },
                },
                {
                  label: "TUE",
                  num: 19,
                  today: true,
                  card: {
                    status: "scheduled" as const,
                    time: "09:30 AM",
                    title: "Enterprise VP skipped our roadmap slide",
                    meta: "Multi-Slide PDF · Auto 1st Comment",
                  },
                },
                {
                  label: "WED",
                  num: 20,
                  card: {
                    status: wedScheduled
                      ? ("scheduled" as const)
                      : ("planned" as const),
                    time: wedScheduled ? "09:30 AM" : "Idea slot",
                    title: "Cutting 3 pricing tiers down to 1",
                    meta: "Single Visual · My own voice",
                    actionTarget: "cal-confirm-wed",
                  },
                },
                {
                  label: "THU",
                  num: 21,
                  card: null,
                },
                {
                  label: "FRI",
                  num: 22,
                  card: fridayAdded
                    ? {
                        status: "planned" as const,
                        time: "09:30 AM",
                        title: "3 questions from client discovery calls",
                        meta: "Auto (AI Visual) · Safe inert slot",
                      }
                    : null,
                },
              ].map((col) => (
                <div
                  key={col.label}
                  className={`flex flex-col ${
                    col.today ? "bg-[#EEF4FF]/35" : "bg-white"
                  }`}
                >
                  <div className="p-3 border-b border-[#E2E8F0] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold tracking-wider text-[#64748B]">
                        {col.label}
                      </span>
                      <span
                        className={
                          col.today
                            ? "w-6 h-6 rounded-full bg-[#0A0A0A] text-[#FFFFFF] text-xs font-semibold flex items-center justify-center"
                            : "text-xs font-semibold text-[#0A0A0A]"
                        }
                      >
                        {col.num}
                      </span>
                    </div>
                    <span className="text-xs text-[#64748B]">+</span>
                  </div>

                  <div className="p-3 flex-1">
                    {col.card ? (
                      <div
                        className={`p-3 rounded-xl space-y-2 text-xs transition-all sim-pop-in ${
                          col.card.status === "planned"
                            ? "border border-dashed border-[#64748B] bg-[#FFFFFF]"
                            : col.card.status === "published"
                              ? "border border-[#E2E8F0]/80 bg-[#EEF4FF]/50"
                              : "border border-[#E2E8F0] bg-white shadow-xs"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                              col.card.status === "planned"
                                ? "bg-[#EEF4FF] text-[#334155]"
                                : col.card.status === "published"
                                  ? "bg-[#FFFFFF] text-[#64748B] border border-[#E2E8F0]"
                                  : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            }`}
                          >
                            {col.card.status.charAt(0).toUpperCase() +
                              col.card.status.slice(1)}
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B]">
                            {col.card.time}
                          </span>
                        </div>
                        <div className="font-semibold text-[#0A0A0A] leading-snug">
                          {col.card.title}
                        </div>
                        <div className="text-[10.5px] text-[#64748B]">
                          {col.card.meta}
                        </div>
                        {col.card.actionTarget ? (
                          <div className="pt-1.5 border-t border-[#E2E8F0]/70 flex items-center justify-between text-[11px]">
                            <button
                              type="button"
                              data-sim-target={col.card.actionTarget}
                              onClick={() => {
                                setWedScheduled((v) => !v);
                                setToast(
                                  "Scheduled to LinkedIn via bundle.social!"
                                );
                              }}
                              className={`font-semibold text-[#0562EF] hover:underline px-1 py-0.5 rounded cursor-pointer ${
                                sim.activeTargetId === col.card.actionTarget
                                  ? "sim-target-active bg-white"
                                  : ""
                              }`}
                            >
                              {wedScheduled
                                ? "Move to Planned"
                                : "Confirm Schedule"}
                            </button>
                            <span className="text-[#64748B]">Copy</span>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div className="h-24 rounded-lg border border-dashed border-[#E2E8F0] flex items-center justify-center text-[11px] text-[#64748B]">
                        + Plan post
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : analyticsSub === "analytics" ? (
          /* AUTHENTIC LINKEDIN ANALYTICS VIEW (Matches analytics-studio.tsx) */
          <div className="space-y-6 flex-1 sim-pop-in">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x divide-[#E2E8F0] pb-6 border-b border-[#E2E8F0]">
              {[
                {
                  title: "Impressions (30d)",
                  value: "63.9K",
                  sub: "+42% vs prior 30d",
                  positive: true,
                },
                {
                  title: "Engagement Rate",
                  value: "4.8%",
                  sub: "Above 2.1% B2B median",
                  positive: true,
                },
                {
                  title: "Profile Visits",
                  value: "1,480",
                  sub: "18 inbound founder DMs",
                  positive: true,
                },
                {
                  title: "Outlier Winner",
                  value: "4.6×",
                  sub: "Multi-Slide PDF Carousel",
                  positive: true,
                },
              ].map((kpi, idx) => (
                <div
                  key={kpi.title}
                  className={`${idx > 0 ? "lg:pl-6" : ""} ${
                    idx < 3 ? "lg:pr-6" : ""
                  }`}
                >
                  <div className="text-[10.5px] font-medium text-[#64748B] uppercase tracking-wider">
                    {kpi.title}
                  </div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#0A0A0A] mt-1">
                    {kpi.value}
                  </div>
                  <div className="text-xs text-emerald-700 font-medium mt-1">
                    {kpi.sub}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    LinkedIn Reach Trend
                  </div>
                  <div className="text-[#334155] mt-0.5">
                    Weekly impressions synced via official bundle.social API
                  </div>
                </div>
                <span className="font-mono text-[11px] text-emerald-700">
                  Peak: W4 · 16.4K (4.6× outlier)
                </span>
              </div>
              <div className="h-44 pt-4 flex items-end gap-3 border-b border-[#E2E8F0] pb-2">
                {ANALYTICS_BARS.map((bar) => (
                  <div
                    key={bar.label}
                    className="flex-1 h-full flex flex-col items-center justify-end gap-1.5"
                  >
                    <span className="font-mono text-[10px] text-[#64748B]">
                      {bar.val}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md ${
                          bar.peak
                            ? "bg-gradient-to-t from-[#0452C9] via-[#0562EF] to-[#60A5FA]"
                            : "bg-[#D9E4F7]"
                        }`}
                        style={{ height: `${bar.pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-[#64748B]">
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* AUTHENTIC REMOTE MCP CONNECTION PANEL */
          <div className="max-w-3xl space-y-5 flex-1 sim-pop-in">
            <div className="pb-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0562EF]">
                  Free Remote MCP · OAuth 2.1 PKCE Live
                </div>
                <h3 className="font-display font-semibold text-3xl text-[#0A0A0A] mt-0.5">
                  Use My Brain &amp; Calendar inside Claude, ChatGPT, or Cursor
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                ● Live
              </span>
            </div>

            <div className="rounded-xl bg-[#0A0A0A] text-white p-5 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#A9C2CE] uppercase text-[10px]">
                  Remote MCP Server URL
                </span>
                <span className="px-2.5 py-1 rounded-md bg-[#0562EF] text-white font-sans text-[11px] font-medium">
                  Copy URL
                </span>
              </div>
              <div className="text-sm text-white">
                https://mcp.brandtopost.com/mcp
              </div>
              <div className="border-t border-white/15 pt-3 text-white/80 space-y-1">
                <div className="text-[#4D94FF]">
                  ● brandtopost.draft_from_brain({`{ voice: "arjun", clichés: 0 }`})
                </div>
                <div>
                  → Drafted 165-word post + 4:5 editorial plate · Queued Fri
                  09:30 AM ET.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PLAN SLOT MODAL OVERLAY */}
        {planModalOpen ? (
          <div className="absolute inset-0 z-30 bg-[#0A0A0A]/35 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="sim-pop-in bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
                <span className="text-sm font-semibold text-[#0A0A0A]">
                  Plan Post Slot · Fri, May 22
                </span>
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="text-xs text-[#64748B] cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="p-5 space-y-3.5 text-xs">
                <div className="clean-input rounded-lg px-3 py-2 text-[#0A0A0A] bg-white">
                  3 questions from client discovery calls
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {["08:30", "09:30", "12:30", "05:00", "Idea slot"].map(
                    (t, idx) => (
                      <span
                        key={t}
                        className={`px-2.5 py-1 rounded-full font-mono text-[11px] ${
                          idx === 1
                            ? "bg-[#0A0A0A] text-[#FFFFFF]"
                            : "bg-white border border-[#E2E8F0] text-[#334155]"
                        }`}
                      >
                        {t}
                      </span>
                    )
                  )}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Safe Planned slot — stays inert until you explicitly confirm
                  schedule.
                </div>
              </div>
              <div className="px-5 py-3 border-t border-[#E2E8F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#0A0A0A] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-sim-target="cal-save-slot"
                  onClick={() => {
                    setPlanModalOpen(false);
                    setFridayAdded(true);
                    setToast("Added Friday 09:30 AM slot to calendar");
                  }}
                  className={`px-4 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF] text-xs font-semibold cursor-pointer ${
                    sim.activeTargetId === "cal-save-slot"
                      ? "sim-target-active"
                      : ""
                  }`}
                >
                  Save Slot
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {toast ? (
          <div className="sim-pop-in absolute bottom-4 right-4 z-30 bg-[#0A0A0A] text-[#FFFFFF] px-4 py-2 rounded-xl shadow-lg text-xs font-medium">
            ✓ {toast}
          </div>
        ) : null}
      </div>
    </SimBrowserFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. TEAM POSTS STUDIO SIMULATION (SECTION 9, #teams)                        */
/* -------------------------------------------------------------------------- */

const LAUNCH_UPDATE =
  "We just launched our Q2 Clarity Sprint after listening to 40+ B2B founder calls—turning messy positioning into a clear offer in 10 days.";

export function TeamPostsStudioSim() {
  const [updateText, setUpdateText] = useState<string>(
    "Share a quick company launch, milestone, or hiring update…"
  );
  const [devonSelected, setDevonSelected] = useState<boolean>(false);
  const [generated, setGenerated] = useState<boolean>(false);
  const [samiraRewritten, setSamiraRewritten] = useState<boolean>(false);
  const [arjunSent, setArjunSent] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  function resetAll() {
    setUpdateText("Share a quick company launch, milestone, or hiring update…");
    setDevonSelected(false);
    setGenerated(false);
    setSamiraRewritten(false);
    setArjunSent(false);
    setToast(null);
  }

  const steps: ReadonlyArray<SimStep> = [
    {
      id: "team-example",
      label: "Write 1 update",
      targetId: "team-ex-launch",
      cursorLabel: "Load company launch update",
      holdBeforeClickMs: 750,
      holdAfterClickMs: 1150,
      onEnter: () => setToast(null),
      onClick: () => setUpdateText(LAUNCH_UPDATE),
    },
    {
      id: "team-select",
      label: "Pick teammates",
      targetId: "team-member-devon",
      cursorLabel: "Add Head of Growth voice",
      holdBeforeClickMs: 700,
      holdAfterClickMs: 1000,
      onClick: () => setDevonSelected(true),
    },
    {
      id: "team-generate",
      label: "Write 3 drafts",
      targetId: "team-generate",
      cursorLabel: "Generate 3 unique voice posts",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1850,
      onEnter: () => setDevonSelected(true),
      onClick: () => {
        setGenerated(true);
        setToast(
          "Wrote 3 unique LinkedIn posts — ready to review & send"
        );
      },
    },
    {
      id: "team-rewrite",
      label: "Fresh angle",
      targetId: "team-rewrite-samira",
      cursorLabel: "Rewrite CTO post angle",
      holdBeforeClickMs: 720,
      holdAfterClickMs: 1750,
      onEnter: () => {
        setDevonSelected(true);
        setGenerated(true);
      },
      onClick: () => {
        setSamiraRewritten(true);
        setToast("Rewrote Samira's post with a fresh angle");
      },
    },
    {
      id: "team-send",
      label: "1-click review link",
      targetId: "team-send-arjun",
      cursorLabel: "Send no-login approval link",
      holdBeforeClickMs: 740,
      holdAfterClickMs: 2400,
      onEnter: () => {
        setDevonSelected(true);
        setGenerated(true);
      },
      onClick: () => {
        setArjunSent(true);
        setToast("Sent to Arjun & copied their 1-click magic link!");
      },
    },
  ];

  const sim = useChoreographedSim(steps, { onReset: resetAll });
  const selectedCount = devonSelected ? 3 : 2;

  const cards = [
    {
      id: "arjun",
      initials: "AM",
      bg: "#0A0A0A",
      name: "Arjun Mehta",
      firstName: "Arjun",
      role: "Founder",
      angle: "Why we built it",
      stagger: "+0m",
      sent: arjunSent,
      body: generated
        ? "After 40+ founder calls this spring, the same pattern jumped out: great B2B teams aren't losing on delivery. They're losing on unclear positioning.\n\nThat's why we launched our 10-day Clarity Sprint today."
        : "Click “Write unique posts →” above to generate Arjun's Founder post.",
    },
    {
      id: "samira",
      initials: "SK",
      bg: "#0562EF",
      name: "Samira Khan",
      firstName: "Samira",
      role: "CTO",
      angle: "Delivery craft",
      stagger: "+25m",
      sent: false,
      body: !generated
        ? "Click “Write unique posts →” above to generate Samira's CTO post."
        : samiraRewritten
          ? "Engineering teams hate vague product positioning as much as sales does. When we cut a client's messaging down to one crisp core problem, onboarding scope dropped 40%."
          : "Most positioning exercises drag on for months of slide decks. We built a 10-day operational blueprint pulled straight from real client call logs.",
    },
    ...(devonSelected
      ? [
          {
            id: "devon",
            initials: "DB",
            bg: "#7C2D12",
            name: "Devon Brooks",
            firstName: "Devon",
            role: "Head of Growth",
            angle: "Client outcome",
            stagger: "+50m",
            sent: false,
            body: generated
              ? "3 signals we spotted across 40 discovery calls before launching the Q2 Clarity Sprint:\n1. Prospects couldn't repeat the offer in 10 seconds.\n2. Too many tiers slowed sign-off.\n3. Clear proof beat ad spend every time."
              : "Click “Write unique posts →” above to generate Devon's Growth post.",
          },
        ]
      : []),
  ];

  return (
    <SimBrowserFrame
      urlPath="team"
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
      {/* Exact Team Studio Header */}
      <div className="h-14 px-5 sm:px-7 border-b border-[#E2E8F0] bg-[#FFFFFF] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[15px] font-semibold text-[#0A0A0A] shrink-0">
            Team Posts
          </span>
          <span className="hidden md:inline text-xs text-[#64748B] truncate">
            Write 1 company update → get a unique LinkedIn post for each
            teammate in their own voice
          </span>
        </div>
        <span className="px-3 py-1.5 bg-white border border-[#E2E8F0] text-xs font-medium rounded-lg text-[#0A0A0A] shrink-0">
          + Add teammate
        </span>
      </div>

      {/* Main Team Posts Canvas */}
      <div className="flex-1 px-5 sm:px-7 py-6 bg-[#FFFFFF] space-y-6 relative">
        {/* STEP 1 */}
        <div className="pb-6 border-b border-[#E2E8F0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#0A0A0A]">
              1. What do you want your team to post about?
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
              <span>Examples:</span>
              <button
                type="button"
                data-sim-target="team-ex-launch"
                onClick={() => setUpdateText(LAUNCH_UPDATE)}
                className={`text-[#334155] hover:text-[#0A0A0A] underline underline-offset-2 px-1 rounded cursor-pointer ${
                  sim.activeTargetId === "team-ex-launch"
                    ? "sim-target-active bg-white"
                    : ""
                }`}
              >
                Product launch
              </button>
              <span className="underline underline-offset-2">We’re hiring</span>
              <span className="underline underline-offset-2">Customer win</span>
            </div>
          </div>

          <div className="clean-input rounded-lg px-4 py-3 text-[13px] leading-relaxed text-[#0A0A0A] bg-white">
            {updateText}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[#64748B] mr-1">
                Who should post:
              </span>
              {[
                {
                  id: "arjun",
                  initials: "AM",
                  bg: "#0A0A0A",
                  label: "Arjun · Founder",
                  selected: true,
                },
                {
                  id: "samira",
                  initials: "SK",
                  bg: "#0562EF",
                  label: "Samira · CTO",
                  selected: true,
                },
                {
                  id: "devon",
                  initials: "DB",
                  bg: "#7C2D12",
                  label: "Devon · Growth",
                  selected: devonSelected,
                  target: "team-member-devon",
                  onClick: () => setDevonSelected((v) => !v),
                },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-sim-target={m.target}
                  onClick={m.onClick}
                  className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    m.selected
                      ? "bg-[#0A0A0A] text-[#FFFFFF] border-[#0A0A0A] font-medium"
                      : "bg-white text-[#334155] border-[#E2E8F0] hover:border-[#0A0A0A]"
                  } ${m.target && sim.activeTargetId === m.target ? "sim-target-active" : ""}`}
                >
                  <span
                    className="w-5 h-5 rounded-full text-white text-[9px] font-semibold flex items-center justify-center"
                    style={{ backgroundColor: m.bg }}
                  >
                    {m.initials}
                  </span>
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              data-sim-target="team-generate"
              onClick={() => {
                setGenerated(true);
                setToast(
                  `Wrote ${selectedCount} unique LinkedIn posts — ready to review & send`
                );
              }}
              className={`px-5 py-2 bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                sim.activeTargetId === "team-generate"
                  ? "sim-target-active"
                  : ""
              }`}
            >
              Write {selectedCount} unique posts →
            </button>
          </div>
        </div>

        {/* STEP 2 */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#0A0A0A]">
                2. Review &amp; send each teammate their post
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                Each person gets a distinct angle and anti-pod stagger timing so
                your team never looks copy-pasted.
              </div>
            </div>
            <span className="text-xs font-medium text-[#0562EF]">
              Copy approval link for everyone (no login)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-start">
            {cards.map((card) => (
              <div
                key={card.id}
                className="pt-3.5 border-t border-[#E2E8F0] flex flex-col justify-between gap-3.5 sim-pop-in"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: card.bg }}
                      >
                        {card.initials}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#0A0A0A] truncate">
                          {card.name}
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate">
                          {card.role} · {card.angle}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] text-[#64748B] bg-[#EEF4FF] px-1.5 py-0.5 rounded">
                        {card.stagger}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          card.sent ? "text-emerald-700" : "text-[#64748B]"
                        }`}
                      >
                        {card.sent ? "Sent ✓" : "Draft"}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white/85 border border-[#E2E8F0]/90 rounded-xl p-3.5 text-[12.5px] leading-[1.5] text-[#0A0A0A] min-h-[126px] whitespace-pre-line">
                    {card.body}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 text-[#334155]">
                    <span className="font-medium">Copy</span>
                    <button
                      type="button"
                      data-sim-target={
                        card.id === "samira" ? "team-rewrite-samira" : undefined
                      }
                      onClick={() => {
                        if (card.id === "samira") {
                          setSamiraRewritten((v) => !v);
                          setToast(
                            "Rewrote Samira's post with a fresh angle"
                          );
                        }
                      }}
                      className={`hover:text-[#0A0A0A] font-medium px-1 rounded cursor-pointer ${
                        card.id === "samira" &&
                        sim.activeTargetId === "team-rewrite-samira"
                          ? "sim-target-active bg-white"
                          : ""
                      }`}
                    >
                      Rewrite
                    </button>
                    <span className="font-medium">Preview ↗</span>
                  </div>

                  <button
                    type="button"
                    data-sim-target={
                      card.id === "arjun" ? "team-send-arjun" : undefined
                    }
                    onClick={() => {
                      if (card.id === "arjun") {
                        setArjunSent(true);
                        setToast(
                          "Sent to Arjun & copied their 1-click magic link!"
                        );
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      card.sent
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "bg-[#0A0A0A] hover:bg-[#0562EF] text-[#FFFFFF]"
                    } ${
                      card.id === "arjun" &&
                      sim.activeTargetId === "team-send-arjun"
                        ? "sim-target-active"
                        : ""
                    }`}
                  >
                    {card.sent ? "Copy link again" : `Send to ${card.firstName}`}
                  </button>
                </div>
              </div>
            ))}
          </div>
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
