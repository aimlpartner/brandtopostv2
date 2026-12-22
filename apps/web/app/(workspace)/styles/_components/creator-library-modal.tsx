"use client";

import type { IcpRole } from "@brandtopost/contracts";
import {
  getAllIcpLibraryCreators,
  type CreatorStyleMode,
  type IcpLibraryCreator,
} from "@brandtopost/core/catalog";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CreatorAvatar } from "./creator-avatar";

type LibraryRoleFilter = "all" | Exclude<IcpRole, "custom">;
type LibraryStyleFilter = "all" | Exclude<CreatorStyleMode, "own">;

const ROLE_TABS: ReadonlyArray<{
  key: LibraryRoleFilter;
  label: string;
  shortLabel: string;
}> = [
  { key: "all", label: "All Creators", shortLabel: "All" },
  { key: "founder", label: "Founders", shortLabel: "Founder" },
  { key: "freelancer", label: "Freelancers", shortLabel: "Freelancer" },
  { key: "ghostwriter", label: "Ghostwriters", shortLabel: "Ghostwriter" },
  { key: "job_aspirant", label: "Career / Job", shortLabel: "Career" },
  { key: "influencer", label: "Influencers", shortLabel: "Influencer" },
  { key: "executive", label: "Executives", shortLabel: "Executive" },
];

const ROLE_LABEL_MAP: Record<Exclude<IcpRole, "custom">, string> = {
  founder: "Founder",
  freelancer: "Freelancer",
  ghostwriter: "Ghostwriter",
  job_aspirant: "Career / Job",
  influencer: "Influencer",
  executive: "Executive",
};

const STYLE_FILTERS: ReadonlyArray<{
  key: LibraryStyleFilter;
  label: string;
}> = [
  { key: "all", label: "All styles" },
  { key: "storyteller", label: "Storyteller" },
  { key: "tactical", label: "Tactical" },
  { key: "contrarian", label: "Contrarian" },
];

const STYLE_MODE_BADGE: Record<
  Exclude<CreatorStyleMode, "own">,
  { label: string; className: string }
> = {
  storyteller: {
    label: "Storyteller",
    className: "bg-slate-100 text-slate-700 border-slate-200/80",
  },
  tactical: {
    label: "Tactical",
    className: "bg-sky-50 text-sky-700 border-sky-200/80",
  },
  contrarian: {
    label: "Contrarian",
    className: "bg-amber-50 text-amber-800 border-amber-200/80",
  },
};

function formatCompactChars(chars: number): string {
  if (chars >= 1000) {
    return `${(chars / 1000).toFixed(1)}k ch`;
  }
  return `${chars} ch`;
}

export interface CreatorLibraryModalProps {
  open: boolean;
  addedStyleIds: ReadonlySet<string>;
  activeDefaultStyleId: string;
  initialInspectedId?: string;
  isPending: boolean;
  onClose: () => void;
  onActivateCreator: (input: {
    creatorId: string;
    creatorName: string;
    setAsDefault: boolean;
    closeAfter?: boolean;
  }) => Promise<void> | void;
  onInspectExisting: (styleId: string) => void;
  onSetExistingDefault: (styleId: string) => void;
  onCloneCustomUrl: (urlOrQuery?: string) => void;
}

export function CreatorLibraryModal({
  open,
  addedStyleIds,
  activeDefaultStyleId,
  initialInspectedId,
  isPending,
  onClose,
  onActivateCreator,
  onInspectExisting,
  onSetExistingDefault,
  onCloneCustomUrl,
}: CreatorLibraryModalProps) {
  const allCreators = useMemo(() => getAllIcpLibraryCreators(), []);

  const [roleFilter, setRoleFilter] = useState<LibraryRoleFilter>("all");
  const [styleFilter, setStyleFilter] = useState<LibraryStyleFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearch = useDeferredValue(searchQuery);
  const [selectedId, setSelectedId] = useState<string>(
    () => initialInspectedId ?? allCreators[0]?.id ?? ""
  );
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [expandedSampleId, setExpandedSampleId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    "default" | "add" | null
  >(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Focus search on open and sync initial selection if user is inspecting a library creator
  useEffect(() => {
    if (!open) return;
    if (
      initialInspectedId &&
      allCreators.some((c) => c.id === initialInspectedId)
    ) {
      setSelectedId(initialInspectedId);
    }
    setMobilePreviewOpen(false);
    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, initialInspectedId, allCreators]);

  // Escape key closes modal; prevent background body scroll while open
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!isPending) {
      setPendingAction(null);
    }
  }, [isPending]);

  const normalizedSearch = deferredSearch.trim().toLowerCase();

  // First filter by search + writing style so we can display accurate live counts per ICP role tab
  const searchAndStyleMatches = useMemo(() => {
    return allCreators.filter((c) => {
      if (styleFilter !== "all" && c.styleMode !== styleFilter) {
        return false;
      }
      if (!normalizedSearch) return true;
      const haystack =
        `${c.name} ${c.shortTag} ${c.headline} ${c.linkedinSlug} ${ROLE_LABEL_MAP[c.icpRole]} ${c.styleMode}`.toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [allCreators, styleFilter, normalizedSearch]);

  const roleCounts = useMemo(() => {
    const counts: Record<LibraryRoleFilter, number> = {
      all: searchAndStyleMatches.length,
      founder: 0,
      freelancer: 0,
      ghostwriter: 0,
      job_aspirant: 0,
      influencer: 0,
      executive: 0,
    };
    for (const c of searchAndStyleMatches) {
      counts[c.icpRole] += 1;
    }
    return counts;
  }, [searchAndStyleMatches]);

  const filteredCreators = useMemo(() => {
    if (roleFilter === "all") return searchAndStyleMatches;
    return searchAndStyleMatches.filter((c) => c.icpRole === roleFilter);
  }, [searchAndStyleMatches, roleFilter]);

  // Derive active preview without extra state syncing effects
  const previewCreator: IcpLibraryCreator | null = useMemo(() => {
    if (filteredCreators.length === 0) return null;
    return (
      filteredCreators.find((c) => c.id === selectedId) ??
      filteredCreators[0] ??
      null
    );
  }, [filteredCreators, selectedId]);

  const addedFromLibraryCount = useMemo(() => {
    let count = 0;
    for (const c of allCreators) {
      if (addedStyleIds.has(c.id)) count += 1;
    }
    return count;
  }, [allCreators, addedStyleIds]);

  if (!open) return null;

  const isLinkedInUrlQuery = /linkedin\.com\/(?:in|pub)\//i.test(
    searchQuery.trim()
  );
  const hasActiveFilters =
    roleFilter !== "all" ||
    styleFilter !== "all" ||
    searchQuery.trim().length > 0;

  const handleCopySample = async (creator: IcpLibraryCreator) => {
    try {
      await navigator.clipboard.writeText(creator.samplePost);
      setCopiedId(creator.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === creator.id ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTriggerActivate = (
    creator: IcpLibraryCreator,
    setAsDefault: boolean
  ) => {
    setPendingAction(setAsDefault ? "default" : "add");
    void onActivateCreator({
      creatorId: creator.id,
      creatorName: creator.name,
      setAsDefault,
      closeAfter: setAsDefault,
    });
  };

  const previewAlreadyAdded = previewCreator
    ? addedStyleIds.has(previewCreator.id)
    : false;
  const previewIsDefault = previewCreator
    ? previewCreator.id === activeDefaultStyleId
    : false;
  const previewStyleBadge =
    previewCreator && previewCreator.styleMode !== "own"
      ? STYLE_MODE_BADGE[previewCreator.styleMode]
      : null;

  const sampleText = previewCreator?.samplePost ?? "";
  const isLongSample = sampleText.length > 280;
  const isSampleExpanded = previewCreator
    ? expandedSampleId === previewCreator.id
    : false;
  const displayedSample =
    isLongSample && !isSampleExpanded
      ? `${sampleText.slice(0, 280).trimEnd()}…`
      : sampleText;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[3px] flex items-center justify-center p-2.5 sm:p-5 lg:p-7"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="creator-library-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-paper border border-rule/90 rounded-2xl w-full max-w-[1240px] h-[90vh] max-h-[840px] flex flex-col overflow-hidden shadow-[0_28px_90px_-20px_rgba(10,10,10,0.34)]"
      >
        {/* 1. Top Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-rule bg-paper flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2
                id="creator-library-title"
                className="font-display text-[18px] font-semibold text-ink tracking-[-0.025em]"
              >
                Creator Voice Library
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-[#EEF4FF] border border-cobalt/15 text-cobalt text-[11px] font-semibold">
                {allCreators.length} voices
              </span>
              {addedFromLibraryCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium">
                  {addedFromLibraryCount} in your workspace
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted mt-0.5">
              Pre-compiled from real original LinkedIn posts. Click any creator
              to inspect their voice DNA and live sample before adding.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative flex-1 sm:w-72">
              <svg
                className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, company, or style…"
                aria-label="Search 180 creators"
                className="clean-input w-full rounded-xl pl-8.5 pr-8 py-2 text-xs text-ink bg-white"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink text-xs px-1"
                >
                  ✕
                </button>
              ) : null}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close creator library"
              title="Close (Esc)"
              className="w-9 h-9 rounded-xl border border-rule bg-white hover:border-ink/40 hover:bg-sidebar text-muted hover:text-ink flex items-center justify-center transition-colors shrink-0"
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
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* 2. ICP Path & Writing Style Filter Bar */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-rule bg-sidebar/75 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Filter creators by ICP path"
            className="flex flex-wrap items-center gap-1.5"
          >
            {ROLE_TABS.map((tab) => {
              const isSelected = roleFilter === tab.key;
              const count = roleCounts[tab.key];
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setRoleFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-full text-[11.5px] font-medium border transition-colors inline-flex items-center gap-1.5 ${
                    isSelected
                      ? "bg-cobalt text-white border-cobalt shadow-[0_1px_4px_rgba(5,98,239,0.28)]"
                      : "bg-white text-ink-soft border-rule hover:border-cobalt/45 hover:text-ink"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[10px] px-1.5 py-px rounded-full ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-sidebar text-muted"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            aria-label="Filter by writing style"
            className="inline-flex items-center bg-white p-0.5 rounded-lg border border-rule shrink-0"
          >
            {STYLE_FILTERS.map((opt) => {
              const active = styleFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStyleFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-[#EEF4FF] text-cobalt font-semibold"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Spacious Master-Detail Split Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Pane: 2-Column Spacious Creator Grid */}
          <div
            className={`${
              mobilePreviewOpen ? "hidden lg:flex" : "flex"
            } flex-1 min-w-0 flex-col bg-paper`}
          >
            {/* Grid meta sub-bar */}
            <div className="px-5 sm:px-6 py-2 border-b border-rule/60 bg-white flex items-center justify-between gap-2 text-[11px] text-muted shrink-0">
              <div className="flex items-center gap-2">
                <span>
                  Showing{" "}
                  <strong className="font-semibold text-ink">
                    {filteredCreators.length}
                  </strong>{" "}
                  {filteredCreators.length === 1 ? "creator" : "creators"}
                </span>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilter("all");
                      setStyleFilter("all");
                      setSearchQuery("");
                    }}
                    className="text-cobalt font-medium hover:underline"
                  >
                    Reset filters
                  </button>
                ) : null}
              </div>
              <span className="hidden sm:inline">
                Select a creator to preview sample &amp; rules →
              </span>
            </div>

            {filteredCreators.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-11 h-11 rounded-2xl bg-surface text-cobalt flex items-center justify-center mb-3">
                  <svg
                    className="w-5 h-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </div>
                <div className="text-sm font-semibold text-ink">
                  No matching creators in{" "}
                  {ROLE_TABS.find((t) => t.key === roleFilter)?.label ??
                    "this filter"}
                </div>
                <p className="text-xs text-muted mt-1 max-w-sm">
                  {roleFilter !== "all" && roleCounts.all > 0
                    ? `Found ${roleCounts.all} matching ${
                        roleCounts.all === 1 ? "creator" : "creators"
                      } across the other ICP categories.`
                    : "You can also paste any public LinkedIn profile URL to analyze and clone their exact writing style."}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {roleFilter !== "all" && roleCounts.all > 0 ? (
                    <button
                      type="button"
                      onClick={() => setRoleFilter("all")}
                      className="px-3.5 py-2 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors"
                    >
                      Show all {roleCounts.all} matches
                    </button>
                  ) : null}
                  {isLinkedInUrlQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onCloneCustomUrl(searchQuery.trim());
                      }}
                      className="px-3.5 py-2 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors"
                    >
                      Clone this LinkedIn URL →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onCloneCustomUrl();
                      }}
                      className="px-3.5 py-2 rounded-lg border border-rule bg-white hover:border-ink/40 text-ink text-xs font-medium transition-colors"
                    >
                      Clone any LinkedIn URL instead →
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredCreators.map((creator) => {
                    const isPreviewed = previewCreator?.id === creator.id;
                    const isAdded = addedStyleIds.has(creator.id);
                    const isDefault = creator.id === activeDefaultStyleId;
                    const modeBadge =
                      creator.styleMode !== "own"
                        ? STYLE_MODE_BADGE[creator.styleMode]
                        : null;

                    return (
                      <button
                        key={creator.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(creator.id);
                          setMobilePreviewOpen(true);
                        }}
                        style={{ contentVisibility: "auto" }}
                        className={`group text-left rounded-xl p-3.5 border transition-all flex flex-col justify-between ${
                          isPreviewed
                            ? "bg-[#EEF4FF]/75 border-cobalt ring-1 ring-cobalt/25 shadow-[0_4px_14px_-6px_rgba(5,98,239,0.28)]"
                            : "bg-white border-rule hover:border-cobalt/45 hover:bg-sidebar/40 hover:shadow-[0_2px_10px_-6px_rgba(10,10,10,0.12)]"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <CreatorAvatar
                            name={creator.name}
                            initials={creator.initials}
                            avatarBg={creator.avatarBg}
                            avatarUrl={creator.avatarUrl}
                            sizeClass="w-10 h-10"
                            textClass="text-xs"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13.5px] font-semibold text-ink truncate">
                                {creator.name}
                              </span>
                              {isDefault ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold shrink-0">
                                  Default
                                </span>
                              ) : isAdded ? (
                                <span className="px-2 py-0.5 rounded-full bg-[#EEF4FF] border border-cobalt/20 text-cobalt text-[10px] font-semibold shrink-0">
                                  Added
                                </span>
                              ) : null}
                            </div>

                            <div
                              className={`text-[12px] font-medium mt-0.5 leading-snug line-clamp-1 ${
                                isPreviewed ? "text-cobalt" : "text-ink-soft"
                              }`}
                            >
                              {creator.shortTag}
                            </div>

                            <div className="text-[11px] text-muted mt-1 leading-snug line-clamp-1">
                              {creator.headline}
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-rule/60 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {modeBadge ? (
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-medium ${modeBadge.className}`}
                              >
                                {modeBadge.label}
                              </span>
                            ) : null}
                            {roleFilter === "all" ? (
                              <span className="px-2 py-0.5 rounded-md bg-sidebar border border-rule/80 text-[10px] font-medium text-muted truncate">
                                {ROLE_LABEL_MAP[creator.icpRole]}
                              </span>
                            ) : null}
                          </div>

                          <span className="font-mono text-[10.5px] text-muted shrink-0">
                            {formatCompactChars(creator.avgChars)} ·{" "}
                            {creator.postsAnalyzedCount}p
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right Pane: Live Voice DNA Inspector */}
          <aside
            className={`${
              mobilePreviewOpen ? "flex" : "hidden lg:flex"
            } w-full lg:w-[410px] xl:w-[445px] shrink-0 border-l border-rule bg-[#F8FAFD] flex-col min-h-0`}
          >
            {previewCreator ? (
              <>
                {/* Mobile Back Bar */}
                <div className="lg:hidden px-5 py-2.5 border-b border-rule bg-paper flex items-center justify-between shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobilePreviewOpen(false)}
                    className="text-xs font-semibold text-cobalt hover:underline inline-flex items-center gap-1"
                  >
                    ← Back to creators
                  </button>
                  <span className="text-[11px] text-muted">Voice Preview</span>
                </div>

                {/* Scrollable Inspector Body */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                  {/* Creator Identity Header */}
                  <div className="space-y-3">
                    <div className="flex items-start gap-3.5">
                      <CreatorAvatar
                        name={previewCreator.name}
                        initials={previewCreator.initials}
                        avatarBg={previewCreator.avatarBg}
                        avatarUrl={previewCreator.avatarUrl}
                        sizeClass="w-13 h-13"
                        textClass="text-sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display text-lg font-semibold text-ink tracking-[-0.02em] leading-tight">
                            {previewCreator.name}
                          </h3>
                          {previewIsDefault ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold">
                              Active default
                            </span>
                          ) : previewAlreadyAdded ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#EEF4FF] border border-cobalt/20 text-cobalt text-[10.5px] font-semibold">
                              In your voices
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 mt-1 flex-wrap text-[11px]">
                          <span className="px-2 py-0.5 rounded-md bg-white border border-rule text-ink-soft font-medium">
                            {ROLE_LABEL_MAP[previewCreator.icpRole]}
                          </span>
                          {previewStyleBadge ? (
                            <span
                              className={`px-2 py-0.5 rounded-md border font-medium ${previewStyleBadge.className}`}
                            >
                              {previewStyleBadge.label}
                            </span>
                          ) : null}
                          {previewCreator.sourceUrl ? (
                            <a
                              href={previewCreator.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-linkedin hover:underline font-medium inline-flex items-center gap-0.5"
                            >
                              LinkedIn ↗
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-ink-soft leading-relaxed">
                      {previewCreator.headline}
                    </p>

                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-rule text-[11.5px] font-semibold text-ink">
                      <span className="w-1.5 h-1.5 rounded-full bg-cobalt" />
                      <span>{previewCreator.shortTag}</span>
                    </div>
                  </div>

                  {/* Quantitative Voice DNA Strip */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-white border border-rule px-3 py-2.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Avg Length
                      </div>
                      <div className="font-mono text-[13px] font-semibold text-ink mt-1">
                        {previewCreator.avgChars.toLocaleString()} ch
                      </div>
                    </div>
                    <div className="rounded-xl bg-white border border-rule px-3 py-2.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        1-Line Pace
                      </div>
                      <div className="font-mono text-[13px] font-semibold text-ink mt-1">
                        {previewCreator.oneLinePct}%
                      </div>
                    </div>
                    <div className="rounded-xl bg-white border border-rule px-3 py-2.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Hook Cap
                      </div>
                      <div className="font-mono text-[13px] font-semibold text-ink mt-1">
                        &lt;{" "}
                        {previewCreator.voiceProfileV6?.mobileFormatting
                          .hookMaxChars ?? 80}{" "}
                        ch
                      </div>
                    </div>
                  </div>

                  {/* Live Original Sample Post */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                        Real LinkedIn Sample ({previewCreator.postsAnalyzedCount}{" "}
                        posts analyzed)
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopySample(previewCreator)}
                        className="text-[11px] font-medium text-cobalt hover:underline"
                      >
                        {copiedId === previewCreator.id ? "Copied ✓" : "Copy"}
                      </button>
                    </div>
                    <div className="rounded-xl bg-white border border-rule border-l-[3px] border-l-cobalt p-3.5 text-[12.5px] leading-[1.6] text-ink whitespace-pre-line">
                      {displayedSample}
                      {isLongSample ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSampleId((prev) =>
                              prev === previewCreator.id
                                ? null
                                : previewCreator.id
                            )
                          }
                          className="block mt-2 text-[11.5px] font-semibold text-cobalt hover:underline"
                        >
                          {isSampleExpanded ? "Show less" : "Read full post"}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Signature Moves */}
                  {previewCreator.voiceProfileV6?.signatureMoves?.length ? (
                    <div className="space-y-2">
                      <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                        Signature Rhetorical Moves
                      </div>
                      <ul className="space-y-1.5 text-[12px] text-ink-soft leading-relaxed">
                        {previewCreator.voiceProfileV6.signatureMoves.map(
                          (move, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="text-cobalt font-bold mt-px shrink-0">
                                •
                              </span>
                              <span>{move}</span>
                            </li>
                          )
                        )}
                      </ul>
                    </div>
                  ) : null}

                  {/* Hard Guardrails */}
                  {previewCreator.voiceProfileV6?.hardRules?.length ? (
                    <div className="space-y-2">
                      <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-red-800">
                        Hard Guardrails
                      </div>
                      <ul className="space-y-1.5 text-[12px] text-ink-soft leading-relaxed">
                        {previewCreator.voiceProfileV6.hardRules.map(
                          (rule, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="text-red-600 font-semibold mt-px shrink-0">
                                ✕
                              </span>
                              <span>{rule}</span>
                            </li>
                          )
                        )}
                      </ul>
                    </div>
                  ) : null}
                </div>

                {/* Sticky Inspector Action Footer */}
                <div className="px-5 sm:px-6 py-4 border-t border-rule bg-paper shrink-0 space-y-2">
                  {previewIsDefault ? (
                    <>
                      <div className="text-[11px] font-medium text-emerald-700 text-center">
                        ✓ {previewCreator.name} is your active default voice
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onInspectExisting(previewCreator.id);
                          onClose();
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors"
                      >
                        Open Voice Spec in Studio →
                      </button>
                    </>
                  ) : previewAlreadyAdded ? (
                    <>
                      <div className="text-[11px] font-medium text-ink-soft text-center">
                        Already saved in your workspace voices
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onInspectExisting(previewCreator.id);
                            onClose();
                          }}
                          className="py-2.5 px-3 rounded-xl border border-rule bg-white hover:border-ink/40 text-ink text-xs font-semibold transition-colors"
                        >
                          Inspect in Studio
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            onSetExistingDefault(previewCreator.id);
                            onInspectExisting(previewCreator.id);
                            onClose();
                          }}
                          className="py-2.5 px-3 rounded-xl bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors disabled:opacity-60"
                        >
                          Set as Default
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          handleTriggerActivate(previewCreator, true)
                        }
                        className="w-full py-2.5 px-4 rounded-xl bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        {isPending && pendingAction === "default"
                          ? `Activating ${previewCreator.name}…`
                          : `Add & Set ${previewCreator.name} as Default`}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          handleTriggerActivate(previewCreator, false)
                        }
                        className="w-full py-2 px-4 rounded-xl border border-rule bg-white hover:border-ink/40 text-ink text-xs font-medium transition-colors disabled:opacity-60"
                      >
                        {isPending && pendingAction === "add"
                          ? "Adding to My Voices…"
                          : "Add to My Voices (keep current default)"}
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <p className="text-xs font-medium text-ink-soft">
                  Select a creator from the list to inspect their voice profile.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
