"use client";

import type { PublicTeamDraftCardView } from "@brandtopost/core";
import { useState } from "react";

export function TeamReviewCardClient({
  token,
  senderName,
  masterUpdate,
  initialCards,
}: {
  token: string;
  senderName: string;
  masterUpdate: string;
  initialCards: PublicTeamDraftCardView[];
}) {
  const [cards, setCards] = useState<PublicTeamDraftCardView[]>(initialCards);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  }

  async function submitAction(
    card: PublicTeamDraftCardView,
    action: "copied" | "approve_schedule"
  ) {
    const bodyText = edits[card.draftId] ?? card.bodyText;
    setBusyId(card.draftId);

    if (action === "copied") {
      try {
        await navigator.clipboard.writeText(bodyText);
      } catch {
        // ignore clipboard restriction in headless env
      }
    }

    try {
      const res = await fetch(
        `/api/public/review/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            draftId: card.draftId,
            bodyText,
            action,
          }),
        }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          cards?: PublicTeamDraftCardView[];
        };
        if (json.cards) {
          setCards(json.cards);
        }
      }
      showToast(
        action === "copied"
          ? "Copied for LinkedIn! Paste directly into your feed."
          : `Approved & added to team calendar (+${card.staggerMinutes}m stagger)`
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink px-5 py-10">
      <div className="max-w-3xl mx-auto space-y-7">
        <div className="pb-5 border-b border-rule space-y-1.5">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
            BrandToPost · No-Login Team Draft
          </div>
          <h1 className="serif-display text-3xl text-ink">
            Your tailored LinkedIn draft from {senderName}
          </h1>
          <p className="text-xs text-ink-soft leading-relaxed">
            Context: {masterUpdate}
          </p>
        </div>

        <div className="space-y-6">
          {cards.map((card) => {
            const textVal = edits[card.draftId] ?? card.bodyText;
            return (
              <div
                key={card.draftId}
                className="bg-white border border-rule rounded-2xl p-6 space-y-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {card.avatarUrl ? (
                      <img
                        src={card.avatarUrl}
                        alt={card.memberName}
                        className="w-10 h-10 rounded-full object-cover border border-rule"
                      />
                    ) : (
                      <span
                        className="w-10 h-10 rounded-full text-white text-xs font-semibold flex items-center justify-center"
                        style={{ backgroundColor: card.avatarBg }}
                      >
                        {card.initials}
                      </span>
                    )}
                    <div>
                      <div className="text-sm font-semibold text-ink">
                        {card.memberName}
                      </div>
                      <div className="text-xs text-muted">
                        {card.roleTitle} · Recommended stagger +
                        {card.staggerMinutes}m
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-emerald-700">
                    {card.status === "copied"
                      ? "Copied ✓"
                      : card.status === "scheduled"
                        ? "Approved ✓"
                        : "Ready to post"}
                  </span>
                </div>

                <textarea
                  rows={7}
                  value={textVal}
                  onChange={(e) =>
                    setEdits((prev) => ({
                      ...prev,
                      [card.draftId]: e.target.value,
                    }))
                  }
                  className="clean-input w-full rounded-xl p-4 text-[13.5px] leading-relaxed text-ink bg-paper/40 resize-y"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-muted">
                    Tweak any word above before copying — zero login needed
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={busyId === card.draftId}
                      onClick={() =>
                        void submitAction(card, "approve_schedule")
                      }
                      className="px-3.5 py-2 rounded-lg border border-rule bg-white hover:border-ink text-xs font-medium text-ink cursor-pointer"
                    >
                      Approve to Calendar
                    </button>
                    <button
                      type="button"
                      disabled={busyId === card.draftId}
                      onClick={() => void submitAction(card, "copied")}
                      className="px-4 py-2 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-semibold cursor-pointer"
                    >
                      Copy for LinkedIn →
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-ink text-paper px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
