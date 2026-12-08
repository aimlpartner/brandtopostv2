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

const WAVE_BARS: ReadonlyArray<{ heightPx: number; delayMs: number }> = [
  { heightPx: 8, delayMs: 0 },
  { heightPx: 14, delayMs: 110 },
  { heightPx: 10, delayMs: 220 },
  { heightPx: 18, delayMs: 70 },
  { heightPx: 20, delayMs: 180 },
  { heightPx: 12, delayMs: 290 },
  { heightPx: 16, delayMs: 130 },
  { heightPx: 19, delayMs: 240 },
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
      className="rounded-2xl border border-neutral-200 bg-white shadow-[0_24px_65px_-30px_rgba(15,23,42,0.12)] overflow-hidden text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Top 3-Mode Bar */}
      <div className="px-5 py-3.5 border-b border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#111111]">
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
                    ? "bg-white text-[#111111] border-[#111111]/25 shadow-2xs"
                    : "bg-transparent text-neutral-600 border-transparent hover:text-[#111111]"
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
      <div className="p-5 sm:p-6 min-h-[340px] flex flex-col justify-between bg-white">
        {mode === "self" ? (
          <div
            key="self"
            className="landing-card-swap flex-1 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-neutral-200">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-xs font-semibold text-[#111111]">
                    Listening to your mic
                  </span>
                  <div
                    className="flex items-center gap-[2.5px] h-5"
                    aria-hidden="true"
                  >
                    {WAVE_BARS.map((bar, idx) => (
                      <span
                        key={idx}
                        className="landing-wave-bar w-[2px] rounded-full bg-[#134E8E]/80 inline-block"
                        style={{
                          height: `${bar.heightPx}px`,
                          animationDelay: `${bar.delayMs}ms`,
                        }}
                      />
                    ))}
                  </div>
                </div>
                <span className="font-mono text-xs text-neutral-500 tabular-nums">
                  {formatMmSs(elapsedSec)}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-[#134E8E]">
                  Question 2 of 3 · AI Interviewer
                </div>
                <h3 className="serif-display text-2xl sm:text-[26px] leading-[1.15] text-[#111111]">
                  What was the exact number or turning point that stood out?
                </h3>
              </div>

              <div className="border-y border-neutral-200 py-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-emerald-700">
                <span>✓ Real moment</span>
                <span>✓ Specific number (6 demos)</span>
                <span>✓ Clear takeaway</span>
              </div>

              <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3.5 text-xs sm:text-[13px] text-neutral-600 leading-relaxed">
                “We switched him to recording a 2-minute raw voice rant right
                after sales calls. He shared 2 honest stories and booked 6 demos
                in 7 days.”
              </div>
            </div>

            <div className="text-[11px] text-neutral-500 pt-1">
              Browser voice capture is free and unlimited on all plans
            </div>
          </div>
        ) : mode === "call" ? (
          <div
            key="call"
            className="landing-card-swap flex-1 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-200">
                <div className="flex items-center gap-3">
                  <img
                    src="/landing/morning-call-coffee.jpg"
                    alt="Warm morning espresso cup beside smartphone"
                    className="w-14 h-14 rounded-xl object-cover shrink-0 border border-neutral-200"
                  />
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#111111]">
                      <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                      <span>Morning Producer Call · 8:15 AM</span>
                    </div>
                    <div className="text-xs text-neutral-500 mt-0.5">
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
                            ? "bg-[#111111] text-white border-[#111111]"
                            : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="divide-y divide-neutral-200 text-xs">
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#111111]">Phone</span>
                  <span className="font-mono text-emerald-700">
                    +1 (415) 555-0148 · Verified ✓
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#111111]">
                    Missed call
                  </span>
                  <span className="text-neutral-600">
                    Retries once in 30m (no spam)
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-3">
                  <span className="font-medium text-[#111111]">Safety</span>
                  <span className="text-[#134E8E] font-medium">
                    15-minute email preview before publishing
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-neutral-500 pt-1">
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
                <div className="text-xs font-semibold text-[#111111]">
                  Interviewing: Rohan (CTO)
                </div>
                <p className="text-xs text-neutral-600 mt-1 leading-relaxed">
                  Send a private link to any founder or client. Zero login—they
                  tap record on their phone and answer 2 tailored prompts.
                </p>
              </div>

              <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 space-y-1 text-xs text-[#111111]">
                <div>1. What scaling bottleneck did we fix this sprint?</div>
                <div>2. What advice would you share with another CTO?</div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-neutral-600 truncate">
                  brandtopost.com/v/r8k2m9
                </span>
                <span className="text-emerald-700 font-semibold shrink-0">
                  ✓ Reply received
                </span>
              </div>
            </div>

            <div className="mx-auto w-full max-w-[245px] rounded-[24px] border-[4px] border-[#111111] bg-white p-4 space-y-3 shadow-sm">
              <div className="w-10 h-1 rounded-full bg-neutral-200 mx-auto" />
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#134E8E]">
                Zero Login · Mobile Voice
              </div>
              <div className="text-xs font-semibold text-[#111111]">
                Hi Rohan (CTO),
              </div>
              <p className="text-[11px] text-neutral-600 leading-relaxed">
                Arjun asked for a quick 2-minute voice answer.
              </p>
              <div className="flex items-center gap-[2.5px] h-5 justify-center">
                {WAVE_BARS.map((bar, idx) => (
                  <span
                    key={idx}
                    className="landing-wave-bar w-[2px] rounded-full bg-[#134E8E]/80 inline-block"
                    style={{
                      height: `${bar.heightPx}px`,
                      animationDelay: `${bar.delayMs}ms`,
                    }}
                  />
                ))}
              </div>
              <div className="w-full py-2 rounded-full bg-[#111111] text-white text-[11px] font-semibold text-center">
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
      className="rounded-2xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.12)] space-y-6 text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="relative flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200">
        <span className="text-sm font-semibold text-[#111111]">
          My Brain · Story Vault &amp; Guardrails
        </span>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-neutral-600">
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
      <div className="rounded-xl bg-neutral-50 border border-neutral-200/80 p-4 space-y-1.5">
        <div className="text-xs font-medium text-neutral-500">
          What generic AI writes (auto-blocked)
        </div>
        <p className="text-[13.5px] leading-relaxed text-neutral-500 line-through">
          In today’s fast-paced digital landscape, listening to customers is a
          total game-changer! Let’s delve into 3 key takeaways that will
          transform your conversion funnel overnight…
        </p>
      </div>

      {/* Real Human Voice Output */}
      <div className="space-y-3">
        <div className="text-xs font-medium text-[#134E8E]">
          What BrandToPost writes in your voice
        </div>
        <div className="text-[15px] leading-[1.65] text-[#111111] space-y-2.5">
          <p className="font-medium">
            We almost spent three months rebuilding our entire homepage.
          </p>
          <p className="text-neutral-600">
            Signups felt flat, so a full redesign seemed obvious. Instead we
            listened back to six customer calls and rewrote four sections around
            the exact doubts buyers brought up.
          </p>
          <p className="text-neutral-600">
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
              <p className="text-[#134E8E] text-[14px] border-l-2 border-[#134E8E] pl-3 py-0.5">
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
      <div className="lg:col-span-7 rounded-2xl border border-neutral-200 bg-white p-6 sm:p-7 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.12)] flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-neutral-200">
            <span className="text-sm font-semibold text-[#111111]">
              Team Posts · One Company Update → Unique Voices
            </span>
            <span className="text-[11px] font-mono text-neutral-500">
              No-login review links
            </span>
          </div>

          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3.5 text-xs text-neutral-600 leading-relaxed">
            <span className="font-semibold text-[#111111] mr-1.5">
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
                      ? "border-[#134E8E]/60 bg-[#134E8E]/[0.02] shadow-2xs"
                      : "border-neutral-200 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-[#111111] text-white text-[10px] font-semibold flex items-center justify-center shrink-0">
                        {row.initials}
                      </span>
                      <span className="text-xs font-semibold text-[#111111]">
                        {row.name}{" "}
                        <span className="font-normal text-neutral-500">
                          · {row.role}
                        </span>
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-[#134E8E]">
                      {row.angle}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-neutral-600 leading-relaxed pl-9">
                    {row.hook}
                  </p>
                  <div className="pl-9">
                    <button
                      type="button"
                      onClick={() => void copyText(row.id, row.reviewUrl)}
                      className="text-[11px] font-mono font-medium text-[#134E8E] hover:underline"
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
      <div className="lg:col-span-5 rounded-2xl border border-neutral-200 bg-white p-6 sm:p-7 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.12)] flex flex-col justify-between gap-5">
        {/* Scheduled Post + Auto 1st Comment */}
        <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#111111]">
              Tue 9:00 AM · Scheduled
            </span>
            <span className="text-[10.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              Auto 1st Comment (+60s)
            </span>
          </div>
          <p className="text-xs text-neutral-600 leading-relaxed">
            Drops your external link in comment #1 after 60 seconds so LinkedIn
            never throttles post reach.
          </p>
        </div>

        {/* 6-Bar 30-Day Impressions & Outlier Chart */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#111111]">
              30-Day Impressions &amp; Outliers
            </span>
            <span className="text-[11px] font-mono text-[#134E8E]">
              2.6× outlier winner
            </span>
          </div>

          <div className="h-28 flex items-end gap-2.5 pt-2 border-b border-neutral-200 pb-2">
            {ANALYTICS_BARS.map((bar) => (
              <div
                key={bar.label}
                className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group"
              >
                <div className="w-full flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-md transition-all duration-300 ${
                      bar.isWinner
                        ? "bg-[#134E8E] group-hover:bg-[#111111]"
                        : "bg-neutral-200 group-hover:bg-[#134E8E]/60"
                    }`}
                    style={{ height: `${bar.heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-neutral-500">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Remote MCP Connection Bar */}
        <div className="rounded-xl bg-[#111111] text-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-white/65">
              Claude · ChatGPT · Cursor (Free MCP)
            </div>
            <div className="font-mono text-xs text-white truncate">
              {MCP_URL}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copyMcp()}
            className="rounded-lg bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-xs font-medium transition-colors shrink-0"
          >
            {mcpCopied ? "Copied ✓" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
