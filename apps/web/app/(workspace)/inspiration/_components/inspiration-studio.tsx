"use client";

import type {
  InspirationSignal,
  InspirationSort,
} from "@brandtopost/contracts";
import type {
  InspirationPostItem,
  WorkspaceInspirationState,
} from "@brandtopost/db";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  addInspirationTopicAction,
  followCreatorAction,
  remixInspirationPostAction,
  toggleSaveSwipeAction,
} from "../actions";

const TIMEFRAME_OPTIONS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
  { days: 999, label: "All time" },
];

const SORT_OPTIONS: ReadonlyArray<{ key: InspirationSort; label: string }> = [
  { key: "newest", label: "Newest" },
  { key: "outlier", label: "Highest Outlier" },
  { key: "likes", label: "Most Reactions" },
  { key: "comments", label: "Most Comments" },
];

function formatCompactNum(n: number): string {
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(n);
}

function InspirationMediaView({ item }: { item: InspirationPostItem }) {
  const m = item.media;

  if (m.kind === "editorial-dark-quote") {
    return (
      <div className="rounded-xl overflow-hidden bg-[#0E0E0D] text-white border border-rule/60">
        <div className="relative h-52 overflow-hidden bg-gradient-to-b from-neutral-800 to-black flex items-center justify-center">
          <img
            src={m.portrait}
            alt={item.author}
            className="w-full h-full object-cover opacity-80 grayscale contrast-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-transparent" />
          <div className="absolute top-3.5 left-3.5 px-2.5 py-1 rounded-full bg-[#FBFBF8] text-ink shadow-md flex items-center justify-center text-[11px] font-semibold tracking-tight">
            <span className="text-[#C96442] mr-1">✳</span>
            {m.badge}
          </div>
          <div className="absolute bottom-3 left-4 right-4 text-center">
            <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-white/65">
              {m.kicker}
            </div>
          </div>
        </div>
        <div className="px-4 pb-4 pt-2 text-center space-y-1.5 bg-black">
          <div className="text-[12.5px] font-bold leading-snug tracking-tight uppercase text-white">
            {m.headline}
          </div>
          <div className="text-[10.5px] font-medium uppercase text-white/75 leading-snug">
            {m.sub}
          </div>
          <div className="pt-1">
            <span className="inline-block border-b border-white/60 pb-0.5 font-mono text-[10px] tracking-[0.14em] text-white/85">
              {m.footer}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (m.kind === "candid-photo") {
    return (
      <div className="rounded-xl overflow-hidden border border-rule/70 bg-surface">
        <img
          src={m.img}
          alt={item.author}
          className="w-full h-64 object-cover"
        />
      </div>
    );
  }

  if (m.kind === "article-card") {
    return (
      <div className="rounded-xl overflow-hidden border border-rule bg-white">
        <div className="px-4 py-2 border-b border-rule/80 flex items-center justify-between text-ink">
          <span className="text-xs text-muted">☰</span>
          <span className="serif-display text-lg font-bold tracking-wider">
            {m.publication}
          </span>
          <span className="w-3" />
        </div>
        <div className="px-4 pt-3.5 pb-3 text-center space-y-1.5">
          <div className="text-[9.5px] font-semibold tracking-[0.15em] uppercase text-muted">
            {m.section}
          </div>
          <div className="serif-display text-[20px] font-semibold leading-[1.16] text-ink">
            {m.headline}
          </div>
          <p className="text-[11.5px] text-ink-soft leading-snug">{m.dek}</p>
        </div>
        <img
          src={m.img}
          alt={m.headline}
          className="w-full h-36 object-cover border-t border-rule/60"
        />
      </div>
    );
  }

  if (m.kind === "compare-card") {
    return (
      <div className="rounded-xl overflow-hidden bg-ink text-paper p-4 space-y-3.5 border border-rule">
        <div>
          <div className="font-mono text-[9.5px] tracking-[0.16em] uppercase text-paper/60">
            {m.kicker}
          </div>
          <div className="serif-display text-[21px] leading-[1.18] font-medium mt-1">
            {m.headline}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg p-3 bg-white/10">
            <div className="font-mono text-[9px] uppercase text-paper/60">
              ✕ {m.leftLabel}
            </div>
            <div className="text-xs font-semibold text-paper mt-1">
              {m.leftTitle}
            </div>
            <div className="text-[11px] text-paper/70 mt-1">{m.leftSub}</div>
          </div>
          <div className="rounded-lg p-3 bg-white text-ink">
            <div className="font-mono text-[9px] uppercase text-emerald-700 font-semibold">
              ✓ {m.rightLabel}
            </div>
            <div className="text-xs font-semibold text-ink mt-1">
              {m.rightTitle}
            </div>
            <div className="text-[11px] text-ink-soft mt-1">{m.rightSub}</div>
          </div>
        </div>
      </div>
    );
  }

  if (m.kind === "carousel-preview") {
    return (
      <div
        className="rounded-xl overflow-hidden text-white p-5 min-h-[236px] flex flex-col justify-between relative"
        style={{ background: m.bg }}
      >
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] tracking-[0.14em] uppercase opacity-75">
            {m.kicker}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-black/30 font-mono text-[10px]">
            {m.slides}
          </span>
        </div>
        <div className="my-auto py-4">
          <div className="serif-display text-[24px] leading-[1.15] font-medium">
            {m.headline}
          </div>
          <div className="text-xs opacity-80 mt-2.5">{m.sub}</div>
        </div>
        <div className="pt-3 border-t border-white/20 flex items-center justify-between text-[11px] opacity-80">
          <span>{item.author}</span>
          <span>Swipe PDF →</span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl overflow-hidden bg-paper border border-rule p-4 space-y-3">
      <div className="font-mono text-[9.5px] tracking-[0.16em] uppercase text-cobalt font-semibold">
        {m.kicker}
      </div>
      <div className="serif-display text-[20px] leading-[1.18] font-medium text-ink">
        {m.title}
      </div>
      <div className="divide-y divide-rule/70 border-t border-rule/70">
        {m.steps.map((st) => (
          <div key={st.num} className="py-2 flex items-center gap-2.5 text-xs">
            <span className="w-5 h-5 rounded-full bg-ink text-paper font-mono text-[10px] flex items-center justify-center shrink-0">
              {st.num}
            </span>
            <span className="text-ink font-medium">{st.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function InspirationStudio({
  initialState,
  maxFollowedCreators,
}: {
  initialState: WorkspaceInspirationState;
  maxFollowedCreators: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<WorkspaceInspirationState>(initialState);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTopic, setActiveTopic] = useState("All");
  const [days, setDays] = useState(30);
  const [sortBy, setSortBy] = useState<InspirationSort>("newest");
  const [activeSignal, setActiveSignal] = useState<InspirationSignal | null>(
    null
  );
  const [followingOnly, setFollowingOnly] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [openMenu, setOpenMenu] = useState<
    "time" | "sort" | "follow" | "add_topic" | null
  >(null);
  const [followInput, setFollowInput] = useState("");
  const [newTopicInput, setNewTopicInput] = useState("");
  const [colCount, setColCount] = useState(3);
  const [toast, setToast] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function updateCols() {
      const w = window.innerWidth;
      setColCount(w >= 1024 ? 3 : w >= 768 ? 2 : 1);
    }
    updateCols();
    window.addEventListener("resize", updateCols);
    return () => window.removeEventListener("resize", updateCols);
  }, []);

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

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const savedCount = useMemo(
    () => state.posts.filter((p) => p.saved).length,
    [state.posts]
  );

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = state.posts.filter((p) => {
      if (activeTopic !== "All" && p.topic !== activeTopic) return false;
      if (p.daysAgo > days) return false;
      if (followingOnly && !p.following) return false;

      if (activeSignal === "outliers" && p.outlier < 2.0) return false;
      if (
        activeSignal === "hidden_gems" &&
        !(p.outlier >= 2.0 && p.likes < 500)
      ) {
        return false;
      }
      if (
        activeSignal === "top_performers" &&
        !(p.outlier >= 1.8 && p.comments >= 100)
      ) {
        return false;
      }
      if (activeSignal === "popular" && p.likes < 1000) return false;
      if (activeSignal === "saved" && !p.saved) return false;

      if (
        q &&
        !p.full.toLowerCase().includes(q) &&
        !p.author.toLowerCase().includes(q) &&
        !p.topic.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "outlier") return b.outlier - a.outlier;
      if (sortBy === "likes") return b.likes - a.likes;
      if (sortBy === "comments") return b.comments - a.comments;
      return a.daysAgo - b.daysAgo;
    });
  }, [
    state.posts,
    activeTopic,
    days,
    followingOnly,
    activeSignal,
    searchQuery,
    sortBy,
  ]);

  const masonryLanes = useMemo(() => {
    const lanes: InspirationPostItem[][] = Array.from(
      { length: colCount },
      () => []
    );
    filteredPosts.forEach((item, idx) => {
      const targetLane = lanes[idx % colCount];
      if (targetLane) {
        targetLane.push(item);
      }
    });
    return lanes;
  }, [filteredPosts, colCount]);

  const selectedTimeLabel =
    TIMEFRAME_OPTIONS.find((t) => t.days === days)?.label ?? "Last 30 days";
  const selectedSortLabel =
    SORT_OPTIONS.find((s) => s.key === sortBy)?.label ?? "Newest";

  return (
    <section
      ref={shellRef}
      className="flex flex-col h-full overflow-hidden bg-paper"
    >
      {/* Top Row: Title + Rounded Pill Search + Custom Popovers (Zero <select>) */}
      <header className="px-7 py-3.5 border-b border-rule bg-paper flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-4 flex-1 min-w-[260px]">
          <h1 className="text-[18px] font-semibold text-ink tracking-tight shrink-0">
            Inspiration
          </h1>
          <div className="relative flex-1 max-w-xs">
            <svg
              className="w-3.5 h-3.5 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search posts or creators"
              className="w-full rounded-full bg-white border border-rule pl-9 pr-4 py-1.5 text-xs text-ink placeholder:text-muted focus:outline-none focus:border-ink transition-colors"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {/* Timeframe Custom Popover */}
          <div className="relative" data-dropdown-menu="time">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) => (prev === "time" ? null : "time"))
              }
              className="px-3 py-1.5 rounded-xl border border-rule bg-white hover:border-ink text-xs font-medium text-ink flex items-center gap-2 transition-colors"
            >
              <span>{selectedTimeLabel}</span>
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
            {openMenu === "time" && (
              <div className="absolute right-0 top-full mt-1.5 w-40 bg-white border border-rule rounded-xl shadow-lg py-1.5 z-40 text-xs">
                {TIMEFRAME_OPTIONS.map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => {
                      setDays(opt.days);
                      setOpenMenu(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-surface text-ink ${
                      days === opt.days ? "font-semibold" : ""
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Sort Custom Popover */}
          <div className="relative" data-dropdown-menu="sort">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) => (prev === "sort" ? null : "sort"))
              }
              className="px-3 py-1.5 rounded-xl border border-rule bg-white hover:border-ink text-xs font-medium text-ink flex items-center gap-2 transition-colors"
            >
              <span>{selectedSortLabel}</span>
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
            {openMenu === "sort" && (
              <div className="absolute right-0 top-full mt-1.5 w-44 bg-white border border-rule rounded-xl shadow-lg py-1.5 z-40 text-xs">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setSortBy(opt.key);
                      setOpenMenu(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-surface text-ink ${
                      sortBy === opt.key ? "font-semibold" : ""
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Track LinkedIn Creator Popover */}
          <div className="relative" data-dropdown-menu="follow">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) => (prev === "follow" ? null : "follow"))
              }
              className="px-3 py-1.5 rounded-xl border border-rule bg-white hover:border-ink text-xs font-medium text-ink-soft hover:text-ink flex items-center gap-1.5 transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-linkedin" />
              <span>
                Tracked ({state.followedSlugs.length}/{maxFollowedCreators})
              </span>
            </button>
            {openMenu === "follow" && (
              <div className="absolute right-0 top-full mt-1.5 w-72 bg-white border border-rule rounded-xl shadow-xl p-3.5 space-y-3 z-40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">
                    Track LinkedIn Creator
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-ink-soft cursor-pointer">
                    <input
                      type="checkbox"
                      checked={followingOnly}
                      onChange={(e) => setFollowingOnly(e.target.checked)}
                      className="accent-ink"
                    />
                    <span>Tracked only</span>
                  </label>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!followInput.trim()) return;
                    startTransition(async () => {
                      const res = await followCreatorAction({
                        linkedinUrl: followInput,
                      });
                      setState(res.state);
                      if (res.ok) {
                        setFollowInput("");
                        setOpenMenu(null);
                        setToast(
                          `Tracking ${res.addedCreatorName ?? "creator"} — daily outlier sync active`
                        );
                      } else if (res.error) {
                        setToast(res.error);
                      }
                    });
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={followInput}
                    onChange={(e) => setFollowInput(e.target.value)}
                    placeholder="linkedin.com/in/creator"
                    className="flex-1 rounded-lg border border-rule px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-ink"
                  />
                  <button
                    type="submit"
                    disabled={isPending}
                    className="px-3 py-1.5 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg disabled:opacity-60"
                  >
                    Follow
                  </button>
                </form>
                <div className="text-[11px] text-muted">
                  Daily Apify sync calculates each creator&apos;s personal
                  baseline to spot true 2×–5× breakouts.
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Second Row: Topic Pills (+ Add) | Performance Signal Pills */}
      <div className="px-7 py-3 border-b border-rule/70 bg-paper flex flex-wrap items-center gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {state.topics.map((topic) => {
            const active = activeTopic === topic;
            return (
              <button
                key={topic}
                type="button"
                onClick={() => setActiveTopic(topic)}
                className={`px-3.5 py-1 rounded-full text-xs transition-colors border ${
                  active
                    ? "bg-cobalt/10 border-cobalt/50 text-cobalt font-semibold"
                    : "bg-white border-rule text-ink-soft hover:border-ink hover:text-ink font-medium"
                }`}
              >
                {topic}
              </button>
            );
          })}
        </div>

        <div className="relative" data-dropdown-menu="add_topic">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((prev) => (prev === "add_topic" ? null : "add_topic"))
            }
            className="px-3 py-1 rounded-full border border-rule bg-white hover:border-ink text-xs font-medium text-ink-soft hover:text-ink transition-colors"
          >
            + Add
          </button>
          {openMenu === "add_topic" && (
            <div className="absolute left-0 top-full mt-1.5 w-60 bg-white border border-rule rounded-xl shadow-lg p-3 space-y-2 z-40">
              <div className="text-[11px] font-semibold text-ink">
                Add a LinkedIn topic feed
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = newTopicInput.trim();
                  if (!clean) return;
                  startTransition(async () => {
                    const updated = await addInspirationTopicAction({
                      topic: clean,
                    });
                    setState(updated);
                    setActiveTopic(clean);
                    setNewTopicInput("");
                    setOpenMenu(null);
                    setToast(`Added "${clean}" LinkedIn topic feed`);
                  });
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={newTopicInput}
                  onChange={(e) => setNewTopicInput(e.target.value)}
                  placeholder="e.g., SaaS Growth"
                  className="flex-1 rounded-lg border border-rule px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-ink"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 bg-ink text-paper text-xs font-medium rounded-lg"
                >
                  Add
                </button>
              </form>
            </div>
          )}
        </div>

        <span className="w-px h-5 bg-rule mx-1 hidden sm:inline-block" />

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "outliers", label: "Outliers" },
              { key: "hidden_gems", label: "Hidden gems" },
              { key: "top_performers", label: "Top performers" },
              { key: "popular", label: "Popular" },
              { key: "saved", label: `Saved (${savedCount})` },
            ] as const
          ).map((sig) => {
            const active = activeSignal === sig.key;
            return (
              <button
                key={sig.key}
                type="button"
                onClick={() =>
                  setActiveSignal((prev) => (prev === sig.key ? null : sig.key))
                }
                className={`px-3 py-1 rounded-full border text-xs font-medium transition-colors ${
                  active
                    ? "border-ink bg-ink text-paper"
                    : "border-rule bg-white hover:border-ink text-ink-soft hover:text-ink"
                }`}
              >
                {sig.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Lane Responsive Left-to-Right Masonry LinkedIn Feed */}
      <div className="flex-1 overflow-y-auto px-7 py-5 bg-paper">
        {filteredPosts.length === 0 ? (
          <div className="max-w-xl mx-auto bg-white border border-rule rounded-2xl p-12 text-center space-y-3">
            <div className="text-sm font-semibold text-ink">
              No LinkedIn posts match these filters yet.
            </div>
            <div className="text-xs text-muted">
              Try switching to &quot;All&quot; topics or clearing the active
              signal filter.
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTopic("All");
                setActiveSignal(null);
                setFollowingOnly(false);
                setSearchQuery("");
              }}
              className="px-4 py-1.5 rounded-full bg-ink text-paper text-xs font-medium"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="max-w-[1440px] mx-auto flex gap-5 items-start">
            {masonryLanes.map((lane, laneIdx) => (
              <div
                key={`lane-${laneIdx}`}
                className="flex-1 min-w-0 flex flex-col gap-5"
              >
                {lane.map((item) => {
                  const isExpanded = Boolean(expandedIds[item.id]);
                  return (
                    <article
                      key={item.id}
                      className="bg-white border border-rule rounded-2xl overflow-hidden flex flex-col justify-between shadow-[0_1px_2px_rgba(18,18,16,0.03)] hover:border-muted/80 transition-colors"
                    >
                      <div className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={item.avatar}
                              alt={item.author}
                              className="w-10 h-10 rounded-full object-cover bg-surface border border-rule/60 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-ink truncate leading-tight">
                                {item.author}
                              </div>
                              <div className="text-[11px] text-muted mt-0.5 truncate">
                                {item.role} · {item.dateLabel}
                              </div>
                            </div>
                          </div>
                          <span
                            className="w-5 h-5 rounded bg-linkedin text-white flex items-center justify-center shrink-0 text-[10px] font-bold"
                            title="LinkedIn post"
                          >
                            in
                          </span>
                        </div>

                        <div className="text-[13px] leading-[1.45] text-ink whitespace-pre-line">
                          {isExpanded ? item.full : item.preview}{" "}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds((prev) => ({
                                ...prev,
                                [item.id]: !prev[item.id],
                              }))
                            }
                            className="text-muted hover:text-ink font-medium"
                          >
                            {isExpanded ? "...less" : "...more"}
                          </button>
                        </div>

                        <InspirationMediaView item={item} />
                      </div>

                      <div>
                        <div className="px-4 py-2.5 flex items-center justify-between text-[11.5px] text-muted">
                          <span className="font-medium text-ink-soft">
                            {formatCompactNum(item.likes)} reactions
                          </span>
                          <span>
                            {item.comments} comments · {item.reposts} reposts
                          </span>
                        </div>

                        <div className="px-4 py-2.5 border-t border-rule/70 bg-paper/60 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              title={`${item.outlier}× their usual LinkedIn baseline`}
                              className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                                item.outlier >= 2.0
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                  : "bg-surface border-rule text-ink-soft"
                              }`}
                            >
                              {item.outlier.toFixed(1)}×
                            </span>
                            <span className="text-[11px] text-muted truncate">
                              {item.topic}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => {
                                startTransition(async () => {
                                  const res = await toggleSaveSwipeAction({
                                    postId: item.id,
                                  });
                                  setState(res.state);
                                  setToast(
                                    res.saved
                                      ? "Saved to Swipe Vault"
                                      : "Removed from Swipes"
                                  );
                                });
                              }}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                                item.saved
                                  ? "bg-ink text-paper border-ink"
                                  : "bg-white border-rule text-ink-soft hover:border-ink hover:text-ink"
                              }`}
                            >
                              {item.saved ? "Saved ✓" : "Save"}
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => {
                                startTransition(async () => {
                                  await remixInspirationPostAction({
                                    postId: item.id,
                                  });
                                  router.push("/posts");
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-surface hover:bg-ink hover:text-paper text-[11px] font-medium text-ink transition-colors"
                            >
                              Use post →
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-3.5 py-2 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </section>
  );
}
