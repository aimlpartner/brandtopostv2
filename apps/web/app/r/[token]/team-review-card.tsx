"use client";

import type { PublicTeamDraftCardView } from "@brandtopost/core";
import { useState } from "react";
import { LinkedInPostCard } from "@/app/_components/linkedin";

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
      <div className="max-w-2xl mx-auto space-y-7">
        <div className="pb-5 border-b border-rule space-y-1.5">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-cobalt">
            BrandToPost · No-Login Team Draft
          </div>
          <h1 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink">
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
              <div key={card.draftId} className="space-y-2.5">
                <div className="px-1 flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[11px] text-muted">
                    Recommended stagger +{card.staggerMinutes}m
                  </span>
                  <span className="text-xs font-semibold text-emerald-700">
                    {card.status === "copied"
                      ? "Copied ✓"
                      : card.status === "scheduled"
                        ? "Approved ✓"
                        : "Ready to post"}
                  </span>
                </div>

                <LinkedInPostCard
                  author={{
                    name: card.memberName,
                    headline: card.roleTitle,
                    avatarUrl: card.avatarUrl || null,
                    initials: card.initials,
                    avatarBg: card.avatarBg,
                    connectionDegree: "1st",
                    timestampLabel: "Just now",
                  }}
                  bodyText={textVal}
                  editable={{
                    value: textVal,
                    onChange: (val) =>
                      setEdits((prev) => ({
                        ...prev,
                        [card.draftId]: val,
                      })),
                    rows: 7,
                  }}
                  engagement={{
                    mode: "preview",
                    rightLabel: "Editable draft",
                  }}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-0.5">
                  <span className="text-[11px] text-muted">
                    Tweak any word inside the preview — zero login needed
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={busyId === card.draftId}
                      onClick={() =>
                        void submitAction(card, "approve_schedule")
                      }
                      className="px-3.5 py-2 rounded-xl border border-rule bg-white hover:border-cobalt hover:text-cobalt text-xs font-medium text-ink transition-colors cursor-pointer"
                    >
                      Approve to Calendar
                    </button>
                    <button
                      type="button"
                      disabled={busyId === card.draftId}
                      onClick={() => void submitAction(card, "copied")}
                      className="px-4 py-2 rounded-xl bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors cursor-pointer"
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
