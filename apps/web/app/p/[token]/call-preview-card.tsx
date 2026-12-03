"use client";

import type { WorkspacePostRecord } from "@brandtopost/db";
import { useState } from "react";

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

  return (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-xl bg-white border border-rule rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-rule">
          <div className="space-y-1">
            <div className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-cobalt">
              15-Minute Post-Call Preview
            </div>
            <h1 className="serif-display text-3xl text-ink">
              Morning AI Call Draft for {recipientName}
            </h1>
            <p className="text-xs text-muted">{post.statusLabel}</p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 ${
              isCancelled
                ? "bg-amber-50 text-amber-800 border border-amber-200"
                : isPublished
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-surface text-ink"
            }`}
          >
            {isCancelled
              ? "Cancelled (Draft)"
              : isPublished
                ? "Published"
                : "Scheduled"}
          </span>
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
            LinkedIn Caption
          </label>
          <textarea
            rows={8}
            disabled={isCancelled || isPublished}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            className="clean-input w-full rounded-xl p-4 text-[13.5px] leading-relaxed text-ink bg-paper/40 resize-y disabled:opacity-65"
          />
        </div>

        {feedback && (
          <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
            {feedback}
          </div>
        )}

        {!isCancelled && !isPublished && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("cancel")}
              className="px-4 py-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              Cancel Auto-Publish (Save as Draft)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction("update_caption")}
              className="px-4 py-2.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              Save Caption Edits
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
