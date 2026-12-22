"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

/* -------------------------------------------------------------------------- */
/* 1. CHOREOGRAPHED DOM-ANCHORED POINTER ENGINE                               */
/* -------------------------------------------------------------------------- */

export interface SimStep {
  id: string;
  label: string;
  targetId: string;
  cursorLabel: string;
  holdBeforeClickMs?: number;
  holdAfterClickMs?: number;
  onEnter?: () => void;
  onClick?: () => void;
}

export type SimPhase = "idle" | "moving" | "clicking" | "resting";

export interface CursorState {
  x: number;
  y: number;
  visible: boolean;
  flipLeft: boolean;
}

export interface RippleState {
  x: number;
  y: number;
  key: number;
}

export interface UseChoreographedSimOptions {
  onReset?: () => void;
}

export interface UseChoreographedSimResult {
  stageRef: RefObject<HTMLDivElement | null>;
  stepIdx: number;
  phase: SimPhase;
  cursor: CursorState;
  ripple: RippleState | null;
  activeTargetId: string | null;
  activeCursorLabel: string;
  isPaused: boolean;
  userPaused: boolean;
  reducedMotion: boolean;
  resumeDemo: () => void;
  replayDemo: () => void;
  jumpToStep: (idx: number) => void;
  stageHandlers: {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  };
}

export function useChoreographedSim(
  steps: ReadonlyArray<SimStep>,
  options?: UseChoreographedSimOptions
): UseChoreographedSimResult {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stepsRef = useRef<ReadonlyArray<SimStep>>(steps);
  stepsRef.current = steps;
  const onResetRef = useRef(options?.onReset);
  onResetRef.current = options?.onReset;

  const [stepIdx, setStepIdx] = useState<number>(0);
  const [runId, setRunId] = useState<number>(0);
  const [phase, setPhase] = useState<SimPhase>("idle");
  const [cursor, setCursor] = useState<CursorState>({
    x: 240,
    y: 180,
    visible: false,
    flipLeft: false,
  });
  const [ripple, setRipple] = useState<RippleState | null>(null);
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null);
  const [isInView, setIsInView] = useState<boolean>(false);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [userPaused, setUserPaused] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  // Detect prefers-reduced-motion safely on client
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Viewport observer so each simulation plays when scrolled into view
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
          if (!entry.isIntersecting) {
            setUserPaused(false);
          }
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const measureTarget = useCallback(
    (
      targetId: string
    ): { x: number; y: number; flipLeft: boolean; found: boolean } => {
      const stage = stageRef.current;
      if (!stage) {
        return { x: 220, y: 160, flipLeft: false, found: false };
      }
      const stageRect = stage.getBoundingClientRect();
      const target = stage.querySelector<HTMLElement>(
        `[data-sim-target="${targetId}"]`
      );
      if (!target) {
        return {
          x: Math.round(stageRect.width * 0.5),
          y: Math.round(stageRect.height * 0.45),
          flipLeft: false,
          found: false,
        };
      }
      const tRect = target.getBoundingClientRect();
      if (tRect.width === 0 || tRect.height === 0) {
        return {
          x: Math.round(stageRect.width * 0.5),
          y: Math.round(stageRect.height * 0.45),
          flipLeft: false,
          found: false,
        };
      }
      const rawX = tRect.left - stageRect.left + tRect.width * 0.56;
      const rawY = tRect.top - stageRect.top + tRect.height * 0.56;
      const x = Math.max(18, Math.min(stageRect.width - 18, rawX));
      const y = Math.max(18, Math.min(stageRect.height - 18, rawY));
      const flipLeft = x > stageRect.width - 235 && x > 235;
      return { x, y, flipLeft, found: true };
    },
    []
  );

  const isPaused = isHovered || userPaused;

  useEffect(() => {
    if (!isInView || isPaused || reducedMotion) {
      setActiveTargetId(null);
      return;
    }
    const list = stepsRef.current;
    const step = list[stepIdx];
    if (!step) return;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let clickTimer = 0;
    let restTimer = 0;
    let nextTimer = 0;

    step.onEnter?.();

    const holdBefore = step.holdBeforeClickMs ?? 780;
    const holdAfter = step.holdAfterClickMs ?? 1950;

    raf1 = window.requestAnimationFrame(() => {
      if (cancelled) return;
      raf2 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const pos = measureTarget(step.targetId);
        setCursor({
          x: pos.x,
          y: pos.y,
          visible: pos.found,
          flipLeft: pos.flipLeft,
        });
        setPhase("moving");

        clickTimer = window.setTimeout(() => {
          if (cancelled) return;
          const settled = measureTarget(step.targetId);
          setCursor({
            x: settled.x,
            y: settled.y,
            visible: settled.found,
            flipLeft: settled.flipLeft,
          });
          setPhase("clicking");
          setActiveTargetId(step.targetId);
          if (settled.found) {
            setRipple({ x: settled.x, y: settled.y, key: Date.now() });
          }
          step.onClick?.();

          restTimer = window.setTimeout(() => {
            if (cancelled) return;
            setPhase("resting");
            setActiveTargetId(null);
          }, 280);

          nextTimer = window.setTimeout(() => {
            if (cancelled) return;
            setStepIdx((prev) => {
              const next = (prev + 1) % list.length;
              if (next === 0) {
                onResetRef.current?.();
              }
              return next;
            });
          }, holdAfter);
        }, holdBefore);
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(clickTimer);
      window.clearTimeout(restTimer);
      window.clearTimeout(nextTimer);
    };
  }, [stepIdx, runId, isInView, isPaused, reducedMotion, measureTarget]);

  const resumeDemo = useCallback(() => {
    setUserPaused(false);
    setIsHovered(false);
    setRunId((r) => r + 1);
  }, []);

  const replayDemo = useCallback(() => {
    onResetRef.current?.();
    setUserPaused(false);
    setIsHovered(false);
    setStepIdx(0);
    setRunId((r) => r + 1);
  }, []);

  const jumpToStep = useCallback((idx: number) => {
    const list = stepsRef.current;
    if (idx < 0 || idx >= list.length) return;
    if (idx === 0) {
      onResetRef.current?.();
    }
    setUserPaused(false);
    setIsHovered(false);
    setStepIdx(idx);
    setRunId((r) => r + 1);
  }, []);

  const stageHandlers = {
    onMouseEnter: () => setIsHovered(true),
    onMouseLeave: () => setIsHovered(false),
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.closest('[data-sim-control="1"]')
      ) {
        return;
      }
      setUserPaused(true);
    },
  };

  const activeStep = steps[stepIdx] ?? steps[0];

  return {
    stageRef,
    stepIdx,
    phase,
    cursor,
    ripple,
    activeTargetId,
    activeCursorLabel: activeStep?.cursorLabel ?? "",
    isPaused,
    userPaused,
    reducedMotion,
    resumeDemo,
    replayDemo,
    jumpToStep,
    stageHandlers,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. ANIMATED CURSOR OVERLAY                                                 */
/* -------------------------------------------------------------------------- */

export interface SimCursorProps {
  cursor: CursorState;
  phase: SimPhase;
  ripple: RippleState | null;
  label: string;
  hidden?: boolean;
}

export function SimCursor({
  cursor,
  phase,
  ripple,
  label,
  hidden = false,
}: SimCursorProps) {
  const showPointer = !hidden && cursor.visible;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none hidden md:block absolute inset-0 z-40 overflow-hidden"
    >
      {/* Click Ripple */}
      {ripple && !hidden ? (
        <span
          key={ripple.key}
          className="sim-cursor-ripple absolute w-8 h-8 rounded-full border-2 border-[#0562EF]"
          style={{ left: `${ripple.x}px`, top: `${ripple.y}px` }}
        />
      ) : null}

      {/* Gliding Pointer + Action Tag */}
      <div
        className="absolute top-0 left-0 will-change-transform"
        style={{
          transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
          opacity: showPointer ? 1 : 0,
          transition:
            "transform 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease",
        }}
      >
        <div
          className="relative transition-transform duration-150 ease-out"
          style={{
            transform: phase === "clicking" ? "scale(0.84)" : "scale(1)",
            transformOrigin: "2px 2px",
          }}
        >
          <svg
            width="23"
            height="27"
            viewBox="0 0 24 28"
            fill="none"
            className="drop-shadow-[0_6px_10px_rgba(10,10,10,0.34)]"
          >
            <path
              d="M2.5 2.5L20.5 14.2L12.6 15.9L9.4 23.8L2.5 2.5Z"
              fill="#0A0A0A"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>

          {label ? (
            <div
              className={`absolute top-5 whitespace-nowrap rounded-full bg-[#0A0A0A] text-[#FFFFFF] border border-white/15 px-2.5 py-1 text-[10.5px] font-medium shadow-lg ${
                cursor.flipLeft ? "right-4" : "left-4"
              }`}
            >
              {label}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. AUTHENTIC BRANDTOPOST APP BROWSER FRAME                                 */
/* -------------------------------------------------------------------------- */

export interface SimBrowserFrameProps {
  urlPath: string;
  surface?: "on-white" | "on-blue";
  steps?: ReadonlyArray<{ id: string; label: string }>;
  activeStepIdx?: number;
  isPaused?: boolean;
  userPaused?: boolean;
  onJumpStep?: (idx: number) => void;
  onResume?: () => void;
  onReplay?: () => void;
  stageRef: RefObject<HTMLDivElement | null>;
  stageHandlers: UseChoreographedSimResult["stageHandlers"];
  cursorSlot: ReactNode;
  minHeightClass?: string;
  children: ReactNode;
}

export function SimBrowserFrame({
  urlPath,
  surface = "on-white",
  stageRef,
  stageHandlers,
  cursorSlot,
  minHeightClass = "min-h-[580px]",
  children,
}: SimBrowserFrameProps) {
  const frameBorder =
    surface === "on-blue"
      ? "border-white/25 shadow-[0_36px_96px_-24px_rgba(0,0,0,0.42)]"
      : "border-[#0562EF]/20 shadow-[0_32px_90px_-28px_rgba(5,98,239,0.20)]";

  return (
    <div
      className={`rounded-2xl sm:rounded-3xl overflow-hidden text-left border bg-[#FFFFFF] text-[#0A0A0A] ${frameBorder}`}
    >
      {/* Top Desktop App Chrome */}
      <div
        data-sim-control="1"
        className="bg-[#F7F9FC] border-b border-[#E2E8F0] px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2.5"
      >
        {/* Left: Traffic Lights + App URL */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F43F5E]/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]/70" />
          </div>
          <div className="inline-flex items-center gap-1.5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-md px-2.5 py-1 font-mono text-[11px] text-[#334155] truncate max-w-[260px] sm:max-w-none">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0562EF] shrink-0" />
            <span className="truncate">app.brandtopost.com/{urlPath}</span>
          </div>
        </div>
      </div>

      {/* Interactive App Stage */}
      <div
        ref={stageRef}
        {...stageHandlers}
        className={`relative bg-[#FFFFFF] text-[#0A0A0A] flex flex-col ${minHeightClass}`}
        style={{
          backgroundImage:
            "radial-gradient(circle at 14% 0%, rgba(5,98,239,0.05), transparent 38%), radial-gradient(circle at 92% 4%, rgba(5,98,239,0.03), transparent 34%)",
        }}
      >
        {children}
        {cursorSlot}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. PIXEL-FAITHFUL WORKSPACE SIDEBAR (MATCHES workspace-sidebar.tsx)        */
/* -------------------------------------------------------------------------- */

export type SimNavKey =
  | "posts"
  | "voice"
  | "inspiration"
  | "styles"
  | "calendar"
  | "team"
  | "brain"
  | "company"
  | "analytics"
  | "profile";

export interface SimWorkspaceSidebarProps {
  activeNav: SimNavKey;
  onSelectNav?: (nav: SimNavKey) => void;
  activeTargetId?: string | null;
  scheduledCount?: number;
  companyBrandOn?: boolean;
}

export function SimWorkspaceSidebar({
  activeNav,
  onSelectNav,
  activeTargetId,
  scheduledCount = 4,
  companyBrandOn = true,
}: SimWorkspaceSidebarProps) {
  const navBtnCls = (key: SimNavKey) => {
    const active = activeNav === key;
    const hit = activeTargetId === `nav-${key}`;
    return `flex items-center gap-2.5 w-full rounded-lg text-[12.5px] font-medium text-left transition-all cursor-pointer ${
      active
        ? "bg-[#FFFFFF] text-[#0A0A0A] border border-[#D9E4F7] shadow-[0_1px_3px_rgba(5,98,239,0.08)] px-2.5 py-1.5"
        : "text-[#334155] hover:bg-[#EEF4FF] hover:text-[#0A0A0A] px-2.5 py-1.5 border border-transparent"
    } ${hit ? "sim-target-active" : ""}`;
  };

  const iconCls = (key: SimNavKey) =>
    `w-[14px] h-[14px] shrink-0 ${
      activeNav === key ? "text-[#0562EF] opacity-100" : "opacity-75"
    }`;

  return (
    <aside className="hidden lg:flex w-[206px] shrink-0 bg-[#F7F9FC] border-r border-[#E2E8F0] flex-col justify-between select-none">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Connected Personal LinkedIn Profile */}
        <div className="h-14 px-3 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-7 h-7 rounded-full bg-[#0A0A0A] text-[#FFFFFF] text-[10.5px] font-semibold flex items-center justify-center shrink-0">
              AM
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold text-[#0A0A0A] truncate leading-tight">
                Arjun Mehta
              </div>
              <div className="flex items-center gap-1.5 text-[10.5px] text-[#64748B] leading-tight mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                <span className="truncate">LinkedIn connected</span>
              </div>
            </div>
            <svg
              className="w-3 h-3 text-[#64748B] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="m7 15 5 5 5-5" />
              <path d="m7 9 5-5 5 5" />
            </svg>
          </div>
        </div>

        {/* + New post CTA */}
        <div className="px-2.5 pt-2.5 pb-2">
          <button
            type="button"
            data-sim-target="nav-new-post"
            onClick={() => onSelectNav?.("posts")}
            className={`w-full py-1.5 px-3 bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] text-[12.5px] font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTargetId === "nav-new-post" ? "sim-target-active" : ""
            }`}
          >
            <svg
              className="w-3.5 h-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
            <span>New post</span>
          </button>
        </div>

        {/* Navigation Groups */}
        <nav
          aria-label="Simulated workspace navigation"
          className="flex-1 px-2 py-1 space-y-3"
        >
          <div>
            <div className="px-2.5 mb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
              Create
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                data-sim-target="nav-posts"
                onClick={() => onSelectNav?.("posts")}
                className={navBtnCls("posts")}
              >
                <svg
                  className={iconCls("posts")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
                <span>Posts</span>
              </button>
              <button
                type="button"
                data-sim-target="nav-voice"
                onClick={() => onSelectNav?.("voice")}
                className={navBtnCls("voice")}
              >
                <svg
                  className={iconCls("voice")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
                <span className="flex-1 truncate">Calling Assistant</span>
                <span className="text-[9.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                  Opt-in
                </span>
              </button>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
              Research &amp; Voice
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                data-sim-target="nav-inspiration"
                onClick={() => onSelectNav?.("inspiration")}
                className={navBtnCls("inspiration")}
              >
                <svg
                  className={iconCls("inspiration")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
                <span className="flex-1 truncate">Inspiration</span>
                <span className="text-[10px] font-mono text-[#64748B]">60</span>
              </button>
              <button
                type="button"
                data-sim-target="nav-styles"
                onClick={() => onSelectNav?.("styles")}
                className={navBtnCls("styles")}
              >
                <svg
                  className={iconCls("styles")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M4 7V4h16v3" />
                  <path d="M9 20h6" />
                  <path d="M12 4v16" />
                </svg>
                <span className="truncate">Writing Styles</span>
              </button>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
              Plan &amp; Ship
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                data-sim-target="nav-calendar"
                onClick={() => onSelectNav?.("calendar")}
                className={navBtnCls("calendar")}
              >
                <svg
                  className={iconCls("calendar")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <rect width="18" height="18" x="3" y="4" rx="2" />
                  <line x1="16" x2="16" y1="2" y2="6" />
                  <line x1="8" x2="8" y1="2" y2="6" />
                  <line x1="3" x2="21" y1="10" y2="10" />
                </svg>
                <span className="flex-1 truncate">Calendar</span>
                <span className="text-[10px] font-mono text-[#64748B]">
                  {scheduledCount}
                </span>
              </button>
              <button
                type="button"
                data-sim-target="nav-team"
                onClick={() => onSelectNav?.("team")}
                className={navBtnCls("team")}
              >
                <svg
                  className={iconCls("team")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                <span className="truncate">Team Posts</span>
              </button>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
              Workspace
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                data-sim-target="nav-brain"
                onClick={() => onSelectNav?.("brain")}
                className={navBtnCls("brain")}
              >
                <svg
                  className={iconCls("brain")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span className="truncate">My Brain</span>
              </button>
              <button
                type="button"
                data-sim-target="nav-company"
                onClick={() => onSelectNav?.("company")}
                className={navBtnCls("company")}
              >
                <svg
                  className={iconCls("company")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
                  <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
                  <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
                </svg>
                <span className="flex-1 truncate">Company Brand</span>
                {companyBrandOn ? (
                  <span className="text-[9.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                    On
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                data-sim-target="nav-analytics"
                onClick={() => onSelectNav?.("analytics")}
                className={navBtnCls("analytics")}
              >
                <svg
                  className={iconCls("analytics")}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 20V10" />
                  <path d="M18 20V4" />
                  <path d="M6 20v-4" />
                </svg>
                <span className="truncate">Analytics &amp; MCP</span>
              </button>
            </div>
          </div>
        </nav>
      </div>

      {/* Sidebar Footer: Exact Usage Meter */}
      <div className="p-2.5 border-t border-[#E2E8F0] space-y-2">
        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg p-2 text-[10.5px]">
          <div className="flex items-center justify-between text-[#0A0A0A] font-medium mb-1">
            <span>Pro Workspace</span>
            <span className="font-mono text-[9.5px] text-[#64748B]">
              14/20 visuals
            </span>
          </div>
          <div className="w-full h-1 bg-[#EEF4FF] rounded-full overflow-hidden">
            <div className="h-full w-[70%] rounded-full bg-gradient-to-r from-[#0562EF] via-[#3B82F6] to-[#60A5FA]" />
          </div>
          <div className="mt-1 flex items-center justify-between text-[9.5px] text-[#64748B]">
            <span>Calls: 18/60m</span>
            <span>MCP: Connected</span>
          </div>
        </div>
        <div className="flex items-center justify-between px-1 text-[10px] text-[#64748B]">
          <span>← Onboarding</span>
          <span className="font-mono text-emerald-700">LinkedIn ✓</span>
        </div>
      </div>
    </aside>
  );
}
