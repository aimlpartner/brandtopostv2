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
  addBannedPhraseAction,
  addBrainStoryAction,
  addContrarianTakeAction,
  draftPostFromStoryAction,
  getWorkspaceCoreStateAction,
  removeBannedPhraseAction,
  removeContrarianTakeAction,
  syncLinkedInBrainAction,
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
  | "notes";

const BRAIN_CHAPTERS: Array<{ key: BrainChapterKey; label: string }> = [
  { key: "identity", label: "01 · Identity & Story Arc" },
  { key: "voice", label: "02 · Voice Fingerprint (v6)" },
  { key: "beliefs", label: "03 · Beliefs & Contrarian" },
  { key: "stories", label: "04 · Story & Proof Vault" },
  { key: "pillars", label: "05 · Pillars & My Readers" },
  { key: "guardrails", label: "06 · Hard Guardrails" },
  { key: "notes", label: "07 · Notes & Sources (.md)" },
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
}: {
  initialState: WorkspaceCoreState;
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

  const handleSyncLinkedIn = () => {
    startTransition(async () => {
      const updated = await syncLinkedInBrainAction();
      setWs(updated);
      showToast(
        `Synced ${updated.brain.analyzedPostsCount} LinkedIn posts & refreshed Voice Fingerprint (v6)`
      );
    });
  };

  const activeRulesCount = ws.brain.hardRules.filter((r) => r.active).length;

  return (
    <section className="flex flex-col h-full overflow-hidden relative">
      <header className="h-14 px-7 border-b border-rule bg-paper flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-[15px] font-semibold text-ink shrink-0">
            My Brain
          </h1>
          <span className="text-xs text-muted truncate">
            {ws.brain.displayName} · {ws.brain.analyzedPostsCount} LinkedIn
            posts analyzed · 7 chapters · Always active (works with or without a
            brand)
          </span>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/voice"
            className="px-3 py-1.5 bg-paper border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors"
          >
            Update via voice
          </Link>
          <button
            type="button"
            disabled={isPending}
            onClick={handleSyncLinkedIn}
            className="px-3 py-1.5 bg-white border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors disabled:opacity-60"
          >
            Sync LinkedIn posts
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Inner Personal Brain Chapter Rail (232px) */}
        <aside className="w-[232px] shrink-0 border-r border-rule bg-paper p-4 overflow-y-auto flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-rule">
              <div className="relative shrink-0">
                <img
                  src={ws.brain.avatarUrl}
                  alt={ws.brain.displayName}
                  className="w-9 h-9 rounded-full object-cover bg-surface border border-rule"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white flex items-center justify-center shadow-sm">
                  <svg
                    className="w-3 h-3 text-linkedin"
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
                  Personal DNA: 96%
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
          className="flex-1 overflow-y-auto px-8 py-7 bg-paper"
        >
          <div className="max-w-5xl space-y-8">
            {/* PAGE 01: IDENTITY, LINKEDIN PROFILE & CAREER STORY ARC */}
            {activePage === "identity" && (
              <div className="space-y-8">
                <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 01 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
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
                      className="px-3 py-1 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
                    >
                      Save identity
                    </button>
                  </div>
                </div>

                {/* Profile Snapshot Row */}
                <div className="pb-6 border-b border-rule flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <img
                      src={ws.brain.avatarUrl}
                      alt={displayName}
                      className="w-14 h-14 rounded-full object-cover border border-rule shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          onBlur={() => persistIdentity()}
                          className="text-base font-semibold text-ink bg-transparent border-b border-transparent focus:border-ink focus:outline-none"
                        />
                        <span className="font-mono text-[11px] text-muted">
                          linkedin.com/in/{ws.brain.linkedinSlug}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                        onBlur={() => persistIdentity()}
                        className="w-full text-[13px] text-ink-soft bg-transparent border-b border-transparent focus:border-ink focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs shrink-0">
                    <div>
                      <span className="text-muted">Archetype:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.archetype}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted">Language:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.language}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted">Location:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.location}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted">Cadence:</span>{" "}
                      <span className="font-medium text-ink">
                        {ws.brain.cadence}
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
                      className="w-full text-[13.5px] text-ink leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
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
                      className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Earned Credentials &amp; Scar Tissue (Why People Listen)
                    </div>
                    <ul className="space-y-1.5 text-[13px] text-ink-soft">
                      {credentials.map((cred, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-muted pt-0.5">•</span>
                          <input
                            type="text"
                            value={cred}
                            onChange={(e) => {
                              const next = [...credentials];
                              next[idx] = e.target.value;
                              setCredentials(next);
                            }}
                            onBlur={() => persistIdentity()}
                            className="w-full bg-transparent border-b border-transparent focus:border-ink focus:outline-none text-ink-soft"
                          />
                        </li>
                      ))}
                    </ul>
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
                                ? "bg-ink text-paper border-ink"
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
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Career Chapters &amp; Turning Points (AI Story Context)
                  </div>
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
                                className="w-full bg-transparent border-b border-transparent focus:border-ink focus:outline-none text-ink-soft"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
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
                      Page 02 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                      Voice Fingerprint (Compiled Spec v6)
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Measured mathematically across your{" "}
                      {ws.brain.analyzedPostsCount} LinkedIn posts &amp; voice
                      interviews — defines exact mobile line rhythm, hooks, and
                      rhetorical moves.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-700">
                    schemaVersion: 6 · charactersPerLine: 50
                  </span>
                </div>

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
                          <div className="h-full bg-ink w-[86%]" />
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
                          <div className="h-full bg-ink w-[92%]" />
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
                          <div className="h-full bg-ink w-[76%]" />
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
                          <div className="h-full bg-ink w-[88%]" />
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
                        contractions (&ldquo;don&apos;t&rdquo;,
                        &ldquo;we&apos;re&rdquo;, &ldquo;isn&apos;t&rdquo;) and
                        digits (6, 31%, 180ms).
                      </li>
                      <li>
                        <strong className="text-ink">Do:</strong> Alternate
                        crisp 1-line beats with occasional 2-line nuance blocks.
                      </li>
                      <li>
                        <strong className="text-red-800">Don&apos;t:</strong>{" "}
                        Never open with warm-up throat-clearing (&ldquo;Last
                        week I was thinking about...&rdquo;).
                      </li>
                      <li>
                        <strong className="text-red-800">Don&apos;t:</strong>{" "}
                        Never end with engagement-bait (&ldquo;Agree? Drop a
                        comment below!&rdquo;).
                      </li>
                    </ul>
                  </div>
                </div>

                {/* Quantitative Mobile Layout Spec Table */}
                <div className="pt-6 border-t border-rule space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Quantitative LinkedIn Mobile Layout Signature (50 chars /
                    mobile line)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-rule text-muted">
                          <th className="py-2 pr-4 font-medium">Dimension</th>
                          <th className="py-2 px-3 font-medium">Min</th>
                          <th className="py-2 px-3 font-medium text-ink">
                            Typical Avg
                          </th>
                          <th className="py-2 px-3 font-medium">Max</th>
                          <th className="py-2 pl-4 font-medium">
                            Structural Behavior
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule/70 text-[13px]">
                        <tr>
                          <td className="py-2.5 pr-4 font-medium text-ink">
                            Post Length (chars)
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-muted">
                            540
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs font-semibold text-ink">
                            780
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-muted">
                            1,040
                          </td>
                          <td className="py-2.5 pl-4 text-ink-soft">
                            Tight operator breakdowns — zero filler padding
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-medium text-ink">
                            Paragraph Blocks
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-muted">
                            6
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs font-semibold text-ink">
                            9
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-muted">
                            13
                          </td>
                          <td className="py-2.5 pl-4 text-ink-soft">
                            Consistent empty-line rhythm between ideas
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-medium text-ink">
                            Opening Hook Block
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-muted">
                            38 ch
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs font-semibold text-ink">
                            52 ch (1–2 lines)
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-muted">
                            74 ch
                          </td>
                          <td className="py-2.5 pl-4 text-ink-soft">
                            Always fits cleanly above LinkedIn&apos;s
                            &ldquo;...more&rdquo; fold
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-medium text-ink">
                            Prose Line Split
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-ink">
                            1-line: 62%
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-ink">
                            2-line: 29%
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-muted">
                            3+ line: 9%
                          </td>
                          <td className="py-2.5 pl-4 text-ink-soft">
                            Punchy rhythm; never dense 5-line walls of text
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2.5 pr-4 font-medium text-ink">
                            Formatting Signals
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-ink">
                            Lists: 44%
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-emerald-700">
                            Emojis: 0%
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-emerald-700">
                            Em dashes: 0%
                          </td>
                          <td className="py-2.5 pl-4 text-ink-soft">
                            Clean numbered lists (1. 2. 3.) — never rocket icons
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Signature Rhetorical Moves */}
                <div className="pt-6 border-t border-rule space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    My Signature Rhetorical Moves
                  </div>
                  <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                    <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                      <div className="md:col-span-3 font-semibold text-ink">
                        Myth → Metric Flip
                      </div>
                      <div className="md:col-span-3 text-muted text-xs pt-0.5">
                        Contrarian takes
                      </div>
                      <div className="md:col-span-6 text-ink-soft">
                        State the mainstream advice in line 1, then immediately
                        counter it with a real observed number on line 2.
                      </div>
                    </div>
                    <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                      <div className="md:col-span-3 font-semibold text-ink">
                        Cold Room Scene Drop
                      </div>
                      <div className="md:col-span-3 text-muted text-xs pt-0.5">
                        Call &amp; work stories
                      </div>
                      <div className="md:col-span-6 text-ink-soft">
                        Start directly inside a real moment (&ldquo;A founder
                        showed me 14 untouched drafts...&rdquo;) with zero
                        preamble.
                      </div>
                    </div>
                    <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                      <div className="md:col-span-3 font-semibold text-ink">
                        Unsexy 3-Step Fix
                      </div>
                      <div className="md:col-span-3 text-muted text-xs pt-0.5">
                        Tactical breakdowns
                      </div>
                      <div className="md:col-span-6 text-ink-soft">
                        Name the bottleneck clearly → 3 tight numbered actions →
                        end on the underlying engineering/GTM principle.
                      </div>
                    </div>
                    <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                      <div className="md:col-span-3 font-semibold text-ink">
                        Quiet Principle Close
                      </div>
                      <div className="md:col-span-3 text-muted text-xs pt-0.5">
                        All post endings
                      </div>
                      <div className="md:col-span-6 text-ink-soft">
                        Close with one clean, quotable sentence that respects
                        the reader&apos;s intelligence — no begging for
                        comments.
                      </div>
                    </div>
                  </div>
                </div>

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
                        <span>EXEMPLAR #01 · CONTRARIAN</span>
                        <span className="text-emerald-700">4.2× outlier</span>
                      </div>
                      <textarea
                        rows={8}
                        value={exemplar1}
                        onChange={(e) => setExemplar1(e.target.value)}
                        onBlur={handleSaveExemplars}
                        className="w-full text-ink leading-relaxed bg-transparent focus:outline-none resize-none"
                      />
                    </div>
                    <div className="p-4 rounded-xl bg-white border border-rule space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-muted font-mono">
                        <span>EXEMPLAR #02 · TACTICAL HOW-TO</span>
                        <span className="text-emerald-700">3.4× outlier</span>
                      </div>
                      <textarea
                        rows={8}
                        value={exemplar2}
                        onChange={(e) => setExemplar2(e.target.value)}
                        onBlur={handleSaveExemplars}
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
                    Page 03 / 07
                  </div>
                  <h2 className="serif-display text-3xl font-medium text-ink mt-1">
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
                      className="md:col-span-2 px-3 py-2 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
                    >
                      + Add take
                    </button>
                  </form>

                  <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                    {ws.brain.contrarianTakes.map((item) => (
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
                    ))}
                  </div>
                </div>

                {/* Operating Principles */}
                <div className="pt-6 border-t border-rule grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-3">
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

                  <div className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                      Topics I Refuse to Touch
                    </div>
                    <ul className="space-y-2 text-[13px] text-ink-soft">
                      <li>
                        <strong className="text-ink">
                          ✕ Outrage &amp; culture-war politics
                        </strong>{" "}
                        — Zero relevance to building great work or products.
                      </li>
                      <li>
                        <strong className="text-ink">
                          ✕ Performative hustle theater
                        </strong>{" "}
                        — No 4 AM ice-bath morning routines or fake grindset
                        quotes.
                      </li>
                      <li>
                        <strong className="text-ink">
                          ✕ Vague-posting about teammates or clients
                        </strong>{" "}
                        — Never punch down or subtweet unnamed people.
                      </li>
                      <li>
                        <strong className="text-ink">
                          ✕ Hollow &ldquo;I&apos;m humbled to share&rdquo;
                          humblebrags
                        </strong>{" "}
                        — Share actual results plainly or don&apos;t post them.
                      </li>
                    </ul>
                  </div>
                </div>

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
                      Page 04 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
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
                                ? "bg-ink text-paper"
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
                      className="md:col-span-2 px-3 py-2 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
                    >
                      + Save story
                    </button>
                  </div>
                </form>

                {/* Dynamic Story Bank */}
                <div className="divide-y divide-rule/70 border-b border-rule">
                  {ws.brain.stories.map((story) => (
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
                  ))}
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
                    Page 05 / 07
                  </div>
                  <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                    Content Pillars &amp; My Readers
                  </h2>
                  <p className="text-xs text-muted mt-1">
                    The 4 personal themes you want to own on LinkedIn and the
                    exact people you want reading, saving, and replying to you.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    My 4 Personal Content Pillars (Target Weekly Mix)
                  </div>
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
                            className="h-full bg-ink"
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
                </div>

                {/* Who I Write For */}
                <div className="pt-4 border-t border-rule space-y-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Who I Write For (My Core Readers)
                  </div>
                  <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                    <div className="py-4 grid grid-cols-1 md:grid-cols-12 gap-4">
                      <div className="md:col-span-4">
                        <div className="font-semibold text-ink">
                          Early-Stage Founders &amp; Solo Builders
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          Pre-seed to Series A · Bootstrapped
                        </div>
                      </div>
                      <div className="md:col-span-4 text-ink-soft">
                        <strong className="text-ink">
                          What makes them bookmark:
                        </strong>{" "}
                        Honest before/after numbers, real teardowns, and
                        shortcuts that save weeks of trial-and-error.
                      </div>
                      <div className="md:col-span-4 text-ink-soft">
                        <strong className="text-ink">
                          What makes them DM:
                        </strong>{" "}
                        Seeing a problem they hit this exact week explained more
                        clearly than they could explain it themselves.
                      </div>
                    </div>
                    <div className="py-4 grid grid-cols-1 md:grid-cols-12 gap-4">
                      <div className="md:col-span-4">
                        <div className="font-semibold text-ink">
                          Product, Engineering &amp; GTM Leads
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          Hands-on ICs &amp; Heads of function
                        </div>
                      </div>
                      <div className="md:col-span-4 text-ink-soft">
                        <strong className="text-ink">
                          What makes them bookmark:
                        </strong>{" "}
                        Concrete engineering or conversion workflows they can
                        apply to their own sprint tomorrow morning.
                      </div>
                      <div className="md:col-span-4 text-ink-soft">
                        <strong className="text-ink">
                          What makes them DM:
                        </strong>{" "}
                        Comparing playbooks, asking follow-up questions on
                        architecture, or exploring collaboration.
                      </div>
                    </div>
                    <div className="py-4 grid grid-cols-1 md:grid-cols-12 gap-4">
                      <div className="md:col-span-4">
                        <div className="font-semibold text-ink">
                          Independent Consultants &amp; Operators
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          Fractional execs · Solo advisors
                        </div>
                      </div>
                      <div className="md:col-span-4 text-ink-soft">
                        <strong className="text-ink">
                          What makes them bookmark:
                        </strong>{" "}
                        Clear positioning frameworks and anti-slop writing
                        habits that attract warm retainers.
                      </div>
                      <div className="md:col-span-4 text-ink-soft">
                        <strong className="text-ink">
                          What makes them DM:
                        </strong>{" "}
                        Respecting the craft — reaching out for partnerships,
                        referrals, or tool recommendations.
                      </div>
                    </div>
                  </div>
                </div>

                {/* Personal Anti-Audience */}
                <div className="pt-4 border-t border-rule space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                    ✕ Who I Explicitly Do NOT Write For
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] text-ink-soft">
                    <div className="py-2 border-b border-rule/70">
                      <strong className="text-ink">
                        ✕ Engagement-Pod Chasers
                      </strong>{" "}
                      — Never optimizing for reciprocal &ldquo;Great
                      post!&rdquo; comments.
                    </div>
                    <div className="py-2 border-b border-rule/70">
                      <strong className="text-ink">
                        ✕ Viral Template Collectors
                      </strong>{" "}
                      — Never pandering to &ldquo;Comment PLAYBOOK to get my
                      PDF&rdquo; crowds.
                    </div>
                    <div className="py-2 border-b border-rule/70">
                      <strong className="text-ink">
                        ✕ Corporate Buzzword Committees
                      </strong>{" "}
                      — Never watering down clear opinions to appease everyone.
                    </div>
                    <div className="py-2 border-b border-rule/70">
                      <strong className="text-ink">
                        ✕ Passive Doom-Scrollers
                      </strong>{" "}
                      — Writing for practitioners who build and decide, not
                      entertainment likes.
                    </div>
                  </div>
                </div>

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
                    Page 06 / 07
                  </div>
                  <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                    Hard Guardrails (&ldquo;Not For Me&rdquo;)
                  </h2>
                  <p className="text-xs text-muted mt-1">
                    Deterministic anti-slop rules enforced mechanically on every
                    single draft — across Guided AI, Manual linter, Voice
                    Capture, and MCP.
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
                        className="px-3 py-1.5 bg-ink text-paper text-xs font-medium rounded-lg"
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
                      Page 07 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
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
                      className="px-3 py-1.5 bg-ink text-paper text-xs font-medium rounded-lg"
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
                        className="px-3 py-1 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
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
                        {ws.brain.analyzedPostsCount} posts · updated 1h ago
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        Browser Voice Interviews &amp; Phone Notes
                      </span>
                      <span className="font-mono text-muted">
                        4 transcripts indexed
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        Saved LinkedIn Outlier Swipes
                      </span>
                      <span className="font-mono text-muted">
                        2 structural templates
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-ink">
                        MCP External Read/Write Access (Claude / ChatGPT)
                      </span>
                      <span className="font-mono text-emerald-700">
                        Connected · OAuth PKCE
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 flex justify-start">
                  <button
                    type="button"
                    onClick={() => switchChapter("guardrails")}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    ← 06 · Hard Guardrails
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
