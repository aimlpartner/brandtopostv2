"use client";

import { useEffect, useState } from "react";
import { SimProgressBar } from "./sim-progress-bar";

type CaptureMode = "self" | "call" | "link";

const CAPTURE_TABS: ReadonlyArray<{ key: CaptureMode; label: string }> = [
  { key: "self", label: "Record Yourself" },
  { key: "call", label: "Daily AI Call" },
  { key: "link", label: "Exec Voice Link" },
];

const NEXT_CAPTURE: Record<CaptureMode, CaptureMode> = {
  self: "call",
  call: "link",
  link: "self",
};

const WAVE_BARS: ReadonlyArray<{
  heightPx: number;
  delayMs: number;
  colorClass: string;
}> = [
  { heightPx: 8, delayMs: 0, colorClass: "bg-[#0D9488]" },
  { heightPx: 14, delayMs: 110, colorClass: "bg-[#0EA5E9]" },
  { heightPx: 10, delayMs: 220, colorClass: "bg-[#10B981]" },
  { heightPx: 18, delayMs: 70, colorClass: "bg-[#F59E0B]" },
  { heightPx: 20, delayMs: 180, colorClass: "bg-[#F43F5E]" },
  { heightPx: 12, delayMs: 290, colorClass: "bg-[#0EA5E9]" },
  { heightPx: 16, delayMs: 130, colorClass: "bg-[#0D9488]" },
  { heightPx: 19, delayMs: 240, colorClass: "bg-[#F59E0B]" },
];

const WEEKDAYS: ReadonlyArray<{ id: string; short: string; name: string }> = [
  { id: "mon", short: "M", name: "Monday" },
  { id: "tue", short: "T", name: "Tuesday" },
  { id: "wed", short: "W", name: "Wednesday" },
  { id: "thu", short: "T", name: "Thursday" },
  { id: "fri", short: "F", name: "Friday" },
];

function formatMmSs(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function CaptureDeepDive() {
  const [mode, setMode] = useState<CaptureMode>("self");
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [simTick, setSimTick] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(84);
  const [selectedDays, setSelectedDays] = useState<Record<string, boolean>>({
    mon: true,
    tue: false,
    wed: true,
    thu: false,
    fri: true,
  });

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setMode((prev) => NEXT_CAPTURE[prev]);
      setSimTick((t) => t + 1);
    }, 4800);
    return () => window.clearTimeout(timer);
  }, [mode, isPaused]);

  useEffect(() => {
    if (mode !== "self" || isPaused) return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => (s >= 120 ? 84 : s + 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [mode, isPaused]);

  function selectMode(next: CaptureMode) {
    setMode(next);
    setSimTick((t) => t + 1);
  }

  function toggleDay(id: string) {
    setSelectedDays((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div
      className="rounded-2xl border border-[#C2D7DC] bg-[#F6FBFB] shadow-[0_24px_65px_-30px_rgba(15,27,36,0.14)] overflow-hidden text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Top 3-Mode Bar */}
      <div className="px-5 py-3.5 border-b border-[#C2D7DC] bg-[#E2EFF2] flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#0F1B24]">
          Voice Capture
        </span>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Voice capture modes"
        >
          {CAPTURE_TABS.map((tab) => {
            const active = mode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectMode(tab.key)}
                className={`relative overflow-hidden px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? "bg-[#F6FBFB] text-[#0F1B24] border-[#0D9488]/45 shadow-2xs"
                    : "bg-transparent text-[#374E5C] border-transparent hover:text-[#0F1B24]"
                }`}
              >
                <span>{tab.label}</span>
                {active ? (
                  <SimProgressBar
                    durationMs={4800}
                    paused={isPaused}
                    cycleKey={`cap-${mode}-${simTick}`}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Balanced Body (~340px) */}
      <div className="p-5 sm:p-6 min-h-[340px] flex flex-col justify-between bg-[#F6FBFB]">
        {mode === "self" ? (
          <div
            key="self"
            className="landing-card-swap flex-1 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#C2D7DC]">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F43F5E] animate-pulse" />
                  <span className="text-xs font-semibold text-[#0F1B24]">
                    Listening to your mic
                  </span>
                  <div
                    className="flex items-center gap-[2.5px] h-5"
                    aria-hidden="true"
                  >
                    {WAVE_BARS.map((bar, idx) => (
                      <span
                        key={idx}
                        className={`landing-wave-bar w-[2px] rounded-full inline-block ${bar.colorClass}`}
                        style={{
                          height: `${bar.heightPx}px`,
                          animationDelay: `${bar.delayMs}ms`,
                        }}
                      />
                    ))}
                  </div>
                </div>
                <span className="font-mono text-xs text-[#5F7785] tabular-nums">
                  {formatMmSs(elapsedSec)}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#0D9488]">
                  Question 2 of 3 · AI Interviewer
                </div>
                <h3 className="serif-display text-2xl sm:text-[26px] leading-[1.15] text-[#0F1B24]">
                  What was the exact number or turning point that stood out?
                </h3>
              </div>

              <div className="border-y border-[#C2D7DC] py-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-emerald-700">
                <span>✓ Real moment</span>
                <span>✓ Specific number (6 demos)</span>
                <span>✓ Clear takeaway</span>
              </div>

              <div className="rounded-xl bg-[#E2EFF2] border border-[#C2D7DC] p-3.5 text-xs sm:text-[13px] text-[#374E5C] leading-relaxed">
                “We switched him to recording a 2-minute raw voice rant right
                after sales calls. He shared 2 honest stories and booked 6 demos
                in 7 days.”
              </div>
            </div>

            <div className="text-[11px] text-[#5F7785] pt-1">
              Browser voice capture is free and unlimited on all plans
            </div>
          </div>
        ) : mode === "call" ? (
          <div
            key="call"
            className="landing-card-swap flex-1 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#C2D7DC]">
                <div className="flex items-center gap-3">
                  <img
                    src="/landing/morning-call-coffee.jpg"
                    alt="Warm morning espresso cup beside smartphone"
                    className="w-14 h-14 rounded-xl object-cover shrink-0 border border-[#C2D7DC]"
                  />
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#0F1B24]">
                      <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                      <span>Morning Producer Call · 8:15 AM</span>
                    </div>
                    <div className="text-xs text-[#5F7785] mt-0.5">
                      2-minute phone interview on the days you pick
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1"
                  role="group"
                  aria-label="Morning call weekdays"
                >
                  {WEEKDAYS.map((day) => {
                    const active = Boolean(selectedDays[day.id]);
                    return (
                      <button
                        key={day.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Toggle ${day.name}`}
                        onClick={() => toggleDay(day.id)}
                        className={`w-7 h-7 rounded-full text-[11px] font-medium transition-colors border ${
                          active
                            ? "bg-[#0D9488] text-white border-[#0D9488]"
                            : "bg-[#F6FBFB] text-[#374E5C] border-[#C2D7DC] hover:border-[#0D9488]/60"
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="divide-y divide-[#C2D7DC] text-xs">
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#0F1B24]">Phone</span>
                  <span className="font-mono text-emerald-700">
                    +1 (415) 555-0148 · Verified ✓
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#0F1B24]">
                    Missed call
                  </span>
                  <span className="text-[#374E5C]">
                    Retries once in 30m (no spam)
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#0F1B24]">Safety</span>
                  <span className="text-[#0D9488] font-medium">
                    15-minute email preview before publishing
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-[#5F7785] pt-1">
              Answer on your morning walk — edit or cancel anytime via email
            </div>
          </div>
        ) : (
          <div
            key="link"
            className="landing-card-swap flex-1 grid grid-cols-1 md:grid-cols-2 gap-5 items-center"
          >
            <div className="space-y-3.5">
              <div>
                <div className="text-xs font-semibold text-[#0F1B24]">
                  Interviewing: Rohan (CTO)
                </div>
                <p className="text-xs text-[#374E5C] mt-1 leading-relaxed">
                  Send a private link to any founder or client. Zero login—they
                  tap record on their phone and answer 2 tailored prompts.
                </p>
              </div>

              <div className="rounded-xl bg-[#E2EFF2] border border-[#C2D7DC] p-3 space-y-1 text-xs text-[#0F1B24]">
                <div>1. What scaling bottleneck did we fix this sprint?</div>
                <div>2. What advice would you share with another CTO?</div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-[#374E5C] truncate">
                  brandtopost.com/v/r8k2m9
                </span>
                <span className="text-emerald-700 font-semibold shrink-0">
                  ✓ Reply received
                </span>
              </div>
            </div>

            <div className="mx-auto w-full max-w-[245px] rounded-[24px] border-[4px] border-[#0F1B24] bg-[#F6FBFB] p-4 space-y-3 shadow-sm">
              <div className="w-10 h-1 rounded-full bg-[#C2D7DC] mx-auto" />
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#0D9488]">
                Zero Login · Mobile Voice
              </div>
              <div className="text-xs font-semibold text-[#0F1B24]">
                Hi Rohan (CTO),
              </div>
              <p className="text-[11px] text-[#374E5C] leading-relaxed">
                Arjun asked for a quick 2-minute voice answer.
              </p>
              <div className="flex items-center gap-[2.5px] h-5 justify-center">
                {WAVE_BARS.map((bar, idx) => (
                  <span
                    key={idx}
                    className={`landing-wave-bar w-[2px] rounded-full inline-block ${bar.colorClass}`}
                    style={{
                      height: `${bar.heightPx}px`,
                      animationDelay: `${bar.delayMs}ms`,
                    }}
                  />
                ))}
              </div>
              <div className="w-full py-2 rounded-full bg-[#0D9488] text-white text-[11px] font-semibold text-center">
                Tap to Record Answer
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function BrainRewriteDeepDive() {
  const [weaveCompany, setWeaveCompany] = useState<boolean>(true);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [simTick, setSimTick] = useState<number>(0);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setWeaveCompany((prev) => !prev);
      setSimTick((t) => t + 1);
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [weaveCompany, isPaused]);

  function handleToggle() {
    setWeaveCompany((prev) => !prev);
    setSimTick((t) => t + 1);
  }

  return (
    <div
      className="rounded-2xl border border-[#DFC9C7] bg-[#F8FBFB] p-6 sm:p-8 shadow-[0_24px_60px_-30px_rgba(15,27,36,0.14)] space-y-6 text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="relative flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DFC9C7]">
        <span className="text-sm font-semibold text-[#0F1B24]">
          My Brain · Story Vault &amp; Guardrails
        </span>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-[#374E5C]">
            Weave in my company
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={weaveCompany}
            aria-label="Weave in my company"
            onClick={handleToggle}
            className={`toggle-track ${weaveCompany ? "on" : ""}`}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        <SimProgressBar
          durationMs={5200}
          paused={isPaused}
          cycleKey={`br-${weaveCompany}-${simTick}`}
        />
      </div>

      {/* Generic AI Slop Strip */}
      <div className="rounded-xl bg-[#F1E6E5] border border-[#DFC9C7] p-4 space-y-1.5">
        <div className="text-xs font-medium text-[#5F7785]">
          What generic AI writes (auto-blocked)
        </div>
        <p className="text-[13.5px] leading-relaxed text-[#5F7785] line-through">
          In today’s fast-paced digital landscape, listening to customers is a
          total game-changer! Let’s delve into 3 key takeaways that will
          transform your conversion funnel overnight…
        </p>
      </div>

      {/* Real Human Voice Output */}
      <div className="space-y-3">
        <div className="text-xs font-medium text-[#0D9488]">
          What BrandToPost writes in your voice
        </div>
        <div className="text-[15px] leading-[1.65] text-[#0F1B24] space-y-2.5">
          <p className="font-medium">
            We almost spent three months rebuilding our entire homepage.
          </p>
          <p className="text-[#374E5C]">
            Signups felt flat, so a full redesign seemed obvious. Instead we
            listened back to six customer calls and rewrote four sections around
            the exact doubts buyers brought up.
          </p>
          <p className="text-[#374E5C]">
            Demo bookings jumped 38% in two weeks. Same product, clearer words.
          </p>
          <div
            className={`grid transition-all duration-300 ease-out ${
              weaveCompany
                ? "grid-rows-[1fr] opacity-100 mt-2.5"
                : "grid-rows-[0fr] opacity-0 mt-0"
            }`}
          >
            <div className="overflow-hidden">
              <p className="text-[#0D9488] text-[14px] border-l-2 border-[#0D9488] pl-3 py-0.5">
                That habit of pulling straight from real customer calls is why
                we built BrandToPost around talking instead of prompting.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const TEAM_CAMPAIGN_ROWS: ReadonlyArray<{
  id: string;
  initials: string;
  name: string;
  role: string;
  angle: string;
  hook: string;
  reviewUrl: string;
}> = [
  {
    id: "arjun",
    initials: "AM",
    name: "Arjun Mehta",
    role: "Founder",
    angle: "Founder lens",
    hook: "Founders shouldn’t spend Tuesday nights nudging boxes in Canva. We built post-first visuals that design themselves.",
    reviewUrl: "https://brandtopost.com/r/arjun-launch",
  },
  {
    id: "samira",
    initials: "SK",
    name: "Samira Khan",
    role: "CTO",
    angle: "Engineering lens",
    hook: "Most AI carousels break on typography. Here’s why we render searchable vector PDFs directly from finished copy.",
    reviewUrl: "https://brandtopost.com/r/samira-launch",
  },
  {
    id: "devon",
    initials: "DL",
    name: "Devon Brooks",
    role: "Head of Growth",
    angle: "Distribution lens",
    hook: "Our swipeable PDF posts earn 2.4× more saves than plain link posts—with zero manual template work.",
    reviewUrl: "https://brandtopost.com/r/devon-launch",
  },
];

const ANALYTICS_BARS: ReadonlyArray<{
  label: string;
  heightPct: number;
  isWinner?: boolean;
}> = [
  { label: "W1", heightPct: 38 },
  { label: "W2", heightPct: 52 },
  { label: "W3", heightPct: 44 },
  { label: "W4", heightPct: 92, isWinner: true },
  { label: "W5", heightPct: 68 },
  { label: "W6", heightPct: 81 },
];

const MCP_URL = "https://mcp.brandtopost.com/mcp";

export function TeamAndCalendarDeepDive() {
  const [activeRowIdx, setActiveRowIdx] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mcpCopied, setMcpCopied] = useState<boolean>(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setActiveRowIdx((prev) => (prev + 1) % TEAM_CAMPAIGN_ROWS.length);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [activeRowIdx, isPaused]);

  async function copyText(id: string, value: string) {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(value);
      }
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 2000);
  }

  async function copyMcp() {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(MCP_URL);
      }
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
    setMcpCopied(true);
    window.setTimeout(() => setMcpCopied(false), 2000);
  }

  return (
    <div
      className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Left: Team Posts Campaign Studio */}
      <div className="lg:col-span-7 rounded-2xl border border-[#C2D7DC] bg-[#F6FBFB] p-6 sm:p-7 shadow-[0_24px_60px_-30px_rgba(15,27,36,0.14)] flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#C2D7DC]">
            <span className="text-sm font-semibold text-[#0F1B24]">
              Team Posts · One Company Update → Unique Voices
            </span>
            <span className="text-[11px] font-mono text-[#5F7785]">
              No-login review links
            </span>
          </div>

          <div className="rounded-xl bg-[#E2EFF2] border border-[#C2D7DC] p-3.5 text-xs text-[#374E5C] leading-relaxed">
            <span className="font-semibold text-[#0F1B24] mr-1.5">
              2-sentence update:
            </span>
            “We just shipped post-first editorial visuals and searchable PDF
            carousels after watching founders lose hours in Canva.”
          </div>

          <div className="space-y-2.5">
            {TEAM_CAMPAIGN_ROWS.map((row, idx) => {
              const highlighted = idx === activeRowIdx;
              return (
                <div
                  key={row.id}
                  onMouseEnter={() => setActiveRowIdx(idx)}
                  className={`rounded-xl border p-3.5 space-y-1.5 transition-all duration-300 ${
                    highlighted
                      ? "border-[#0D9488]/60 bg-[#0D9488]/[0.06] shadow-2xs"
                      : "border-[#C2D7DC] bg-[#F6FBFB]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-[#0F1B24] text-[#F6FBFB] text-[10px] font-semibold flex items-center justify-center shrink-0">
                        {row.initials}
                      </span>
                      <span className="text-xs font-semibold text-[#0F1B24]">
                        {row.name}{" "}
                        <span className="font-normal text-[#5F7785]">
                          · {row.role}
                        </span>
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-[#0D9488]">
                      {row.angle}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-[#374E5C] leading-relaxed pl-9">
                    {row.hook}
                  </p>
                  <div className="pl-9">
                    <button
                      type="button"
                      onClick={() => void copyText(row.id, row.reviewUrl)}
                      className="text-[11px] font-mono font-medium text-[#0D9488] hover:underline"
                    >
                      {copiedId === row.id
                        ? "Copied no-login review link ✓"
                        : "Copy no-login review link →"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Calendar + 30-Day Outlier Analytics + Remote MCP */}
      <div className="lg:col-span-5 rounded-2xl border border-[#C2D7DC] bg-[#F6FBFB] p-6 sm:p-7 shadow-[0_24px_60px_-30px_rgba(15,27,36,0.14)] flex flex-col justify-between gap-5">
        {/* Scheduled Post + Auto 1st Comment */}
        <div className="rounded-xl bg-[#E2EFF2] border border-[#C2D7DC] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0F1B24]">
              Tue 9:00 AM · Scheduled
            </span>
            <span className="text-[10.5px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              Auto 1st Comment (+60s)
            </span>
          </div>
          <p className="text-xs text-[#374E5C] leading-relaxed">
            Drops your external link in comment #1 after 60 seconds so feed
            algorithms never throttle post reach.
          </p>
        </div>

        {/* 6-Bar 30-Day Impressions & Outlier Chart */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0F1B24]">
              30-Day Impressions &amp; Outliers
            </span>
            <span className="text-[11px] font-mono text-[#0D9488]">
              2.6× outlier winner
            </span>
          </div>

          <div className="h-28 flex items-end gap-2.5 pt-2 border-b border-[#C2D7DC] pb-2">
            {ANALYTICS_BARS.map((bar) => (
              <div
                key={bar.label}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group"
              >
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-md transition-all duration-300 ${
                      bar.isWinner
                        ? "bg-gradient-to-t from-[#0D9488] via-[#0EA5E9] to-[#F43F5E] group-hover:brightness-95"
                        : "bg-[#C2D7DC] group-hover:bg-[#0D9488]/60"
                    }`}
                    style={{ height: `${bar.heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-[#5F7785]">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Remote MCP Connection Bar */}
        <div className="rounded-xl bg-[#0F1B24] text-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#A9C2CE]">
              Claude · ChatGPT · Cursor (Free MCP)
            </div>
            <div className="font-mono text-xs text-white truncate">
              {MCP_URL}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copyMcp()}
            className="rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white px-3 py-1.5 text-xs font-medium transition-colors shrink-0"
          >
            {mcpCopied ? "Copied ✓" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
