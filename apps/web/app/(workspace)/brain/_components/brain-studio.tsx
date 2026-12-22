"use client";

import type {
  BrainStoryCategory,
  WorkspaceCoreState,
} from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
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
  addBannedPhraseAction,
  addBrainStoryAction,
  addContrarianTakeAction,
  dismissBrainPerformancePatternAction,
  draftPostFromStoryAction,
  getWorkspaceCoreStateAction,
  promoteOutlierToExemplarAction,
  refreshBrainPerformanceMemoryAction,
  removeBannedPhraseAction,
  removeContrarianTakeAction,
  syncLinkedInBrainAction,
  toggleBrainPerformanceLearningAction,
  toggleHardRuleAction,
  updateBrainExemplarsAction,
  updateBrainIdentityAction,
  updateBrainPillarAction,
  upsertBrainMemoryFileAction,
} from "../../actions";

type BrainChapterKey =
  | "identity"
  | "voice"
  | "beliefs"
  | "stories"
  | "pillars"
  | "guardrails"
  | "notes"
  | "performance";

const BRAIN_CHAPTERS: Array<{ key: BrainChapterKey; label: string }> = [
  { key: "identity", label: "01 · Identity & Story Arc" },
  { key: "voice", label: "02 · Voice Fingerprint (v6)" },
  { key: "beliefs", label: "03 · Beliefs & Contrarian" },
  { key: "stories", label: "04 · Story & Proof Vault" },
  { key: "pillars", label: "05 · Pillars & My Readers" },
  { key: "guardrails", label: "06 · Hard Guardrails" },
  { key: "notes", label: "07 · Notes & Sources (.md)" },
  { key: "performance", label: "08 · Performance Loop" },
];

const GOAL_OPTIONS = [
  "Inbound buyer & client DMs",
  "High-trust peer & operator network",
  "Career & consulting optionality",
  "Recruiting A-player builders",
  "Podcast & speaking invites",
  "Investor & advisor visibility",
] as const;

const STORY_CATEGORIES: BrainStoryCategory[] = [
  "Call Story",
  "Real Win",
  "Mistake",
  "Build Log",
  "Career Pivot",
];

export function BrainStudio({
  initialState,
  linkedinConnected = false,
}: {
  initialState: WorkspaceCoreState;
  linkedinConnected?: boolean;
}) {
  const router = useRouter();
  const [ws, setWs] = useState<WorkspaceCoreState>(initialState);
  const [activePage, setActivePage] = useState<BrainChapterKey>("identity");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Page 01 Identity editable drafts
  const [displayName, setDisplayName] = useState(ws.brain.displayName);
  const [headline, setHeadline] = useState(ws.brain.headline);
  const [bio, setBio] = useState(ws.brain.bio);
  const [currentChapter, setCurrentChapter] = useState(ws.brain.currentChapter);
  const [credentials, setCredentials] = useState<string[]>(
    ws.brain.credentials
  );
  const [careerChapters, setCareerChapters] = useState(ws.brain.careerChapters);

  // Page 02 Exemplars
  const [exemplar1, setExemplar1] = useState(ws.brain.exemplar1);
  const [exemplar2, setExemplar2] = useState(ws.brain.exemplar2);

  // Page 03 New Contrarian Take
  const [newMyth, setNewMyth] = useState("");
  const [newStance, setNewStance] = useState("");

  // Page 04 New Story
  const [storyCategory, setStoryCategory] =
    useState<BrainStoryCategory>("Call Story");
  const [storyTitle, setStoryTitle] = useState("");
  const [storyDetail, setStoryDetail] = useState("");
  const [storyLesson, setStoryLesson] = useState("");

  // Page 06 New Banned Phrase
  const [newBannedPhrase, setNewBannedPhrase] = useState("");

  // Page 07 Markdown Memory Files
  const memoryFileKeys = Object.keys(ws.brain.memoryFiles);
  const [activeMemoryFile, setActiveMemoryFile] = useState<string>(
    memoryFileKeys[0] ?? "voice/style.md"
  );
  const [memoryContent, setMemoryContent] = useState<string>(
    ws.brain.memoryFiles[memoryFileKeys[0] ?? "voice/style.md"] ?? ""
  );
  const [newMdPath, setNewMdPath] = useState("");

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3000);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (
      tab === "identity" ||
      tab === "voice" ||
      tab === "beliefs" ||
      tab === "stories" ||
      tab === "pillars" ||
      tab === "guardrails" ||
      tab === "notes" ||
      tab === "performance"
    ) {
      setActivePage(tab);
    }
  }, []);

  // Realtime SSE listener (Zero polling)
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data as string) as {
          table?: string;
        };
        if (parsed.table === "onboarding_runs") {
          startTransition(async () => {
            const fresh = await getWorkspaceCoreStateAction();
            setWs(fresh);
          });
        }
      } catch {
        // ignore keepalive / non-json frames
      }
    };
    return () => es.close();
  }, []);

  const switchChapter = (nextPage: BrainChapterKey) => {
    setActivePage(nextPage);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const persistIdentity = (overrideGoals?: string[]) => {
    const nextGoals =
      overrideGoals && overrideGoals.length > 0
        ? overrideGoals
        : ws.brain.activeGoals;

    startTransition(async () => {
      const updated = await updateBrainIdentityAction({
        displayName,
        headline,
        archetype: ws.brain.archetype,
        language: ws.brain.language,
        location: ws.brain.location,
        cadence: ws.brain.cadence,
        bio,
        currentChapter,
        credentials: credentials.filter((c) => c.trim().length > 0),
        activeGoals: nextGoals,
        careerChapters,
      });
      setWs(updated);
      router.refresh();
      showToast("Saved Personal Identity & re-indexed Brain chapter");
    });
  };

  const handleToggleGoal = (goal: string) => {
    const isSelected = ws.brain.activeGoals.includes(goal);
    let nextGoals = isSelected
      ? ws.brain.activeGoals.filter((g) => g !== goal)
      : [...ws.brain.activeGoals, goal];
    if (nextGoals.length === 0) {
      nextGoals = [goal];
    }
    setWs((prev) => ({
      ...prev,
      brain: { ...prev.brain, activeGoals: nextGoals },
    }));
    persistIdentity(nextGoals);
  };

  const handleSaveExemplars = () => {
    startTransition(async () => {
      const updated = await updateBrainExemplarsAction({
        exemplar1,
        exemplar2,
      });
      setWs(updated);
      showToast("Re-compiled v6 Voice Fingerprint from your reference posts");
    });
  };

  const handleAddTake = (e: FormEvent) => {
    e.preventDefault();
    if (newMyth.trim().length < 3 || newStance.trim().length < 3) {
      showToast("Enter both the mainstream cliché and your real stance");
      return;
    }
    startTransition(async () => {
      const updated = await addContrarianTakeAction({
        myth: newMyth,
        stance: newStance,
      });
      setWs(updated);
      setNewMyth("");
      setNewStance("");
      showToast("Added contrarian stance to My Brain");
    });
  };

  const handleRemoveTake = (id: string) => {
    startTransition(async () => {
      const updated = await removeContrarianTakeAction({ id });
      setWs(updated);
      showToast("Removed contrarian take");
    });
  };

  const handleAddStory = (e: FormEvent) => {
    e.preventDefault();
    if (
      storyTitle.trim().length < 3 ||
      storyDetail.trim().length < 1 ||
      storyLesson.trim().length < 3
    ) {
      showToast("Fill in what happened, the concrete detail, and the lesson");
      return;
    }
    startTransition(async () => {
      const updated = await addBrainStoryAction({
        category: storyCategory,
        title: storyTitle,
        detail: storyDetail,
        lesson: storyLesson,
      });
      setWs(updated);
      setStoryTitle("");
      setStoryDetail("");
      setStoryLesson("");
      showToast(`Saved ${storyCategory} to Story & Proof Vault`);
    });
  };

  const handleDraftFromStory = (storyId: string) => {
    startTransition(async () => {
      const res = await draftPostFromStoryAction({ storyId });
      setWs(res.state);
      router.push(res.redirectTo);
    });
  };

  const handleUpdatePillar = (code: string, description: string) => {
    if (description.trim().length < 3) return;
    startTransition(async () => {
      const updated = await updateBrainPillarAction({ code, description });
      setWs(updated);
      showToast(`Updated pillar ${code} & re-embedded memory`);
    });
  };

  const handleToggleRule = (ruleId: string) => {
    startTransition(async () => {
      const updated = await toggleHardRuleAction({ ruleId });
      setWs(updated);
    });
  };

  const handleAddBanned = (e: FormEvent) => {
    e.preventDefault();
    if (!newBannedPhrase.trim()) return;
    startTransition(async () => {
      const updated = await addBannedPhraseAction({ phrase: newBannedPhrase });
      setWs(updated);
      setNewBannedPhrase("");
      showToast("Added phrase to hard anti-slop blocklist");
    });
  };

  const handleRemoveBanned = (phrase: string) => {
    startTransition(async () => {
      const updated = await removeBannedPhraseAction({ phrase });
      setWs(updated);
    });
  };

  const handleSelectMemoryFile = (fileKey: string) => {
    setActiveMemoryFile(fileKey);
    setMemoryContent(ws.brain.memoryFiles[fileKey] ?? "");
  };

  const handleSaveMemoryFile = () => {
    startTransition(async () => {
      const res = await upsertBrainMemoryFileAction({
        fileKey: activeMemoryFile,
        content: memoryContent,
      });
      setWs(res.state);
      setActiveMemoryFile(res.normalizedKey);
      showToast(`Saved ${res.normalizedKey} & re-indexed embeddings`);
    });
  };

  const handleCreateMemoryFile = (e: FormEvent) => {
    e.preventDefault();
    if (!newMdPath.trim()) return;
    const initialBody = `# ${newMdPath.trim()}\n- Added personal note for AI Co-Writer & MCP context.\n`;
    startTransition(async () => {
      const res = await upsertBrainMemoryFileAction({
        fileKey: newMdPath.trim(),
        content: initialBody,
      });
      setWs(res.state);
      setActiveMemoryFile(res.normalizedKey);
      setMemoryContent(initialBody);
      setNewMdPath("");
      showToast(`Created ${res.normalizedKey}`);
    });
  };

  const syncLinkedInProgress = useTimedStageProgress([
    { upToPercent: 35, label: "Fetching LinkedIn posts…" },
    { upToPercent: 75, label: "Extracting voice patterns…" },
    { upToPercent: 95, label: "Updating Brain chapters…" },
  ]);

  const handleSyncLinkedIn = () => {
    void syncLinkedInProgress.runWithProgress(async () => {
      try {
        const updated = await syncLinkedInBrainAction();
        setWs(updated);
        showToast(
          `Synced ${updated.brain.analyzedPostsCount} LinkedIn posts & refreshed Voice Fingerprint (v6)`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not sync LinkedIn posts right now — try again."
        );
      }
    });
  };

  const perfLearnProgress = useTimedStageProgress([
    { upToPercent: 35, label: "Syncing LinkedIn post metrics…" },
    { upToPercent: 75, label: "Comparing top vs. low performers…" },
    { upToPercent: 95, label: "Updating My Brain rules…" },
  ]);

  const handleRefreshPerformanceMemory = () => {
    void perfLearnProgress.runWithProgress(async () => {
      try {
        const updated = await refreshBrainPerformanceMemoryAction();
        setWs(updated);
        const count = updated.brain.performanceMemory?.evaluatedPostsCount ?? 0;
        showToast(
          count > 0
            ? `Analyzed ${count} LinkedIn ${count === 1 ? "post" : "posts"} & updated My Brain`
            : "No synced LinkedIn metrics yet — publish or sync posts first"
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not analyze performance right now — try again."
        );
      }
    });
  };

  const handleTogglePerformanceLearning = () => {
    const nextEnabled = !(ws.brain.performanceMemory?.enabled ?? true);
    startTransition(async () => {
      const updated = await toggleBrainPerformanceLearningAction({
        enabled: nextEnabled,
      });
      setWs(updated);
      showToast(
        nextEnabled
          ? "Performance learning loop enabled for future posts & ideas"
          : "Performance learning loop paused"
      );
    });
  };

  const handleDismissPerformancePattern = (pattern: string) => {
    startTransition(async () => {
      const updated = await dismissBrainPerformancePatternAction({ pattern });
      setWs(updated);
      showToast("Dismissed learned rule — won't be suggested again");
    });
  };

  const handlePromoteOutlierExemplar = (externalPostId: string) => {
    startTransition(async () => {
      const updated = await promoteOutlierToExemplarAction({
        externalPostId,
        slot: ws.brain.exemplar1.trim() ? 2 : 1,
      });
      setWs(updated);
      setExemplar1(updated.brain.exemplar1);
      setExemplar2(updated.brain.exemplar2);
      showToast("Pinned top performer into your Voice Exemplars");
    });
  };

  const activeRulesCount = ws.brain.hardRules.filter((r) => r.active).length;
  const safeAvatarUrl =
    ws.brain.avatarUrl && !ws.brain.avatarUrl.includes("pravatar.cc")
      ? ws.brain.avatarUrl
      : "";
  const ownerInitials =
    (displayName || ws.brain.displayName || "ME")
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "ME";
  const personalDnaFields = [
    Boolean(displayName.trim()),
    Boolean(headline.trim()),
    Boolean(bio.trim()),
    Boolean(currentChapter.trim()),
    ws.brain.activeGoals.length > 0,
    ws.brain.stories.length > 0 || Boolean(exemplar1.trim()),
  ].filter(Boolean).length;
  const personalDnaPct = Math.round((personalDnaFields / 6) * 100);
  const hasVoiceFingerprint =
    ws.brain.analyzedPostsCount > 0 ||
    Boolean(ws.brain.exemplar1.trim()) ||
    Boolean(ws.brain.exemplar2.trim());

  return (
    <section className="flex flex-col h-full overflow-hidden relative bg-transparent">
      <header className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-[15px] font-semibold text-ink shrink-0">
            My Brain
          </h1>
          <span className="text-xs text-muted truncate">
            {ws.brain.displayName} ·{" "}
            {linkedinConnected
              ? `${ws.brain.analyzedPostsCount} LinkedIn posts analyzed`
              : "LinkedIn not connected"}{" "}
            · 8 chapters
          </span>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/voice"
            className="px-3 py-1.5 bg-paper border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors"
          >
            Update via voice
          </Link>
          {linkedinConnected ? (
            <button
              type="button"
              disabled={isPending || syncLinkedInProgress.isRunning}
              onClick={handleSyncLinkedIn}
              className="px-3 py-1.5 bg-white border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors disabled:opacity-75 inline-flex items-center gap-1.5"
            >
              {syncLinkedInProgress.isRunning ? (
                <>
                  <CircularProgressSpinner
                    percent={syncLinkedInProgress.progress.percent}
                    size="xs"
                    tone="dark"
                  />
                  <span>Syncing…</span>
                </>
              ) : (
                "Sync LinkedIn posts"
              )}
            </button>
          ) : (
            <a
              href="/api/linkedin/connect?returnTo=/brain"
              className="px-3 py-1.5 bg-linkedin hover:bg-cobalt text-white text-xs font-medium rounded-lg transition-colors"
            >
              Connect LinkedIn →
            </a>
          )}
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Inner Personal Brain Chapter Rail (232px) */}
        <aside className="w-[232px] shrink-0 border-r border-[#0562EF]/10 bg-white/44 backdrop-blur-md p-4 overflow-y-auto flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-rule">
              <div className="relative shrink-0">
                {safeAvatarUrl ? (
                  <img
                    src={safeAvatarUrl}
                    alt={ws.brain.displayName}
                    className="w-9 h-9 rounded-full object-cover bg-surface border border-rule"
                  />
                ) : (
                  <span className="w-9 h-9 rounded-full bg-ink text-paper text-xs font-semibold flex items-center justify-center">
                    {ownerInitials}
                  </span>
                )}
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white flex items-center justify-center shadow-sm">
                  <svg
                    className={`w-3 h-3 ${linkedinConnected ? "text-linkedin" : "text-muted"}`}
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                  </svg>
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ink truncate">
                  {ws.brain.displayName}
                </div>
                <div className="font-mono text-[10px] text-emerald-700 truncate">
                  Personal DNA: {personalDnaPct}%
                </div>
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                My Brain Pages
              </div>
              {BRAIN_CHAPTERS.map((ch) => {
                const selected = activePage === ch.key;
                return (
                  <button
                    key={ch.key}
                    type="button"
                    onClick={() => switchChapter(ch.key)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${
                      selected
                        ? "font-semibold bg-surface text-ink"
                        : "font-medium text-ink-soft hover:bg-surface/60 hover:text-ink"
                    }`}
                  >
                    <span>{ch.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-rule text-[11px] text-muted space-y-1">
            <div className="flex justify-between">
              <span>Posts analyzed</span>
              <span className="font-mono text-ink">
                {ws.brain.analyzedPostsCount}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Saved stories</span>
              <span className="font-mono text-ink">
                {ws.brain.stories.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Hard rules</span>
              <span className="font-mono text-ink">
                {activeRulesCount} active
              </span>
            </div>
            <div className="flex justify-between">
              <span>Contrarian takes</span>
              <span className="font-mono text-ink">
                {ws.brain.contrarianTakes.length}
              </span>
            </div>
          </div>
        </aside>

        {/* Right Full-Width Editorial Personal Brain Canvas */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-8 py-7 bg-white/28"
        >
          <div className="max-w-5xl space-y-8">
            {/* PAGE 01: IDENTITY, LINKEDIN PROFILE & CAREER STORY ARC */}
            {activePage === "identity" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 01 / 08
                    </div>
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                      Personal Identity &amp; Story Arc
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Your human foundation on LinkedIn — works standalone even
                      if you have no company brand. Click any line to edit
                      inline.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-medium text-emerald-700">
                      Always active across all posts
                    </span>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => persistIdentity()}
                      className="px-3 py-1 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      Save identity
                    </button>
                  </div>
                </div>

                {/* Profile Snapshot Row */}
                <div className="pb-6 border-b border-rule flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    {safeAvatarUrl ? (
                      <img
                        src={safeAvatarUrl}
                        alt={displayName}
                        className="w-14 h-14 rounded-full object-cover border border-rule shrink-0"
                      />
                    ) : (
                      <span className="w-14 h-14 rounded-full bg-ink text-paper text-lg font-semibold flex items-center justify-center shrink-0">
                        {ownerInitials}
                      </span>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          onBlur={() => persistIdentity()}
                          className="text-base font-semibold text-ink bg-transparent border-b border-transparent focus:border-ink focus:outline-none"
                        />
                        {linkedinConnected ? (
                          <span className="font-mono text-[11px] text-muted">
                            {ws.brain.linkedinSlug
                              ? `linkedin.com/in/${ws.brain.linkedinSlug}`
                              : "LinkedIn connected ✓"}
                          </span>
                        ) : (
                          <a
                            href="/api/linkedin/connect?returnTo=/brain"
                            className="text-[11px] font-medium text-cobalt hover:underline"
                          >
                            Connect LinkedIn profile →
                          </a>
                        )}
                      </div>
                      <input
                        type="text"
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                        onBlur={() => persistIdentity()}
                        placeholder="Add your role or LinkedIn headline (e.g., Founder @ Acme)"
                        className="w-full text-[13px] text-ink-soft bg-transparent border-b border-rule/50 focus:border-ink focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs shrink-0">
                    <div>
                      <span className="text-muted">Archetype:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.archetype || "Not set"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted">Language:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.language || "English"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted">Location:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.location || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted">Cadence:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.cadence || "Flexible"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2-Column Editorial Core */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Personal Bio &amp; Perspective
                    </div>
                    <textarea
                      rows={4}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      onBlur={() => persistIdentity()}
                      placeholder="Write 2–3 sentences about your background and what you care about..."
                      className="w-full text-[13.5px] text-ink leading-relaxed bg-transparent border-b border-rule/50 focus:border-ink focus:outline-none resize-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Current Chapter (What I&apos;m Living Right Now)
                    </div>
                    <textarea
                      rows={4}
                      value={currentChapter}
                      onChange={(e) => setCurrentChapter(e.target.value)}
                      onBlur={() => persistIdentity()}
                      placeholder="What are you building, testing, or figuring out right now?"
                      className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-rule/50 focus:border-ink focus:outline-none resize-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Earned Credentials &amp; Scar Tissue (Why People Listen)
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCredentials((prev) => [...prev, ""])
                        }
                        className="text-[11px] font-medium text-cobalt hover:underline"
                      >
                        + Add line
                      </button>
                    </div>
                    {credentials.length === 0 ? (
                      <p className="text-xs text-muted py-2">
                        No credentials added yet — click &ldquo;+ Add line&rdquo; to add lived proof points.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 text-[13px] text-ink-soft">
                        {credentials.map((cred, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-muted pt-0.5">•</span>
                            <input
                              type="text"
                              value={cred}
                              placeholder="e.g., Scaled product to 500 customers..."
                              onChange={(e) => {
                                const next = [...credentials];
                                next[idx] = e.target.value;
                                setCredentials(next);
                              }}
                              onBlur={() => persistIdentity()}
                              className="w-full bg-transparent border-b border-rule/50 focus:border-ink focus:outline-none text-ink-soft"
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      What I Want LinkedIn to Do For Me (Tap to Toggle)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {GOAL_OPTIONS.map((goal) => {
                        const selected = ws.brain.activeGoals.includes(goal);
                        return (
                          <button
                            key={goal}
                            type="button"
                            onClick={() => handleToggleGoal(goal)}
                            className={`px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                              selected
                                ? "bg-cobalt text-white border-cobalt"
                                : "bg-paper text-ink-soft border-rule hover:border-ink"
                            }`}
                          >
                            {selected ? `✓ ${goal}` : goal}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-muted pt-1">
                      Active goals tune how the AI writes your closings and CTAs
                      — subtle peer conversation vs. direct client demand.
                    </p>
                  </div>
                </div>

                {/* Career Chapters Table */}
                <div className="pt-6 border-t border-rule space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Career Chapters &amp; Turning Points (AI Story Context)
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCareerChapters((prev) => [
                          ...prev,
                          { period: "Now", role: "Current Role", lesson: "" },
                        ])
                      }
                      className="text-[11px] font-medium text-cobalt hover:underline"
                    >
                      + Add chapter
                    </button>
                  </div>
                  {careerChapters.length === 0 ? (
                    <div className="py-5 text-xs text-muted border-y border-rule/70">
                      No career chapters added yet — add turning points so AI drafts draw from your real journey.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-rule text-muted">
                            <th className="py-2.5 pr-4 font-medium w-28">
                              Period
                            </th>
                            <th className="py-2.5 px-4 font-medium w-52">
                              Chapter / Role
                            </th>
                            <th className="py-2.5 pl-4 font-medium text-ink">
                              What Actually Happened &amp; Lesson Earned
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rule/70 text-[13px]">
                          {careerChapters.map((row, idx) => (
                            <tr key={`${row.period}-${idx}`}>
                              <td className="py-3 pr-4 font-mono text-xs text-muted">
                                {row.period}
                              </td>
                              <td className="py-3 px-4 font-medium text-ink">
                                {row.role}
                              </td>
                              <td className="py-3 pl-4 text-ink-soft">
                                <input
                                  type="text"
                                  value={row.lesson}
                                  placeholder="What happened & what did you learn?"
                                  onChange={(e) => {
                                    const next = [...careerChapters];
                                    const target = next[idx];
                                    if (target) {
                                      next[idx] = {
                                        ...target,
                                        lesson: e.target.value,
                                      };
                                      setCareerChapters(next);
                                    }
                                  }}
                                  onBlur={() => persistIdentity()}
                                  className="w-full bg-transparent border-b border-rule/50 focus:border-ink focus:outline-none text-ink-soft"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="pt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={() => switchChapter("voice")}
                    className="text-xs font-medium text-ink hover:text-cobalt"
                  >
                    Next: 02 · Voice Fingerprint (v6) →
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 02: VOICE FINGERPRINT (SCHEMA V6 + EXEMPLARS) */}
            {activePage === "voice" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 02 / 08
                    </div>
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                      Voice Fingerprint (Compiled Spec v6)
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Measured mathematically across your{" "}
                      {ws.brain.analyzedPostsCount} posts &amp; assistant
                      check-ins — defines exact mobile line rhythm, hooks, and
                      rhetorical moves.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-700">
                    schemaVersion: 6 · charactersPerLine: 50
                  </span>
                </div>

                {!hasVoiceFingerprint ? (
                  <div className="rounded-xl border border-rule bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-ink">
                        Your Voice Fingerprint is not calibrated yet
                      </div>
                      <p className="text-xs text-muted mt-1 max-w-xl">
                        Connect your LinkedIn account to analyze your past posts automatically, or paste 1–2 reference posts you wrote below and click &ldquo;Re-compile from exemplars&rdquo;.
                      </p>
                    </div>
                    {!linkedinConnected ? (
                      <a
                        href="/api/linkedin/connect?returnTo=/brain"
                        className="px-4 py-2 bg-linkedin hover:bg-cobalt text-white text-xs font-medium rounded-lg shrink-0 transition-colors"
                      >
                        Connect LinkedIn →
                      </a>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-5">
                      <div className="space-y-3.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Natural Speaking &amp; Writing Calibration
                        </div>
                        <div className="space-y-3 text-xs">
                          <div>
                            <div className="flex justify-between text-ink-soft mb-1">
                              <span>Polished Corporate</span>
                              <span className="font-medium text-ink">
                                Blunt &amp; Conversational (86%)
                              </span>
                            </div>
                            <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                              <div className="h-full bg-cobalt w-[86%]" />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-ink-soft mb-1">
                              <span>Abstract Theory</span>
                              <span className="font-medium text-ink">
                                Concrete Lived Numbers (92%)
                              </span>
                            </div>
                            <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                              <div className="h-full bg-cobalt w-[92%]" />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-ink-soft mb-1">
                              <span>Soft &amp; Neutral</span>
                              <span className="font-medium text-ink">
                                Sharp Point of View (76%)
                              </span>
                            </div>
                            <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                              <div className="h-full bg-cobalt w-[76%]" />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-ink-soft mb-1">
                              <span>Long Dense Essays</span>
                              <span className="font-medium text-ink">
                                Tight Mobile Pacing (88%)
                              </span>
                            </div>
                            <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                              <div className="h-full bg-cobalt w-[88%]" />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Hook &amp; Rhythm Rules (Paired Do / Don&apos;t)
                        </div>
                        <ul className="space-y-2 text-[13px] text-ink-soft">
                          <li>
                            <strong className="text-ink">Do:</strong> Open cold
                            inside the exact scene or claim within 12 words.
                          </li>
                          <li>
                            <strong className="text-ink">Do:</strong> Use natural
                            contractions and concrete digits instead of vague claims.
                          </li>
                          <li>
                            <strong className="text-ink">Do:</strong> Alternate
                            crisp 1-line beats with occasional 2-line nuance blocks.
                          </li>
                          <li>
                            <strong className="text-red-800">Don&apos;t:</strong>{" "}
                            Never open with warm-up throat-clearing or end with engagement bait.
                          </li>
                        </ul>
                      </div>
                    </div>
                  </>
                )}

                {/* Verbatim Reference Exemplar Posts */}
                <div className="pt-6 border-t border-rule space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Gold-Standard Reference Exemplars (Few-Shot Voice Anchors)
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleSaveExemplars}
                      className="text-xs font-medium text-cobalt hover:underline"
                    >
                      Re-compile from exemplars
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[13px]">
                    <div className="p-4 rounded-xl bg-white border border-rule space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-muted font-mono">
                        <span>EXEMPLAR #01</span>
                      </div>
                      <textarea
                        rows={8}
                        value={exemplar1}
                        onChange={(e) => setExemplar1(e.target.value)}
                        onBlur={handleSaveExemplars}
                        placeholder="Paste a real post that represents your voice..."
                        className="w-full text-ink leading-relaxed bg-transparent focus:outline-none resize-none"
                      />
                    </div>
                    <div className="p-4 rounded-xl bg-white border border-rule space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-muted font-mono">
                        <span>EXEMPLAR #02</span>
                      </div>
                      <textarea
                        rows={8}
                        value={exemplar2}
                        onChange={(e) => setExemplar2(e.target.value)}
                        onBlur={handleSaveExemplars}
                        placeholder="Paste a second reference post..."
                        className="w-full text-ink leading-relaxed bg-transparent focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 flex justify-between">
                  <button
                    type="button"
                    onClick={() => switchChapter("identity")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 01 · Identity &amp; Story Arc
                  </button>
                  <button
                    type="button"
                    onClick={() => switchChapter("beliefs")}
                    className="text-xs font-medium text-ink hover:text-cobalt"
                  >
                    Next: 03 · Beliefs &amp; Contrarian Takes →
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 03: BELIEFS, POINT OF VIEW & CONTRARIAN TAKES */}
            {activePage === "beliefs" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                    Page 03 / 08
                  </div>
                  <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                    Beliefs &amp; Contrarian Point of View
                  </h2>
                  <p className="text-xs text-muted mt-1">
                    What gives your posts conviction. Mainstream advice you push
                    back on, paired with the exact stance you&apos;ll stand
                    behind.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Mainstream Consensus vs. My Real Stance
                    </div>
                    <div className="text-xs text-muted mt-0.5">
                      Feeds Contrarian Take posts &amp; Guided AI topic
                      suggestions automatically.
                    </div>
                  </div>

                  <form
                    onSubmit={handleAddTake}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-1"
                  >
                    <input
                      type="text"
                      value={newMyth}
                      onChange={(e) => setNewMyth(e.target.value)}
                      placeholder="Mainstream cliché (e.g., You need 50k followers to book clients)"
                      className="md:col-span-5 clean-input rounded-lg px-3 py-2 text-xs text-ink"
                    />
                    <input
                      type="text"
                      value={newStance}
                      onChange={(e) => setNewStance(e.target.value)}
                      placeholder="My real stance (e.g., 300 right buyers beat 50k passive likes)"
                      className="md:col-span-5 clean-input rounded-lg px-3 py-2 text-xs text-ink"
                    />
                    <button
                      type="submit"
                      disabled={isPending}
                      className="md:col-span-2 px-3 py-2 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      + Add take
                    </button>
                  </form>

                  <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                    {ws.brain.contrarianTakes.length === 0 ? (
                      <div className="py-6 text-center text-xs text-muted">
                        No contrarian takes added yet. Add a mainstream cliché and your real stance above.
                      </div>
                    ) : (
                      ws.brain.contrarianTakes.map((item) => (
                        <div
                          key={item.id}
                          className="py-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                        >
                          <div className="md:col-span-5 text-muted">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-muted block mb-0.5">
                              Mainstream Myth
                            </span>
                            <span>&ldquo;{item.myth}&rdquo;</span>
                          </div>
                          <div className="md:col-span-6 text-ink font-medium">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-cobalt block mb-0.5">
                              My Stance
                            </span>
                            <span>{item.stance}</span>
                          </div>
                          <div className="md:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleRemoveTake(item.id)}
                              className="text-xs text-muted hover:text-red-700"
                              title="Remove take"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Operating Principles */}
                {ws.brain.operatingPrinciples.length > 0 ? (
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Personal Operating Principles (Hills I Stand On)
                    </div>
                    <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                      {ws.brain.operatingPrinciples.map((op) => (
                        <div key={op.title} className="py-2.5">
                          <strong className="text-ink">{op.title}</strong>{" "}
                          <span className="text-ink-soft">{op.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="pt-4 flex justify-between">
                  <button
                    type="button"
                    onClick={() => switchChapter("voice")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 02 · Voice Fingerprint (v6)
                  </button>
                  <button
                    type="button"
                    onClick={() => switchChapter("stories")}
                    className="text-xs font-medium text-ink hover:text-cobalt"
                  >
                    Next: 04 · Story &amp; Proof Vault →
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 04: PERSONAL STORY & LIVED PROOF VAULT */}
            {activePage === "stories" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 04 / 08
                    </div>
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                      Personal Story &amp; Lived Proof Vault
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Your real wins, screw-ups, and customer moments — the AI
                      pulls from here instead of making up fake anecdotes. Tap
                      any story to draft a post immediately.
                    </p>
                  </div>
                </div>

                {/* Live Add Story Form (Zero native select — uses clean pill selector) */}
                <form
                  onSubmit={handleAddStory}
                  className="pb-6 border-b border-rule space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Capture a Real Moment or Win
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {STORY_CATEGORIES.map((cat) => {
                        const active = storyCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setStoryCategory(cat)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                              active
                                ? "bg-cobalt text-white"
                                : "bg-surface text-ink-soft hover:text-ink"
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={storyTitle}
                      onChange={(e) => setStoryTitle(e.target.value)}
                      placeholder="What happened? (e.g., Cut onboarding from 12 fields to 3)"
                      className="md:col-span-5 clean-input rounded-lg px-3 py-2 text-xs text-ink"
                    />
                    <input
                      type="text"
                      value={storyDetail}
                      onChange={(e) => setStoryDetail(e.target.value)}
                      placeholder="Concrete number / detail (e.g., Activation jumped +44%)"
                      className="md:col-span-3 clean-input rounded-lg px-3 py-2 text-xs text-ink"
                    />
                    <input
                      type="text"
                      value={storyLesson}
                      onChange={(e) => setStoryLesson(e.target.value)}
                      placeholder="Takeaway lesson..."
                      className="md:col-span-2 clean-input rounded-lg px-3 py-2 text-xs text-ink"
                    />
                    <button
                      type="submit"
                      disabled={isPending}
                      className="md:col-span-2 px-3 py-2 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      + Save story
                    </button>
                  </div>
                </form>

                {/* Dynamic Story Bank */}
                <div className="divide-y divide-rule/70 border-b border-rule">
                  {ws.brain.stories.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted">
                      No stories saved yet. Capture a real call moment, win, or mistake above — or share one during a quick Calling Assistant check-in.
                    </div>
                  ) : (
                    ws.brain.stories.map((story) => (
                      <div
                        key={story.id}
                        className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-surface text-[10.5px] font-medium text-ink">
                              {story.category}
                            </span>
                            <span className="font-mono text-xs font-semibold text-emerald-700">
                              {story.detail}
                            </span>
                          </div>
                          <div className="text-[13.5px] font-semibold text-ink">
                            {story.title}
                          </div>
                          <div className="text-xs text-ink-soft">
                            Lesson: {story.lesson}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleDraftFromStory(story.id)}
                          className="px-3.5 py-1.5 rounded-full border border-rule bg-white hover:border-ink text-xs font-medium text-ink shrink-0 transition-colors"
                        >
                          Draft post →
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-4 flex justify-between">
                  <button
                    type="button"
                    onClick={() => switchChapter("beliefs")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 03 · Beliefs &amp; Contrarian
                  </button>
                  <button
                    type="button"
                    onClick={() => switchChapter("pillars")}
                    className="text-xs font-medium text-ink hover:text-cobalt"
                  >
                    Next: 05 · Pillars &amp; My Readers →
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 05: CONTENT PILLARS & MY READERS */}
            {activePage === "pillars" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                    Page 05 / 08
                  </div>
                  <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                    Content Pillars &amp; My Readers
                  </h2>
                  <p className="text-xs text-muted mt-1">
                    The 4 personal themes you want to own on LinkedIn and the
                    exact people you want reading, saving, and replying to you.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    My Personal Content Pillars
                  </div>
                  {ws.brain.pillars.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted border-y border-rule">
                      No custom pillars configured yet. Your active LinkedIn goals ({ws.brain.activeGoals.join(", ") || "none set"}) guide post themes automatically.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                      {ws.brain.pillars.map((pillar) => (
                        <div
                          key={pillar.code}
                          className="space-y-2 pb-4 border-b border-rule/70"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-ink">
                              {pillar.code} · {pillar.title}
                            </span>
                            <span className="font-mono text-xs text-cobalt font-semibold">
                              {pillar.weightPct}%
                            </span>
                          </div>
                          <div className="h-1 bg-surface rounded-full overflow-hidden">
                            <div
                              className="h-full bg-cobalt"
                              style={{ width: `${pillar.weightPct}%` }}
                            />
                          </div>
                          <textarea
                            rows={2}
                            defaultValue={pillar.description}
                            onBlur={(e) =>
                              handleUpdatePillar(pillar.code, e.target.value)
                            }
                            className="w-full text-[13px] text-ink-soft leading-relaxed bg-transparent focus:outline-none focus:border-b focus:border-ink resize-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {ws.brain.activeGoals.length > 0 ? (
                  <div className="pt-4 border-t border-rule space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Active LinkedIn Goals
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ws.brain.activeGoals.map((goal) => (
                        <span
                          key={goal}
                          className="px-2.5 py-1 rounded-full bg-surface border border-rule text-xs text-ink"
                        >
                          {goal}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="pt-4 flex justify-between">
                  <button
                    type="button"
                    onClick={() => switchChapter("stories")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 04 · Story &amp; Proof Vault
                  </button>
                  <button
                    type="button"
                    onClick={() => switchChapter("guardrails")}
                    className="text-xs font-medium text-ink hover:text-cobalt"
                  >
                    Next: 06 · Hard Guardrails →
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 06: HARD GUARDRAILS ("NOT FOR ME") & PERSONAL LEXICON */}
            {activePage === "guardrails" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                    Page 06 / 08
                  </div>
                  <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                    Hard Guardrails (&ldquo;Not For Me&rdquo;)
                  </h2>
                  <p className="text-xs text-muted mt-1">
                    Deterministic anti-slop rules enforced mechanically on every
                    single draft — across Guided AI, Manual linter, Calling
                    Assistant, and Claude MCP.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Deterministic Writing Constraints (Toggle Live)
                  </div>
                  <div className="divide-y divide-rule/70 border-y border-rule">
                    {ws.brain.hardRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="text-[13px] font-semibold text-ink">
                            {rule.label}
                          </div>
                          <div className="text-xs text-muted mt-0.5">
                            {rule.desc}
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rule.active}
                          onClick={() => handleToggleRule(rule.id)}
                          className={`toggle-track shrink-0 ${
                            rule.active ? "on" : ""
                          }`}
                        >
                          <span className="toggle-thumb" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-6 border-t border-rule grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                      Banned Phrases &amp; AI Clichés
                    </div>
                    <form onSubmit={handleAddBanned} className="flex gap-2">
                      <input
                        type="text"
                        value={newBannedPhrase}
                        onChange={(e) => setNewBannedPhrase(e.target.value)}
                        placeholder="Ban a cringe word or phrase..."
                        className="clean-input flex-1 rounded-lg px-3 py-1.5 text-xs text-ink"
                      />
                      <button
                        type="submit"
                        disabled={isPending}
                        className="px-3 py-1.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg"
                      >
                        + Ban
                      </button>
                    </form>
                    <div className="flex flex-wrap gap-1.5">
                      {ws.brain.bannedPhrases.map((phrase) => (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => handleRemoveBanned(phrase)}
                          className="px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-800 text-xs hover:bg-red-100 transition-colors"
                          title="Click to remove"
                        >
                          ✕ {phrase}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                      Phrases &amp; Idioms That Naturally Sound Like Me
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ws.brain.naturalIdioms.map((idiom) => (
                        <span
                          key={idiom}
                          className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs"
                        >
                          {idiom}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs text-muted leading-relaxed pt-1">
                      Used sparingly when natural — never forced into every
                      post.
                    </p>
                  </div>
                </div>

                <div className="pt-4 flex justify-between">
                  <button
                    type="button"
                    onClick={() => switchChapter("pillars")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 05 · Pillars &amp; My Readers
                  </button>
                  <button
                    type="button"
                    onClick={() => switchChapter("notes")}
                    className="text-xs font-medium text-ink hover:text-cobalt"
                  >
                    Next: 07 · Notes &amp; Sources (.md) →
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 07: PERSONAL NOTES & MEMORY FILES (.MD) */}
            {activePage === "notes" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 07 / 08
                    </div>
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                      Personal Notes &amp; Memory Files (.md)
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Inspectable Markdown memory injected directly into your AI
                      Co-Writer and Free Remote MCP server — zero hidden
                      black-box prompts.
                    </p>
                  </div>
                  <form
                    onSubmit={handleCreateMemoryFile}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={newMdPath}
                      onChange={(e) => setNewMdPath(e.target.value)}
                      placeholder="notes/new-topic.md"
                      className="clean-input rounded-lg px-2.5 py-1.5 text-xs font-mono w-44 text-ink"
                    />
                    <button
                      type="submit"
                      disabled={isPending}
                      className="px-3 py-1.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg"
                    >
                      + New file
                    </button>
                  </form>
                </div>

                <div className="bg-white border border-rule rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[380px]">
                  <div className="md:col-span-4 border-r border-rule bg-sidebar/60 p-3 space-y-1">
                    {Object.keys(ws.brain.memoryFiles).map((fileKey) => {
                      const active = fileKey === activeMemoryFile;
                      return (
                        <button
                          key={fileKey}
                          type="button"
                          onClick={() => handleSelectMemoryFile(fileKey)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg font-mono text-xs transition-colors ${
                            active
                              ? "bg-white border border-rule font-semibold text-ink shadow-xs"
                              : "text-ink-soft hover:bg-surface/60 hover:text-ink"
                          }`}
                        >
                          {fileKey}
                        </button>
                      );
                    })}
                  </div>
                  <div className="md:col-span-8 p-5 flex flex-col">
                    <div className="flex items-center justify-between pb-3 mb-3 border-b border-rule">
                      <span className="font-mono text-xs font-medium text-ink">
                        {activeMemoryFile}
                      </span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleSaveMemoryFile}
                        className="px-3 py-1 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                      >
                        Save file
                      </button>
                    </div>
                    <textarea
                      value={memoryContent}
                      onChange={(e) => setMemoryContent(e.target.value)}
                      className="flex-1 w-full min-h-[280px] font-mono text-xs leading-relaxed text-ink focus:outline-none resize-none bg-transparent"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-rule space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Live Memory Inputs Syncing Into My Brain
                  </div>
                  <div className="divide-y divide-rule/70 border-y border-rule text-xs">
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        LinkedIn Post History (Official bundle.social Sync)
                      </span>
                      <span className="font-mono text-muted">
                        {linkedinConnected
                          ? `${ws.brain.analyzedPostsCount} posts analyzed`
                          : "Not connected"}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        Saved Stories &amp; Proof Vault
                      </span>
                      <span className="font-mono text-muted">
                        {ws.brain.stories.length} stories saved
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        Personal Markdown Memory Files
                      </span>
                      <span className="font-mono text-muted">
                        {Object.keys(ws.brain.memoryFiles).length} files
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        Performance Learning Loop (analytics/what-works.md)
                      </span>
                      <span className="font-mono text-muted">
                        {ws.brain.performanceMemory?.enabled === false
                          ? "Paused"
                          : (ws.brain.performanceMemory?.evaluatedPostsCount ?? 0) > 0
                            ? `Active · ${ws.brain.performanceMemory?.evaluatedPostsCount} posts learned`
                            : "Awaiting synced posts"}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        MCP External Read/Write Access (Claude / ChatGPT)
                      </span>
                      <span className="font-mono text-emerald-700">
                        Ready · OAuth PKCE
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 flex justify-between">
                  <button
                    type="button"
                    onClick={() => switchChapter("guardrails")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 06 · Hard Guardrails
                  </button>
                  <button
                    type="button"
                    onClick={() => switchChapter("performance")}
                    className="text-xs font-medium text-ink hover:text-cobalt"
                  >
                    Next: 08 · Performance Loop →
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 08: PERFORMANCE LEARNING LOOP (ANALYTICS -> PERSONAL BRAIN) */}
            {activePage === "performance" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 08 / 08
                    </div>
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                      Performance Learning Loop
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Automatically compares your synced LinkedIn post analytics
                      against your published drafts and feeds what works back
                      into your Co-Writer, Idea Engine, and Visual Format
                      selector.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isPending || perfLearnProgress.isRunning}
                      onClick={handleRefreshPerformanceMemory}
                      className="px-3 py-1.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-75 inline-flex items-center gap-1.5"
                    >
                      {perfLearnProgress.isRunning ? (
                        <>
                          <CircularProgressSpinner
                            percent={perfLearnProgress.progress.percent}
                            size="xs"
                            tone="light"
                          />
                          <span>Analyzing…</span>
                        </>
                      ) : (
                        "Analyze performance now"
                      )}
                    </button>
                  </div>
                </div>

                {/* Live Master Switch */}
                <div className="py-4 px-5 rounded-xl bg-white border border-rule flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] font-semibold text-ink">
                      Auto-tune posts, ideas &amp; visual format from LinkedIn
                      analytics
                    </div>
                    <div className="text-xs text-muted mt-0.5">
                      When on, winning hook patterns, resonant topics, and
                      format lift automatically guide new drafts and
                      analytics/what-works.md.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ws.brain.performanceMemory?.enabled ?? true}
                    disabled={isPending}
                    onClick={handleTogglePerformanceLearning}
                    className={`toggle-track shrink-0 ${
                      (ws.brain.performanceMemory?.enabled ?? true) ? "on" : ""
                    }`}
                  >
                    <span className="toggle-thumb" />
                  </button>
                </div>

                {!ws.brain.performanceMemory ||
                ws.brain.performanceMemory.evaluatedPostsCount === 0 ? (
                  <div className="rounded-xl border border-rule bg-white p-7 space-y-3">
                    <div className="text-sm font-semibold text-ink">
                      No post performance learned yet
                    </div>
                    <p className="text-xs text-muted leading-relaxed max-w-2xl">
                      Once your LinkedIn posts have synced metrics (impressions,
                      likes, comments, or reposts), BrandToPost evaluates your
                      top outliers against your personal baseline, identifies
                      which visual formats and post types resonate most, and
                      surfaces every learned rule right here for your review.
                    </p>
                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={isPending || perfLearnProgress.isRunning}
                        onClick={handleRefreshPerformanceMemory}
                        className="px-3.5 py-2 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                      >
                        Run first performance analysis
                      </button>
                      <Link
                        href="/analytics"
                        className="text-xs font-medium text-ink-soft hover:text-ink"
                      >
                        Open LinkedIn Analytics →
                      </Link>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* KPI Strip */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x divide-rule pb-6 border-b border-rule">
                      <div className="lg:pr-6">
                        <div className="text-[11px] font-medium text-muted uppercase tracking-wider">
                          Posts Evaluated
                        </div>
                        <div className="font-mono text-2xl font-semibold text-ink mt-1">
                          {ws.brain.performanceMemory.evaluatedPostsCount}
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          {ws.brain.performanceMemory.appMatchedPostsCount}{" "}
                          matched to app drafts
                        </div>
                      </div>
                      <div className="lg:px-6">
                        <div className="text-[11px] font-medium text-muted uppercase tracking-wider">
                          Winning Visual Format
                        </div>
                        <div className="font-mono text-xl font-semibold text-ink mt-1">
                          {ws.brain.performanceMemory.bestVisualFormat ===
                          "pdf_deck"
                            ? "Multi-Slide PDF"
                            : ws.brain.performanceMemory.bestVisualFormat ===
                                "single"
                              ? "Single Visual"
                              : ws.brain.performanceMemory.bestVisualFormat ===
                                  "none"
                                ? "Text-Only"
                                : "Balanced"}
                        </div>
                        <div className="text-xs text-emerald-700 font-medium mt-0.5">
                          {ws.brain.performanceMemory.bestFormatMultiplier &&
                          ws.brain.performanceMemory.bestFormatMultiplier > 1
                            ? `${ws.brain.performanceMemory.bestFormatMultiplier.toFixed(1)}× format lift`
                            : "Guiding Auto format"}
                        </div>
                      </div>
                      <div className="lg:px-6">
                        <div className="text-[11px] font-medium text-muted uppercase tracking-wider">
                          Top Post Types
                        </div>
                        <div className="font-mono text-xl font-semibold text-ink mt-1 capitalize">
                          {ws.brain.performanceMemory.bestPostTypes.length > 0
                            ? ws.brain.performanceMemory.bestPostTypes.join(
                                ", "
                              )
                            : "Balanced"}
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          Weighted in Idea Engine
                        </div>
                      </div>
                      <div className="lg:pl-6">
                        <div className="text-[11px] font-medium text-muted uppercase tracking-wider">
                          Personal Baseline
                        </div>
                        <div className="font-mono text-2xl font-semibold text-ink mt-1">
                          {ws.brain.performanceMemory.baselineScore.toLocaleString()}
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          Composite reach + engagement
                        </div>
                      </div>
                    </div>

                    {/* Summary Takeaway */}
                    <div className="p-4 rounded-xl bg-surface/70 border border-rule flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-cobalt">
                          Distilled System Takeaway
                        </div>
                        <p className="text-[13.5px] font-medium text-ink leading-relaxed">
                          {ws.brain.performanceMemory.summaryTakeaway}
                        </p>
                      </div>
                      {ws.brain.performanceMemory.lastLearnedAtIso && (
                        <span className="font-mono text-[10.5px] text-muted shrink-0">
                          Updated{" "}
                          {new Date(
                            ws.brain.performanceMemory.lastLearnedAtIso
                          ).toLocaleDateString("en-US", {
                            month: "short",
                            day: "2-digit",
                          })}
                        </span>
                      )}
                    </div>

                    {/* 2-Column Learned Rules */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                          Winning Hook &amp; Writing Patterns (Active)
                        </div>
                        {ws.brain.performanceMemory.winningHookPatterns
                          .length === 0 ? (
                          <p className="text-xs text-muted">
                            All learned winning patterns were dismissed. Click
                            &ldquo;Analyze performance now&rdquo; after more
                            posts sync.
                          </p>
                        ) : (
                          <div className="divide-y divide-rule/70 border-y border-rule">
                            {ws.brain.performanceMemory.winningHookPatterns.map(
                              (pattern) => (
                                <div
                                  key={pattern}
                                  className="py-2.5 flex items-start justify-between gap-3 text-[13px]"
                                >
                                  <span className="text-ink leading-relaxed">
                                    {pattern}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() =>
                                      handleDismissPerformancePattern(pattern)
                                    }
                                    className="text-xs text-muted hover:text-red-700 shrink-0"
                                    title="Dismiss learned rule"
                                  >
                                    ✕
                                  </button>
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </div>

                      <div className="space-y-5">
                        <div className="space-y-3">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                            Patterns That Underperformed (Avoided)
                          </div>
                          {ws.brain.performanceMemory.underperformingPatterns
                            .length === 0 ? (
                            <p className="text-xs text-muted">
                              Needs at least 3 mature posts (&ge;24h old) with
                              clear variance before flagging underperforming
                              patterns.
                            </p>
                          ) : (
                            <div className="divide-y divide-rule/70 border-y border-rule">
                              {ws.brain.performanceMemory.underperformingPatterns.map(
                                (pattern) => (
                                  <div
                                    key={pattern}
                                    className="py-2.5 flex items-start justify-between gap-3 text-[13px]"
                                  >
                                    <span className="text-ink-soft leading-relaxed">
                                      {pattern}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() =>
                                        handleDismissPerformancePattern(pattern)
                                      }
                                      className="text-xs text-muted hover:text-red-700 shrink-0"
                                      title="Dismiss learned rule"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          )}
                        </div>

                        {ws.brain.performanceMemory.resonantTopics.length >
                          0 && (
                          <div className="space-y-2.5">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Resonant Topics &amp; Angles
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {ws.brain.performanceMemory.resonantTopics.map(
                                (topic) => (
                                  <span
                                    key={topic}
                                    className="px-2.5 py-1 rounded-full bg-surface border border-rule text-xs text-ink"
                                  >
                                    {topic}
                                  </span>
                                )
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Top Outliers Feeding Your System */}
                    {ws.brain.performanceMemory.topOutliers.length > 0 && (
                      <div className="pt-4 border-t border-rule space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Top Outlier Posts Feeding Your System
                        </div>
                        <div className="divide-y divide-rule/70 border-y border-rule">
                          {ws.brain.performanceMemory.topOutliers.map((row) => (
                            <div
                              key={row.externalPostId}
                              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-[11px] font-semibold text-emerald-700">
                                    {row.outlier.toFixed(1)}× outlier
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-surface text-[10.5px] font-medium text-ink">
                                    {row.format}
                                  </span>
                                  {row.postType && (
                                    <span className="font-mono text-[10.5px] text-muted uppercase">
                                      {row.postType}
                                    </span>
                                  )}
                                  <span className="font-mono text-[11px] text-muted">
                                    {row.impressions > 0
                                      ? `${row.impressions.toLocaleString()} views · `
                                      : ""}
                                    {row.likes} likes · {row.comments} comments
                                  </span>
                                </div>
                                <div className="text-[13.5px] font-medium text-ink">
                                  {row.hook}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  handlePromoteOutlierExemplar(
                                    row.externalPostId
                                  )
                                }
                                className="px-3 py-1.5 rounded-full border border-rule bg-white hover:border-ink text-xs font-medium text-ink shrink-0 transition-colors"
                              >
                                Pin as Voice Exemplar
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="pt-4 flex justify-start">
                  <button
                    type="button"
                    onClick={() => switchChapter("notes")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 07 · Notes &amp; Sources (.md)
                  </button>
                </div>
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
