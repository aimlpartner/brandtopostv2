"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CHANGELOG_CATEGORY_META,
  CHANGELOG_CATEGORY_ORDER,
  CHANGELOG_CHANNEL_LABELS,
  filterReleaseChanges,
  getCategoryCounts,
  type ChangelogCategory,
  type ChangelogRelease,
} from "@/lib/changelog";
import { Reveal } from "../../_components/landing/reveal";

export interface ChangelogFeedProps {
  releases: ReadonlyArray<ChangelogRelease>;
}

const CATEGORY_BADGE_STYLES: Readonly<Record<ChangelogCategory, string>> = {
  added: "bg-[#EEF4FF] text-[#0562EF] border border-[#0562EF]/20",
  improved: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  fixed: "bg-amber-50 text-amber-800 border border-amber-200",
  announcement: "bg-[#0A0A0A] text-[#FFFFFF] border border-[#0A0A0A]",
};

export function ChangelogFeed({ releases }: ChangelogFeedProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    ChangelogCategory | "all"
  >("all");
  const [query, setQuery] = useState("");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const categoryCounts = useMemo(() => getCategoryCounts(releases), [releases]);

  const filteredReleases = useMemo(() => {
    return releases
      .map((release) => ({
        release,
        changes: filterReleaseChanges(release, selectedCategory, query),
      }))
      .filter((entry) => entry.changes.length > 0);
  }, [releases, selectedCategory, query]);

  const totalMatchingChanges = useMemo(
    () =>
      filteredReleases.reduce((sum, entry) => sum + entry.changes.length, 0),
    [filteredReleases]
  );

  const hasActiveFilters =
    selectedCategory !== "all" || query.trim().length > 0;

  async function handleCopyPermalink(slug: string) {
    const shareUrl = `${window.location.origin}/changelog#${slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Clipboard API may be unavailable in restricted contexts; fall back to hash update.
    }
    window.history.replaceState(null, "", `#${slug}`);
    setCopiedSlug(slug);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedSlug(null);
      copyTimerRef.current = null;
    }, 2000);
  }

  function resetFilters() {
    setSelectedCategory("all");
    setQuery("");
  }

  return (
    <div className="space-y-12">
      {/* Filter & Search Toolbar */}
      <div className="rounded-2xl bg-[#F7F9FC] border border-[#0562EF]/15 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* Category Pills */}
          <div
            role="group"
            aria-label="Filter updates by category"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={selectedCategory === "all"}
              onClick={() => setSelectedCategory("all")}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                selectedCategory === "all"
                  ? "bg-[#0562EF] text-[#FFFFFF]"
                  : "bg-[#FFFFFF] text-[#0A0A0A]/75 border border-[#0562EF]/20 hover:border-[#0562EF] hover:text-[#0562EF]"
              }`}
            >
              <span>All</span>
              <span
                className={`font-mono text-[11px] ${
                  selectedCategory === "all"
                    ? "text-[#FFFFFF]/80"
                    : "text-[#0A0A0A]/45"
                }`}
              >
                {categoryCounts.all}
              </span>
            </button>

            {CHANGELOG_CATEGORY_ORDER.map((category) => {
              const meta = CHANGELOG_CATEGORY_META[category];
              const count = categoryCounts[category];
              const isSelected = selectedCategory === category;

              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedCategory(category)}
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? "bg-[#0562EF] text-[#FFFFFF]"
                      : "bg-[#FFFFFF] text-[#0A0A0A]/75 border border-[#0562EF]/20 hover:border-[#0562EF] hover:text-[#0562EF]"
                  }`}
                >
                  <span>{meta.label}</span>
                  <span
                    className={`font-mono text-[11px] ${
                      isSelected ? "text-[#FFFFFF]/80" : "text-[#0A0A0A]/45"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-80">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748B]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search changelog entries"
              placeholder="Search updates, features, or areas..."
              className="clean-input w-full rounded-full pl-10 pr-9 py-2 text-xs sm:text-sm text-[#0A0A0A] placeholder:text-[#64748B]"
            />
            {query.length > 0 ? (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full text-[#64748B] hover:text-[#0A0A0A] hover:bg-[#EEF4FF] flex items-center justify-center text-xs"
              >
                ×
              </button>
            ) : null}
          </div>
        </div>

        {/* Version Jump Strip & Active Result Counter */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#0562EF]/12 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono uppercase tracking-[0.12em] text-[11px] text-[#64748B]">
              Releases
            </span>
            {releases.map((release) => (
              <a
                key={release.slug}
                href={`#${release.slug}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF] border border-[#0562EF]/20 hover:border-[#0562EF] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#0A0A0A] hover:text-[#0562EF] transition-colors"
              >
                <span>{release.tag}</span>
                <span className="text-[#64748B]">{release.date}</span>
              </a>
            ))}
          </div>

          <div className="flex items-center gap-3 text-[#64748B]">
            <span className="font-mono text-[11px]">
              Showing {totalMatchingChanges} of {categoryCounts.all}{" "}
              {categoryCounts.all === 1 ? "update" : "updates"}
            </span>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="font-semibold text-[#0562EF] hover:underline"
              >
                Reset filters
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Release Timeline */}
      {filteredReleases.length === 0 ? (
        <div className="rounded-2xl border border-[#0562EF]/20 bg-[#FFFFFF] p-10 sm:p-14 text-center space-y-4">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#0562EF] font-semibold">
            No matching updates
          </p>
          <h2 className="font-display font-semibold text-2xl sm:text-3xl text-[#0A0A0A]">
            {query.trim()
              ? `Nothing matched “${query.trim()}”.`
              : "No entries in this category yet."}
          </h2>
          <p className="max-w-md mx-auto text-sm text-[#0A0A0A]/65 leading-relaxed">
            {query.trim()
              ? "Try another keyword like voice, Brand DNA, carousel, calendar, or MCP."
              : "This is our launch drop—future improvements and fixes will appear here as we ship."}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center justify-center rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-5 py-2.5 text-xs sm:text-sm transition"
            >
              Show all updates
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-20">
          {filteredReleases.map(({ release, changes }) => {
            const isCopied = copiedSlug === release.slug;
            return (
              <article
                key={release.slug}
                id={release.slug}
                className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
              >
                {/* Left Sticky Release Rail */}
                <div className="lg:col-span-3 lg:sticky lg:top-24 lg:self-start space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-[#0562EF] text-[#FFFFFF] font-mono text-xs font-semibold px-3 py-1">
                      {release.tag}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-[#EEF4FF] text-[#0562EF] border border-[#0562EF]/20 font-mono text-[11px] font-medium px-2.5 py-0.5">
                      {CHANGELOG_CHANNEL_LABELS[release.channel]}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <time
                      dateTime={release.date}
                      className="block font-mono text-xs sm:text-sm font-medium text-[#0A0A0A]"
                    >
                      {release.displayDate}
                    </time>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {changes.length}{" "}
                      {changes.length === 1 ? "item" : "items"} in this drop
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyPermalink(release.slug)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#0562EF]/20 hover:border-[#0562EF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A]/75 hover:text-[#0562EF] transition-colors"
                  >
                    <svg
                      aria-hidden="true"
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                    </svg>
                    <span>{isCopied ? "Copied ✓" : "Copy link"}</span>
                  </button>
                </div>

                {/* Right Timeline Content Column */}
                <div className="lg:col-span-9 lg:border-l lg:border-[#0562EF]/15 lg:pl-10 space-y-8">
                  {/* Release Header Card */}
                  <Reveal variant="up">
                    <div className="rounded-2xl bg-[#FFFFFF] border border-[#0562EF]/20 p-6 sm:p-8 space-y-6 shadow-[0_14px_36px_-28px_rgba(5,98,239,0.28)]">
                      <div className="space-y-3">
                        <p className="font-mono text-[11px] uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                          Release {release.version}
                        </p>
                        <h2 className="font-display font-semibold text-3xl sm:text-4xl leading-[1.06] text-[#0A0A0A] text-balance">
                          {release.title}
                        </h2>
                        <p className="text-sm sm:text-base leading-relaxed text-[#0A0A0A]/70">
                          {release.summary}
                        </p>
                      </div>

                      {release.heroHighlights.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                          {release.heroHighlights.map((metric) => (
                            <div
                              key={metric.label}
                              className="rounded-xl border border-[#0562EF]/15 bg-[#F7F9FC] px-4 py-3.5"
                            >
                              <div className="font-display font-semibold text-xl sm:text-2xl text-[#0A0A0A]">
                                {metric.value}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-[#64748B]">
                                {metric.label}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </Reveal>

                  {/* Individual Changes */}
                  <div className="space-y-4">
                    {changes.map((change, idx) => (
                      <Reveal
                        key={change.id}
                        variant="up"
                        delayMs={Math.min(idx * 45, 240)}
                      >
                        <div className="rounded-2xl bg-[#FFFFFF] border border-[#0562EF]/15 hover:border-[#0562EF]/35 transition-colors p-5 sm:p-6 space-y-3">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${CATEGORY_BADGE_STYLES[change.category]}`}
                            >
                              {CHANGELOG_CATEGORY_META[change.category].label}
                            </span>
                            <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#64748B]">
                              {change.area}
                            </span>
                          </div>

                          <h3 className="font-display font-semibold text-lg sm:text-xl text-[#0A0A0A] leading-snug">
                            {change.title}
                          </h3>

                          <p className="text-sm sm:text-base text-[#0A0A0A]/70 leading-relaxed">
                            {change.description}
                          </p>

                          {change.highlights && change.highlights.length > 0 ? (
                            <ul className="pt-1.5 space-y-1.5 border-t border-[#0562EF]/10">
                              {change.highlights.map((item) => (
                                <li
                                  key={item}
                                  className="flex items-start gap-2.5 text-xs sm:text-sm text-[#334155]"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#0562EF] shrink-0"
                                  />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      </Reveal>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
