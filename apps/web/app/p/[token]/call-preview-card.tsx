"use client";

import type { WorkspacePostRecord } from "@brandtopost/db";
import { useState } from "react";
import {
  LinkedInDocumentViewer,
  LinkedInPostCard,
  deriveLinkedInInitials,
  formatLinkedInDocumentTitle,
} from "@/app/_components/linkedin";

export function CallPreviewCardClient({
  token,
  recipientName,
  initialPost,
}: {
  token: string;
  recipientName: string;
  initialPost: WorkspacePostRecord;
}) {
  const [post, setPost] = useState<WorkspacePostRecord>(initialPost);
  const [bodyText, setBodyText] = useState<string>(initialPost.bodyText);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleAction(action: "cancel" | "update_caption") {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/public/preview/${encodeURIComponent(token)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            bodyText: action === "update_caption" ? bodyText : undefined,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        post?: WorkspacePostRecord;
      };
      if (!res.ok || !json.ok) {
        setFeedback(json.error ?? "Unable to update post.");
        return;
      }
      if (json.post) {
        setPost(json.post);
        setBodyText(json.post.bodyText);
      }
      setFeedback(
        action === "cancel"
          ? "Auto-publish cancelled — moved safely to Drafts."
          : "Saved caption edits — scheduled publish remains active."
      );
    } finally {
      setBusy(false);
    }
  }

  const isCancelled = post.status === "draft";
  const isPublished = post.status === "published";
  const slides = post.visualSpec?.slides ?? [];

  let mediaSlot: React.ReactNode = null;
  if (post.visualFormat === "pdf_deck" && slides.length > 0) {
    mediaSlot = (
      <LinkedInDocumentViewer
        documentTitle={formatLinkedInDocumentTitle(
          slides[0]?.headline ?? post.topic,
          "LinkedIn Carousel Deck"
        )}
        enableLivePdf={false}
        fallbackSlides={slides.map((sl) => ({
          eyebrow: sl.eyebrow,
          headline: sl.headline,
          supportingText: sl.supportingText,
          layoutMode: sl.layoutMode,
          proofLabel: post.proof || undefined,
        }))}
        fallbackStyle={{
          accentHex: post.visualSpec?.palette.accentHex ?? "#0562EF",
          paperHex: post.visualSpec?.palette.paperHex ?? "#F8FAFC",
          inkHex: post.visualSpec?.palette.inkHex ?? "#0A0A0A",
        }}
      />
    );
  } else if (
    post.visualFormat === "custom_upload" &&
    (post.uploadedMediaDataUrl || post.finalAssetR2Key)
  ) {
    const customSrc =
      post.uploadedMediaDataUrl ??
      `/api/posts/${encodeURIComponent(post.id)}/asset?kind=final&v=${post.version}`;
    mediaSlot = (
      <div className="border-y border-black/[0.08] bg-[#F3F2EF]">
        <img
          src={customSrc}
          alt="Attached visual"
          className="w-full max-h-[360px] object-cover block"
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-xl space-y-5">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-rule">
          <div className="space-y-1">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-cobalt">
              15-Minute Post-Call Preview
            </div>
            <h1 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink">
              Morning AI Call Draft for {recipientName}
            </h1>
            <p className="text-xs text-muted">{post.statusLabel}</p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
              isCancelled
                ? "bg-amber-50 text-amber-800 border border-amber-200"
                : isPublished
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-surface text-cobalt border border-[#0562EF]/20"
            }`}
          >
            {isCancelled
              ? "Cancelled (Draft)"
              : isPublished
                ? "Published"
                : "Scheduled"}
          </span>
        </div>

        <LinkedInPostCard
          author={{
            name: recipientName,
            headline: "LinkedIn Profile · Scheduled Post Preview",
            initials: deriveLinkedInInitials(recipientName),
            connectionDegree: "You",
            timestampLabel: isPublished ? "Live" : "Scheduled",
          }}
          bodyText={bodyText}
          hasMedia={Boolean(mediaSlot)}
          mediaSlot={mediaSlot}
          firstCommentText={post.firstCommentText || null}
          editable={{
            value: bodyText,
            onChange: setBodyText,
            disabled: isCancelled || isPublished,
            rows: 8,
            placeholder: "Edit your LinkedIn post copy…",
          }}
          engagement={{
            mode: isPublished ? "live" : "preview",
            rightLabel: isCancelled
              ? "Moved to Drafts"
              : isPublished
                ? "Live on LinkedIn"
                : "Queued to publish",
          }}
        />

        {feedback && (
          <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
            {feedback}
          </div>
        )}

        {!isCancelled && !isPublished && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("cancel")}
              className="px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              Stop Auto-Post
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("update_caption")}
              className="px-5 py-2.5 rounded-xl bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              Save Changes
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
