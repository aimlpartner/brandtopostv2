"use client";

import {
  CALENDAR_TIMEZONE_OPTIONS,
  getTimezoneOption,
  mapVisualFormatToAnalyticsLabel,
} from "@brandtopost/config";
import type {
  WorkspaceCoreState,
  WorkspacePostRecord,
} from "@brandtopost/db";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { DatePickerField } from "../../_components/date-picker-field";
import {
  PostEditorModal,
  SchedulePostModal,
} from "../../_components/post-modals";
import {
  publishNowAction,
  schedulePostAction,
  updatePostCopyAndStatusAction,
} from "../../posts/actions";
import {
  deleteCalendarSlotAction,
  getCalendarWorkspaceSnapshotAction,
  toggleSlotStatusAction,
  updateTimezoneAction,
  upsertCalendarSlotAction,
} from "../actions";

type CalendarViewMode =
  | "month"
  | "week"
  | "day"
  | "agenda"
  | "status"
  | "list";

type StatusFilter = "all" | "scheduled" | "planned" | "published";
type VisualFilter =
  | "all"
  | "Multi-Slide PDF"
  | "Single Visual"
  | "Text only";
type PlanVisualPill =
  | "Auto (AI Visual)"
  | "Single Visual"
  | "Multi-Slide PDF"
  | "Text only";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DAY_SHORT = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const DAY_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const TIME_PILL_OPTIONS = [
  { pillLabel: "08:30", value: "08:30 AM" },
  { pillLabel: "09:30", value: "09:30 AM" },
  { pillLabel: "12:30", value: "12:30 PM" },
  { pillLabel: "05:00", value: "05:00 PM" },
  { pillLabel: "Idea slot", value: "Idea slot" },
] as const;

const PLAN_VISUAL_PILLS: ReadonlyArray<PlanVisualPill> = [
  "Auto (AI Visual)",
  "Single Visual",
  "Multi-Slide PDF",
  "Text only",
];

function formatIsoDate(year: number, month0: number, day: number): string {
  const dt = new Date(year, month0, day);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function parseIsoDate(iso: string): Date {
  const parts = iso.split("-").map(Number);
  return new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1);
}

interface NormalizedCalendarEvent {
  id: string;
  post: WorkspacePostRecord;
  date: string;
  time: string;
  hour: number;
  title: string;
  status: "draft" | "planned" | "scheduled" | "published";
  visual: "Multi-Slide PDF" | "Single Visual" | "Text only";
  voice: string;
  meta: string;
  autoFirstComment: boolean;
}

function normalizePostToCalendarEvent(
  post: WorkspacePostRecord,
  todayIso: string
): NormalizedCalendarEvent {
  const date =
    post.calendarDateIso ??
    (post.scheduledForIso
      ? post.scheduledForIso.slice(0, 10)
      : post.publishedAtIso
        ? post.publishedAtIso.slice(0, 10)
        : todayIso);

  const normalizedStatus: NormalizedCalendarEvent["status"] =
    post.status === "published"
      ? "published"
      : post.status === "scheduled" ||
          post.status === "publishing" ||
          post.status === "retrying"
        ? "scheduled"
        : post.status === "planned"
          ? "planned"
          : "draft";

  const time =
    post.calendarTimeLabel ??
    (normalizedStatus === "planned" || normalizedStatus === "draft"
      ? "Idea slot"
      : "09:30 AM");

  const hour =
    typeof post.calendarHour === "number"
      ? post.calendarHour
      : normalizedStatus === "planned"
        ? 10
        : 9;

  const firstLine = (post.bodyText.split("\n")[0] ?? "").trim();
  const title =
    (post.topic.trim().length > 0 ? post.topic : firstLine).slice(0, 84) ||
    "Untitled LinkedIn Post";

  const visual = mapVisualFormatToAnalyticsLabel(post.visualFormat);
  const meta =
    normalizedStatus === "published"
      ? post.firstCommentId
        ? "Published · 1st Comment Live"
        : "Published on LinkedIn"
      : normalizedStatus === "scheduled"
        ? post.autoFirstComment
          ? `${visual} · bundle.social queued · Auto 1st Comment`
          : `${visual} · bundle.social queued`
        : normalizedStatus === "planned"
          ? "Safe inert slot · never auto-posts"
          : "Draft in workspace";

  return {
    id: post.id,
    post,
    date,
    time,
    hour,
    title,
    status: normalizedStatus,
    visual,
    voice: post.voiceName,
    meta,
    autoFirstComment: post.autoFirstComment,
  };
}

export function CalendarStudio({
  initialWs,
  initialPosts,
}: {
  initialWs: WorkspaceCoreState;
  initialPosts: WorkspacePostRecord[];
}) {
  const router = useRouter();
  const [ws, setWs] = useState<WorkspaceCoreState>(initialWs);
  const [posts, setPosts] = useState<WorkspacePostRecord[]>(initialPosts);
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);

  const todayDate = useMemo(() => new Date(), []);
  const todayIso = useMemo(
    () =>
      formatIsoDate(
        todayDate.getFullYear(),
        todayDate.getMonth(),
        todayDate.getDate()
      ),
    [todayDate]
  );

  // Calendar navigation & view state
  const [view, setView] = useState<CalendarViewMode>("month");
  const [year, setYear] = useState<number>(() => todayDate.getFullYear());
  const [month, setMonth] = useState<number>(() => todayDate.getMonth());
  const [day, setDay] = useState<number>(() => todayDate.getDate());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [visualFilter, setVisualFilter] = useState<VisualFilter>("all");

  // Custom dropdowns (Zero native <select>)
  const [openMenu, setOpenMenu] = useState<"month" | "filters" | "tz" | null>(
    null
  );
  const headerRef = useRef<HTMLDivElement | null>(null);

  // Plan / Edit Slot Modal (#calendar-plan-modal)
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingSlotPost, setEditingSlotPost] =
    useState<WorkspacePostRecord | null>(null);
  const [selectedSourceDraftId, setSelectedSourceDraftId] = useState<
    string | undefined
  >(undefined);
  const [planTitle, setPlanTitle] = useState("");
  const [planDate, setPlanDate] = useState(todayIso);
  const [planTime, setPlanTime] = useState("09:30 AM");
  const [planSlotMode, setPlanSlotMode] = useState<"planned" | "scheduled">(
    "planned"
  );
  const [planVisual, setPlanVisual] =
    useState<PlanVisualPill>("Auto (AI Visual)");
  const [planAutoComment, setPlanAutoComment] = useState(true);

  // Shared Post Editor & Schedule Modals
  const [editingCopyPost, setEditingCopyPost] =
    useState<WorkspacePostRecord | null>(null);
  const [schedulingPost, setSchedulingPost] =
    useState<WorkspacePostRecord | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!openMenu) return;
    function onDocPointerDown(e: PointerEvent) {
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(`[data-dropdown-menu="${openMenu}"]`)
      ) {
        return;
      }
      setOpenMenu(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenMenu(null);
      }
    }
    document.addEventListener("pointerdown", onDocPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onDocPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  // Realtime SSE listener for background publish / webhook updates
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as { table?: string };
        if (parsed.table === "posts") {
          void getCalendarWorkspaceSnapshotAction().then((snap) => {
            setWs(snap.ws);
            setPosts(snap.posts);
          });
        }
      } catch {
        // ignore keepalive
      }
    };
    return () => es.close();
  }, []);

  function showToast(msg: string) {
    setToast(msg);
  }

  const allEvents = useMemo(
    () =>
      posts
        .map((p) => normalizePostToCalendarEvent(p, todayIso))
        .sort((a, b) =>
          `${a.date}-${String(a.hour).padStart(2, "0")}`.localeCompare(
            `${b.date}-${String(b.hour).padStart(2, "0")}`
          )
        ),
    [posts, todayIso]
  );

  const filteredEvents = useMemo(
    () =>
      allEvents.filter((ev) => {
        if (statusFilter !== "all" && ev.status !== statusFilter) {
          return false;
        }
        if (visualFilter !== "all" && ev.visual !== visualFilter) {
          return false;
        }
        return true;
      }),
    [allEvents, statusFilter, visualFilter]
  );

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) + (visualFilter !== "all" ? 1 : 0);

  const monthMenuOptions = useMemo(() => {
    const opts: Array<{ y: number; m: number }> = [];
    for (let offset = -2; offset <= 4; offset += 1) {
      const dt = new Date(todayDate.getFullYear(), todayDate.getMonth() + offset, 1);
      opts.push({ y: dt.getFullYear(), m: dt.getMonth() });
    }
    return opts;
  }, [todayDate]);

  const periodLabel = useMemo(() => {
    if (view === "day") {
      const dt = new Date(year, month, day);
      return `${(MONTH_NAMES[dt.getMonth()] ?? "Dec").slice(0, 3)} ${dt.getDate()}, ${dt.getFullYear()}`;
    }
    if (view === "week") {
      const active = new Date(year, month, day);
      const start = new Date(
        active.getFullYear(),
        active.getMonth(),
        active.getDate() - active.getDay()
      );
      const end = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + 6
      );
      return `${(MONTH_NAMES[start.getMonth()] ?? "Dec").slice(0, 3)} ${start.getDate()} – ${(MONTH_NAMES[end.getMonth()] ?? "Dec").slice(0, 3)} ${end.getDate()}, ${end.getFullYear()}`;
    }
    return `${MONTH_NAMES[month] ?? "December"} ${year}`;
  }, [view, year, month, day]);

  function shiftCalendarDate(dir: -1 | 1) {
    if (
      view === "month" ||
      view === "agenda" ||
      view === "status" ||
      view === "list"
    ) {
      const next = new Date(year, month + dir, 1);
      setYear(next.getFullYear());
      setMonth(next.getMonth());
      setDay(1);
    } else if (view === "week") {
      const next = new Date(year, month, day + dir * 7);
      setYear(next.getFullYear());
      setMonth(next.getMonth());
      setDay(next.getDate());
    } else {
      const next = new Date(year, month, day + dir);
      setYear(next.getFullYear());
      setMonth(next.getMonth());
      setDay(next.getDate());
    }
  }

  function jumpCalendarToday() {
    setYear(todayDate.getFullYear());
    setMonth(todayDate.getMonth());
    setDay(todayDate.getDate());
  }

  function openPlanModal(options?: {
    prefillDate?: string;
    editPost?: WorkspacePostRecord;
    prefillTime?: string;
  }) {
    const evPost = options?.editPost ?? null;
    setEditingSlotPost(evPost);
    setSelectedSourceDraftId(undefined);

    if (evPost) {
      const norm = normalizePostToCalendarEvent(evPost, todayIso);
      setPlanTitle(norm.title);
      setPlanDate(norm.date);
      setPlanTime(norm.time);
      setPlanSlotMode(norm.status === "scheduled" ? "scheduled" : "planned");
      setPlanVisual(norm.visual);
      setPlanAutoComment(evPost.autoFirstComment);
    } else {
      setPlanTitle("");
      setPlanDate(options?.prefillDate ?? formatIsoDate(year, month, day));
      setPlanTime(options?.prefillTime ?? "09:30 AM");
      setPlanSlotMode("planned");
      setPlanVisual("Auto (AI Visual)");
      setPlanAutoComment(true);
    }

    setPlanModalOpen(true);
  }

  function handleToggleStatus(ev: NormalizedCalendarEvent) {
    if (ev.status === "published") return;
    startTransition(async () => {
      const snap = await toggleSlotStatusAction({
        postId: ev.id,
        expectedVersion: ev.post.version,
      });
      setWs(snap.ws);
      setPosts(snap.posts);
      router.refresh();
      showToast(
        ev.status === "scheduled"
          ? "Moved to safe inert Planned slot"
          : "Confirmed for bundle.social auto-publish"
      );
    });
  }

  const activeTzOption = getTimezoneOption(ws.timezone);
  const draftPicks = posts.filter((p) => p.status === "draft").slice(0, 3);

  function renderCompactChip(ev: NormalizedCalendarEvent) {
    if (ev.status === "scheduled") {
      return (
        <button
          key={ev.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openPlanModal({ editPost: ev.post });
          }}
          className="w-full text-left px-2 py-1 rounded-md border border-rule bg-white hover:border-ink shadow-[0_1px_2px_rgba(18,18,16,0.03)] transition-colors flex items-center gap-1.5"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
          <span className="font-mono text-[10px] text-muted shrink-0">
            {ev.time.replace(" AM", "").replace(" PM", "")}
          </span>
          <span className="text-[11px] font-medium text-ink truncate">
            {ev.title}
          </span>
        </button>
      );
    }
    if (ev.status === "published") {
      return (
        <button
          key={ev.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openPlanModal({ editPost: ev.post });
          }}
          className="w-full text-left px-2 py-1 rounded-md border border-rule/60 bg-surface/70 hover:border-ink transition-colors flex items-center gap-1.5"
        >
          <span className="text-[10px] text-emerald-700 font-semibold shrink-0">
            ✓
          </span>
          <span className="text-[11px] text-ink-soft truncate">{ev.title}</span>
        </button>
      );
    }
    if (ev.status === "draft") {
      return (
        <button
          key={ev.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openPlanModal({ editPost: ev.post });
          }}
          className="w-full text-left px-2 py-1 rounded-md border border-rule bg-surface/40 hover:border-ink transition-colors flex items-center gap-1.5"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-muted shrink-0" />
          <span className="text-[11px] text-muted truncate">{ev.title}</span>
        </button>
      );
    }
    return (
      <button
        key={ev.id}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openPlanModal({ editPost: ev.post });
        }}
        className="w-full text-left px-2 py-1 rounded-md border border-dashed border-muted/80 bg-paper hover:border-ink transition-colors flex items-center gap-1.5"
      >
        <span className="w-1.5 h-1.5 rounded-full border border-ink-soft shrink-0" />
        <span className="text-[11px] font-medium text-ink-soft truncate">
          {ev.title}
        </span>
      </button>
    );
  }

  function renderMonthView() {
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = firstDayOfWeek + daysInMonth > 35 ? 42 : 35;
    const rowCount = totalCells / 7;
    const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
    const monthEventsCount = filteredEvents.filter((e) =>
      e.date.startsWith(monthPrefix)
    ).length;

    const cells = Array.from({ length: totalCells }, (_, i) => {
      const dayOffset = i - firstDayOfWeek + 1;
      const dt = new Date(year, month, dayOffset);
      const iso = formatIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
      const isCurrentMonth = dt.getMonth() === month;
      const isToday = iso === todayIso;
      const dayEvents = filteredEvents.filter((e) => e.date === iso);
      const isLastCol = i % 7 === 6;

      return (
        <div
          key={iso}
          onClick={() => openPlanModal({ prefillDate: iso })}
          className={`group relative p-2 flex flex-col gap-1 border-b border-[#0562EF]/10 ${
            isLastCol ? "" : "border-r"
          } cursor-pointer transition-colors overflow-hidden ${
            isToday
              ? "bg-[#EEF5FF]/78"
              : isCurrentMonth
                ? "bg-white/52 hover:bg-white/82"
                : "bg-[#EEF4FF]/22 hover:bg-white/48"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={
                isToday
                  ? "w-6 h-6 rounded-full bg-cobalt text-white text-xs font-semibold flex items-center justify-center"
                  : isCurrentMonth
                    ? "text-xs font-medium text-ink pl-0.5"
                    : "text-xs font-normal text-muted/60 pl-0.5"
              }
            >
              {dt.getDate()}
            </span>
            <span
              className="opacity-0 group-hover:opacity-100 w-5 h-5 rounded-md hover:bg-surface text-muted hover:text-ink text-xs flex items-center justify-center transition-opacity"
              title={`Plan on ${iso}`}
            >
              +
            </span>
          </div>
          <div className="space-y-1 overflow-y-auto pr-0.5">
            {dayEvents.map((ev) => renderCompactChip(ev))}
          </div>
        </div>
      );
    });

    return (
      <div className="relative flex-1 min-h-0 bg-white/58 backdrop-blur-md border border-white/85 shadow-[0_8px_32px_-16px_rgba(5,98,239,0.14)] rounded-2xl overflow-hidden flex flex-col">
        <div className="grid grid-cols-7 border-b border-[#0562EF]/10 bg-white/55 shrink-0">
          {DAY_SHORT.map((d) => (
            <div
              key={d}
              className="py-2.5 text-center text-[11px] font-semibold tracking-[0.06em] text-muted"
            >
              {d}
            </div>
          ))}
        </div>
        <div
          className="flex-1 min-h-0 grid grid-cols-7"
          style={{
            gridTemplateRows: `repeat(${rowCount}, minmax(96px, 1fr))`,
          }}
        >
          {cells}
        </div>

        {monthEventsCount === 0 && (
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm border border-rule rounded-2xl px-8 py-5 shadow-xl text-center space-y-3 z-10 min-w-[290px]">
            <div>
              <div className="text-sm font-semibold text-ink">
                Nothing planned this month.
              </div>
              <div className="text-xs text-muted mt-1">
                Pick a time on the calendar, or plan the next one.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                openPlanModal({ prefillDate: formatIsoDate(year, month, 1) })
              }
              className="px-5 py-2 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors"
            >
              Plan a post
            </button>
          </div>
        )}
      </div>
    );
  }

  function renderWeekView() {
    const active = new Date(year, month, day);
    const start = new Date(
      active.getFullYear(),
      active.getMonth(),
      active.getDate() - active.getDay()
    );

    return (
      <div className="flex-1 min-h-0 bg-white/62 backdrop-blur-md border border-white/85 shadow-[0_8px_32px_-16px_rgba(5,98,239,0.14)] rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-7">
        {Array.from({ length: 7 }, (_, i) => {
          const dt = new Date(
            start.getFullYear(),
            start.getMonth(),
            start.getDate() + i
          );
          const iso = formatIsoDate(
            dt.getFullYear(),
            dt.getMonth(),
            dt.getDate()
          );
          const isToday = iso === todayIso;
          const dayEvents = filteredEvents.filter((e) => e.date === iso);

          return (
            <div
              key={iso}
              className={`flex flex-col min-h-0 ${
                i < 6 ? "border-r border-[#0562EF]/10" : ""
              } ${isToday ? "bg-[#EEF5FF]/62" : "bg-white/46"}`}
            >
              <div className="p-3 border-b border-rule flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold tracking-wider text-muted">
                    {DAY_SHORT[i]}
                  </span>
                  <span
                    className={
                      isToday
                        ? "w-6 h-6 rounded-full bg-cobalt text-white text-xs font-semibold flex items-center justify-center"
                        : "text-xs font-semibold text-ink"
                    }
                  >
                    {dt.getDate()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openPlanModal({ prefillDate: iso })}
                  className="w-5 h-5 rounded hover:bg-surface text-muted hover:text-ink text-xs flex items-center justify-center"
                >
                  +
                </button>
              </div>
              <div className="p-2.5 space-y-2.5 flex-1 overflow-y-auto">
                {dayEvents.length > 0 ? (
                  dayEvents.map((ev) => {
                    const isPlanned = ev.status === "planned";
                    const isPub = ev.status === "published";
                    return (
                      <div
                        key={ev.id}
                        onClick={() => openPlanModal({ editPost: ev.post })}
                        className={`p-3 rounded-xl cursor-pointer space-y-2 transition-colors ${
                          isPlanned
                            ? "border border-dashed border-muted/80 bg-paper hover:border-ink"
                            : isPub
                              ? "border border-rule/70 bg-surface/60 hover:border-ink"
                              : "border border-rule bg-white hover:border-ink shadow-[0_1px_2px_rgba(18,18,16,0.04)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                              isPlanned
                                ? "bg-surface text-ink-soft"
                                : isPub
                                  ? "bg-paper text-muted border border-rule"
                                  : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            }`}
                          >
                            {ev.status.charAt(0).toUpperCase() +
                              ev.status.slice(1)}
                          </span>
                          <span className="font-mono text-[10px] text-muted">
                            {ev.time}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-ink leading-snug">
                          {ev.title}
                        </div>
                        <div className="text-[10px] text-muted">
                          {ev.visual} · {ev.voice}
                        </div>
                        {!isPub && (
                          <div className="pt-1 border-t border-rule/60 flex items-center justify-between text-[11px]">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleStatus(ev);
                              }}
                              className="font-medium text-cobalt hover:underline"
                            >
                              {isPlanned
                                ? "Confirm Schedule"
                                : "Move to Planned"}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingCopyPost(ev.post);
                              }}
                              className="text-muted hover:text-ink"
                            >
                              Copy
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div
                    onClick={() => openPlanModal({ prefillDate: iso })}
                    className="h-24 rounded-lg border border-dashed border-rule/80 hover:border-ink/40 flex items-center justify-center text-[11px] text-muted cursor-pointer transition-colors"
                  >
                    + Plan post
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  function renderDayView() {
    const dt = new Date(year, month, day);
    const iso = formatIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
    const isToday = iso === todayIso;
    const dayEvents = filteredEvents.filter((e) => e.date === iso);
    const hours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

    return (
      <div className="flex-1 min-h-0 bg-white/66 backdrop-blur-md border border-white/85 shadow-[0_8px_32px_-16px_rgba(5,98,239,0.14)] rounded-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 border-b border-[#0562EF]/10 bg-white/55 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-semibold text-ink">
              {DAY_FULL[dt.getDay()]}, {MONTH_NAMES[dt.getMonth()]}{" "}
              {dt.getDate()}, {dt.getFullYear()}
            </span>
            {isToday && (
              <span className="px-2 py-0.5 rounded-full bg-cobalt text-white text-[10px] font-semibold">
                Today
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => openPlanModal({ prefillDate: iso })}
            className="text-xs font-medium text-cobalt hover:underline"
          >
            + Plan for this day
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {hours.map((h) => {
            const label =
              h < 12
                ? `${String(h).padStart(2, "0")}:00 AM`
                : h === 12
                  ? "12:00 PM"
                  : `${String(h - 12).padStart(2, "0")}:00 PM`;
            const isPeak = h === 9 || h === 10;
            const slotEvents = dayEvents.filter((e) => e.hour === h);

            return (
              <div
                key={h}
                onClick={() =>
                  openPlanModal({ prefillDate: iso, prefillTime: label })
                }
                className="group grid grid-cols-12 border-b border-rule/70 min-h-[58px] cursor-pointer hover:bg-paper/70 transition-colors"
              >
                <div className="col-span-2 sm:col-span-1 px-3 py-2.5 border-r border-rule/70 font-mono text-[11px] text-muted text-right shrink-0">
                  {label}
                </div>
                <div className="col-span-10 sm:col-span-11 px-4 py-2 flex flex-wrap items-center gap-2 relative">
                  {isPeak && slotEvents.length === 0 && (
                    <span className="text-[11px] text-emerald-700/80 font-medium">
                      Peak LinkedIn audience window · click to schedule
                    </span>
                  )}
                  {slotEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        openPlanModal({ editPost: ev.post });
                      }}
                      className={`px-3.5 py-2 rounded-xl border ${
                        ev.status === "planned"
                          ? "border-dashed border-muted bg-paper"
                          : "border-rule bg-white shadow-sm"
                      } flex items-center gap-3 max-w-xl`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          ev.status === "scheduled" || ev.status === "published"
                            ? "bg-emerald-600"
                            : "border border-ink-soft"
                        } shrink-0`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink truncate">
                          {ev.title}
                        </div>
                        <div className="text-[11px] text-muted">
                          {ev.time} · {ev.visual} · {ev.voice}
                        </div>
                      </div>
                    </div>
                  ))}
                  <span className="ml-auto opacity-0 group-hover:opacity-100 text-[11px] text-muted">
                    + Add at {label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function renderAgendaView() {
    const grouped = new Map<string, NormalizedCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const bucket = grouped.get(ev.date) ?? [];
      bucket.push(ev);
      grouped.set(ev.date, bucket);
    }
    const dates = Array.from(grouped.keys()).sort();

    if (dates.length === 0) {
      return (
        <div className="flex-1 bg-white/66 backdrop-blur-md border border-white/85 shadow-[0_8px_32px_-16px_rgba(5,98,239,0.14)] rounded-2xl flex items-center justify-center p-10 text-center">
          <div className="space-y-3">
            <div className="text-sm font-semibold text-ink">
              No posts in your agenda.
            </div>
            <div className="text-xs text-muted">
              Plan your next LinkedIn post or clear active filters.
            </div>
            <button
              type="button"
              onClick={() => openPlanModal()}
              className="px-5 py-2 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold"
            >
              Plan a post
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 min-h-0 bg-white/68 backdrop-blur-md border border-white/85 shadow-[0_8px_32px_-16px_rgba(5,98,239,0.14)] rounded-2xl overflow-y-auto">
        {dates.map((iso) => {
          const dt = parseIsoDate(iso);
          const isToday = iso === todayIso;
          const items = grouped.get(iso) ?? [];

          return (
            <div key={iso} className="border-b border-rule last:border-b-0">
              <div className="px-6 py-2.5 bg-paper/80 border-b border-rule/60 flex items-center gap-2">
                <span className="text-xs font-semibold text-ink">
                  {DAY_FULL[dt.getDay()]}, {MONTH_NAMES[dt.getMonth()]}{" "}
                  {dt.getDate()}
                </span>
                {isToday && (
                  <span className="px-2 py-0.5 rounded-full bg-cobalt text-white text-[10px] font-semibold">
                    Today
                  </span>
                )}
              </div>
              <div className="divide-y divide-rule/60">
                {items.map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => openPlanModal({ editPost: ev.post })}
                    className="px-6 py-3.5 hover:bg-paper/60 cursor-pointer flex flex-wrap items-center justify-between gap-4 transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <span className="font-mono text-xs text-muted w-20 shrink-0">
                        {ev.time}
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                          ev.status === "scheduled"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : ev.status === "planned"
                              ? "border border-dashed border-muted text-ink-soft bg-paper"
                              : "bg-surface text-muted"
                        }`}
                      >
                        {ev.status.charAt(0).toUpperCase() + ev.status.slice(1)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-ink truncate">
                          {ev.title}
                        </div>
                        <div className="text-xs text-muted">
                          {ev.visual} · {ev.voice} · {ev.meta}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs shrink-0">
                      {ev.status !== "published" && (
                        <>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleStatus(ev);
                            }}
                            className="font-medium text-cobalt hover:underline"
                          >
                            {ev.status === "planned" || ev.status === "draft"
                              ? "Confirm Schedule"
                              : "Move to Planned"}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSchedulingPost(ev.post);
                            }}
                            className="text-ink-soft hover:text-ink"
                          >
                            Schedule…
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingCopyPost(ev.post);
                        }}
                        className="text-muted hover:text-ink"
                      >
                        Edit copy
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  function renderStatusBoardView() {
    const cols: Array<{
      key: NormalizedCalendarEvent["status"];
      label: string;
      sub: string;
      dot: string;
    }> = [
      {
        key: "draft",
        label: "Drafts",
        sub: "Work in progress",
        dot: "bg-muted",
      },
      {
        key: "planned",
        label: "Planned",
        sub: "Safe inert slots",
        dot: "border border-dashed border-ink-soft",
      },
      {
        key: "scheduled",
        label: "Scheduled",
        sub: "bundle.social auto-publish",
        dot: "bg-emerald-600",
      },
      {
        key: "published",
        label: "Published",
        sub: "Live on LinkedIn",
        dot: "bg-ink",
      },
    ];

    return (
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-4 gap-3 overflow-y-auto">
        {cols.map((col) => {
          const items = filteredEvents.filter((e) => e.status === col.key);
          return (
            <div
              key={col.key}
              className="bg-white/68 backdrop-blur-md border border-white/85 shadow-[0_6px_24px_-12px_rgba(5,98,239,0.12)] rounded-2xl flex flex-col min-h-[360px] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[#0562EF]/10 bg-white/55 flex items-center justify-between shrink-0">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                    <span className="text-xs font-semibold text-ink">
                      {col.label}
                    </span>
                  </div>
                  <div className="text-[10px] text-muted mt-0.5">{col.sub}</div>
                </div>
                <span className="font-mono text-xs text-muted">
                  {items.length}
                </span>
              </div>
              <div className="p-3 space-y-2.5 flex-1 overflow-y-auto">
                {items.length > 0 ? (
                  items.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => openPlanModal({ editPost: ev.post })}
                      className={`p-3 rounded-xl border ${
                        col.key === "planned"
                          ? "border-dashed border-muted bg-paper"
                          : "border-rule bg-white"
                      } hover:border-ink cursor-pointer space-y-2 transition-colors`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-muted">
                        <span>{ev.date}</span>
                        <span>{ev.time}</span>
                      </div>
                      <div className="text-xs font-medium text-ink leading-snug">
                        {ev.title}
                      </div>
                      <div className="text-[11px] text-muted">
                        {ev.visual} · {ev.voice}
                      </div>
                      {col.key !== "published" && (
                        <div className="pt-1.5 border-t border-rule/60 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCopyPost(ev.post);
                            }}
                            className="text-[11px] text-muted hover:text-ink"
                          >
                            Edit copy
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleStatus(ev);
                            }}
                            className="text-[11px] font-medium text-cobalt hover:underline"
                          >
                            {col.key === "scheduled"
                              ? "← Move to Planned"
                              : "Confirm Schedule →"}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="text-center py-8 text-xs text-muted">
                    None
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  function renderListView() {
    return (
      <div className="flex-1 min-h-0 bg-white/68 backdrop-blur-md border border-white/85 shadow-[0_8px_32px_-16px_rgba(5,98,239,0.14)] rounded-2xl overflow-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 bg-white/85 backdrop-blur-sm border-b border-[#0562EF]/10 text-muted">
            <tr>
              <th className="py-3 px-5 font-medium">Date &amp; Time</th>
              <th className="py-3 px-4 font-medium">Post Hook / Title</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Visual</th>
              <th className="py-3 px-4 font-medium">Voice</th>
              <th className="py-3 px-5 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule/70">
            {filteredEvents.map((ev) => (
              <tr
                key={ev.id}
                onClick={() => openPlanModal({ editPost: ev.post })}
                className="hover:bg-paper/70 cursor-pointer transition-colors"
              >
                <td className="py-3 px-5 font-mono text-[11px] text-ink-soft whitespace-nowrap">
                  {ev.date} · {ev.time}
                </td>
                <td className="py-3 px-4 text-[13px] font-medium text-ink">
                  {ev.title}
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      ev.status === "scheduled"
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : ev.status === "planned"
                          ? "border border-dashed border-muted text-ink-soft bg-paper"
                          : "bg-surface text-muted"
                    }`}
                  >
                    {ev.status.charAt(0).toUpperCase() + ev.status.slice(1)}
                  </span>
                </td>
                <td className="py-3 px-4 text-ink-soft whitespace-nowrap">
                  {ev.visual}
                </td>
                <td className="py-3 px-4 text-ink-soft whitespace-nowrap">
                  {ev.voice}
                </td>
                <td className="py-3 px-5 text-right whitespace-nowrap space-x-3">
                  {ev.status !== "published" ? (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingCopyPost(ev.post);
                        }}
                        className="text-muted hover:text-ink"
                      >
                        Edit copy
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleStatus(ev);
                        }}
                        className="font-medium text-cobalt hover:underline"
                      >
                        {ev.status === "scheduled"
                          ? "Move to Planned"
                          : "Confirm Schedule"}
                      </button>
                    </>
                  ) : (
                    <span className="text-muted">Live ✓</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className="flex flex-col h-full overflow-hidden bg-transparent">
      {/* Top & Second Control Rows */}
      <div
        ref={headerRef}
        className="px-6 pt-3.5 pb-3 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md shrink-0 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-[16px] font-semibold text-ink tracking-tight">
              Calendar
            </h1>
            <span className="hidden md:inline text-xs text-muted">
              Planned slots stay inert · Scheduled posts publish via
              bundle.social
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftCalendarDate(-1)}
              title="Previous"
              className="w-7 h-7 rounded-full hover:bg-surface text-ink-soft hover:text-ink flex items-center justify-center transition-colors"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>

            <button
              type="button"
              onClick={jumpCalendarToday}
              className="px-3.5 py-1 rounded-full border border-rule bg-white hover:border-ink text-xs font-medium text-ink transition-colors"
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => shiftCalendarDate(1)}
              title="Next"
              className="w-7 h-7 rounded-full hover:bg-surface text-ink-soft hover:text-ink flex items-center justify-center transition-colors"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>

            {/* Custom Month/Year Popover (Zero <select>) */}
            <div className="relative" data-dropdown-menu="month">
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === "month" ? null : "month"))
                }
                className="px-2.5 py-1 rounded-lg hover:bg-surface text-[14px] font-semibold text-ink flex items-center gap-1.5 transition-colors"
              >
                <span>{periodLabel}</span>
                <svg
                  className="w-3.5 h-3.5 text-muted"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {openMenu === "month" && (
                <div className="absolute right-0 top-full mt-1.5 w-48 bg-white border border-rule rounded-xl shadow-lg py-1.5 z-40">
                  {monthMenuOptions.map((opt) => {
                    const active = opt.y === year && opt.m === month;
                    return (
                      <button
                        key={`${opt.y}-${opt.m}`}
                        type="button"
                        onClick={() => {
                          setYear(opt.y);
                          setMonth(opt.m);
                          setDay(1);
                          setOpenMenu(null);
                        }}
                        className={`w-full px-3 py-1.5 text-xs flex items-center justify-between text-left ${
                          active
                            ? "bg-surface font-semibold text-ink"
                            : "text-ink-soft hover:bg-paper hover:text-ink"
                        }`}
                      >
                        <span>
                          {MONTH_NAMES[opt.m]} {opt.y}
                        </span>
                        <span>{active ? "✓" : ""}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => openPlanModal()}
              className="ml-1 px-4 py-1.5 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span>Plan</span>
            </button>
          </div>
        </div>

        {/* Second Row: 6-View Switcher + Filters + Legend + Timezone */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-surface border border-rule/80 rounded-xl p-1 gap-0.5 flex-wrap">
              {(
                [
                  { id: "month", label: "Month" },
                  { id: "week", label: "Week" },
                  { id: "day", label: "Day" },
                  { id: "agenda", label: "Agenda" },
                ] as const
              ).map((v) => {
                const active = view === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setView(v.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                      active
                        ? "bg-white text-ink shadow-sm border border-rule/70"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    <span>{v.label}</span>
                  </button>
                );
              })}

              <span className="w-px h-4 bg-rule mx-1 hidden sm:inline-block" />

              {(
                [
                  { id: "status", label: "Status" },
                  { id: "list", label: "List" },
                ] as const
              ).map((v) => {
                const active = view === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setView(v.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                      active
                        ? "bg-white text-ink shadow-sm border border-rule/70"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    <span>{v.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Custom Filters Popover */}
            <div className="relative" data-dropdown-menu="filters">
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) =>
                    prev === "filters" ? null : "filters"
                  )
                }
                className="px-3 py-1.5 rounded-xl border border-rule bg-white hover:border-ink text-xs font-medium text-ink-soft hover:text-ink flex items-center gap-1.5 transition-colors"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M3 5h18l-7 8v5l-4 2v-7L3 5z" />
                </svg>
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-cobalt text-white text-[10px] font-mono">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {openMenu === "filters" && (
                <div className="absolute left-0 top-full mt-1.5 w-64 bg-white border border-rule rounded-xl shadow-lg p-3.5 space-y-3.5 z-40">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Status
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "scheduled", label: "Scheduled" },
                          { id: "planned", label: "Planned" },
                          { id: "published", label: "Published" },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setStatusFilter(st.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${
                            statusFilter === st.id
                              ? "bg-cobalt text-white"
                              : "bg-surface text-ink-soft hover:text-ink"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Visual Medium
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          "all",
                          "Multi-Slide PDF",
                          "Single Visual",
                          "Text only",
                        ] as const
                      ).map((vis) => (
                        <button
                          key={vis}
                          type="button"
                          onClick={() => setVisualFilter(vis)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${
                            visualFilter === vis
                              ? "bg-cobalt text-white"
                              : "bg-surface text-ink-soft hover:text-ink"
                          }`}
                        >
                          {vis === "all" ? "All" : vis}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-rule flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter("all");
                        setVisualFilter("all");
                        showToast("Calendar filters cleared");
                      }}
                      className="text-muted hover:text-ink"
                    >
                      Reset filters
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenMenu(null)}
                      className="font-medium text-cobalt"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Legend + IANA Timezone Custom Picker */}
          <div className="flex items-center gap-4 text-xs">
            <div className="hidden lg:flex items-center gap-3 text-[11px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full border border-dashed border-ink-soft inline-block" />
                Planned
              </span>
              <span className="flex items-center gap-1.5 text-ink">
                <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                Scheduled
              </span>
            </div>

            <div className="relative" data-dropdown-menu="tz">
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === "tz" ? null : "tz"))
                }
                className="text-xs text-muted hover:text-ink transition-colors"
              >
                Times in{" "}
                <span className="font-medium text-ink-soft">
                  {activeTzOption.shortLabel}
                </span>
              </button>

              {openMenu === "tz" && (
                <div className="absolute right-0 top-full mt-1.5 w-56 bg-white border border-rule rounded-xl shadow-lg py-1.5 z-40 text-xs">
                  {CALENDAR_TIMEZONE_OPTIONS.map((tzOpt) => {
                    const selected = tzOpt.iana === ws.timezone;
                    return (
                      <button
                        key={tzOpt.iana}
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          startTransition(async () => {
                            const snap = await updateTimezoneAction({
                              timezone: tzOpt.iana,
                            });
                            setWs(snap.ws);
                            setPosts(snap.posts);
                            showToast(
                              `Calendar times set to ${tzOpt.shortLabel}`
                            );
                          });
                        }}
                        className={`w-full text-left px-3 py-1.5 flex items-center justify-between ${
                          selected
                            ? "bg-surface font-semibold text-ink"
                            : "hover:bg-surface text-ink"
                        }`}
                      >
                        <span>{tzOpt.menuLabel}</span>
                        <span>{selected ? "✓" : ""}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Calendar Canvas */}
      <div className="flex-1 min-h-0 px-6 py-4 bg-transparent flex flex-col overflow-hidden">
        {view === "month" && renderMonthView()}
        {view === "week" && renderWeekView()}
        {view === "day" && renderDayView()}
        {view === "agenda" && renderAgendaView()}
        {view === "status" && renderStatusBoardView()}
        {view === "list" && renderListView()}
      </div>

      {/* ================================================================= */}
      {/* CALENDAR PLAN / EDIT SLOT MODAL (#calendar-plan-modal)            */}
      {/* ================================================================= */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 bg-ink/35 flex items-center justify-center p-4">
          <div className="bg-white border border-rule rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-rule">
              <div>
                <div className="text-sm font-semibold text-ink">
                  {editingSlotPost
                    ? "Edit Calendar Post"
                    : "Plan a LinkedIn Post"}
                </div>
                <div className="text-[11px] text-muted mt-0.5">
                  Planned slots stay safely inert · Scheduled slots publish via
                  bundle.social
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="text-muted hover:text-ink text-sm px-1"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!planTitle.trim()) return;
                startTransition(async () => {
                  const snap = await upsertCalendarSlotAction({
                    postId: editingSlotPost?.id,
                    sourceDraftPostId: selectedSourceDraftId,
                    title: planTitle,
                    dateIso: planDate,
                    timePill: planTime,
                    slotMode: planSlotMode,
                    visualMedium: planVisual,
                    autoFirstComment: planAutoComment,
                  });
                  setWs(snap.ws);
                  setPosts(snap.posts);
                  const dt = parseIsoDate(planDate);
                  setYear(dt.getFullYear());
                  setMonth(dt.getMonth());
                  setDay(dt.getDate());
                  setPlanModalOpen(false);
                  router.refresh();
                  showToast(
                    planSlotMode === "scheduled"
                      ? "Scheduled to LinkedIn via bundle.social"
                      : "Planned slot saved to calendar"
                  );
                });
              }}
              className="space-y-4 text-xs"
            >
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-muted uppercase tracking-wider">
                  Post Hook / Working Title
                </label>
                <input
                  type="text"
                  required
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                  placeholder="e.g., Why 2 spoken stories beat 30 AI templates"
                  className="clean-input w-full rounded-lg px-3 py-2 text-xs text-ink"
                />

                {!editingSlotPost && draftPicks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] text-muted">Pull draft:</span>
                    {draftPicks.map((dPost) => {
                      const hook = (
                        dPost.bodyText.split("\n")[0] ?? dPost.topic
                      )
                        .trim()
                        .slice(0, 40);
                      const isPicked = selectedSourceDraftId === dPost.id;
                      return (
                        <button
                          key={dPost.id}
                          type="button"
                          onClick={() => {
                            setSelectedSourceDraftId(dPost.id);
                            setPlanTitle(
                              (
                                dPost.bodyText.split("\n")[0] ?? dPost.topic
                              ).trim()
                            );
                            setPlanVisual(
                              mapVisualFormatToAnalyticsLabel(
                                dPost.visualFormat
                              )
                            );
                          }}
                          className={`px-2 py-0.5 rounded-full text-[10px] truncate max-w-[180px] transition-colors ${
                            isPicked
                              ? "bg-cobalt text-white"
                              : "bg-surface hover:bg-rule text-ink-soft hover:text-ink"
                          }`}
                        >
                          {hook}…
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-muted uppercase tracking-wider">
                    Date
                  </label>
                  <DatePickerField
                    label="Slot date"
                    value={planDate}
                    onChange={setPlanDate}
                    minDateIso={planSlotMode === "scheduled" ? todayIso : undefined}
                    constraintHint={
                      planSlotMode === "scheduled"
                        ? "Scheduled posts require today or a future date"
                        : "Pick any calendar date for this slot"
                    }
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-muted uppercase tracking-wider">
                    Publish Time ({activeTzOption.shortLabel})
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {TIME_PILL_OPTIONS.map((tOpt) => {
                      const active =
                        planTime === tOpt.value ||
                        planTime.startsWith(tOpt.pillLabel);
                      return (
                        <button
                          key={tOpt.value}
                          type="button"
                          onClick={() => setPlanTime(tOpt.value)}
                          className={`px-2 py-1 rounded-md border text-[11px] font-mono transition-colors ${
                            active
                              ? "border-cobalt bg-cobalt text-white"
                              : "border-rule bg-paper text-ink-soft hover:border-ink"
                          }`}
                        >
                          {tOpt.pillLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-muted uppercase tracking-wider">
                  Slot Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPlanSlotMode("planned")}
                    className={`px-3 py-2.5 rounded-xl text-left transition-colors ${
                      planSlotMode === "planned"
                        ? "border border-dashed border-ink bg-paper ring-1 ring-ink"
                        : "border border-rule bg-white hover:border-ink"
                    }`}
                  >
                    <div className="font-semibold text-ink">
                      Planned (Safe Inert)
                    </div>
                    <div className="text-[11px] text-muted mt-0.5">
                      Never auto-publishes
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlanSlotMode("scheduled")}
                    className={`px-3 py-2.5 rounded-xl text-left transition-colors ${
                      planSlotMode === "scheduled"
                        ? "border border-emerald-700 bg-emerald-50/50 ring-1 ring-emerald-700"
                        : "border border-rule bg-white hover:border-ink"
                    }`}
                  >
                    <div className="font-semibold text-ink">
                      Scheduled (Live)
                    </div>
                    <div className="text-[11px] text-muted mt-0.5">
                      Auto-publishes via bundle.social
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-muted uppercase tracking-wider">
                  Visual Medium
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PLAN_VISUAL_PILLS.map((vis) => (
                    <button
                      key={vis}
                      type="button"
                      onClick={() => setPlanVisual(vis)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                        planVisual === vis
                          ? "bg-cobalt text-white"
                          : "bg-surface text-ink-soft hover:text-ink"
                      }`}
                    >
                      {vis}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-ink-soft cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={planAutoComment}
                  onChange={(e) => setPlanAutoComment(e.target.checked)}
                  className="accent-ink"
                />
                <span>Auto-post first comment (+1 min) with link / CTA</span>
              </label>

              <div className="pt-3 border-t border-rule flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {editingSlotPost && (
                    <>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          const targetId = editingSlotPost.id;
                          startTransition(async () => {
                            const snap = await deleteCalendarSlotAction({
                              postId: targetId,
                            });
                            setWs(snap.ws);
                            setPosts(snap.posts);
                            setPlanModalOpen(false);
                            router.refresh();
                            showToast("Removed post from calendar");
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
                      >
                        Delete
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const target = editingSlotPost;
                          setPlanModalOpen(false);
                          setEditingCopyPost(target);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-rule text-ink-soft hover:text-ink text-xs font-medium"
                      >
                        Edit Copy
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPlanModalOpen(false);
                          router.push("/posts");
                        }}
                        className="px-3 py-1.5 rounded-lg border border-rule text-ink-soft hover:text-ink text-xs font-medium"
                      >
                        Open in Posts
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setPlanModalOpen(false)}
                    className="px-3.5 py-1.5 rounded-lg border border-rule text-ink-soft hover:text-ink text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="px-4 py-1.5 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    {isPending ? "Saving…" : "Save to Calendar"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shared Post Editor Modal (#post-editor-modal) */}
      <PostEditorModal
        post={editingCopyPost}
        extraBannedPhrases={ws.brain.bannedPhrases}
        isPending={isPending}
        onClose={() => setEditingCopyPost(null)}
        onAutoCleaned={() =>
          showToast("Cleaned AI clichés, formatting & links")
        }
        onSave={(input) => {
          startTransition(async () => {
            const snap = await updatePostCopyAndStatusAction(input);
            setWs(snap.ws);
            setPosts(snap.posts);
            setEditingCopyPost(null);
            router.refresh();
            showToast("Updated post copy");
          });
        }}
      />

      {/* Shared Schedule & Publish Now Modal (#schedule-modal) */}
      <SchedulePostModal
        post={schedulingPost}
        timezone={ws.timezone}
        isPending={isPending}
        onClose={() => setSchedulingPost(null)}
        onConfirmSchedule={(input) => {
          startTransition(async () => {
            const snap = await schedulePostAction(input);
            setWs(snap.ws);
            setPosts(snap.posts);
            setSchedulingPost(null);
            router.refresh();
            showToast("Scheduled to LinkedIn via bundle.social!");
          });
        }}
        onPublishNow={(input) => {
          startTransition(async () => {
            const snap = await publishNowAction(input);
            setWs(snap.ws);
            setPosts(snap.posts);
            setSchedulingPost(null);
            router.refresh();
            showToast("Published live to LinkedIn via bundle.social!");
          });
        }}
      />

      {toast && (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-3.5 py-2 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </section>
  );
}
