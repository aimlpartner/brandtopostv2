"use client";

import type {
  PostComposerType,
  WorkspaceCoreState,
  WorkspacePostRecord,
} from "@brandtopost/db";
import { computeLinkedInMobileFold } from "@brandtopost/lint";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  PostEditorModal,
  SchedulePostModal,
} from "../../_components/post-modals";
import {
  clearDraftPrefillAction,
  createManualPostAction,
  generateGuidedPostAction,
  getPostsWorkspaceSnapshotAction,
  publishNowAction,
  regeneratePostVisualAction,
  schedulePostAction,
  switchPostVisualFormatAction,
  updatePostCopyAndStatusAction,
  uploadCustomPostVisualAction,
} from "../actions";

type PostsFilterTab = "all" | "draft" | "planned" | "scheduled";
type ComposerMode = "ai" | "manual";
type VisualPickerChoice = "auto" | "single" | "pdf_deck" | "none";

interface IdeaSuggestion {
  label: string;
  type: PostComposerType;
  topic: string;
  proof: string;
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
    label: "Auto (Best for post)",
    desc: "Art Director reads your post & picks single 4:5 plate or vector PDF deck",
  },
  {
    value: "single",
    label: "Single Visual (AI Art-Directed)",
    desc: "Clean 4:5 editorial still-life, ink sketch, or vector SVG data plate",
  },
  {
    value: "pdf_deck",
    label: "Multi-Slide PDF (Carousel)",
    desc: "Swipeable searchable LinkedIn vector PDF deck locked to your fonts",
  },
  {
    value: "none",
    label: "Text only",
    desc: "No image or PDF attached",
  },
];

const TOPIC_SUGGESTIONS_BRAND: IdeaSuggestion[][] = [
  [
    {
      label: "Customer call lesson",
      type: "story",
      topic:
        "What a founder told me on a call about hating blank AI prompt boxes",
      proof:
        "He had 14 untouched ChatGPT drafts and booked 6 demos from 2 voice notes",
    },
    {
      label: "Contrarian LinkedIn take",
      type: "contrarian",
      topic:
        "Posting daily AI templates hurts your reach instead of helping it",
      proof: "Audited 20 founder accounts and reach dropped on 17 of them",
    },
    {
      label: "Pricing simplification win",
      type: "win",
      topic: "Cutting 5 confusing pricing tiers down to 2 clean plans",
      proof: "Demo-to-paid conversion jumped 31% in 10 days",
    },
    {
      label: "3-step writing system",
      type: "howto",
      topic:
        "How to turn one 2-minute spoken rant into a week of LinkedIn posts",
      proof:
        "Record right after a call, strip filler words, pair with 1 clean visual",
    },
  ],
  [
    {
      label: "Behind our launch week",
      type: "bts",
      topic: "Why we built a free ChatGPT and Claude MCP server on our $0 plan",
      proof:
        "Users can edit drafts inside Claude while keeping publish confirmation safe",
    },
    {
      label: "Carousel mistake to avoid",
      type: "contrarian",
      topic: "Why AI-generated text images ruin LinkedIn carousels",
      proof:
        "Switched to HTML-to-PDF locked to exact brand hex codes with zero typos",
    },
    {
      label: "Quick client fix",
      type: "win",
      topic: "Rewriting 4 homepage sections beat a 90-day redesign",
      proof: "Lifted inbound bookings 38% in 2 weeks",
    },
    {
      label: "Anti-slop checklist",
      type: "howto",
      topic: "4 things I delete from every LinkedIn draft before hitting post",
      proof: "Em dashes, emojis, keyword hashtags, and warm-up intros",
    },
  ],
];

const TOPIC_SUGGESTIONS_PERSONAL: IdeaSuggestion[][] = [
  [
    {
      label: "Hard lesson from this week",
      type: "story",
      topic: "A mistake I made at work this week that saved me months later",
      proof: "Paused a full rewrite and fixed the bottleneck in 30 lines",
    },
    {
      label: "Unpopular industry take",
      type: "contrarian",
      topic:
        "Most career advice tells you to polish your resume instead of showing real work",
      proof: "2 honest project breakdowns beat 500 cold applications",
    },
    {
      label: "Step-by-step skill breakdown",
      type: "howto",
      topic: "How I broke down a messy problem in 3 simple steps",
      proof: "Cut load time from 4 seconds down to 180ms in 1 afternoon",
    },
    {
      label: "Behind the scenes of my work",
      type: "bts",
      topic: "What my actual Tuesday workflow looks like (no productivity hype)",
      proof: "2 hours deep work before checking Slack or email",
    },
  ],
  [
    {
      label: "What changed my mind",
      type: "story",
      topic:
        "1 piece of advice I ignored for 2 years that turned out to be right",
      proof:
        "Writing plainly like you speak gets 4x better replies than formal posts",
    },
    {
      label: "Team ownership lesson",
      type: "contrarian",
      topic: "More status meetings never fix unclear ownership",
      proof:
        "Cut 2 layers of weekly syncs and doubled shipping speed in 30 days",
    },
  ],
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
  const [suggestionBatch, setSuggestionBatch] = useState(0);

  // Composer inputs (pre-hydrated from Story Vault prefill when present!)
  const [postType, setPostType] = useState<PostComposerType>(
    initialWs.draftPrefill?.postType ?? "story"
  );
  const [topic, setTopic] = useState<string>(
    initialWs.draftPrefill?.topic ?? ""
  );
  const [proof, setProof] = useState<string>(
    initialWs.draftPrefill?.proof ?? ""
  );
  const [manualText, setManualText] = useState("");
  const [voiceStyleId, setVoiceStyleId] = useState<string>(
    initialWs.activeStyleId
  );
  const [visualChoice, setVisualChoice] = useState<VisualPickerChoice>(
    initialWs.draftPrefill?.requestedVisualFormat ?? "auto"
  );
  const [customArtDirection, setCustomArtDirection] = useState("");
  const [brandBlend, setBrandBlend] = useState<boolean>(
    initialWs.brand.companyBrandEnabled
  );

  // Custom dropdown open state ("type" | "voice" | "visual" | null)
  const [openMenu, setOpenMenu] = useState<
    "type" | "voice" | "visual" | null
  >(null);
  const composerRef = useRef<HTMLDivElement | null>(null);

  // Mobile card state: expanded "...more" IDs & carousel slide indices
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [slideIndices, setSlideIndices] = useState<Record<string, number>>({});

  // Custom visual upload hidden input
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPostId, setUploadingPostId] = useState<string | null>(null);

  // Shared Modal targets
  const [editingPost, setEditingPost] = useState<WorkspacePostRecord | null>(
    null
  );
  const [schedulingPost, setSchedulingPost] =
    useState<WorkspacePostRecord | null>(null);

  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Close custom popovers on click outside or Escape
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (
        composerRef.current &&
        e.target instanceof Node &&
        !composerRef.current.contains(e.target)
      ) {
        setOpenMenu(null);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenMenu(null);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Subscribe to Realtime SSE stream for live post / visual_specs / writing_styles updates
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as { table?: string };
        if (
          parsed.table === "posts" ||
          parsed.table === "visual_specs" ||
          parsed.table === "writing_styles"
        ) {
          void getPostsWorkspaceSnapshotAction().then((snap) => {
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
  const activeTypeOpt =
    POST_TYPE_OPTIONS.find((o) => o.value === postType) ?? POST_TYPE_OPTIONS[0];
  const activeVisualOpt =
    VISUAL_OPTIONS.find((o) => o.value === visualChoice) ?? VISUAL_OPTIONS[0];

  const ideaBank = ws.brand.companyBrandEnabled
    ? TOPIC_SUGGESTIONS_BRAND
    : TOPIC_SUGGESTIONS_PERSONAL;
  const activeIdeas = ideaBank[suggestionBatch % ideaBank.length] ?? [];

  const filteredPosts = posts.filter((p) => {
    if (filterTab === "all") return true;
    return p.status === filterTab;
  });

  const authorHeadline = ws.brand.companyBrandEnabled
    ? `Founder at ${ws.brand.brandName} · ${ws.brain.headline.slice(0, 48)}`
    : ws.brain.headline.slice(0, 68);
  const cleanBrandDomain = ws.brand.websiteUrl
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/.*$/, "");

  function handleSubmitComposer(e: React.FormEvent) {
    e.preventDefault();
    setOpenMenu(null);

    if (composerMode === "ai") {
      if (topic.trim().length < 3) {
        showToast("Tap one of the suggested ideas or type a quick topic first");
        return;
      }
      startTransition(async () => {
        const snap = await generateGuidedPostAction({
          postType,
          topic: topic.trim(),
          proof: proof.trim() || undefined,
          voiceStyleId: activeVoice?.id ?? "own",
          brandBlend: ws.brand.companyBrandEnabled && brandBlend,
          requestedVisualFormat: visualChoice,
          customArtDirection: customArtDirection.trim() || undefined,
        });
        setWs(snap.ws);
        setPosts(snap.posts);
        setTopic("");
        setProof("");
        setCustomArtDirection("");
        setFilterTab("all");
        router.refresh();
        showToast(
          snap.createdPost.visualFormat === "none"
            ? "Text-only post assembled via 6-layer engine"
            : `Assembled post + ${
                snap.createdPost.visualFormat === "pdf_deck"
                  ? "Multi-Slide Vector PDF"
                  : "Native 4:5 Visual"
              }`
        );
      });
    } else {
      if (manualText.trim().length < 5) {
        showToast("Write your LinkedIn post copy first");
        return;
      }
      startTransition(async () => {
        const snap = await createManualPostAction({
          bodyText: manualText.trim(),
          voiceStyleId: activeVoice?.id ?? "own",
          brandBlend: ws.brand.companyBrandEnabled && brandBlend,
          requestedVisualFormat: visualChoice,
          customArtDirection: customArtDirection.trim() || undefined,
        });
        setWs(snap.ws);
        setPosts(snap.posts);
        setManualText("");
        setCustomArtDirection("");
        setFilterTab("all");
        router.refresh();
        showToast("Added manual post with anti-slop & link check");
      });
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
        const snap = await uploadCustomPostVisualAction({
          postId: targetPostId,
          fileName: file.name,
          mimeType: file.type || "image/png",
          dataUrl,
        });
        setWs(snap.ws);
        setPosts(snap.posts);
        setUploadingPostId(null);
        showToast(`Attached ${file.name} to post`);
      });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function renderPostMediaBlock(post: WorkspacePostRecord) {
    if (post.visualStatus === "generating" || post.visualStatus === "queued") {
      return (
        <div className="border-y border-[#E0DFDC] bg-[#F6F5F1] p-6 flex flex-col items-center justify-center min-h-[220px] gap-2 animate-pulse">
          <div className="w-7 h-7 rounded-full border-2 border-ink border-t-transparent animate-spin" />
          <div className="text-xs font-medium text-ink">
            Art Director solving 4:5 layout &amp; Vision QC Gate…
          </div>
          <div className="text-[11px] font-mono text-muted">
            gemini-nano-banana-2.1 → Cloudflare Browser Run
          </div>
        </div>
      );
    }

    // Engineering Rule 9: Degraded visual fallback never blocks post!
    if (post.visualStatus === "degraded_text_only") {
      return (
        <div className="mx-3.5 mb-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs">
          <div className="text-amber-900">
            <span className="font-semibold">Text-only ready:</span> Visual
            render timed out — your post copy is safe to schedule.
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                const snap = await regeneratePostVisualAction({
                  postId: post.id,
                });
                setWs(snap.ws);
                setPosts(snap.posts);
                showToast("Retried visual generation");
              });
            }}
            className="px-2.5 py-1 rounded bg-amber-900 text-white text-[11px] font-medium shrink-0"
          >
            ↻ Retry visual
          </button>
        </div>
      );
    }

    if (post.visualFormat === "none" || post.visualStatus === "none") {
      return (
        <div className="px-3.5 pb-2.5 flex items-center gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                const snap = await switchPostVisualFormatAction({
                  postId: post.id,
                  targetFormat: "single",
                });
                setWs(snap.ws);
                setPosts(snap.posts);
                showToast("Generated Native 4:5 visual");
              });
            }}
            className="flex-1 py-1.5 rounded-lg border border-dashed border-rule hover:border-ink text-[11px] text-muted hover:text-ink transition-colors"
          >
            + Generate visual
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                const snap = await switchPostVisualFormatAction({
                  postId: post.id,
                  targetFormat: "pdf_deck",
                });
                setWs(snap.ws);
                setPosts(snap.posts);
                showToast("Generated multi-slide vector PDF deck");
              });
            }}
            className="flex-1 py-1.5 rounded-lg border border-dashed border-rule hover:border-ink text-[11px] text-muted hover:text-ink transition-colors"
          >
            + Generate PDF deck
          </button>
          <button
            type="button"
            onClick={() => {
              setUploadingPostId(post.id);
              uploadInputRef.current?.click();
            }}
            className="px-2.5 py-1.5 rounded-lg border border-dashed border-rule hover:border-ink text-[11px] text-muted hover:text-ink transition-colors"
          >
            Upload
          </button>
        </div>
      );
    }

    if (post.visualFormat === "custom_upload" && post.uploadedMediaDataUrl) {
      return (
        <div className="border-y border-[#E0DFDC]">
          <img
            src={post.uploadedMediaDataUrl}
            alt="Uploaded visual"
            className="w-full max-h-[290px] object-cover block"
          />
          {renderMediaControlFooter(post, "Switch to PDF")}
        </div>
      );
    }

    const spec = post.visualSpec;
    const slides = spec?.slides ?? [];
    const accentHex = spec?.palette.accentHex ?? ws.brand.primaryHex;
    const paperHex = spec?.palette.paperHex ?? "#F7F6F2";
    const footerSig =
      post.brandBlendUsed && ws.brand.companyBrandEnabled
        ? cleanBrandDomain
        : ws.brain.displayName;
    const badgeMark =
      post.brandBlendUsed && ws.brand.companyBrandEnabled
        ? ws.brand.brandName.charAt(0).toUpperCase()
        : ws.brain.displayName
            .split(/\s+/)
            .map((w) => w.charAt(0))
            .join("")
            .slice(0, 2)
            .toUpperCase();

    // Multi-Slide Vector LinkedIn PDF Deck Preview
    if (post.visualFormat === "pdf_deck" && slides.length > 0) {
      const total = slides.length;
      const activeIdx = ((slideIndices[post.id] ?? 0) % total + total) % total;
      const activeSlide = slides[activeIdx] ?? slides[0];
      const progressPct = ((activeIdx + 1) / total) * 100;
      const isCoverDark =
        activeIdx === 0 && post.brandBlendUsed && ws.brand.companyBrandEnabled;
      const slideBg = isCoverDark ? accentHex : paperHex;
      const slideFg = isCoverDark ? "#FAF7F2" : "#121210";
      const pdfSlug =
        post.topic
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 28) || "operator-deck";

      return (
        <div className="border-y border-[#E0DFDC]">
          <div className="px-3.5 py-2 bg-[#F3F2EF] flex items-center justify-between gap-2 text-[11.5px] text-[#00000099]">
            <span className="truncate font-medium text-[#000000cc]">
              {pdfSlug}.pdf{" "}
              <span className="font-normal text-[#00000099]">
                · {total} pages
              </span>
            </span>
            <span className="text-[10.5px] font-mono text-[#00000099] shrink-0">
              VECTOR PDF
            </span>
          </div>

          <div
            className="relative w-full aspect-[4/4.3] p-5 flex flex-col justify-between select-none overflow-hidden"
            style={{ background: slideBg, color: slideFg }}
          >
            <div className="flex items-center justify-between">
              <span
                className="w-6 h-6 rounded-full font-serif font-bold text-[10.5px] flex items-center justify-center overflow-hidden"
                style={{
                  background: isCoverDark ? "#FFFFFF" : "#121210",
                  color: isCoverDark ? "#121210" : "#FAF7F2",
                }}
              >
                {post.brandBlendUsed && ws.brand.logoDataUrl ? (
                  <img
                    src={ws.brand.logoDataUrl}
                    alt=""
                    className="w-4 h-4 object-contain"
                  />
                ) : (
                  badgeMark
                )}
              </span>
              <span className="bg-black/65 text-white text-[10.5px] font-mono px-2 py-0.5 rounded-full">
                {activeIdx + 1} / {total}
              </span>
            </div>

            <div className="my-auto pr-6 space-y-2">
              {activeSlide?.eyebrow && (
                <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] opacity-70">
                  {activeSlide.eyebrow}
                </div>
              )}
              <div className="serif-display text-[22px] leading-[1.16] font-medium">
                {activeSlide?.headline}
              </div>
              {activeSlide?.layoutMode === "svg_data" ? (
                <div className="space-y-1.5 pt-2">
                  <div className="space-y-0.5">
                    <div className="flex justify-between font-mono text-[9.5px] opacity-70">
                      <span>BEFORE</span>
                      <span>Default Habit</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-black/10 overflow-hidden">
                      <div className="h-full w-[88%] bg-black/30 rounded-full" />
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between font-mono text-[9.5px] font-semibold">
                      <span>AFTER</span>
                      <span>{post.proof || "Measured Lift"}</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-black/10 overflow-hidden">
                      <div
                        className="h-full w-[32%] rounded-full"
                        style={{ background: accentHex }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                activeSlide?.supportingText && (
                  <p className="text-xs leading-relaxed opacity-85">
                    {activeSlide.supportingText}
                  </p>
                )
              )}
            </div>

            <div className="flex items-center justify-between text-[10.5px] opacity-75 pt-2 border-t border-current/15">
              <span className="truncate pr-2">{footerSig}</span>
              <span className="text-[10px] shrink-0">Swipe →</span>
            </div>

            {activeIdx > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSlideIndices((prev) => ({
                    ...prev,
                    [post.id]: activeIdx - 1,
                  }))
                }
                className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center text-sm shadow"
              >
                ‹
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setSlideIndices((prev) => ({
                  ...prev,
                  [post.id]: (activeIdx + 1) % total,
                }))
              }
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center text-sm shadow"
            >
              ›
            </button>
          </div>

          <div className="w-full h-[3px] bg-[#E0DFDC]">
            <div
              className="h-full bg-[#0A66C2] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {renderMediaControlFooter(post, "Switch to Single")}
        </div>
      );
    }

    // Single 4:5 Autonomous Visual Preview (Bottom Paper Band / Vector SVG Data / Ink Sketch / Continuous Overlay)
    const primarySlide = slides[0];
    const mode = primarySlide?.layoutMode ?? "continuous_overlay";

    return (
      <div className="border-y border-[#E0DFDC]">
        {mode === "bottom_paper_band" ? (
          <div className="w-full aspect-[4/4.3] flex flex-col overflow-hidden">
            <div
              className="flex-1 relative p-4 flex flex-col justify-between"
              style={{
                background: `radial-gradient(circle at 72% 28%, ${accentHex} 0%, #0E1726 100%)`,
              }}
            >
              <div className="flex items-center justify-between text-[10px] text-white/75 font-mono uppercase tracking-wider">
                <span>{primarySlide?.eyebrow ?? "EDITORIAL PLATE"}</span>
                <span>QC {post.qcScore ?? 9}/10</span>
              </div>
              {/* Abstract architectural still-life geometry (zero fake AI faces) */}
              <div className="my-auto flex items-center justify-end pr-4">
                <div className="w-20 h-24 rounded-tr-3xl bg-[#EAE6DC]/90 shadow-lg mr-2" />
                <div className="w-14 h-16 rounded-t-xl bg-white/30 backdrop-blur-xs" />
              </div>
            </div>
            <div
              className="px-5 py-4 flex items-center justify-between gap-3 border-t border-rule"
              style={{ background: paperHex, color: "#121210" }}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="serif-display text-[20px] leading-[1.15] font-medium">
                  {primarySlide?.headline ?? post.topic}
                </div>
                {primarySlide?.supportingText && (
                  <div className="text-[11.5px] text-ink-soft truncate">
                    {primarySlide.supportingText}
                  </div>
                )}
              </div>
              <span className="w-7 h-7 rounded-full bg-ink text-paper font-serif text-xs font-bold flex items-center justify-center shrink-0 overflow-hidden">
                {post.brandBlendUsed && ws.brand.logoDataUrl ? (
                  <img
                    src={ws.brand.logoDataUrl}
                    alt=""
                    className="w-4 h-4 object-contain bg-white p-0.5 rounded-full"
                  />
                ) : (
                  badgeMark
                )}
              </span>
            </div>
          </div>
        ) : mode === "svg_data" ? (
          <div
            className="w-full aspect-[4/4.2] p-5 flex flex-col justify-between"
            style={{ background: paperHex, color: "#121210" }}
          >
            <div className="flex items-center justify-between text-[10px] text-muted font-mono uppercase tracking-wider">
              <span>{primarySlide?.eyebrow ?? "VECTOR DATA PLATE"}</span>
              <span className="w-6 h-6 rounded-full bg-ink text-paper font-serif text-[10.5px] font-bold flex items-center justify-center">
                {badgeMark}
              </span>
            </div>
            <div className="space-y-3 my-2">
              <div className="serif-display text-[22px] leading-[1.15] font-medium">
                {primarySlide?.headline ?? post.topic}
              </div>
              <div className="space-y-2 pt-1">
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[10px] text-muted">
                    <span>BEFORE</span>
                    <span>Unmeasured Baseline</span>
                  </div>
                  <div className="h-3 rounded-full bg-surface overflow-hidden">
                    <div className="h-full w-[92%] bg-ink/35 rounded-full" />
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
                      className="h-full w-[24%] rounded-full"
                      style={{ background: accentHex }}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-[10.5px] text-muted pt-2 border-t border-rule">
              <span>{footerSig}</span>
              <span className="font-mono text-[10px]">QC {post.qcScore ?? 9}/10</span>
            </div>
          </div>
        ) : (
          <div
            className="w-full aspect-[4/4.2] p-5 flex flex-col justify-between"
            style={{
              background:
                spec?.visualFamily === "ink_sketch" ? "#FAF9F5" : accentHex,
              color:
                spec?.visualFamily === "ink_sketch" ? "#121210" : "#FAF7F2",
              backgroundImage:
                spec?.visualFamily === "ink_sketch"
                  ? "radial-gradient(rgba(18,18,16,0.14) 1px, transparent 1px)"
                  : undefined,
              backgroundSize:
                spec?.visualFamily === "ink_sketch" ? "14px 14px" : undefined,
            }}
          >
            <div className="flex items-center justify-between text-[10px] opacity-75 font-mono uppercase tracking-wider">
              <span className="truncate">{post.visualConceptLabel}</span>
              <span
                className="w-6 h-6 rounded-full font-serif text-[10.5px] font-bold flex items-center justify-center shrink-0"
                style={{
                  background:
                    spec?.visualFamily === "ink_sketch" ? "#121210" : "#FFFFFF",
                  color:
                    spec?.visualFamily === "ink_sketch" ? "#FAF7F2" : "#121210",
                }}
              >
                {badgeMark}
              </span>
            </div>

            <div className="space-y-2 my-3">
              <div className="serif-display text-[23px] leading-[1.16] font-medium">
                {primarySlide?.headline ?? post.topic}
              </div>
              {primarySlide?.supportingText && (
                <p className="text-xs opacity-85 leading-relaxed">
                  {primarySlide.supportingText}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between text-[10.5px] opacity-75 pt-2 border-t border-current/20">
              <span className="truncate pr-2">{footerSig}</span>
              <span className="font-mono text-[10px]">
                QC {post.qcScore ?? 9}/10
              </span>
            </div>
          </div>
        )}

        {renderMediaControlFooter(post, "Switch to PDF")}
      </div>
    );
  }

  function renderMediaControlFooter(
    post: WorkspacePostRecord,
    switchLabel: "Switch to PDF" | "Switch to Single"
  ) {
    const nextFmt = switchLabel === "Switch to PDF" ? "pdf_deck" : "single";
    return (
      <div className="px-3.5 py-1.5 bg-[#FAF9F7] border-t border-[#E0DFDC] flex items-center justify-between gap-2 text-[11px] text-muted">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                const snap = await regeneratePostVisualAction({
                  postId: post.id,
                });
                setWs(snap.ws);
                setPosts(snap.posts);
                showToast("Regenerated clean plate & solved continuous layout");
              });
            }}
            className="hover:text-ink font-medium"
          >
            ↻ Regenerate
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                const snap = await switchPostVisualFormatAction({
                  postId: post.id,
                  targetFormat: nextFmt,
                });
                setWs(snap.ws);
                setPosts(snap.posts);
                showToast(
                  nextFmt === "pdf_deck"
                    ? "Switched to Multi-Slide Vector PDF"
                    : "Switched to Single 4:5 Visual"
                );
              });
            }}
            className="hover:text-ink"
          >
            {switchLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              setUploadingPostId(post.id);
              uploadInputRef.current?.click();
            }}
            className="hover:text-ink"
          >
            Upload
          </button>
        </div>
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            startTransition(async () => {
              const snap = await switchPostVisualFormatAction({
                postId: post.id,
                targetFormat: "none",
              });
              setWs(snap.ws);
              setPosts(snap.posts);
              showToast("Removed visual (text-only post)");
            });
          }}
          className="hover:text-red-700"
        >
          Remove
        </button>
      </div>
    );
  }

  return (
    <section className="flex flex-col h-full overflow-hidden relative">
      {/* Header */}
      <header className="h-14 px-7 border-b border-rule bg-paper flex items-center justify-between shrink-0">
        <div className="flex items-center gap-5">
          <h1 className="text-[15px] font-semibold text-ink">Posts</h1>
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
                      ? "font-semibold text-ink border-b-2 border-ink"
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
          className="text-xs font-medium text-ink-soft hover:text-ink transition-colors"
        >
          Record 2-min voice note →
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
      <div className="flex-1 overflow-y-auto px-7 py-6">
        <div className="w-full max-w-[1440px] mx-auto space-y-7">
          {/* TOP: OPEN FULL-WIDTH COMPOSER */}
          <div ref={composerRef} className="pb-6 border-b border-rule">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <span className="text-[13px] font-semibold text-ink">
                  New post
                </span>
                <div className="inline-flex items-center bg-surface p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setComposerMode("ai")}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                      composerMode === "ai"
                        ? "bg-ink text-paper"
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
                        ? "bg-ink text-paper"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    Write Manually
                  </button>
                </div>
              </div>

              {composerMode === "ai" && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-muted text-[11px] mr-0.5">Ideas:</span>
                  {activeIdeas.map((idea) => (
                    <button
                      key={idea.label}
                      type="button"
                      onClick={() => {
                        setPostType(idea.type);
                        setTopic(idea.topic);
                        setProof(idea.proof);
                        showToast("Idea loaded — tweak or hit Generate Post");
                      }}
                      className="px-2.5 py-1 rounded-full bg-surface/80 hover:bg-surface text-xs text-ink-soft hover:text-ink transition-colors"
                    >
                      {idea.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSuggestionBatch((b) => b + 1)}
                    className="text-[11px] font-medium text-cobalt hover:underline ml-1"
                  >
                    ↻ More
                  </button>
                </div>
              )}
            </div>

            {/* Attached Story Vault Reference Banner */}
            {ws.draftPrefill && (
              <div className="mb-3 text-xs flex items-center justify-between gap-2 text-ink-soft bg-surface/80 px-3 py-1.5 rounded-lg">
                <div className="truncate">
                  <span className="font-semibold text-cobalt mr-1.5">
                    Story Vault Reference:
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

            <form onSubmit={handleSubmitComposer} className="space-y-3.5">
              {composerMode === "ai" ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
                  {/* Custom Post Type Popover */}
                  <div className="lg:col-span-2 relative">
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
                      placeholder="e.g., 2-min note booked 6 demos"
                      className="clean-input w-full rounded-lg px-3.5 py-2.5 text-[13px] text-ink placeholder:text-muted"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <button
                      type="submit"
                      disabled={isPending}
                      className="w-full py-2.5 px-4 bg-ink hover:bg-cobalt text-paper text-[13px] font-medium rounded-lg transition-colors disabled:opacity-60"
                    >
                      {isPending ? "Assembling…" : "Generate Post →"}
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
                      disabled={isPending}
                      className="py-2 px-5 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
                    >
                      Add to Posts
                    </button>
                  </div>
                </div>
              )}

              {/* Quiet Custom Controls Strip: Voice Picker + Visual Picker + Mention Brand */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs text-ink-soft">
                <div className="flex flex-wrap items-center gap-6">
                  {/* Custom Voice Picker */}
                  <div className="relative inline-flex items-center gap-1.5">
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
                      <div className="absolute left-0 top-full mt-1.5 w-[280px] bg-white border border-rule rounded-xl shadow-lg py-1.5 z-40">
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
                        <div className="mt-1 pt-1 border-t border-rule px-2">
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

                  {/* Custom Visual Picker */}
                  <div className="relative inline-flex items-center gap-1.5">
                    <span className="text-muted">Visual:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenu((m) => (m === "visual" ? null : "visual"))
                      }
                      className="inline-flex items-center gap-1.5 py-1 px-2 -mx-1 rounded-lg hover:bg-surface/90 text-xs font-medium text-ink transition-colors"
                    >
                      <span>
                        {customArtDirection && visualChoice !== "none"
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

                    {openMenu === "visual" && (
                      <div className="absolute left-0 top-full mt-1.5 w-[315px] bg-white border border-rule rounded-xl shadow-lg py-2 z-40">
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
                                }
                                setOpenMenu(null);
                              }}
                              className={`w-full px-3.5 py-2 text-left flex items-start justify-between gap-2 transition-colors ${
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

                  {ws.brand.companyBrandEnabled && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none hover:text-ink">
                      <input
                        type="checkbox"
                        checked={brandBlend}
                        onChange={(e) => setBrandBlend(e.target.checked)}
                        className="accent-ink rounded"
                      />
                      <span>Mention {ws.brand.brandName}</span>
                    </label>
                  )}
                </div>
              </div>
            </form>
          </div>

          {/* BELOW: 3-COLUMN LINKEDIN MOBILE POSTS GRID */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">
                LinkedIn mobile preview · Auto-assembled from your voice, My
                Brain &amp; optional Brand DNA (50ch fold)
              </span>
            </div>

            {filteredPosts.length === 0 ? (
              <div className="text-center py-12 text-xs text-muted">
                No posts in this view yet. Create one above.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-start">
                {filteredPosts.map((post, idx) => {
                  const hasMedia =
                    post.visualFormat !== "none" &&
                    post.visualStatus !== "none" &&
                    post.visualStatus !== "degraded_text_only";
                  const fold = computeLinkedInMobileFold(
                    post.bodyText,
                    hasMedia
                  );
                  const isExpanded = Boolean(expandedIds[post.id]);
                  const statusDot =
                    post.status === "scheduled" || post.status === "published"
                      ? "bg-emerald-600"
                      : post.status === "planned"
                        ? "bg-amber-500"
                        : post.status === "failed"
                          ? "bg-red-600"
                          : "bg-muted";

                  const mockLikes = [148, 219, 96][idx % 3] ?? 148;
                  const mockCmts = [27, 41, 18][idx % 3] ?? 27;
                  const mockReposts = [9, 14, 5][idx % 3] ?? 9;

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

                      {/* Exact LinkedIn Mobile Feed Card */}
                      <div className="li-mobile-card bg-white border border-[#E0DFDC] rounded-xl overflow-hidden flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
                        <div>
                          {/* Author Header */}
                          <div className="px-3.5 pt-3 pb-2 flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div className="w-11 h-11 rounded-full overflow-hidden bg-ink text-paper text-xs font-semibold flex items-center justify-center shrink-0">
                                <img
                                  src={ws.brain.avatarUrl}
                                  alt={ws.brain.displayName}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1 leading-[1.2]">
                                  <span className="text-[14px] font-semibold text-[#000000e6] truncate">
                                    {ws.brain.displayName}
                                  </span>
                                  <span className="text-[12px] text-[#00000099] shrink-0">
                                    · 1st
                                  </span>
                                </div>
                                <div className="text-[12px] text-[#00000099] leading-[1.25] truncate mt-0.5">
                                  {authorHeadline}
                                </div>
                                <div className="text-[11.5px] text-[#00000099] mt-0.5">
                                  1h · 🌐
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* LinkedIn Mobile Body with ...more Fold */}
                          <div className="px-3.5 pb-2.5 text-[13.5px] leading-[1.42] text-[#000000e6] whitespace-pre-line break-words">
                            {!fold.needsFold || isExpanded ? (
                              <>
                                {fold.fullText}
                                {fold.needsFold && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedIds((prev) => ({
                                        ...prev,
                                        [post.id]: false,
                                      }))
                                    }
                                    className="text-[#00000099] hover:text-[#0A66C2] font-normal ml-1"
                                  >
                                    ...less
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                {fold.previewText}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedIds((prev) => ({
                                      ...prev,
                                      [post.id]: true,
                                    }))
                                  }
                                  className="text-[#00000099] hover:text-[#0A66C2] font-normal"
                                >
                                  ...more
                                </button>
                              </>
                            )}
                          </div>

                          {/* Edge-to-Edge Media Block */}
                          {renderPostMediaBlock(post)}
                        </div>

                        {/* Auto First Comment Indicator + LinkedIn Social Footer */}
                        <div>
                          {post.firstCommentText && (
                            <div className="px-3.5 py-1.5 bg-[#F8F7F4] border-t border-[#EBEBEB] text-[11px] text-ink-soft truncate">
                              <span className="font-semibold text-cobalt">
                                Auto 1st Comment (+1m):
                              </span>{" "}
                              {post.firstCommentText}
                            </div>
                          )}

                          <div className="px-3.5 py-2 flex items-center justify-between text-[12px] text-[#00000099] border-b border-[#EBEBEB]">
                            <span>👍 💡 ❤️ {mockLikes}</span>
                            <span>
                              {mockCmts} comments · {mockReposts} reposts
                            </span>
                          </div>

                          <div className="px-1 py-1.5 grid grid-cols-4 text-[#00000099] text-[11px] font-semibold text-center">
                            <div className="py-1">Like</div>
                            <div className="py-1">Comment</div>
                            <div className="py-1">Repost</div>
                            <div className="py-1">Send</div>
                          </div>
                        </div>
                      </div>

                      {/* Clean Borderless Card Actions Below Mobile Preview */}
                      <div className="px-1 pt-0.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingPost(post)}
                          className="text-xs font-medium text-ink-soft hover:text-ink transition-colors"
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
                            className="px-3.5 py-1.5 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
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
