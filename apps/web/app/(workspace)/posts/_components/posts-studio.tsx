"use client";

import type { PostIdeaSuggestion } from "@brandtopost/contracts";
import type {
  InspirationDraftReference,
  PostComposerType,
  SuggestedPostIdeaItem,
  WorkspaceCoreState,
  WorkspacePostRecord,
} from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  LinkedInDocumentViewer,
  LinkedInPostCard,
  formatLinkedInDocumentTitle,
  type LinkedInDocumentSlideFallback,
} from "../../../_components/linkedin";
import {
  PostEditorModal,
  SchedulePostModal,
} from "../../_components/post-modals";
import {
  CircularProgressSpinner,
  consumeNdjsonStream,
  useSmoothServerProgress,
} from "../../../_components/progress-spinner";
import { SkeletonBone } from "@/app/_components/skeleton";
import {
  clearDraftPrefillAction,
  getPostsWorkspaceSnapshotAction,
  publishNowAction,
  schedulePostAction,
  updatePostCopyAndStatusAction,
  uploadCustomPostVisualAction,
  type PostsWorkspaceSnapshot,
} from "../actions";

function buildClientGroundedIdeasFallback(
  ws: WorkspaceCoreState,
  voiceName: string,
  brandBlend: boolean
): SuggestedPostIdeaItem[] {
  const useBrand = brandBlend && ws.brand.companyBrandEnabled;
  const brand = ws.brand.brandName.trim();
  const oneLiner = ws.brand.categoryOneLiner.trim();
  if (useBrand && brand) {
    return [
      {
        label: `Why we built ${brand}`.slice(0, 38),
        type: "story",
        topic: oneLiner
          ? `The exact gap that led us to build ${brand}: ${oneLiner}`.slice(0, 220)
          : `What surprised us most while building ${brand}`,
        proof: "",
      },
      {
        label: `${brand} behind the scenes`.slice(0, 38),
        type: "bts",
        topic: `How our team at ${brand} maintains quality under real client deadlines`,
        proof: "",
      },
      {
        label: `Industry myth in ${brand}'s space`.slice(0, 38),
        type: "contrarian",
        topic: oneLiner
          ? `What most teams still get wrong about ${oneLiner.slice(0, 120)}`
          : `One common industry habit we refuse to follow at ${brand}`,
        proof: "",
      },
      {
        label: `${brand} delivery playbook`.slice(0, 38),
        type: "howto",
        topic: `A practical breakdown of how ${brand} ships consistent work for clients`,
        proof: "",
      },
    ];
  }
  return [
    {
      label: "Lesson from this week",
      type: "story",
      topic: `A real operator lesson from my work this week in ${voiceName}`,
      proof: "",
    },
    {
      label: "Unpopular industry view",
      type: "contrarian",
      topic: `An industry habit almost everyone copies that rarely holds up in practice`,
      proof: "",
    },
    {
      label: "3-step practical breakdown",
      type: "howto",
      topic: `How I break down a complex recurring problem in 3 focused steps`,
      proof: "",
    },
    {
      label: "Behind the scenes",
      type: "bts",
      topic: `A real trade-off I made this week and why I chose the simpler option`,
      proof: "",
    },
  ];
}

type PostsFilterTab = "all" | "draft" | "planned" | "scheduled";
type ComposerMode = "ai" | "manual";
type VisualPickerChoice = "auto" | "single" | "pdf_deck" | "none";

function computeClientIdeaContextKey(
  ws: WorkspaceCoreState,
  voiceStyleId: string,
  brandBlend: boolean
): string {
  const brandSig =
    brandBlend && ws.brand.companyBrandEnabled
      ? `${ws.brand.brandName}|${ws.brand.websiteUrl}|${ws.brand.categoryOneLiner.slice(0, 60)}`
      : "personal-only";
  const brainSig = `${ws.brain.headline.slice(0, 40)}|${ws.brain.stories.length}`;
  return `${voiceStyleId}::${brandSig}::${brainSig}`;
}

const POST_TYPE_OPTIONS: Array<{ value: PostComposerType; label: string }> = [
  { value: "story", label: "Story / Lesson" },
  { value: "contrarian", label: "Contrarian Take" },
  { value: "howto", label: "How-To Steps" },
  { value: "win", label: "Real Win / Result" },
  { value: "bts", label: "Behind the Scenes" },
];

const VISUAL_OPTIONS: Array<{
  value: VisualPickerChoice;
  label: string;
  desc: string;
}> = [
  {
    value: "auto",
    label: "Auto",
    desc: "Picks a single image or carousel for your post",
  },
  {
    value: "single",
    label: "Single Image",
    desc: "One clean image designed for your post",
  },
  {
    value: "pdf_deck",
    label: "Carousel (PDF)",
    desc: "Swipeable multi-slide deck in your brand style",
  },
  {
    value: "none",
    label: "Text only",
    desc: "No image attached",
  },
];

export function PostsStudio({
  initialWs,
  initialPosts,
}: {
  initialWs: WorkspaceCoreState;
  initialPosts: WorkspacePostRecord[];
}) {
  const router = useRouter();
  const [ws, setWs] = useState<WorkspaceCoreState>(initialWs);
  const [posts, setPosts] = useState<WorkspacePostRecord[]>(initialPosts);
  const [filterTab, setFilterTab] = useState<PostsFilterTab>("all");
  const [composerMode, setComposerMode] = useState<ComposerMode>("ai");

  // Composer inputs (pre-hydrated from non-Inspiration prefill when present!)
  const initialIsInspiration =
    initialWs.draftPrefill?.source === "inspiration" &&
    Boolean(initialWs.draftPrefill?.inspiration);
  const [postType, setPostType] = useState<PostComposerType>(
    initialWs.draftPrefill?.postType ?? "story"
  );
  const [topic, setTopic] = useState<string>(
    initialIsInspiration ? "" : initialWs.draftPrefill?.topic ?? ""
  );
  const [proof, setProof] = useState<string>(
    initialIsInspiration ? "" : initialWs.draftPrefill?.proof ?? ""
  );
  const [usePostFormat, setUsePostFormat] = useState<boolean>(true);
  const [useImageStyle, setUseImageStyle] = useState<boolean>(true);
  const [remixTopic, setRemixTopic] = useState<string>("");
  const [brokenInspThumb, setBrokenInspThumb] = useState<boolean>(false);
  const [manualText, setManualText] = useState("");
  const [voiceStyleId, setVoiceStyleId] = useState<string>(
    initialWs.activeStyleId
  );
  const [visualChoice, setVisualChoice] = useState<VisualPickerChoice>(
    initialWs.draftPrefill?.requestedVisualFormat ?? "auto"
  );
  const [customArtDirection, setCustomArtDirection] = useState("");
  const [brandAssetMode, setBrandAssetMode] = useState<"none" | "auto" | "selected">("none");
  const [selectedBrandAssetId, setSelectedBrandAssetId] = useState<string | null>(null);
  const [uploadingBrandAsset, setUploadingBrandAsset] = useState(false);
  const brandAssetUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [brandBlend, setBrandBlend] = useState<boolean>(
    initialWs.brand.companyBrandEnabled
  );

  // Dynamic Brand + Voice Idea Suggestions (Zero dummy ideas!)
  const initialContextKey = computeClientIdeaContextKey(
    initialWs,
    initialWs.activeStyleId,
    initialWs.brand.companyBrandEnabled
  );
  const [activeIdeas, setActiveIdeas] = useState<SuggestedPostIdeaItem[]>(() =>
    initialWs.suggestedIdeas?.contextKey === initialContextKey
      ? initialWs.suggestedIdeas.items
      : []
  );
  const [ideasLoadedKey, setIdeasLoadedKey] = useState<string>(() =>
    initialWs.suggestedIdeas?.contextKey === initialContextKey
      ? initialContextKey
      : ""
  );
  const [ideasLoading, setIdeasLoading] = useState<boolean>(false);
  const [selectedIdeaLabel, setSelectedIdeaLabel] = useState<string | null>(
    null
  );
  const seenIdeaLabelsRef = useRef<string[]>(
    initialWs.suggestedIdeas?.contextKey === initialContextKey
      ? initialWs.suggestedIdeas.items.map((i) => i.label)
      : []
  );
  const ideaFetchSeqRef = useRef<number>(0);
  const ideaAbortRef = useRef<AbortController | null>(null);
  const prevBrandEnabledRef = useRef<boolean>(initialWs.brand.companyBrandEnabled);

  // Sync updated server props on soft navigation (e.g. after clicking Use Post in /inspiration or saving Brand DNA)
  const prevPrefillSigRef = useRef<string>(
    initialWs.draftPrefill
      ? `${initialWs.draftPrefill.source ?? "default"}:${initialWs.draftPrefill.inspiration?.postId ?? initialWs.draftPrefill.topic}`
      : ""
  );
  useEffect(() => {
    setWs(initialWs);
    const nextSig = initialWs.draftPrefill
      ? `${initialWs.draftPrefill.source ?? "default"}:${initialWs.draftPrefill.inspiration?.postId ?? initialWs.draftPrefill.topic}`
      : "";
    if (nextSig && nextSig !== prevPrefillSigRef.current) {
      const pf = initialWs.draftPrefill!;
      setComposerMode("ai");
      setPostType(pf.postType ?? "story");
      if (pf.source === "inspiration" && pf.inspiration) {
        setUsePostFormat(true);
        setUseImageStyle(true);
        setRemixTopic("");
        setBrokenInspThumb(false);
      } else {
        setTopic(pf.topic ?? "");
        setProof(pf.proof ?? "");
        if (pf.requestedVisualFormat) {
          setVisualChoice(pf.requestedVisualFormat);
        }
      }
    }
    prevPrefillSigRef.current = nextSig;
  }, [initialWs]);

  // Immediately enable Mention [Brand] and trigger idea refresh when Company Brand transitions on
  useEffect(() => {
    const wasEnabled = prevBrandEnabledRef.current;
    const isNowEnabled = ws.brand.companyBrandEnabled;
    if (!wasEnabled && isNowEnabled) {
      setBrandBlend(true);
      setIdeasLoadedKey("");
    }
    prevBrandEnabledRef.current = isNowEnabled;
  }, [ws.brand.companyBrandEnabled, ws.brand.brandName]);

  // Custom dropdown open state ("type" | "voice" | "visual" | null)
  const [openMenu, setOpenMenu] = useState<
    "type" | "voice" | "visual" | null
  >(null);

  // Custom visual upload hidden input
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPostId, setUploadingPostId] = useState<string | null>(null);

  // Shared Modal targets
  const [editingPost, setEditingPost] = useState<WorkspacePostRecord | null>(
    null
  );
  const [schedulingPost, setSchedulingPost] =
    useState<WorkspacePostRecord | null>(null);
  const [lightboxPost, setLightboxPost] = useState<WorkspacePostRecord | null>(
    null
  );

  // Real-time streaming percentage progress & double-click locks
  const genProgress = useSmoothServerProgress();
  const submittingRef = useRef(false);
  const lastLocalMutationAtRef = useRef<number>(0);
  const [pendingCardMeta, setPendingCardMeta] = useState<{
    topic: string;
    voiceName: string;
    brandBlend: boolean;
    wantsVisual: boolean;
  } | null>(null);

  const [visualProgressByPostId, setVisualProgressByPostId] = useState<
    Record<string, { percent: number; nextCeiling: number; label: string }>
  >({});
  const busyVisualPostIdsRef = useRef<Set<string>>(new Set());

  const [failedAssetKeys, setFailedAssetKeys] = useState<
    Record<string, boolean>
  >({});
  const [loadedAssetKeys, setLoadedAssetKeys] = useState<
    Record<string, boolean>
  >({});

  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Smooth easing tick for per-post visual regeneration / switch overlays
  const hasActiveVisualProgress = Object.keys(visualProgressByPostId).length > 0;
  useEffect(() => {
    if (!hasActiveVisualProgress) return;
    const id = window.setInterval(() => {
      setVisualProgressByPostId((prev) => {
        const entries = Object.entries(prev);
        if (entries.length === 0) return prev;
        let changed = false;
        const next: typeof prev = {};
        for (const [k, item] of entries) {
          if (item.percent < item.nextCeiling) {
            const step = Math.max(0.4, (item.nextCeiling - item.percent) * 0.14);
            next[k] = {
              ...item,
              percent: Math.min(item.nextCeiling, item.percent + step),
            };
            changed = true;
          } else {
            next[k] = item;
          }
        }
        return changed ? next : prev;
      });
    }, 160);
    return () => window.clearInterval(id);
  }, [hasActiveVisualProgress]);

  // Close visual lightbox on Escape
  useEffect(() => {
    if (!lightboxPost) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLightboxPost(null);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [lightboxPost]);

  // Open editor or schedule modal when deep-linked from onboarding Step 8 (?edit=<id> or ?schedule=<id>)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");
    const scheduleId = params.get("schedule");
    if (editId) {
      const target = initialPosts.find((p) => p.id === editId);
      if (target) {
        setEditingPost(target);
      }
      window.history.replaceState(null, "", "/posts");
    } else if (scheduleId) {
      const target = initialPosts.find((p) => p.id === scheduleId);
      if (target) {
        setSchedulingPost(target);
      }
      window.history.replaceState(null, "", "/posts");
    }
  }, [initialPosts]);

  // Close ONLY the currently open custom popover when clicking outside its specific container or pressing Escape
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

  // Subscribe to Realtime SSE stream for live post / visual_specs / writing_styles updates
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        if (
          submittingRef.current ||
          busyVisualPostIdsRef.current.size > 0 ||
          Date.now() - lastLocalMutationAtRef.current < 5000
        ) {
          return;
        }
        const parsed = JSON.parse(evt.data) as { table?: string };
        if (
          parsed.table === "posts" ||
          parsed.table === "visual_specs" ||
          parsed.table === "writing_styles" ||
          parsed.table === "onboarding_runs"
        ) {
          void getPostsWorkspaceSnapshotAction().then((snap) => {
            if (
              submittingRef.current ||
              busyVisualPostIdsRef.current.size > 0 ||
              Date.now() - lastLocalMutationAtRef.current < 5000
            ) {
              return;
            }
            setWs(snap.ws);
            setPosts(snap.posts);
          });
        }
      } catch {
        // ignore keepalive frames
      }
    };
    return () => es.close();
  }, []);

  function showToast(msg: string) {
    setToast(msg);
  }

  const activeVoice =
    ws.styles.find((s) => s.id === voiceStyleId) ?? ws.styles[0];
  const activeVoiceId = activeVoice?.id ?? "own";
  const activeInspiration: InspirationDraftReference | null =
    ws.draftPrefill?.source === "inspiration" && ws.draftPrefill.inspiration
      ? ws.draftPrefill.inspiration
      : null;
  const activeTypeOpt =
    POST_TYPE_OPTIONS.find((o) => o.value === postType) ?? POST_TYPE_OPTIONS[0];
  const activeVisualOpt =
    VISUAL_OPTIONS.find((o) => o.value === visualChoice) ?? VISUAL_OPTIONS[0];
  const allBrandAssets = ws.brand.mediaAssets ?? [];
  const enabledBrandAssets = allBrandAssets.filter((a) => a.enabled !== false);
  const selectedBrandAsset =
    brandAssetMode === "selected" && selectedBrandAssetId
      ? allBrandAssets.find((a) => a.id === selectedBrandAssetId) ?? null
      : null;

  useEffect(() => {
    if (
      brandAssetMode === "selected" &&
      selectedBrandAssetId &&
      !allBrandAssets.some((a) => a.id === selectedBrandAssetId)
    ) {
      setSelectedBrandAssetId(null);
      setBrandAssetMode(enabledBrandAssets.length > 0 ? "auto" : "none");
    }
  }, [brandAssetMode, selectedBrandAssetId, allBrandAssets, enabledBrandAssets.length]);

  const handleQuickUploadBrandAsset = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setUploadingBrandAsset(true);
    try {
      const formData = new FormData();
      for (const f of arr) {
        formData.append("files", f);
      }
      const res = await fetch("/api/brand/assets", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        added?: Array<{ id: string; label?: string }>;
        ws?: WorkspaceCoreState;
      };
      if (!res.ok || !json.ws) {
        showToast(json.error || "Could not upload image.");
        return;
      }
      lastLocalMutationAtRef.current = Date.now();
      setWs(json.ws);
      const firstId = json.added?.[0]?.id ?? null;
      if (firstId) {
        setBrandAssetMode("selected");
        setSelectedBrandAssetId(firstId);
      }
      router.refresh();
      showToast(
        firstId
          ? `Uploaded & selected "${json.added?.[0]?.label ?? "brand image"}"`
          : "Uploaded image to Brand Library"
      );
    } catch {
      showToast("Upload failed — use PNG, JPEG, or WebP up to 5MB.");
    } finally {
      setUploadingBrandAsset(false);
    }
  };

  const effectiveBrandBlend = ws.brand.companyBrandEnabled && brandBlend;
  const currentIdeaContextKey = useMemo(
    () => computeClientIdeaContextKey(ws, activeVoiceId, effectiveBrandBlend),
    [ws, activeVoiceId, effectiveBrandBlend]
  );

  const loadIdeasForContext = useCallback(
    async (opts: { forceRefresh: boolean; excludeLabels?: string[] }) => {
      ideaAbortRef.current?.abort();
      const controller = new AbortController();
      ideaAbortRef.current = controller;
      const seq = ++ideaFetchSeqRef.current;
      setIdeasLoading(true);
      try {
        const requestIdeas = async () => {
          const res = await fetch("/api/posts/ideas", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              voiceStyleId: activeVoiceId,
              brandBlend: effectiveBrandBlend,
              excludeLabels: opts.excludeLabels,
              forceRefresh: opts.forceRefresh,
            }),
            signal: controller.signal,
          });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          return (await res.json()) as {
            ideas: PostIdeaSuggestion[];
            contextKey: string;
            fromCache?: boolean;
          };
        };

        let payload: {
          ideas: PostIdeaSuggestion[];
          contextKey: string;
        };
        try {
          payload = await requestIdeas();
        } catch (firstErr) {
          if (
            controller.signal.aborted ||
            (firstErr instanceof Error && firstErr.name === "AbortError")
          ) {
            return;
          }
          await new Promise((r) => window.setTimeout(r, 350));
          if (controller.signal.aborted) return;
          payload = await requestIdeas();
        }

        if (seq !== ideaFetchSeqRef.current || controller.signal.aborted) return;
        const resolvedIdeas =
          Array.isArray(payload.ideas) && payload.ideas.length > 0
            ? payload.ideas
            : buildClientGroundedIdeasFallback(
                ws,
                activeVoice?.name ?? "My own voice",
                effectiveBrandBlend
              );
        setActiveIdeas(resolvedIdeas);
        setIdeasLoadedKey(payload.contextKey || currentIdeaContextKey);
        if (opts.forceRefresh) {
          const merged = Array.from(
            new Set([
              ...seenIdeaLabelsRef.current,
              ...resolvedIdeas.map((i) => i.label),
            ])
          ).slice(-16);
          seenIdeaLabelsRef.current = merged;
        } else {
          seenIdeaLabelsRef.current = resolvedIdeas.map((i) => i.label);
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        if (seq === ideaFetchSeqRef.current) {
          setIdeasLoadedKey(currentIdeaContextKey);
          setActiveIdeas((prev) =>
            prev.length > 0
              ? prev
              : buildClientGroundedIdeasFallback(
                  ws,
                  activeVoice?.name ?? "My own voice",
                  effectiveBrandBlend
                )
          );
          if (opts.forceRefresh) {
            showToast("Showing workspace ideas — click ↻ More again to fetch new ones.");
          }
        }
      } finally {
        if (seq === ideaFetchSeqRef.current && !controller.signal.aborted) {
          setIdeasLoading(false);
        }
      }
    },
    [activeVoiceId, activeVoice?.name, effectiveBrandBlend, currentIdeaContextKey, ws]
  );

  // Auto-load tailored ideas whenever Brand DNA / Voice / Brand toggle changes
  useEffect(() => {
    if (composerMode !== "ai") return;
    if (ideasLoadedKey === currentIdeaContextKey && activeIdeas.length > 0) {
      return;
    }
    setSelectedIdeaLabel(null);
    seenIdeaLabelsRef.current = [];
    void loadIdeasForContext({ forceRefresh: false });
  }, [
    composerMode,
    currentIdeaContextKey,
    ideasLoadedKey,
    activeIdeas.length,
    loadIdeasForContext,
  ]);

  const filteredPosts = posts.filter((p) => {
    if (filterTab === "all") return true;
    return p.status === filterTab;
  });

  const authorHeadline =
    ws.brain.headline.trim().slice(0, 68) ||
    (ws.brand.companyBrandEnabled && ws.brand.brandName.trim()
      ? ws.brand.brandName.trim()
      : "LinkedIn Creator");
  const authorInitials =
    ws.brain.displayName
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "ME";
  const safeAuthorAvatar =
    ws.brain.avatarUrl && !ws.brain.avatarUrl.includes("pravatar.cc")
      ? ws.brain.avatarUrl
      : "";
  const cleanBrandDomain = ws.brand.websiteUrl
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/.*$/, "");

  function runPostVisualStream(
    postId: string,
    payload: {
      action: "regenerate" | "switch";
      targetFormat?: "single" | "pdf_deck" | "none";
      customArtDirection?: string;
    },
    initialLabel: string,
    successMessage: string
  ) {
    if (busyVisualPostIdsRef.current.has(postId)) return;
    busyVisualPostIdsRef.current.add(postId);
    setVisualProgressByPostId((prev) => ({
      ...prev,
      [postId]: {
        percent: 6,
        nextCeiling: 18,
        label: initialLabel,
      },
    }));

    void (async () => {
      try {
        const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/visual`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const done = await consumeNdjsonStream<
          PostsWorkspaceSnapshot & { updatedPost?: WorkspacePostRecord | null }
        >(res, (evt) => {
          setVisualProgressByPostId((prev) => {
            const cur = prev[postId];
            return {
              ...prev,
              [postId]: {
                percent: Math.max(cur?.percent ?? 0, Math.min(99, evt.percent)),
                nextCeiling: Math.max(
                  evt.percent,
                  Math.min(99, evt.nextCeiling || evt.percent)
                ),
                label: evt.label || cur?.label || initialLabel,
              },
            };
          });
        });

        setVisualProgressByPostId((prev) => ({
          ...prev,
          [postId]: {
            percent: 100,
            nextCeiling: 100,
            label: "Done",
          },
        }));
        await new Promise((r) => window.setTimeout(r, 180));
        lastLocalMutationAtRef.current = Date.now();
        setWs(done.ws);
        setPosts(done.posts);
        router.refresh();
        showToast(successMessage);
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not update visual right now — try again."
        );
      } finally {
        busyVisualPostIdsRef.current.delete(postId);
        setVisualProgressByPostId((prev) => {
          const next = { ...prev };
          delete next[postId];
          return next;
        });
      }
    })();
  }

  function renderInspirationMiniThumb(insp: InspirationDraftReference) {
    const m = insp.media;
    if (
      (m.kind === "candid-photo" || m.kind === "article-card") &&
      m.img &&
      !brokenInspThumb
    ) {
      return (
        <img
          src={m.img}
          alt={insp.author}
          onError={() => setBrokenInspThumb(true)}
          className="w-12 h-14 rounded-lg object-cover border border-rule shrink-0 bg-surface"
        />
      );
    }
    if (m.kind === "carousel-preview") {
      return (
        <div
          className="w-12 h-14 rounded-lg shrink-0 flex flex-col items-center justify-center text-white text-[10px] font-mono font-semibold border border-black/10 px-1 text-center"
          style={{ background: m.bg || "#0562EF" }}
        >
          <span>PDF</span>
          <span className="text-[9px] opacity-80">
            {m.slides.replace(/\D/g, "") || "5"}p
          </span>
        </div>
      );
    }
    if (m.kind === "compare-card") {
      return (
        <div className="w-12 h-14 rounded-lg shrink-0 bg-ink text-white flex flex-col items-center justify-center gap-0.5 text-[10px] font-mono font-semibold">
          <span className="opacity-65">✕ A</span>
          <span className="text-emerald-300">✓ B</span>
        </div>
      );
    }
    if (m.kind === "editorial-dark-quote") {
      return (
        <div className="w-12 h-14 rounded-lg shrink-0 bg-ink text-white flex items-center justify-center text-base font-display font-semibold">
          &ldquo;&rdquo;
        </div>
      );
    }
    if (m.kind === "blueprint-card") {
      return (
        <div className="w-12 h-14 rounded-lg shrink-0 bg-surface border border-[#0562EF]/20 text-cobalt flex flex-col justify-center px-1.5 gap-1">
          <span className="h-1.5 w-full rounded bg-cobalt/75 block" />
          <span className="h-1 w-4/5 rounded bg-cobalt/40 block" />
          <span className="h-1 w-3/5 rounded bg-cobalt/40 block" />
        </div>
      );
    }
    return (
      <div className="w-12 h-14 rounded-lg shrink-0 bg-surface border border-rule flex items-center justify-center text-[10.5px] font-semibold text-ink-soft">
        Image
      </div>
    );
  }

  function handleSubmitComposer(e: React.FormEvent) {
    e.preventDefault();
    setOpenMenu(null);
    if (submittingRef.current) return;

    if (activeInspiration) {
      const customTopicClean = remixTopic.trim();
      const wantsVisual = useImageStyle || visualChoice !== "none";
      const targetVisualChoice: VisualPickerChoice = useImageStyle
        ? activeInspiration.media.kind === "carousel-preview"
          ? "pdf_deck"
          : "single"
        : visualChoice;

      submittingRef.current = true;
      setPendingCardMeta({
        topic:
          customTopicClean ||
          `Using ${activeInspiration.author}'s post in ${
            activeVoice?.name ?? "your voice"
          }…`,
        voiceName: activeVoice?.name ?? "My own voice",
        brandBlend: effectiveBrandBlend,
        wantsVisual,
      });
      genProgress.start("Loading your Brain, Brand DNA & voice…");

      void (async () => {
        try {
          const res = await fetch("/api/posts/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "ai",
              postType,
              topic: customTopicClean,
              voiceStyleId: activeVoiceId,
              brandBlend: effectiveBrandBlend,
              requestedVisualFormat: targetVisualChoice,
              customArtDirection:
                !useImageStyle && customArtDirection.trim()
                  ? customArtDirection.trim()
                  : undefined,
              brandAssetMode:
                targetVisualChoice === "none" ? "none" : brandAssetMode,
              selectedBrandAssetId:
                targetVisualChoice === "none" || brandAssetMode !== "selected"
                  ? null
                  : selectedBrandAssetId,
              inspirationRemix: {
                author: activeInspiration.author,
                fullText: activeInspiration.fullText,
                media: activeInspiration.media,
                usePostFormat,
                useImageStyle,
                customTopic: customTopicClean || undefined,
              },
            }),
          });
          const done = await consumeNdjsonStream<
            PostsWorkspaceSnapshot & { createdPost?: WorkspacePostRecord }
          >(res, (evt) => {
            genProgress.pushServerEvent(evt);
          });

          await genProgress.finish("Post ready!");
          lastLocalMutationAtRef.current = Date.now();
          const mergedDonePosts =
            done.createdPost &&
            !done.posts.some((p) => p.id === done.createdPost!.id)
              ? [done.createdPost, ...done.posts]
              : done.posts;
          setWs(done.ws);
          setPosts(mergedDonePosts);
          setRemixTopic("");
          setUsePostFormat(true);
          setUseImageStyle(true);
          setCustomArtDirection("");
          setSelectedIdeaLabel(null);
          setFilterTab("all");
          router.refresh();

          if (done.createdPost) {
            showToast(
              done.createdPost.visualFormat === "none"
                ? "Post written in your voice"
                : `Post + ${
                    done.createdPost.visualFormat === "pdf_deck"
                      ? "Carousel (PDF)"
                      : "Image"
                  } ready!`
            );
          }
        } catch (err) {
          genProgress.reset();
          showToast(
            err instanceof Error
              ? err.message
              : "Could not write post right now — please try again."
          );
        } finally {
          submittingRef.current = false;
          setPendingCardMeta(null);
        }
      })();
      return;
    }

    if (composerMode === "ai") {
      if (topic.trim().length < 3) {
        showToast("Tap one of the suggested ideas or type a quick topic first");
        return;
      }

      submittingRef.current = true;
      setPendingCardMeta({
        topic: topic.trim(),
        voiceName: activeVoice?.name ?? "My own voice",
        brandBlend: effectiveBrandBlend,
        wantsVisual: visualChoice !== "none",
      });
      genProgress.start("Loading your Brain, Brand DNA & voice…");

      void (async () => {
        try {
          const res = await fetch("/api/posts/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "ai",
              postType,
              topic: topic.trim(),
              proof: proof.trim() || undefined,
              voiceStyleId: activeVoiceId,
              brandBlend: effectiveBrandBlend,
              requestedVisualFormat: visualChoice,
              customArtDirection: customArtDirection.trim() || undefined,
              brandAssetMode: visualChoice === "none" ? "none" : brandAssetMode,
              selectedBrandAssetId:
                visualChoice === "none" || brandAssetMode !== "selected"
                  ? null
                  : selectedBrandAssetId,
            }),
          });
          const done = await consumeNdjsonStream<
            PostsWorkspaceSnapshot & { createdPost?: WorkspacePostRecord }
          >(res, (evt) => {
            genProgress.pushServerEvent(evt);
          });

          await genProgress.finish("Post ready!");
          lastLocalMutationAtRef.current = Date.now();
          const mergedDonePosts =
            done.createdPost &&
            !done.posts.some((p) => p.id === done.createdPost!.id)
              ? [done.createdPost, ...done.posts]
              : done.posts;
          setWs(done.ws);
          setPosts(mergedDonePosts);
          setTopic("");
          setProof("");
          setCustomArtDirection("");
          setSelectedIdeaLabel(null);
          setFilterTab("all");
          router.refresh();

          if (done.createdPost) {
            showToast(
              done.createdPost.visualFormat === "none"
                ? "Text-only post assembled in your voice"
                : `Assembled post + ${
                    done.createdPost.visualFormat === "pdf_deck"
                      ? "Multi-Slide Vector PDF"
                      : "AI Art-Directed 4:5 Visual"
                  }`
            );
          }
        } catch (err) {
          genProgress.reset();
          showToast(
            err instanceof Error
              ? err.message
              : "Could not generate post right now — please try again."
          );
        } finally {
          submittingRef.current = false;
          setPendingCardMeta(null);
        }
      })();
    } else {
      if (manualText.trim().length < 5) {
        showToast("Write your LinkedIn post copy first");
        return;
      }

      submittingRef.current = true;
      const previewHook = (manualText.trim().split("\n")[0] ?? "").slice(0, 120);
      setPendingCardMeta({
        topic: previewHook,
        voiceName: activeVoice?.name ?? "My own voice",
        brandBlend: effectiveBrandBlend,
        wantsVisual: visualChoice !== "none",
      });
      genProgress.start("Cleaning formatting & checking links…");

      void (async () => {
        try {
          const res = await fetch("/api/posts/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "manual",
              bodyText: manualText.trim(),
              voiceStyleId: activeVoiceId,
              brandBlend: effectiveBrandBlend,
              requestedVisualFormat: visualChoice,
              customArtDirection: customArtDirection.trim() || undefined,
              brandAssetMode: visualChoice === "none" ? "none" : brandAssetMode,
              selectedBrandAssetId:
                visualChoice === "none" || brandAssetMode !== "selected"
                  ? null
                  : selectedBrandAssetId,
            }),
          });
          const done = await consumeNdjsonStream<
            PostsWorkspaceSnapshot & { createdPost?: WorkspacePostRecord }
          >(res, (evt) => {
            genProgress.pushServerEvent(evt);
          });

          await genProgress.finish("Post saved!");
          lastLocalMutationAtRef.current = Date.now();
          const mergedDonePosts =
            done.createdPost &&
            !done.posts.some((p) => p.id === done.createdPost!.id)
              ? [done.createdPost, ...done.posts]
              : done.posts;
          setWs(done.ws);
          setPosts(mergedDonePosts);
          setManualText("");
          setCustomArtDirection("");
          setFilterTab("all");
          router.refresh();
          showToast("Added manual post with anti-slop & link check");
        } catch (err) {
          genProgress.reset();
          showToast(
            err instanceof Error
              ? err.message
              : "Could not save manual post right now."
          );
        } finally {
          submittingRef.current = false;
          setPendingCardMeta(null);
        }
      })();
    }
  }

  function handleUploadFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const targetPostId = uploadingPostId;
    if (!file || !targetPostId) return;

    if (file.size > 4 * 1024 * 1024) {
      showToast("Uploaded visual must be 4MB or smaller");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      startTransition(async () => {
        try {
          const snap = await uploadCustomPostVisualAction({
            postId: targetPostId,
            fileName: file.name,
            mimeType: file.type || "image/png",
            dataUrl,
          });
          setWs(snap.ws);
          setPosts(snap.posts);
          setUploadingPostId(null);
          showToast(snap.error ?? `Attached ${file.name} to post`);
        } catch (err) {
          setUploadingPostId(null);
          showToast(
            err instanceof Error ? err.message : "Failed to upload visual."
          );
        }
      });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function renderPostMediaBlock(post: WorkspacePostRecord): React.ReactNode {
    const vp = visualProgressByPostId[post.id];

    const wrapWithVisualOverlay = (inner: React.ReactNode) => (
      <div className="relative">
        {inner}
        {vp && (
          <div className="absolute inset-0 z-20 bg-white/88 backdrop-blur-sm flex flex-col items-center justify-center gap-2.5 p-5 text-center border-y border-rule">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#0562EF]/25 shadow-xs">
              <CircularProgressSpinner
                percent={vp.percent}
                size="xs"
                tone="cobalt"
              />
              <span className="text-xs font-medium text-ink">{vp.label}</span>
            </div>
          </div>
        )}
      </div>
    );

    if (post.visualStatus === "generating" || post.visualStatus === "queued") {
      return wrapWithVisualOverlay(
        <div className="border-y border-black/[0.08] bg-sidebar p-6 flex flex-col items-center justify-center aspect-[4/5] gap-2.5">
          {!vp && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#0562EF]/25 shadow-xs">
              <CircularProgressSpinner percent={55} size="xs" tone="cobalt" />
              <span className="text-xs font-medium text-ink">
                Art Director designing 4:5 visual…
              </span>
            </div>
          )}
        </div>
      );
    }

    // Engineering Rule 9: Degraded visual fallback never blocks post!
    if (post.visualStatus === "degraded_text_only") {
      return wrapWithVisualOverlay(
        <div className="mx-4 mb-3 p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs">
          <div className="text-amber-900">
            <span className="font-semibold">Text-only ready:</span> Visual
            render timed out — your post copy is safe to schedule.
          </div>
          <button
            type="button"
            disabled={isPending || Boolean(vp)}
            onClick={() =>
              runPostVisualStream(
                post.id,
                { action: "regenerate" },
                "Retrying AI visual…",
                "Retried visual generation"
              )
            }
            className="px-2.5 py-1 rounded bg-amber-900 text-white text-[11px] font-medium shrink-0 disabled:opacity-60"
          >
            ↻ Retry visual
          </button>
        </div>
      );
    }

    if (post.visualFormat === "none" || post.visualStatus === "none") {
      return vp ? wrapWithVisualOverlay(<div className="h-28 bg-sidebar" />) : null;
    }

    if (
      post.visualFormat === "custom_upload" &&
      (post.uploadedMediaDataUrl || post.finalAssetR2Key)
    ) {
      const customSrc =
        post.uploadedMediaDataUrl ??
        `/api/posts/${encodeURIComponent(post.id)}/asset?kind=final&v=${post.version}`;
      return wrapWithVisualOverlay(
        <div className="border-y border-black/[0.08] bg-[#F3F2EF]">
          <img
            src={customSrc}
            alt="Uploaded visual"
            className="w-full max-h-[340px] object-cover block"
          />
        </div>
      );
    }

    const spec = post.visualSpec;
    const slides = spec?.slides ?? [];
    const accentHex = spec?.palette.accentHex ?? ws.brand.primaryHex ?? "#0562EF";
    const paperHex = spec?.palette.paperHex ?? "#F8FAFC";
    const showBrandIdentity =
      post.brandBlendUsed && ws.brand.companyBrandEnabled;
    const footerSig = showBrandIdentity
      ? cleanBrandDomain || ws.brand.brandName.trim()
      : "";
    const badgeMark = showBrandIdentity
      ? ws.brand.brandName.trim().charAt(0).toUpperCase()
      : "";

    const finalAssetUrl = post.finalAssetR2Key
      ? `/api/posts/${encodeURIComponent(post.id)}/asset?kind=final&v=${post.version}`
      : null;

    // Exact LinkedIn Native Multi-Slide PDF / Document Carousel Viewer
    if (post.visualFormat === "pdf_deck" && slides.length > 0) {
      const docTitle = formatLinkedInDocumentTitle(
        slides[0]?.headline ?? post.topic,
        "LinkedIn Carousel Deck"
      );
      const fallbackSlides: LinkedInDocumentSlideFallback[] = slides.map(
        (sl, idx) => ({
          eyebrow: sl.eyebrow,
          headline: sl.headline,
          supportingText: sl.supportingText,
          layoutMode: sl.layoutMode,
          proofLabel: post.proof || undefined,
          coverImageUrl:
            idx === 0 && sl.cleanPlateR2Key
              ? `/api/posts/${encodeURIComponent(post.id)}/asset?kind=plate&v=${post.version}`
              : null,
        })
      );

      return wrapWithVisualOverlay(
        <LinkedInDocumentViewer
          documentTitle={docTitle}
          pdfUrl={finalAssetUrl}
          downloadUrl={finalAssetUrl ? `${finalAssetUrl}&download=1` : null}
          fallbackSlides={fallbackSlides}
          fallbackStyle={{
            accentHex,
            paperHex,
            inkHex: spec?.palette.inkHex ?? "#0A0A0A",
            darkCover: post.brandBlendUsed && ws.brand.companyBrandEnabled,
            footerSignature: footerSig,
            badgeMark,
            logoUrl:
              post.brandBlendUsed && ws.brand.logoDataUrl
                ? ws.brand.logoDataUrl
                : null,
          }}
        />
      );
    }

    // Single 4:5 Visual: Render the real R2-rendered 1080x1350 composite PNG whenever available!
    const primarySlide = slides[0];
    const mode = primarySlide?.layoutMode ?? "continuous_overlay";
    const showRenderedImage = Boolean(
      finalAssetUrl &&
        post.visualStatus === "ready" &&
        !failedAssetKeys[finalAssetUrl]
    );

    if (showRenderedImage && finalAssetUrl) {
      const isImgLoaded = Boolean(loadedAssetKeys[finalAssetUrl]);
      return wrapWithVisualOverlay(
        <div className="border-y border-black/[0.08]">
          <button
            type="button"
            onClick={() => setLightboxPost(post)}
            className="group relative block w-full aspect-[4/5] bg-surface overflow-hidden text-left"
            title="Click to inspect full 1080×1350 HD visual"
          >
            {!isImgLoaded && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-surface/65 overflow-hidden"
              >
                <SkeletonBone
                  tone="soft"
                  className="w-full h-full rounded-none"
                />
              </div>
            )}
            <img
              src={finalAssetUrl}
              alt={primarySlide?.headline ?? post.topic}
              onLoad={() =>
                setLoadedAssetKeys((prev) => ({
                  ...prev,
                  [finalAssetUrl]: true,
                }))
              }
              onError={() =>
                setFailedAssetKeys((prev) => ({
                  ...prev,
                  [finalAssetUrl]: true,
                }))
              }
              className={`w-full h-full object-cover block transition-opacity duration-200 ${
                isImgLoaded ? "opacity-100" : "opacity-0"
              }`}
            />
            <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/80 text-white text-[10.5px] font-medium shadow">
              View HD ↗
            </span>
          </button>
        </div>
      );
    }

    // Refined editorial fallback preview (fake mode or missing R2 asset; zero internal debug labels or QC scores)
    return wrapWithVisualOverlay(
      <div className="border-y border-black/[0.08]">
        {mode === "bottom_paper_band" ? (
          <div className="w-full aspect-[4/5] flex flex-col overflow-hidden">
            <div
              className="flex-1 relative p-4 flex flex-col justify-between"
              style={{
                background: `radial-gradient(circle at 72% 28%, ${accentHex} 0%, #0E1726 100%)`,
              }}
            >
              {primarySlide?.eyebrow && (
                <div className="text-[10px] text-white/75 font-mono uppercase tracking-wider">
                  {primarySlide.eyebrow}
                </div>
              )}
              <div className="my-auto flex items-center justify-end pr-4">
                <div className="w-20 h-24 rounded-tr-3xl bg-white/85 shadow-lg mr-2" />
                <div className="w-14 h-16 rounded-t-xl bg-white/30 backdrop-blur-xs" />
              </div>
            </div>
            <div
              className="px-5 py-4 flex items-center justify-between gap-3 border-t border-rule"
              style={{ background: paperHex, color: "#0A0A0A" }}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="font-display font-semibold tracking-[-0.02em] text-[20px] leading-[1.15]">
                  {primarySlide?.headline ?? post.topic}
                </div>
                {primarySlide?.supportingText && (
                  <div className="text-[11.5px] text-ink-soft truncate">
                    {primarySlide.supportingText}
                  </div>
                )}
              </div>
              {showBrandIdentity && (ws.brand.logoDataUrl || badgeMark) ? (
                <span className="w-7 h-7 rounded-full bg-cobalt text-white font-display text-xs font-semibold flex items-center justify-center shrink-0 overflow-hidden">
                  {ws.brand.logoDataUrl ? (
                    <img
                      src={ws.brand.logoDataUrl}
                      alt=""
                      className="w-4 h-4 object-contain bg-white p-0.5 rounded-full"
                    />
                  ) : (
                    badgeMark
                  )}
                </span>
              ) : null}
            </div>
          </div>
        ) : mode === "svg_data" ? (
          <div
            className="w-full aspect-[4/5] p-5 flex flex-col justify-between"
            style={{ background: paperHex, color: "#0A0A0A" }}
          >
            <div className="flex items-center justify-between text-[10px] text-muted font-mono uppercase tracking-wider">
              <span>{primarySlide?.eyebrow ?? post.postType.toUpperCase()}</span>
              {showBrandIdentity && (ws.brand.logoDataUrl || badgeMark) ? (
                <span className="w-6 h-6 rounded-full bg-cobalt text-white font-display text-[10.5px] font-semibold flex items-center justify-center overflow-hidden">
                  {ws.brand.logoDataUrl ? (
                    <img
                      src={ws.brand.logoDataUrl}
                      alt=""
                      className="w-4 h-4 object-contain bg-white p-0.5 rounded-full"
                    />
                  ) : (
                    badgeMark
                  )}
                </span>
              ) : null}
            </div>
            <div className="space-y-3 my-2">
              <div className="font-display font-semibold tracking-[-0.02em] text-[22px] leading-[1.15]">
                {primarySlide?.headline ?? post.topic}
              </div>
              <div className="space-y-2 pt-1">
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[10px] text-muted">
                    <span>BEFORE</span>
                    <span>Default Workflow</span>
                  </div>
                  <div className="h-3 rounded-full bg-surface overflow-hidden">
                    <div className="h-full w-[88%] bg-ink/30 rounded-full" />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[10px] font-semibold text-ink">
                    <span>AFTER</span>
                    <span>
                      {primarySlide?.supportingText ?? "Measured Operator Fix"}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-surface overflow-hidden">
                    <div
                      className="h-full w-[30%] rounded-full"
                      style={{ background: accentHex }}
                    />
                  </div>
                </div>
              </div>
            </div>
            {footerSig ? (
              <div className="flex items-center justify-between text-[10.5px] text-muted pt-2 border-t border-rule">
                <span>{footerSig}</span>
              </div>
            ) : (
              <div />
            )}
          </div>
        ) : (
          <div
            className="w-full aspect-[4/5] p-5 flex flex-col justify-between"
            style={{
              background:
                spec?.visualFamily === "ink_sketch"
                  ? "#F8FAFC"
                  : `linear-gradient(155deg, ${accentHex} 0%, #0D1624 100%)`,
              color:
                spec?.visualFamily === "ink_sketch" ? "#0A0A0A" : "#FFFFFF",
              backgroundImage:
                spec?.visualFamily === "ink_sketch"
                  ? "radial-gradient(rgba(10,10,10,0.12) 1px, transparent 1px)"
                  : undefined,
              backgroundSize:
                spec?.visualFamily === "ink_sketch" ? "14px 14px" : undefined,
            }}
          >
            <div className="flex items-center justify-between text-[10px] opacity-75 font-mono uppercase tracking-wider">
              <span className="truncate">
                {primarySlide?.eyebrow ||
                  (showBrandIdentity && ws.brand.brandName
                    ? ws.brand.brandName
                    : post.postType)}
              </span>
              {showBrandIdentity && (ws.brand.logoDataUrl || badgeMark) ? (
                <span
                  className="w-6 h-6 rounded-full font-display text-[10.5px] font-semibold flex items-center justify-center shrink-0 overflow-hidden"
                  style={{
                    background:
                      spec?.visualFamily === "ink_sketch" ? "#0562EF" : "#FFFFFF",
                    color:
                      spec?.visualFamily === "ink_sketch" ? "#FFFFFF" : "#0A0A0A",
                  }}
                >
                  {ws.brand.logoDataUrl ? (
                    <img
                      src={ws.brand.logoDataUrl}
                      alt=""
                      className="w-4 h-4 object-contain"
                    />
                  ) : (
                    badgeMark
                  )}
                </span>
              ) : null}
            </div>

            <div className="space-y-2 my-3">
              <div className="font-display font-semibold tracking-[-0.02em] text-[23px] leading-[1.16]">
                {primarySlide?.headline ?? post.topic}
              </div>
              {primarySlide?.supportingText && (
                <p className="text-xs opacity-85 leading-relaxed">
                  {primarySlide.supportingText}
                </p>
              )}
            </div>

            {footerSig ? (
              <div className="flex items-center justify-between text-[10.5px] opacity-75 pt-2 border-t border-current/20">
                <span className="truncate pr-2">{footerSig}</span>
              </div>
            ) : (
              <div />
            )}
          </div>
        )}
      </div>
    );
  }

  function renderStudioVisualTray(post: WorkspacePostRecord) {
    const vp = visualProgressByPostId[post.id];
    const busy = Boolean(vp) || isPending;

    if (
      post.visualStatus === "generating" ||
      post.visualStatus === "queued" ||
      post.visualStatus === "degraded_text_only"
    ) {
      return null;
    }

    if (post.visualFormat === "none" || post.visualStatus === "none") {
      return (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runPostVisualStream(
                post.id,
                { action: "switch", targetFormat: "single" },
                "Designing AI 4:5 visual…",
                "Generated AI Art-Directed 4:5 visual"
              )
            }
            className="flex-1 py-1.5 rounded-lg border border-dashed border-rule bg-white hover:border-cobalt hover:text-cobalt text-[11px] font-medium text-muted transition-colors disabled:opacity-60"
          >
            + Visual
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runPostVisualStream(
                post.id,
                { action: "switch", targetFormat: "pdf_deck" },
                "Building multi-slide PDF deck…",
                "Generated multi-slide vector PDF deck"
              )
            }
            className="flex-1 py-1.5 rounded-lg border border-dashed border-rule bg-white hover:border-cobalt hover:text-cobalt text-[11px] font-medium text-muted transition-colors disabled:opacity-60"
          >
            + PDF Carousel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setUploadingPostId(post.id);
              uploadInputRef.current?.click();
            }}
            className="px-2.5 py-1.5 rounded-lg border border-dashed border-rule bg-white hover:border-cobalt hover:text-cobalt text-[11px] font-medium text-muted transition-colors disabled:opacity-60"
          >
            Upload
          </button>
        </div>
      );
    }

    const isPdf = post.visualFormat === "pdf_deck";
    const switchLabel = isPdf ? "Switch to Single" : "Switch to PDF";
    const nextFmt = isPdf ? "single" : "pdf_deck";
    const downloadUrl = post.finalAssetR2Key
      ? `/api/posts/${encodeURIComponent(post.id)}/asset?kind=final&v=${post.version}&download=1`
      : null;

    return (
      <div className="px-2.5 py-1.5 rounded-lg bg-sidebar border border-rule/80 flex items-center justify-between gap-2 text-[11px] text-muted">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runPostVisualStream(
                post.id,
                { action: "regenerate" },
                "Regenerating AI visual…",
                "Regenerated AI art-directed visual"
              )
            }
            className="hover:text-cobalt font-medium disabled:opacity-50"
          >
            ↻ Regenerate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runPostVisualStream(
                post.id,
                { action: "switch", targetFormat: nextFmt },
                nextFmt === "pdf_deck"
                  ? "Building multi-slide PDF deck…"
                  : "Designing Single 4:5 Visual…",
                nextFmt === "pdf_deck"
                  ? "Switched to Multi-Slide Vector PDF"
                  : "Switched to Single 4:5 Visual"
              )
            }
            className="hover:text-cobalt disabled:opacity-50"
          >
            {switchLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setUploadingPostId(post.id);
              uploadInputRef.current?.click();
            }}
            className="hover:text-cobalt disabled:opacity-50"
          >
            Upload
          </button>
          {downloadUrl && (
            <a href={downloadUrl} className="hover:text-cobalt">
              Download
            </a>
          )}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            runPostVisualStream(
              post.id,
              { action: "switch", targetFormat: "none" },
              "Removing visual…",
              "Removed visual (text-only post)"
            )
          }
          className="hover:text-red-700 disabled:opacity-50 shrink-0"
        >
          Remove
        </button>
      </div>
    );
  }

  return (
    <section className="flex flex-col h-full overflow-hidden relative bg-transparent">
      {/* Header */}
      <header className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between shrink-0">
        <div className="flex items-center gap-5">
          <h1 className="font-display text-[15px] font-semibold text-ink">
            Posts
          </h1>
          <div className="flex items-center gap-4 text-xs">
            {(
              [
                { id: "all", label: `All (${posts.length})` },
                { id: "draft", label: "Drafts" },
                { id: "planned", label: "Planned" },
                { id: "scheduled", label: "Scheduled" },
              ] as const
            ).map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`pb-0.5 transition-colors ${
                    active
                      ? "font-semibold text-cobalt border-b-2 border-cobalt"
                      : "font-medium text-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <Link
          href="/voice"
          className="text-xs font-medium text-cobalt hover:underline transition-colors"
        >
          Calling Assistant →
        </Link>
      </header>

      {/* Hidden Custom Visual Upload Input */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadFileSelected}
        className="hidden"
      />

      {/* Scrollable Composer + 3-Column LinkedIn Mobile Grid */}
      <div className="flex-1 overflow-y-auto px-7 py-6 bg-white/24">
        <div className="w-full max-w-[1440px] mx-auto space-y-7">
          {/* TOP: OPEN FULL-WIDTH COMPOSER */}
          <div className="pb-6 border-b border-rule">
            {!activeInspiration && (
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <span className="text-[13px] font-semibold text-ink">
                    New post
                  </span>
                  <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-[#0562EF]/15">
                    <button
                      type="button"
                      onClick={() => setComposerMode("ai")}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                        composerMode === "ai"
                          ? "bg-cobalt text-white"
                          : "text-ink-soft hover:text-ink"
                      }`}
                    >
                      Guided (AI)
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode("manual")}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                        composerMode === "manual"
                          ? "bg-cobalt text-white"
                          : "text-ink-soft hover:text-ink"
                      }`}
                    >
                      Write Manually
                    </button>
                  </div>
                </div>

                {composerMode === "ai" && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-muted text-[11px] mr-0.5">
                      {effectiveBrandBlend && ws.brand.brandName
                        ? `Ideas for ${ws.brand.brandName}:`
                        : `Ideas (${activeVoice?.name ?? "My voice"}):`}
                    </span>
                    {ideasLoading && activeIdeas.length === 0 ? (
                      <span
                        role="status"
                        aria-busy="true"
                        aria-label="Tailoring post ideas"
                        className="inline-flex items-center gap-1.5"
                      >
                        <SkeletonBone delayMs={0} className="h-6 w-28 rounded-full" />
                        <SkeletonBone delayMs={80} className="h-6 w-32 rounded-full" />
                        <SkeletonBone delayMs={160} className="h-6 w-24 rounded-full" />
                      </span>
                    ) : (
                      activeIdeas.map((idea) => {
                        const isSelected = selectedIdeaLabel === idea.label;
                        return (
                          <button
                            key={`${idea.label}-${idea.type}`}
                            type="button"
                            onClick={() => {
                              setPostType(idea.type);
                              setTopic(idea.topic);
                              setProof(idea.proof);
                              setSelectedIdeaLabel(idea.label);
                              showToast("Idea loaded — tweak or hit Generate Post");
                            }}
                            className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                              isSelected
                                ? "bg-cobalt text-white font-medium"
                                : "bg-surface/80 hover:bg-surface text-ink-soft hover:text-ink"
                            }`}
                          >
                            {idea.label}
                          </button>
                        );
                      })
                    )}
                    <button
                      type="button"
                      disabled={ideasLoading}
                      onClick={() =>
                        void loadIdeasForContext({
                          forceRefresh: true,
                          excludeLabels: seenIdeaLabelsRef.current,
                        })
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-cobalt hover:underline ml-1 disabled:opacity-50"
                    >
                      <span>{ideasLoading ? "Refreshing…" : "↻ More"}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Attached Reference Banner (only for Story Vault / Analytics / Voice prefills) */}
            {ws.draftPrefill && !activeInspiration && (
              <div className="mb-3 text-xs flex items-center justify-between gap-2 text-ink-soft bg-surface/80 px-3 py-1.5 rounded-lg">
                <div className="truncate">
                  <span className="font-semibold text-cobalt mr-1.5">
                    {ws.draftPrefill.source === "analytics"
                      ? "Repurposing:"
                      : ws.draftPrefill.source === "voice"
                        ? "Voice Note:"
                        : "Story Vault:"}
                  </span>
                  <span>{ws.draftPrefill.topic}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    startTransition(async () => {
                      const snap = await clearDraftPrefillAction();
                      setWs(snap.ws);
                    });
                  }}
                  className="text-muted hover:text-ink px-1"
                >
                  ✕
                </button>
              </div>
            )}

            <form
              onSubmit={handleSubmitComposer}
              className={
                activeInspiration
                  ? "rounded-2xl border border-rule bg-white/80 p-4 space-y-3.5 shadow-2xs"
                  : "space-y-3.5"
              }
            >
              {activeInspiration ? (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-ink">
                      Using {activeInspiration.author}&apos;s Post
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        startTransition(async () => {
                          const snap = await clearDraftPrefillAction();
                          setWs(snap.ws);
                          setRemixTopic("");
                          setUsePostFormat(true);
                          setUseImageStyle(true);
                        });
                      }}
                      className="text-xs text-muted hover:text-ink cursor-pointer"
                    >
                      ✕ Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
                    <div className="lg:col-span-4 rounded-xl border border-rule bg-paper/90 p-2.5 flex items-center gap-2.5 min-w-0">
                      {renderInspirationMiniThumb(activeInspiration)}
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-semibold text-ink truncate">
                          {activeInspiration.author}
                        </div>
                        <p className="text-xs text-muted line-clamp-2 leading-snug">
                          &ldquo;{activeInspiration.previewText}&rdquo;
                        </p>
                      </div>
                    </div>

                    <div className="lg:col-span-8 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setUsePostFormat((prev) => !prev)}
                          className={`px-3.5 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                            usePostFormat
                              ? "border-cobalt bg-cobalt text-white font-semibold"
                              : "border-rule bg-white text-ink-soft hover:border-cobalt font-medium"
                          }`}
                        >
                          {usePostFormat ? "✓ " : ""}Same Post Format
                        </button>
                        <button
                          type="button"
                          onClick={() => setUseImageStyle((prev) => !prev)}
                          className={`px-3.5 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                            useImageStyle
                              ? "border-cobalt bg-cobalt text-white font-semibold"
                              : "border-rule bg-white text-ink-soft hover:border-cobalt font-medium"
                          }`}
                        >
                          {useImageStyle ? "✓ " : ""}Same Image Style
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={remixTopic}
                          onChange={(e) => setRemixTopic(e.target.value)}
                          placeholder="Change topic? Type here (or leave empty)"
                          className="clean-input flex-1 rounded-xl px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted bg-white"
                        />
                        <button
                          type="submit"
                          disabled={isPending || genProgress.progress.active}
                          className="py-2.5 px-5 bg-cobalt hover:bg-cobalt-hover text-white text-[13px] font-semibold rounded-xl transition-colors disabled:opacity-80 inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                        >
                          {genProgress.progress.active ? (
                            <>
                              <CircularProgressSpinner
                                percent={genProgress.progress.percent}
                                size="xs"
                                tone="light"
                              />
                              <span>
                                {genProgress.progress.percent < 38
                                  ? "Writing…"
                                  : genProgress.progress.percent < 92
                                    ? "Designing…"
                                    : "Finalizing…"}
                              </span>
                            </>
                          ) : isPending ? (
                            "Working…"
                          ) : (
                            "Write My Post →"
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : composerMode === "ai" ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
                  {/* Custom Post Type Popover */}
                  <div className="lg:col-span-2 relative" data-dropdown-menu="type">
                    <label className="block text-[11px] font-medium text-muted mb-1">
                      Post type
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu((m) => (m === "type" ? null : "type"))
                      }
                      className="clean-input w-full rounded-lg px-3 py-2.5 text-[13px] text-ink flex items-center justify-between gap-2 text-left"
                    >
                      <span className="truncate">{activeTypeOpt?.label}</span>
                      <svg
                        className="w-3.5 h-3.5 text-muted shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>

                    {openMenu === "type" && (
                      <div className="absolute left-0 mt-1.5 w-full min-w-[190px] bg-white border border-rule rounded-xl shadow-lg py-1.5 z-40">
                        {POST_TYPE_OPTIONS.map((opt) => {
                          const selected = opt.value === postType;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setPostType(opt.value);
                                setOpenMenu(null);
                              }}
                              className={`w-full px-3 py-2 text-xs flex items-center justify-between text-left transition-colors ${
                                selected
                                  ? "bg-surface/90 font-semibold text-ink"
                                  : "text-ink-soft hover:bg-paper hover:text-ink"
                              }`}
                            >
                              <span>{opt.label}</span>
                              <span>{selected ? "✓" : ""}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5">
                    <label className="block text-[11px] font-medium text-muted mb-1">
                      Topic or core point
                    </label>
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="What happened or what do you want to say?"
                      className="clean-input w-full rounded-lg px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-medium text-muted mb-1">
                      Real number or example{" "}
                      <span className="font-normal opacity-75">(optional)</span>
                    </label>
                    <input
                      type="text"
                      value={proof}
                      onChange={(e) => setProof(e.target.value)}
                      placeholder="e.g., a real number, quote, or result"
                      className="clean-input w-full rounded-lg px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <button
                      type="submit"
                      disabled={isPending || genProgress.progress.active}
                      className="w-full py-2.5 px-4 bg-cobalt hover:bg-cobalt-hover text-white text-[13px] font-semibold rounded-lg transition-colors disabled:opacity-80 inline-flex items-center justify-center gap-2"
                    >
                      {genProgress.progress.active ? (
                        <>
                          <CircularProgressSpinner
                            percent={genProgress.progress.percent}
                            size="xs"
                            tone="light"
                          />
                          <span>
                            {genProgress.progress.percent < 38
                              ? "Writing…"
                              : genProgress.progress.percent < 92
                                ? "Designing…"
                                : "Finalizing…"}
                          </span>
                        </>
                      ) : isPending ? (
                        "Working…"
                      ) : (
                        "Generate Post →"
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <textarea
                    rows={3}
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Write your LinkedIn post here..."
                    className="clean-input w-full rounded-lg px-4 py-3 text-[13.5px] leading-relaxed text-ink placeholder:text-muted resize-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isPending || genProgress.progress.active}
                      className="py-2 px-5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-80 inline-flex items-center justify-center gap-2"
                    >
                      {genProgress.progress.active ? (
                        <>
                          <CircularProgressSpinner
                            percent={genProgress.progress.percent}
                            size="xs"
                            tone="light"
                          />
                          <span>Saving…</span>
                        </>
                      ) : (
                        "Add to Posts"
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Quiet Custom Controls Strip: Voice Picker + Visual Picker + Mention Brand */}
              <div
                className={`flex flex-wrap items-center justify-between gap-4 text-xs text-ink-soft ${
                  activeInspiration ? "pt-2.5 border-t border-rule/80" : "pt-1"
                }`}
              >
                <div className="flex flex-wrap items-center gap-6">
                  {/* Custom Voice Picker */}
                  <div className="relative inline-flex items-center gap-1.5" data-dropdown-menu="voice">
                    <span className="text-muted">Voice:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu((m) => (m === "voice" ? null : "voice"))
                      }
                      className="inline-flex items-center gap-2 py-1 px-2 -mx-1 rounded-lg hover:bg-surface/90 text-xs font-medium text-ink transition-colors"
                    >
                      {activeVoice?.avatarUrl ? (
                        <img
                          src={activeVoice.avatarUrl}
                          alt={activeVoice.name}
                          className="w-5 h-5 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <span
                          className="w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 text-white text-[9px] font-semibold"
                          style={{
                            background: activeVoice?.avatarBg ?? "#121210",
                          }}
                        >
                          {activeVoice?.initials ?? "AM"}
                        </span>
                      )}
                      <span>{activeVoice?.name ?? "My own voice"}</span>
                      <svg
                        className="w-3.5 h-3.5 text-linkedin shrink-0"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                      </svg>
                      <svg
                        className="w-3.5 h-3.5 text-muted shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>

                    {openMenu === "voice" && (
                      <div className="absolute left-0 top-full mt-1.5 w-[280px] bg-white border border-rule rounded-xl shadow-lg py-1.5 z-40 flex flex-col">
                        <div className="max-h-[260px] overflow-y-auto overscroll-contain">
                          {ws.styles.map((s) => {
                            const selected = s.id === voiceStyleId;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setVoiceStyleId(s.id);
                                  setOpenMenu(null);
                                }}
                                className={`w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left transition-colors ${
                                  selected ? "bg-surface/90" : "hover:bg-paper"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {s.avatarUrl ? (
                                    <img
                                      src={s.avatarUrl}
                                      alt={s.name}
                                      className="w-7 h-7 rounded-full object-cover shrink-0 bg-surface"
                                    />
                                  ) : (
                                    <span
                                      className="w-7 h-7 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0"
                                      style={{ background: s.avatarBg }}
                                    >
                                      {s.initials}
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-ink truncate">
                                      {s.name}
                                    </div>
                                    <div className="text-[11px] text-muted truncate">
                                      {s.tag}
                                    </div>
                                  </div>
                                </div>
                                <span className="text-xs font-semibold text-ink shrink-0">
                                  {selected ? "✓" : ""}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="shrink-0 mt-1 pt-1 border-t border-rule px-2">
                          <Link
                            href="/styles"
                            onClick={() => setOpenMenu(null)}
                            className="block w-full text-left px-2 py-1.5 rounded-lg text-[11px] font-medium text-cobalt hover:bg-surface/80 transition-colors"
                          >
                            + Clone another LinkedIn creator
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Custom Visual Picker (hidden while "✓ Same Image Style" is active so controls stay clutter-free) */}
                  {!(activeInspiration && useImageStyle) && (
                    <div className="relative inline-flex items-center gap-1.5" data-dropdown-menu="visual">
                    <span className="text-muted">Visual:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu((m) => (m === "visual" ? null : "visual"))
                      }
                      className="cursor-pointer active:scale-[0.98] inline-flex items-center gap-1.5 py-1 px-2 -mx-1 rounded-lg hover:bg-surface/90 text-xs font-medium text-ink transition-colors"
                    >
                      {selectedBrandAsset && visualChoice !== "none" && (
                        <img
                          src={`/api/brand/assets/${encodeURIComponent(selectedBrandAsset.id)}`}
                          alt={selectedBrandAsset.label}
                          className="w-4 h-4 rounded object-cover shrink-0 border border-rule"
                        />
                      )}
                      <span>
                        {visualChoice !== "none" && selectedBrandAsset
                          ? `${activeVisualOpt?.label.split(" ")[0]} · ${selectedBrandAsset.label.slice(0, 16)}${selectedBrandAsset.label.length > 16 ? "…" : ""}`
                          : visualChoice !== "none" && brandAssetMode === "auto"
                            ? `${activeVisualOpt?.label.split(" ")[0]} · Brand asset (Auto)`
                            : customArtDirection && visualChoice !== "none"
                              ? `${activeVisualOpt?.label.split(" ")[0]} · "${customArtDirection.slice(
                                  0,
                                  18
                                )}${customArtDirection.length > 18 ? "…" : ""}"`
                              : activeVisualOpt?.label}
                      </span>
                      <svg
                        className="w-3.5 h-3.5 text-muted shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>

                    <input
                      ref={brandAssetUploadInputRef}
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => {
                        if (e.target.files) {
                          void handleQuickUploadBrandAsset(e.target.files);
                        }
                        e.target.value = "";
                      }}
                      className="hidden"
                    />

                    {openMenu === "visual" && (
                      <div className="absolute left-0 top-full mt-1.5 w-[350px] max-h-[75vh] overflow-y-auto bg-white border border-rule rounded-xl shadow-lg py-2 z-40">
                        {VISUAL_OPTIONS.map((opt) => {
                          const selected = opt.value === visualChoice;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setVisualChoice(opt.value);
                                if (opt.value === "none") {
                                  setCustomArtDirection("");
                                  setBrandAssetMode("none");
                                  setSelectedBrandAssetId(null);
                                  setOpenMenu(null);
                                }
                              }}
                              className={`cursor-pointer w-full px-3.5 py-2 text-left flex items-start justify-between gap-2 transition-colors ${
                                selected ? "bg-surface/90" : "hover:bg-paper"
                              }`}
                            >
                              <div className="min-w-0">
                                <div
                                  className={`text-xs text-ink ${
                                    selected ? "font-semibold" : "font-medium"
                                  }`}
                                >
                                  {opt.label}
                                </div>
                                <div className="text-[10.5px] text-muted leading-snug mt-0.5">
                                  {opt.desc}
                                </div>
                              </div>
                              <span className="text-xs font-semibold text-ink shrink-0 mt-0.5">
                                {selected ? "✓" : ""}
                              </span>
                            </button>
                          );
                        })}

                        {visualChoice !== "none" && (
                          <div className="mt-1.5 pt-2.5 px-3.5 pb-1 border-t border-rule space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                                Website &amp; Brand Images ({enabledBrandAssets.length} ready)
                              </div>
                              <Link
                                href="/company?page=visual#brand-assets"
                                onClick={() => setOpenMenu(null)}
                                className="text-[10.5px] font-medium text-cobalt hover:underline"
                              >
                                Manage all →
                              </Link>
                            </div>

                            <div className="grid grid-cols-3 gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setBrandAssetMode("none");
                                  setSelectedBrandAssetId(null);
                                }}
                                className={`cursor-pointer active:scale-[0.98] px-2 py-1.5 rounded-lg border text-[10.5px] text-left transition-colors ${
                                  brandAssetMode === "none"
                                    ? "bg-cobalt text-white border-cobalt font-semibold"
                                    : "bg-paper border-rule text-ink-soft hover:text-ink"
                                }`}
                              >
                                No brand image
                              </button>
                              <button
                                type="button"
                                disabled={enabledBrandAssets.length === 0}
                                onClick={() => {
                                  setBrandAssetMode("auto");
                                  setSelectedBrandAssetId(null);
                                }}
                                className={`cursor-pointer active:scale-[0.98] px-2 py-1.5 rounded-lg border text-[10.5px] text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                  brandAssetMode === "auto"
                                    ? "bg-cobalt text-white border-cobalt font-semibold"
                                    : "bg-paper border-rule text-ink-soft hover:text-ink"
                                }`}
                              >
                                Auto pick
                              </button>
                              <button
                                type="button"
                                disabled={allBrandAssets.length === 0}
                                onClick={() => {
                                  setBrandAssetMode("selected");
                                  if (!selectedBrandAssetId && allBrandAssets[0]) {
                                    setSelectedBrandAssetId(allBrandAssets[0].id);
                                  }
                                }}
                                className={`cursor-pointer active:scale-[0.98] px-2 py-1.5 rounded-lg border text-[10.5px] text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                  brandAssetMode === "selected"
                                    ? "bg-cobalt text-white border-cobalt font-semibold"
                                    : "bg-paper border-rule text-ink-soft hover:text-ink"
                                }`}
                              >
                                Choose photo
                              </button>
                            </div>

                            {allBrandAssets.length > 0 &&
                              (brandAssetMode === "selected" || brandAssetMode === "auto") && (
                                <div className="max-h-[196px] overflow-y-auto pr-0.5 grid grid-cols-4 gap-1.5 pt-0.5">
                                  {allBrandAssets.slice(0, 24).map((asset) => {
                                    const isChosen =
                                      brandAssetMode === "selected" &&
                                      selectedBrandAssetId === asset.id;
                                    return (
                                      <button
                                        key={asset.id}
                                        type="button"
                                        title={asset.label}
                                        onClick={() => {
                                          setBrandAssetMode("selected");
                                          setSelectedBrandAssetId(asset.id);
                                        }}
                                        className={`cursor-pointer active:scale-[0.97] relative aspect-square rounded-lg overflow-hidden border transition-all bg-surface ${
                                          isChosen
                                            ? "ring-2 ring-cobalt border-cobalt"
                                            : "border-rule hover:border-ink/40"
                                        }`}
                                      >
                                        <img
                                          src={`/api/brand/assets/${encodeURIComponent(asset.id)}`}
                                          alt={asset.label}
                                          className="w-full h-full object-cover"
                                        />
                                        {isChosen && (
                                          <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-cobalt text-white text-[9px] font-bold flex items-center justify-center">
                                            ✓
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={uploadingBrandAsset}
                                onClick={() => brandAssetUploadInputRef.current?.click()}
                                className="cursor-pointer active:scale-[0.98] text-[11px] font-medium text-cobalt hover:underline disabled:opacity-50"
                              >
                                {uploadingBrandAsset ? "Uploading…" : "+ Upload image"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setOpenMenu(null)}
                                className="cursor-pointer text-[11px] font-medium text-ink hover:text-cobalt"
                              >
                                Done
                              </button>
                            </div>
                          </div>
                        )}

                        {visualChoice !== "none" && (
                          <div className="mt-1.5 pt-2.5 px-3.5 pb-1.5 border-t border-rule space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                              Optional art direction (any concept)
                            </div>
                            <input
                              type="text"
                              value={customArtDirection}
                              onChange={(e) =>
                                setCustomArtDirection(e.target.value)
                              }
                              placeholder="e.g., minimalist ink sketch, chart, stone desk..."
                              className="clean-input w-full rounded-lg px-2.5 py-1.5 text-[11.5px] text-ink bg-paper"
                            />
                          </div>
                        )}
                      </div>
                    )}
                    </div>
                  )}

                  {!activeInspiration && ws.brand.companyBrandEnabled && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none hover:text-ink">
                      <input
                        type="checkbox"
                        checked={brandBlend}
                        onChange={(e) => setBrandBlend(e.target.checked)}
                        className="accent-ink rounded"
                      />
                      <span>
                        Mention {ws.brand.brandName.trim() || "my brand"}
                      </span>
                    </label>
                  )}
                </div>

                {activeInspiration && ws.brand.companyBrandEnabled && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-ink font-medium">
                    <input
                      type="checkbox"
                      checked={brandBlend}
                      onChange={(e) => setBrandBlend(e.target.checked)}
                      className="accent-cobalt rounded"
                    />
                    <span>
                      Mention {ws.brand.brandName.trim() || "my brand"}
                    </span>
                  </label>
                )}
              </div>
            </form>
          </div>

          {/* BELOW: 3-COLUMN LINKEDIN MOBILE POSTS GRID */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">
                Exact LinkedIn feed preview · Auto-assembled from your voice, My
                Brain &amp; optional Brand DNA
              </span>
            </div>

            {filteredPosts.length === 0 && !(genProgress.progress.active && pendingCardMeta) ? (
              <div className="text-center py-12 text-xs text-muted">
                No posts in this view yet. Create one above.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-start">
                {genProgress.progress.active && pendingCardMeta && (
                  <div className="flex flex-col gap-2">
                    <div className="px-1 flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="inline-flex items-center gap-1.5 font-medium text-cobalt">
                        <span className="w-1.5 h-1.5 rounded-full bg-cobalt animate-pulse" />
                        <span>
                          Creating · {Math.round(genProgress.progress.percent)}%
                        </span>
                      </span>
                      <span className="text-muted truncate">
                        {pendingCardMeta.voiceName}
                      </span>
                    </div>

                    <LinkedInPostCard
                      highlightBorder
                      author={{
                        name: ws.brain.displayName,
                        headline: authorHeadline,
                        avatarUrl: safeAuthorAvatar || null,
                        initials: authorInitials,
                        avatarBg: "#0562EF",
                        connectionDegree: "1st",
                        timestampLabel: "Just now",
                      }}
                      bodyText={
                        genProgress.progress.partialHook ||
                        pendingCardMeta.topic
                      }
                      hasMedia={pendingCardMeta.wantsVisual}
                      mediaSlot={
                        pendingCardMeta.wantsVisual ? (
                          <div className="relative border-y border-black/[0.08] bg-sidebar aspect-[4/5] p-6 flex flex-col items-center justify-center gap-3 overflow-hidden">
                            <SkeletonBone
                              tone="soft"
                              className="absolute inset-0 rounded-none"
                            />
                            <div className="relative z-10 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/95 border border-[#0562EF]/20 shadow-xs">
                              <CircularProgressSpinner
                                percent={genProgress.progress.percent}
                                size="xs"
                                tone="cobalt"
                              />
                              <span className="text-xs font-medium text-ink">
                                {genProgress.progress.label}
                              </span>
                            </div>
                            <div className="relative z-10 w-full max-w-[220px] h-1.5 rounded-full bg-white/80 border border-[#0562EF]/10 overflow-hidden">
                              <div
                                className="h-full bg-cobalt rounded-full transition-all duration-200"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.round(genProgress.progress.percent)
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>
                        ) : null
                      }
                      engagement={{
                        mode: "preview",
                        rightLabel: `${Math.round(genProgress.progress.percent)}% ready`,
                      }}
                    />
                  </div>
                )}

                {filteredPosts.map((post) => {
                  const hasMedia =
                    post.visualFormat !== "none" &&
                    post.visualStatus !== "none" &&
                    post.visualStatus !== "degraded_text_only";
                  const statusDot =
                    post.status === "scheduled" || post.status === "published"
                      ? "bg-emerald-600"
                      : post.status === "planned"
                        ? "bg-amber-500"
                        : post.status === "failed"
                          ? "bg-red-600"
                          : "bg-muted";

                  const mediaSlot = renderPostMediaBlock(post);

                  return (
                    <div key={post.id} className="flex flex-col gap-2">
                      {/* Whisper-Quiet Meta Row */}
                      <div className="px-1 flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${statusDot}`}
                          />
                          <span>{post.statusLabel}</span>
                        </span>
                        <span className="text-muted truncate">
                          {post.voiceName}
                        </span>
                      </div>

                      {/* Exact LinkedIn Feed Post Replica */}
                      <LinkedInPostCard
                        author={{
                          name: ws.brain.displayName,
                          headline: authorHeadline,
                          avatarUrl: safeAuthorAvatar || null,
                          initials: authorInitials,
                          avatarBg: ws.brand.primaryHex || "#0562EF",
                          connectionDegree: "1st",
                          timestampLabel:
                            post.status === "published" ? "Live" : "1h",
                        }}
                        bodyText={post.bodyText}
                        hasMedia={hasMedia}
                        mediaSlot={mediaSlot}
                        firstCommentText={post.firstCommentText || null}
                        onMoreClick={() => setEditingPost(post)}
                        engagement={{
                          mode:
                            post.status === "published" ? "live" : "preview",
                          rightLabel:
                            post.status === "scheduled"
                              ? "Queued"
                              : post.status === "planned"
                                ? "Planned"
                                : post.status === "published"
                                  ? "Synced"
                                  : undefined,
                        }}
                      />

                      {/* BrandToPost Studio Visual Controls Below LinkedIn Card */}
                      {renderStudioVisualTray(post)}

                      {/* Clean Studio Actions Below Card */}
                      <div className="px-1 pt-0.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingPost(post)}
                          className="text-xs font-medium text-ink-soft hover:text-cobalt transition-colors"
                        >
                          Edit copy
                        </button>
                        {post.status === "published" ? (
                          <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                            Live on LinkedIn ✓
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSchedulingPost(post)}
                            className="px-3.5 py-1.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                          >
                            {post.status === "scheduled"
                              ? "Reschedule"
                              : "Schedule"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Shared Focused Post Editor Modal (#post-editor-modal) */}
      <PostEditorModal
        post={editingPost}
        author={{
          name: ws.brain.displayName,
          headline: authorHeadline,
          avatarUrl: safeAuthorAvatar || null,
          initials: authorInitials,
          avatarBg: ws.brand.primaryHex || "#0562EF",
          connectionDegree: "1st",
          timestampLabel: "Just now",
        }}
        extraBannedPhrases={ws.brain.bannedPhrases}
        isPending={isPending}
        onClose={() => setEditingPost(null)}
        onAutoCleaned={() =>
          showToast("Cleaned AI clichés, formatting & links")
        }
        onSave={(input) => {
          startTransition(async () => {
            const snap = await updatePostCopyAndStatusAction(input);
            setWs(snap.ws);
            setPosts(snap.posts);
            setEditingPost(null);
            router.refresh();
            showToast(
              input.nextStatus === "planned"
                ? "Saved as safe Planned slot (never auto-posts)"
                : "Post copy updated"
            );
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
            try {
              const snap = await schedulePostAction(input);
              setWs(snap.ws);
              setPosts(snap.posts);
              setSchedulingPost(null);
              router.refresh();
              showToast(
                snap.error ?? "Scheduled to LinkedIn via bundle.social!"
              );
            } catch (err) {
              showToast(
                err instanceof Error
                  ? err.message
                  : "Could not schedule post — please try again."
              );
            }
          });
        }}
        onPublishNow={(input) => {
          startTransition(async () => {
            try {
              const snap = await publishNowAction(input);
              setWs(snap.ws);
              setPosts(snap.posts);
              setSchedulingPost(null);
              router.refresh();
              showToast(
                snap.error ?? "Published live to LinkedIn via bundle.social!"
              );
            } catch (err) {
              showToast(
                err instanceof Error
                  ? err.message
                  : "Could not publish post — check your LinkedIn connection."
              );
            }
          });
        }}
      />

      {lightboxPost && lightboxPost.finalAssetR2Key && (
        <div
          className="fixed inset-0 z-50 bg-ink/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
          onClick={() => setLightboxPost(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Full resolution visual preview"
            onClick={(e) => e.stopPropagation()}
            className="bg-paper border border-rule rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="px-4 py-3 border-b border-rule flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink truncate">
                  {lightboxPost.visualSpec?.slides?.[0]?.headline ?? lightboxPost.topic}
                </div>
                <div className="text-[11px] text-muted">1080 × 1350 LinkedIn 4:5 HD</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/posts/${encodeURIComponent(lightboxPost.id)}/asset?kind=final&v=${lightboxPost.version}&download=1`}
                  className="px-3 py-1.5 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors"
                >
                  Download PNG ↗
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxPost(null)}
                  className="px-2.5 py-1.5 rounded-lg border border-rule text-xs text-ink-soft hover:text-cobalt hover:border-cobalt"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="bg-surface max-h-[78vh] flex items-center justify-center p-3 overflow-auto">
              <img
                src={`/api/posts/${encodeURIComponent(lightboxPost.id)}/asset?kind=final&v=${lightboxPost.version}`}
                alt={lightboxPost.visualSpec?.slides?.[0]?.headline ?? lightboxPost.topic}
                className="max-h-[72vh] w-auto rounded-lg shadow-md object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-3.5 py-2 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </section>
  );
}
