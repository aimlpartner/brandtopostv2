"use client";

import type {
  WorkspaceCoreState,
  WritingStyleEntry,
} from "@brandtopost/db";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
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
import { CreatorAvatar } from "./creator-avatar";

const CreatorLibraryModal = dynamic(
  () =>
    import("./creator-library-modal").then((mod) => mod.CreatorLibraryModal),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[3px] flex items-center justify-center p-2.5 sm:p-5 lg:p-7">
        <div className="bg-paper border border-rule/90 rounded-2xl w-full max-w-[1240px] h-[90vh] max-h-[840px] flex items-center justify-center shadow-[0_28px_90px_-20px_rgba(10,10,10,0.34)]">
          <div className="text-xs font-medium text-muted">
            Loading 180 Creator Voice Library…
          </div>
        </div>
      </div>
    ),
  }
);

const LIBRARY_PREVIEW_AVATARS: ReadonlyArray<{
  initials: string;
  bg: string;
}> = [
  { initials: "JW", bg: "#134E8E" },
  { initials: "DS", bg: "#1B4332" },
  { initials: "RF", bg: "#7C2D12" },
];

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
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [editingRules, setEditingRules] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const cloneInputRef = useRef<HTMLInputElement | null>(null);

  const inspectedStyle: WritingStyleEntry =
    ws.styles.find((s) => s.id === inspectedId) ??
    ws.styles.find((s) => s.id === ws.activeStyleId) ??
    ws.styles[0]!;

  const defaultStyle: WritingStyleEntry =
    ws.styles.find((s) => s.id === ws.activeStyleId) ?? ws.styles[0]!;

  const addedStyleIds = useMemo(
    () => new Set(ws.styles.map((s) => s.id)),
    [ws.styles]
  );

  // Editable drafts when editingRules === true
  const [hooksDraft, setHooksDraft] = useState(inspectedStyle.hooks.join("\n"));
  const [rhythmDraft, setRhythmDraft] = useState(
    inspectedStyle.rhythm.join("\n")
  );
  const [bannedDraft, setBannedDraft] = useState(
    inspectedStyle.banned.join("\n")
  );
  const [sampleDraft, setSampleDraft] = useState(inspectedStyle.samplePost);

  const showToast = useCallback((msg: string) => setToastMsg(msg), []);

  const preloadLibraryModal = useCallback(() => {
    void import("./creator-library-modal");
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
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

  const syncRuleDrafts = useCallback((style: WritingStyleEntry) => {
    setHooksDraft(style.hooks.join("\n"));
    setRhythmDraft(style.rhythm.join("\n"));
    setBannedDraft(style.banned.join("\n"));
    setSampleDraft(style.samplePost);
  }, []);

  const handleInspectStyle = useCallback(
    (style: WritingStyleEntry) => {
      setInspectedId(style.id);
      setEditingRules(false);
      syncRuleDrafts(style);
    },
    [syncRuleDrafts]
  );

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

  const handleActivateLibraryCreator = ({
    creatorId,
    creatorName,
    setAsDefault,
    closeAfter,
  }: {
    creatorId: string;
    creatorName: string;
    setAsDefault: boolean;
    closeAfter?: boolean;
  }) => {
    startTransition(async () => {
      try {
        const res = await activateIcpLibraryCreatorAction({
          creatorId,
          setAsDefault,
        });
        setWs(res.state);
        if (setAsDefault) {
          router.refresh();
        }
        if (closeAfter) {
          setInspectedId(res.styleId);
          setEditingRules(false);
          const target = res.state.styles.find((s) => s.id === res.styleId);
          if (target) {
            syncRuleDrafts(target);
          }
          setLibraryModalOpen(false);
        }
        showToast(
          setAsDefault
            ? `"${creatorName}" added & set as your default voice!`
            : `Added "${creatorName}" to your voices`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not add creator voice — please try again."
        );
      }
    });
  };

  const handleInspectExistingById = (styleId: string) => {
    const found = ws.styles.find((s) => s.id === styleId);
    if (found) {
      handleInspectStyle(found);
    }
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

  const renderRailGroup = (
    title: string,
    items: WritingStyleEntry[],
    action?: React.ReactNode
  ) => {
    if (items.length === 0 && !action) return null;
    return (
      <div className="space-y-1">
        <div className="px-2 pb-1 flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            {title}
          </span>
          {action}
        </div>
        {items.length === 0 ? (
          <button
            type="button"
            onMouseEnter={preloadLibraryModal}
            onFocus={preloadLibraryModal}
            onClick={() => setLibraryModalOpen(true)}
            className="w-full text-left px-3 py-2.5 rounded-xl border border-dashed border-rule hover:border-cobalt/50 bg-white/60 hover:bg-white transition-colors"
          >
            <div className="text-xs font-semibold text-ink">
              Add a creator voice
            </div>
            <div className="text-[11px] text-muted mt-0.5">
              Browse 180 pre-compiled creators →
            </div>
          </button>
        ) : (
          items.map((item) => {
            const active = item.id === inspectedStyle.id;
            const isDef = item.id === ws.activeStyleId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleInspectStyle(item)}
                className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 border transition-all ${
                  active
                    ? "bg-white/95 border-[#0562EF]/22 shadow-[0_2px_8px_-2px_rgba(5,98,239,0.12)] text-ink"
                    : "border-transparent hover:bg-white/60 text-ink-soft hover:text-ink"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CreatorAvatar
                    name={item.name}
                    initials={item.initials}
                    avatarBg={item.avatarBg}
                    avatarUrl={item.avatarUrl}
                    sizeClass="w-8 h-8"
                    textClass="text-[11px]"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {item.name}
                    </div>
                    <div className="text-[10.5px] text-muted truncate">
                      {item.status === "analyzing"
                        ? "Analyzing posts…"
                        : item.tag}
                    </div>
                  </div>
                </div>
                {isDef ? (
                  <span className="text-[9.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full shrink-0">
                    Default
                  </span>
                ) : null}
              </button>
            );
          })
        )}
      </div>
    );
  };

  return (
    <section className="flex flex-col h-full overflow-hidden relative bg-transparent">
      {/* Page Header */}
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
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 border border-rule text-xs text-muted">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Active default:</span>
            <span className="font-semibold text-ink">{defaultStyle.name}</span>
          </div>
        </div>
      </header>

      {/* Balanced Full-Width Clone + Creator Library Strip */}
      <div className="px-7 py-4 border-b border-[#0562EF]/10 bg-white/44 backdrop-blur-sm shrink-0">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
          {/* Left: Clone by LinkedIn URL */}
          <div className="xl:col-span-8 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-[13.5px] font-semibold text-ink">
                Clone any LinkedIn creator&apos;s writing style
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                <span>Try:</span>
                <button
                  type="button"
                  onClick={() =>
                    runCloneUrl("https://www.linkedin.com/in/sahilbloom")
                  }
                  className="text-ink-soft hover:text-cobalt underline underline-offset-2"
                >
                  Sahil Bloom
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() =>
                    runCloneUrl("https://www.linkedin.com/in/alexhormozi")
                  }
                  className="text-ink-soft hover:text-cobalt underline underline-offset-2"
                >
                  Alex Hormozi
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() =>
                    runCloneUrl("https://www.linkedin.com/in/katebour")
                  }
                  className="text-ink-soft hover:text-cobalt underline underline-offset-2"
                >
                  Katelyn Bourgoin
                </button>
              </div>
            </div>

            <form
              onSubmit={handleCloneSubmit}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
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
                  ref={cloneInputRef}
                  type="text"
                  value={cloneUrl}
                  onChange={(e) => setCloneUrl(e.target.value)}
                  placeholder="Paste any LinkedIn URL (e.g. https://www.linkedin.com/in/sahilbloom)"
                  className="clean-input w-full rounded-xl pl-10 pr-4 py-2.5 text-[13px] text-ink bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={isPending || cloneProgress.isRunning}
                className="px-5 py-2.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-xl transition-colors shrink-0 disabled:opacity-75 inline-flex items-center justify-center gap-2"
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
            </form>
          </div>

          {/* Right: Dedicated Creator Library Modal Launcher Card */}
          <div className="xl:col-span-4 xl:pl-4 xl:border-l xl:border-[#0562EF]/12">
            <button
              type="button"
              onMouseEnter={preloadLibraryModal}
              onFocus={preloadLibraryModal}
              onClick={() => setLibraryModalOpen(true)}
              className="w-full text-left px-4 py-3 rounded-xl border border-[#0562EF]/22 bg-white/85 hover:bg-white hover:border-cobalt shadow-[0_4px_16px_-10px_rgba(5,98,239,0.24)] transition-all flex items-center justify-between gap-3 group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex -space-x-2 shrink-0" aria-hidden="true">
                  {LIBRARY_PREVIEW_AVATARS.map((av) => (
                    <span
                      key={av.initials}
                      className="w-7 h-7 rounded-full text-white text-[9.5px] font-semibold inline-flex items-center justify-center ring-2 ring-white"
                      style={{ backgroundColor: av.bg }}
                    >
                      {av.initials}
                    </span>
                  ))}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink group-hover:text-cobalt transition-colors truncate">
                    Browse 180 Creators
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    6 ICP paths · Preview &amp; add
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#EEF4FF] text-cobalt text-[11px] font-semibold group-hover:bg-cobalt group-hover:text-white transition-colors shrink-0">
                Explore →
              </span>
            </button>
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
            {renderRailGroup(
              "Cloned & ICP Creators",
              customStyles,
              <button
                type="button"
                onMouseEnter={preloadLibraryModal}
                onFocus={preloadLibraryModal}
                onClick={() => setLibraryModalOpen(true)}
                className="text-[10.5px] font-semibold text-cobalt hover:underline"
              >
                + Browse 180
              </button>
            )}
          </div>

          <div className="pt-4 mt-6 border-t border-rule text-[11px] text-muted space-y-1">
            <div className="flex justify-between">
              <span>Import depth</span>
              <span className="font-mono text-ink">10 original posts</span>
            </div>
            <div className="flex justify-between">
              <span>Voice engine</span>
              <span className="font-mono text-ink">VoiceSpec v6</span>
            </div>
          </div>
        </aside>

        {/* Right Full-Width Editorial Voice Spec Canvas */}
        <div className="flex-1 overflow-y-auto px-9 py-8 bg-white/28">
          <div className="max-w-4xl space-y-8">
            {/* Hero Identity Header */}
            <div className="pb-6 border-b border-rule flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <CreatorAvatar
                  name={inspectedStyle.name}
                  initials={inspectedStyle.initials}
                  avatarBg={inspectedStyle.avatarBg}
                  avatarUrl={inspectedStyle.avatarUrl}
                  sizeClass="w-14 h-14"
                  textClass="text-base"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink leading-tight">
                      {inspectedStyle.name}
                    </h2>
                    {inspectedStyle.type !== "Vault" ? (
                      <svg
                        className="w-4 h-4 text-linkedin shrink-0"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                      </svg>
                    ) : null}
                    {isDefault ? (
                      <span className="text-[11px] font-medium text-emerald-700">
                        · Active default
                      </span>
                    ) : null}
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

            {inspectedStyle.type === "Custom" ? (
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
            ) : null}
          </div>
        </div>
      </div>

      {/* Big Spacious 180-Creator Library Modal */}
      {libraryModalOpen ? (
        <CreatorLibraryModal
          open={libraryModalOpen}
          addedStyleIds={addedStyleIds}
          activeDefaultStyleId={ws.activeStyleId}
          initialInspectedId={inspectedStyle.id}
          isPending={isPending}
          onClose={() => setLibraryModalOpen(false)}
          onActivateCreator={handleActivateLibraryCreator}
          onInspectExisting={handleInspectExistingById}
          onSetExistingDefault={handleSetDefault}
          onCloneCustomUrl={(urlOrQuery) => {
            if (urlOrQuery) {
              runCloneUrl(urlOrQuery);
            } else {
              window.requestAnimationFrame(() => {
                cloneInputRef.current?.focus();
              });
            }
          }}
        />
      ) : null}

      {toastMsg ? (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-4 py-2.5 rounded-lg shadow-lg">
          {toastMsg}
        </div>
      ) : null}
    </section>
  );
}
