"use client";

import type { IcpRole } from "@brandtopost/contracts";
import {
  getAllIcpLibraryCreators,
  getIcpCreatorsForRole,
} from "@brandtopost/core/catalog";
import type {
  WorkspaceCoreState,
  WritingStyleEntry,
} from "@brandtopost/db";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import {
  CircularProgressSpinner,
  useTimedStageProgress,
} from "../../../_components/progress-spinner";
import {
  activateIcpLibraryCreatorAction,
  cloneWritingStyleFromUrlAction,
  getWorkspaceCoreStateAction,
  removeClonedWritingStyleAction,
  setDefaultWritingStyleAction,
  updateWritingStyleRulesAction,
  useWritingStyleInPostsAction,
} from "../../actions";

export function StylesStudio({
  initialState,
}: {
  initialState: WorkspaceCoreState;
}) {
  const router = useRouter();
  const [ws, setWs] = useState<WorkspaceCoreState>(initialState);
  const [inspectedId, setInspectedId] = useState<string>(
    initialState.activeStyleId
  );
  const [cloneUrl, setCloneUrl] = useState("");
  const [showLibrary, setShowLibrary] = useState(false);
  const [libIcp, setLibIcp] = useState<Exclude<IcpRole, "custom"> | "all">("founder");
  const [libSearch, setLibSearch] = useState("");
  const [editingRules, setEditingRules] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const visibleLibraryCreators = useMemo(() => {
    const base =
      libIcp === "all"
        ? getAllIcpLibraryCreators()
        : getIcpCreatorsForRole(libIcp);
    const q = libSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) =>
      `${c.name} ${c.shortTag} ${c.headline}`.toLowerCase().includes(q)
    );
  }, [libIcp, libSearch]);

  const inspectedStyle: WritingStyleEntry =
    ws.styles.find((s) => s.id === inspectedId) ??
    ws.styles.find((s) => s.id === ws.activeStyleId) ??
    ws.styles[0]!;

  const defaultStyle: WritingStyleEntry =
    ws.styles.find((s) => s.id === ws.activeStyleId) ?? ws.styles[0]!;

  // Editable drafts when editingRules === true
  const [hooksDraft, setHooksDraft] = useState(inspectedStyle.hooks.join("\n"));
  const [rhythmDraft, setRhythmDraft] = useState(
    inspectedStyle.rhythm.join("\n")
  );
  const [bannedDraft, setBannedDraft] = useState(
    inspectedStyle.banned.join("\n")
  );
  const [sampleDraft, setSampleDraft] = useState(inspectedStyle.samplePost);

  const showToast = (msg: string) => setToastMsg(msg);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3000);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Realtime SSE listener for async Apify + LLM VoiceSpecV6 compilation
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data as string) as {
          table?: string;
        };
        if (parsed.table === "writing_styles") {
          startTransition(async () => {
            const fresh = await getWorkspaceCoreStateAction();
            setWs(fresh);
          });
        }
      } catch {
        // ignore keepalive frames
      }
    };
    return () => es.close();
  }, []);

  const syncRuleDrafts = (style: WritingStyleEntry) => {
    setHooksDraft(style.hooks.join("\n"));
    setRhythmDraft(style.rhythm.join("\n"));
    setBannedDraft(style.banned.join("\n"));
    setSampleDraft(style.samplePost);
  };

  const handleInspectStyle = (style: WritingStyleEntry) => {
    setInspectedId(style.id);
    setEditingRules(false);
    syncRuleDrafts(style);
  };

  const cloneProgress = useTimedStageProgress([
    { upToPercent: 45, label: "Fetching LinkedIn creator posts…" },
    { upToPercent: 80, label: "Compiling VoiceSpec v6…" },
    { upToPercent: 95, label: "Saving writing style…" },
  ]);

  const runCloneUrl = (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      showToast(
        "Paste any LinkedIn profile URL (e.g., linkedin.com/in/sahil-bloom)"
      );
      return;
    }
    void cloneProgress.runWithProgress(async () => {
      try {
        const res = await cloneWritingStyleFromUrlAction({ urlInput: trimmed });
        setWs(res.state);
        setInspectedId(res.styleId);
        setCloneUrl("");
        const target = res.state.styles.find((s) => s.id === res.styleId);
        if (target) {
          syncRuleDrafts(target);
        }
        showToast(
          res.alreadyExisted
            ? `Opened "${target?.name ?? "Creator"}" — already in your voices`
            : `Added "${target?.name ?? "Creator"}" · compiled to VoiceSpec v6!`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not clone LinkedIn voice — check the profile URL."
        );
      }
    });
  };

  const handleSelectLibraryCreator = (creatorId: string, creatorName: string) => {
    startTransition(async () => {
      const res = await activateIcpLibraryCreatorAction({ creatorId });
      setWs(res.state);
      setInspectedId(res.styleId);
      const target = res.state.styles.find((s) => s.id === res.styleId);
      if (target) {
        syncRuleDrafts(target);
      }
      showToast(`Activated "${creatorName}" from ICP Creator Library!`);
    });
  };

  const handleCloneSubmit = (e: FormEvent) => {
    e.preventDefault();
    runCloneUrl(cloneUrl);
  };

  const handleSetDefault = (styleId: string) => {
    startTransition(async () => {
      const updated = await setDefaultWritingStyleAction({ styleId });
      setWs(updated);
      router.refresh();
      const chosen = updated.styles.find((s) => s.id === styleId);
      showToast(`Default writing style set to ${chosen?.name ?? "selected"}`);
    });
  };

  const handleUseInWriter = (styleId: string) => {
    startTransition(async () => {
      const res = await useWritingStyleInPostsAction({ styleId });
      setWs(res.state);
      router.push(res.redirectTo);
    });
  };

  const handleSaveRules = () => {
    const hooks = hooksDraft
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const rhythm = rhythmDraft
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const banned = bannedDraft
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    if (hooks.length === 0 || rhythm.length === 0 || banned.length === 0) {
      showToast("Keep at least 1 rule in Hooks, Rhythm, and Hard Guardrails");
      return;
    }

    startTransition(async () => {
      const updated = await updateWritingStyleRulesAction({
        styleId: inspectedStyle.id,
        hooks,
        rhythm,
        banned,
        samplePost: sampleDraft,
      });
      setWs(updated);
      setEditingRules(false);
      showToast(`Saved VoiceSpec v6 rules for ${inspectedStyle.name}`);
    });
  };

  const handleRemoveCloned = (styleId: string, styleName: string) => {
    startTransition(async () => {
      const updated = await removeClonedWritingStyleAction({ styleId });
      setWs(updated);
      setInspectedId(updated.activeStyleId);
      router.refresh();
      showToast(`Removed cloned style "${styleName}"`);
    });
  };

  const handleCopySample = async () => {
    try {
      await navigator.clipboard.writeText(inspectedStyle.samplePost);
      showToast("Copied sample post");
    } catch {
      showToast("Sample post ready to copy");
    }
  };

  const ownStyles = ws.styles.filter((s) => s.type === "Own");
  const vaultStyles = ws.styles.filter((s) => s.type === "Vault");
  const customStyles = ws.styles.filter((s) => s.type === "Custom");
  const isDefault = ws.activeStyleId === inspectedStyle.id;

  const renderRailGroup = (title: string, items: WritingStyleEntry[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
          {title}
        </div>
        {items.map((item) => {
          const active = item.id === inspectedStyle.id;
          const isDef = item.id === ws.activeStyleId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleInspectStyle(item)}
              className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2.5 transition-colors ${
                active
                  ? "bg-surface text-ink"
                  : "hover:bg-surface/60 text-ink-soft hover:text-ink"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {item.avatarUrl ? (
                  <img
                    src={item.avatarUrl}
                    alt={item.name}
                    className="w-8 h-8 rounded-full object-cover border border-rule shrink-0 bg-surface"
                  />
                ) : (
                  <span
                    className="w-8 h-8 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                    style={{ backgroundColor: item.avatarBg }}
                  >
                    {item.initials}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink truncate">
                    {item.name}
                  </div>
                  <div className="text-[10.5px] text-muted truncate">
                    {item.status === "analyzing"
                      ? "Analyzing via Apify…"
                      : item.tag}
                  </div>
                </div>
              </div>
              {isDef && (
                <span className="text-[9.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                  Default
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <section className="flex flex-col h-full overflow-hidden relative bg-transparent">
      <header className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-[15px] font-semibold text-ink shrink-0">
            Writing Styles
          </h1>
          <span className="hidden sm:inline text-xs text-muted truncate">
            Pick a default voice or clone any LinkedIn creator&apos;s exact
            writing style
          </span>
        </div>
        <div className="text-xs text-muted shrink-0">
          Active default:{" "}
          <span className="font-semibold text-ink">{defaultStyle.name}</span>
        </div>
      </header>

      {/* Full-Width Un-Boxed Clone Strip */}
      <div className="px-7 py-5 border-b border-[#0562EF]/10 bg-white/40 backdrop-blur-sm shrink-0">
        <div className="max-w-4xl space-y-3">
          <div>
            <div className="text-[14px] font-semibold text-ink">
              Clone any LinkedIn creator&apos;s writing style
            </div>
            <p className="text-xs text-ink-soft mt-0.5">
              Pick from 180 pre-compiled ICP creators (30 per path) or paste any
              LinkedIn profile URL to analyze their latest original posts.
            </p>
          </div>

          <form
            onSubmit={handleCloneSubmit}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <div className="relative flex-1">
              <svg
                className="w-4 h-4 text-linkedin absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
              </svg>
              <input
                type="text"
                value={cloneUrl}
                onChange={(e) => setCloneUrl(e.target.value)}
                placeholder="https://www.linkedin.com/in/sahilbloom"
                className="clean-input w-full rounded-lg pl-10 pr-4 py-2.5 text-[13px] text-ink bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={isPending || cloneProgress.isRunning}
              className="px-5 py-2.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors shrink-0 disabled:opacity-75 inline-flex items-center gap-2"
            >
              {cloneProgress.isRunning ? (
                <>
                  <CircularProgressSpinner
                    percent={cloneProgress.progress.percent}
                    size="xs"
                    tone="light"
                  />
                  <span>Cloning Voice…</span>
                </>
              ) : (
                "Analyze & Clone Voice →"
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowLibrary((prev) => !prev)}
              className="px-4 py-2.5 border border-rule bg-paper hover:bg-surface text-ink text-xs font-semibold rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              {showLibrary ? "Hide 180 Creators ▲" : "Browse 180 ICP Creators ▼"}
            </button>
          </form>

          {showLibrary ? (
            <div className="p-3.5 rounded-xl border border-rule bg-paper space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["founder", "Founders (30)"],
                      ["freelancer", "Freelancers (30)"],
                      ["ghostwriter", "Ghostwriters (30)"],
                      ["job_aspirant", "Career / Job (30)"],
                      ["influencer", "Influencers (30)"],
                      ["executive", "Executives (30)"],
                      ["all", "All 180"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLibIcp(key)}
                      className={`tap-pill px-2.5 py-1 text-[11px] font-medium rounded-full border border-rule bg-white cursor-pointer ${
                        libIcp === key ? "selected" : ""
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  value={libSearch}
                  onChange={(e) => setLibSearch(e.target.value)}
                  placeholder="Search 180 creators…"
                  className="clean-input rounded-lg px-2.5 py-1 text-xs text-ink bg-white w-full sm:w-48"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[220px] overflow-y-auto pr-1">
                {visibleLibraryCreators.map((c) => {
                  const alreadyAdded = ws.styles.some((s) => s.id === c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSelectLibraryCreator(c.id, c.name)}
                      className={`tap-card text-left px-2.5 py-2 rounded-lg border border-rule bg-white flex items-center gap-2 cursor-pointer ${
                        alreadyAdded ? "selected" : ""
                      }`}
                    >
                      {c.avatarUrl ? (
                        <img
                          src={c.avatarUrl}
                          alt={c.name}
                          className="w-8 h-8 rounded-full object-cover border border-rule shrink-0"
                        />
                      ) : (
                        <span
                          className="w-8 h-8 rounded-full text-white text-[10px] font-semibold inline-flex items-center justify-center shrink-0"
                          style={{ backgroundColor: c.avatarBg }}
                        >
                          {c.initials}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink truncate">
                          {c.name}
                        </div>
                        <div className="text-[10px] text-muted truncate">
                          {c.shortTag}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span>Try an example:</span>
            <button
              type="button"
              onClick={() =>
                runCloneUrl("https://www.linkedin.com/in/sahilbloom")
              }
              className="text-ink-soft hover:text-ink underline underline-offset-2"
            >
              Sahil Bloom
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() =>
                runCloneUrl("https://www.linkedin.com/in/alexhormozi")
              }
              className="text-ink-soft hover:text-ink underline underline-offset-2"
            >
              Alex Hormozi
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() =>
                runCloneUrl("https://www.linkedin.com/in/katebour")
              }
              className="text-ink-soft hover:text-ink underline underline-offset-2"
            >
              Katelyn Bourgoin
            </button>
            <span className="hidden sm:inline text-rule mx-1">|</span>
            <span className="hidden sm:inline">
              180 creators pre-cached ($0 instant load) · reposts auto-stripped
            </span>
          </div>
        </div>
      </div>

      {/* Full-Bleed Un-Boxed 2-Pane Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Styles Directory Rail (276px) */}
        <aside className="w-[276px] shrink-0 border-r border-[#0562EF]/10 bg-white/44 backdrop-blur-md overflow-y-auto flex flex-col justify-between p-4">
          <div className="space-y-5">
            {renderRailGroup("My Personal Voice", ownStyles)}
            {renderRailGroup("Editorial Archetypes", vaultStyles)}
            {renderRailGroup("Cloned & ICP Creators", customStyles)}
          </div>

          <div className="pt-4 mt-6 border-t border-rule text-[11px] text-muted space-y-1">
            <div className="flex justify-between">
              <span>Apify import depth</span>
              <span className="font-mono text-ink">10 original posts</span>
            </div>
            <div className="flex justify-between">
              <span>Compiler spec</span>
              <span className="font-mono text-ink">schema v6</span>
            </div>
          </div>
        </aside>

        {/* Right Full-Width Editorial Voice Spec Canvas */}
        <div className="flex-1 overflow-y-auto px-9 py-8 bg-white/28">
          <div className="max-w-4xl space-y-8">
            {/* Hero Identity Header */}
            <div className="pb-6 border-b border-rule flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {inspectedStyle.avatarUrl ? (
                  <img
                    src={inspectedStyle.avatarUrl}
                    alt={inspectedStyle.name}
                    className="w-14 h-14 rounded-full object-cover bg-surface border border-rule shrink-0"
                  />
                ) : (
                  <span
                    className="w-14 h-14 rounded-full text-white text-base font-semibold flex items-center justify-center shrink-0"
                    style={{ backgroundColor: inspectedStyle.avatarBg }}
                  >
                    {inspectedStyle.initials}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink leading-tight">
                      {inspectedStyle.name}
                    </h2>
                    {inspectedStyle.type !== "Vault" && (
                      <svg
                        className="w-4 h-4 text-linkedin shrink-0"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                      </svg>
                    )}
                    {isDefault && (
                      <span className="text-[11px] font-medium text-emerald-700">
                        · Active default
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted mt-1">
                    {inspectedStyle.tag} · {inspectedStyle.sourceMeta}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (editingRules) {
                      handleSaveRules();
                    } else {
                      syncRuleDrafts(inspectedStyle);
                      setEditingRules(true);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-rule bg-paper hover:border-ink text-ink transition-colors"
                >
                  {editingRules ? "Save rules" : "Edit rules"}
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleSetDefault(inspectedStyle.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                    isDefault
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rule bg-white hover:border-ink text-ink"
                  }`}
                >
                  {isDefault ? "✓ Default voice" : "Set as default"}
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleUseInWriter(inspectedStyle.id)}
                  className="px-4 py-1.5 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors"
                >
                  Write in this voice →
                </button>
              </div>
            </div>

            {/* Quantitative Mobile Layout Strip (4 Borderless Editorial Stats) */}
            <div className="pb-6 border-b border-rule grid grid-cols-2 sm:grid-cols-4 gap-6">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Avg Post Length
                </div>
                <div className="font-mono text-base font-semibold text-ink mt-1">
                  {inspectedStyle.stats.avgChars}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Mobile Rhythm
                </div>
                <div className="font-mono text-base font-semibold text-ink mt-1">
                  {inspectedStyle.stats.oneLine}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Opening Hook
                </div>
                <div className="font-mono text-base font-semibold text-ink mt-1">
                  {inspectedStyle.stats.hookMax}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Anti-Slop Lock
                </div>
                <div className="font-mono text-base font-semibold text-emerald-700 mt-1">
                  {inspectedStyle.stats.clean}
                </div>
              </div>
            </div>

            {/* 3-Column Un-Boxed Voice Rules */}
            {editingRules ? (
              <div className="pb-6 border-b border-rule grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Opening Hooks (1 per line)
                  </div>
                  <textarea
                    rows={5}
                    value={hooksDraft}
                    onChange={(e) => setHooksDraft(e.target.value)}
                    className="clean-input w-full rounded-lg p-3 text-xs text-ink leading-relaxed resize-none"
                  />
                </div>
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Body &amp; Rhythm (1 per line)
                  </div>
                  <textarea
                    rows={5}
                    value={rhythmDraft}
                    onChange={(e) => setRhythmDraft(e.target.value)}
                    className="clean-input w-full rounded-lg p-3 text-xs text-ink leading-relaxed resize-none"
                  />
                </div>
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                    Hard Guardrails (1 per line)
                  </div>
                  <textarea
                    rows={5}
                    value={bannedDraft}
                    onChange={(e) => setBannedDraft(e.target.value)}
                    className="clean-input w-full rounded-lg p-3 text-xs text-ink leading-relaxed resize-none"
                  />
                </div>
              </div>
            ) : (
              <div className="pb-6 border-b border-rule grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Opening Hooks
                  </div>
                  <ul className="space-y-2 text-[13px] text-ink-soft leading-relaxed">
                    {inspectedStyle.hooks.map((h, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-muted">•</span>
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Body &amp; Rhythm
                  </div>
                  <ul className="space-y-2 text-[13px] text-ink-soft leading-relaxed">
                    {inspectedStyle.rhythm.map((r, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-muted">•</span>
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                    Hard Guardrails
                  </div>
                  <ul className="space-y-2 text-[13px] text-ink-soft leading-relaxed">
                    {inspectedStyle.banned.map((b, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-red-700">✕</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Signature Moves + Live Voice Sample Preview */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
              <div className="md:col-span-5 space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Signature Rhetorical Moves
                </div>
                <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                  {inspectedStyle.moves.map((move) => (
                    <div key={move.label} className="py-3">
                      <div className="font-semibold text-ink">{move.label}</div>
                      <div className="text-xs text-ink-soft mt-0.5 leading-relaxed">
                        {move.desc}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="md:col-span-7 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Live Sample in {inspectedStyle.name}&apos;s Voice
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopySample()}
                    className="text-xs font-medium text-cobalt hover:underline"
                  >
                    Copy sample
                  </button>
                </div>
                {editingRules ? (
                  <textarea
                    rows={8}
                    value={sampleDraft}
                    onChange={(e) => setSampleDraft(e.target.value)}
                    className="clean-input w-full rounded-xl p-4 text-[13.5px] leading-[1.55] text-ink resize-none"
                  />
                ) : (
                  <div className="border-l-2 border-ink pl-5 py-1 text-[13.5px] leading-[1.55] text-ink whitespace-pre-line">
                    {inspectedStyle.samplePost}
                  </div>
                )}
              </div>
            </div>

            {inspectedStyle.type === "Custom" && (
              <div className="pt-4 border-t border-rule flex justify-end">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    handleRemoveCloned(inspectedStyle.id, inspectedStyle.name)
                  }
                  className="text-xs text-red-700 hover:underline"
                >
                  Remove cloned style
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {toastMsg && (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-4 py-2.5 rounded-lg shadow-lg">
          {toastMsg}
        </div>
      )}
    </section>
  );
}
