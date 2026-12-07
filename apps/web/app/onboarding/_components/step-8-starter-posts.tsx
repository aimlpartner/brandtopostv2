"use client";

import type { VisualThemeMood } from "@brandtopost/core";
import type { StarterPostCardRecord } from "@brandtopost/db";
import { useState, useTransition } from "react";

export interface Step8StarterPostsProps {
  cards: StarterPostCardRecord[];
  activeVoiceLabel: string;
  visualTheme: VisualThemeMood;
  primaryHex: string;
  secondaryHex?: string;
  paperHex?: string;
  inkHex?: string;
  brandName?: string;
  logoUrl?: string;
  displayFont?: string;
  onChangeVoice: () => void;
  onRegenerate?: () => Promise<void>;
  onRetryVisual: (postId: string) => Promise<void>;
  onFinishOnboarding: (
    postId: string | undefined,
    mode: "schedule" | "edit" | "enter_workspace"
  ) => Promise<void>;
}

function BrandBadge({
  logoUrl,
  badgeLetter,
  brandName,
  accentBg,
  accentFg,
}: {
  logoUrl?: string;
  badgeLetter: string;
  brandName?: string;
  accentBg: string;
  accentFg: string;
}) {
  const [failed, setFailed] = useState(false);

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt={brandName || badgeLetter}
        onError={() => setFailed(true)}
        className="w-5 h-5 rounded-md object-contain bg-white/95 p-0.5 shrink-0"
      />
    );
  }

  return (
    <span
      className="w-5 h-5 rounded-full text-[10px] font-serif font-bold flex items-center justify-center shrink-0"
      style={{
        background: accentBg,
        color: accentFg,
      }}
    >
      {badgeLetter}
    </span>
  );
}

function resolveVisualPalette(
  theme: VisualThemeMood,
  primaryHex: string,
  paperHex?: string,
  inkHex?: string,
  secondaryHex?: string
) {
  if (theme === "Light Editorial Paper") {
    return {
      bg: paperHex || "#F4F3EE",
      fg: inkHex || "#121210",
      sub: "#57564F",
      border: "1px solid #DEDCD2",
      accentBg: secondaryHex || primaryHex,
      accentFg: "#FFFFFF",
    };
  }
  if (theme === "Dark Minimal Obsidian") {
    return {
      bg: "#121210",
      fg: "#FBFBF8",
      sub: "#A1A09A",
      border: "1px solid #272723",
      accentBg: secondaryHex || primaryHex,
      accentFg: "#FFFFFF",
    };
  }
  return {
    bg: primaryHex,
    fg: "#FFFFFF",
    sub: "rgba(255,255,255,0.82)",
    border: "none",
    accentBg: "#FFFFFF",
    accentFg: "#121210",
  };
}

export function Step8StarterPosts({
  cards,
  activeVoiceLabel,
  visualTheme,
  primaryHex,
  secondaryHex,
  paperHex,
  inkHex,
  brandName,
  logoUrl,
  onChangeVoice,
  onRegenerate,
  onRetryVisual,
  onFinishOnboarding,
}: Step8StarterPostsProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [isCompleting, startComplete] = useTransition();
  const [isRetrying, startRetry] = useTransition();
  const [isRegenerating, startRegenerate] = useTransition();

  const vStyle = resolveVisualPalette(
    visualTheme,
    primaryHex,
    paperHex,
    inkHex,
    secondaryHex
  );

  return (
    <section id="step-8" className="max-w-5xl mx-auto">
      <div className="text-center mb-5">
        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-emerald-800">
          ✓ Complete Posts + LinkedIn Visuals Ready
        </span>
        <h2 className="serif-heading text-4xl sm:text-[42px] leading-tight font-normal text-ink mt-1 mb-1">
          Pick a post + visual to publish.
        </h2>
        <p className="text-sm text-ink-soft">
          <span>
            Written in {activeVoiceLabel}
            {brandName ? ` · Grounded in ${brandName}` : ""}.
          </span>
          <button
            type="button"
            onClick={onChangeVoice}
            className="ml-2 text-xs text-cobalt hover:underline underline-offset-4 cursor-pointer"
          >
            Change voice
          </button>
          {onRegenerate ? (
            <button
              type="button"
              disabled={isRegenerating}
              onClick={() => startRegenerate(() => onRegenerate())}
              className="ml-3 text-xs text-ink-soft hover:text-ink underline underline-offset-4 cursor-pointer disabled:opacity-50"
            >
              {isRegenerating ? "Regenerating…" : "↻ Regenerate"}
            </button>
          ) : null}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {cards.map((card) => {
          const isCarousel = card.visualCard.kind === "pdf_carousel";

          return (
            <div
              key={card.id}
              className="bg-white border border-rule rounded-2xl p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <span
                    className={`text-[11px] font-semibold truncate ${
                      isCarousel ? "text-emerald-800" : "text-cobalt"
                    }`}
                  >
                    {card.tag}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded shrink-0 ${
                      isCarousel
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-surface text-ink-soft"
                    }`}
                  >
                    {isCarousel ? "Swipeable PDF" : "+ Image"}
                  </span>
                </div>

                <div className="text-xs text-ink leading-relaxed space-y-1.5">
                  {card.lines.map((line, idx) => (
                    <p
                      key={`${card.id}-line-${idx}`}
                      className={idx === 0 ? "font-medium" : ""}
                    >
                      {line}
                    </p>
                  ))}
                </div>

                {/* Rule 9: Graceful degraded_text_only fallback with 1-click Retry visual */}
                {card.visualStatus === "degraded_text_only" ? (
                  <div className="mt-3.5 rounded-xl border border-dashed border-rule bg-paper p-4 flex items-center justify-between text-xs">
                    <span className="text-muted">
                      Text-only ready (visual skipped)
                    </span>
                    <button
                      type="button"
                      disabled={isRetrying}
                      onClick={() =>
                        startRetry(() => onRetryVisual(card.id))
                      }
                      className="font-medium text-cobalt hover:underline cursor-pointer"
                    >
                      ↻ Retry visual
                    </button>
                  </div>
                ) : card.visualCard.kind === "quote_card" ? (
                  <div
                    className="mt-3.5 rounded-xl p-4 flex flex-col justify-between min-h-[145px]"
                    style={{
                      background: vStyle.bg,
                      color: vStyle.fg,
                      border: vStyle.border,
                    }}
                  >
                    <div
                      className="flex items-center justify-between text-[10px]"
                      style={{ color: vStyle.sub }}
                    >
                      <span className="font-semibold uppercase tracking-wider">
                        Editorial Graphic
                      </span>
                      <BrandBadge
                        logoUrl={logoUrl}
                        badgeLetter={card.visualCard.badgeLetter}
                        brandName={brandName}
                        accentBg={vStyle.accentBg}
                        accentFg={vStyle.accentFg}
                      />
                    </div>
                    <div className="serif-heading text-[17px] leading-snug my-2">
                      {card.visualCard.quoteHeadline}
                    </div>
                    <div
                      className="text-[10px] flex items-center justify-between pt-1.5 border-t border-current/15"
                      style={{ color: vStyle.sub }}
                    >
                      <span>{card.visualCard.footerLabel}</span>
                      <span>LinkedIn Image · 4:5</span>
                    </div>
                  </div>
                ) : card.visualCard.kind === "comparison_card" ? (
                  <div
                    className="mt-3.5 rounded-xl p-3.5 flex flex-col justify-between min-h-[145px]"
                    style={{
                      background: vStyle.bg,
                      color: vStyle.fg,
                      border: vStyle.border,
                    }}
                  >
                    <div
                      className="flex items-center justify-between text-[10px] mb-2"
                      style={{ color: vStyle.sub }}
                    >
                      <span className="font-semibold uppercase tracking-wider">
                        Framework Visual
                      </span>
                      <span>Infographic · 4:5</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 my-1">
                      <div className="rounded-lg p-2.5 bg-black/15">
                        <div className="text-[9px] uppercase opacity-75">
                          ✕ Old Way
                        </div>
                        <div className="text-[11px] font-semibold mt-0.5 leading-tight">
                          {card.visualCard.compLeftTitle}
                        </div>
                        <div className="text-[10px] opacity-80 mt-1 leading-tight">
                          {card.visualCard.compLeftStat}
                        </div>
                      </div>
                      <div
                        className="rounded-lg p-2.5"
                        style={{
                          background: vStyle.accentBg,
                          color: vStyle.accentFg,
                        }}
                      >
                        <div className="text-[9px] uppercase opacity-75">
                          ✓ New Way
                        </div>
                        <div className="text-[11px] font-semibold mt-0.5 leading-tight">
                          {card.visualCard.compRightTitle}
                        </div>
                        <div className="text-[10px] opacity-85 mt-1 leading-tight">
                          {card.visualCard.compRightStat}
                        </div>
                      </div>
                    </div>
                    <div
                      className="text-[9px] text-right mt-1"
                      style={{ color: vStyle.sub }}
                    >
                      {card.visualCard.footerLabel}
                    </div>
                  </div>
                ) : (
                  <div
                    className="mt-3.5 rounded-xl p-4 flex flex-col justify-between min-h-[145px]"
                    style={{
                      background: vStyle.bg,
                      color: vStyle.fg,
                      border: vStyle.border,
                    }}
                  >
                    <div
                      className="flex justify-between items-center text-[10px]"
                      style={{ color: vStyle.sub }}
                    >
                      <span>
                        Slide{" "}
                        {(slideIdx % card.visualCard.slides.length) + 1} of{" "}
                        {card.visualCard.slides.length}
                      </span>
                      <BrandBadge
                        logoUrl={logoUrl}
                        badgeLetter={card.visualCard.badgeLetter}
                        brandName={brandName}
                        accentBg={vStyle.accentBg}
                        accentFg={vStyle.accentFg}
                      />
                    </div>
                    <div className="serif-heading text-[18px] leading-snug my-2">
                      {card.visualCard.slides[
                        slideIdx % card.visualCard.slides.length
                      ] ?? ""}
                    </div>
                    <div
                      className="flex items-center justify-between text-[10px] pt-1.5 border-t border-current/15"
                      style={{ color: vStyle.sub }}
                    >
                      <span>{card.visualCard.footerLabel}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSlideIdx((prev) =>
                              prev === 0
                                ? (card.visualCard.kind === "pdf_carousel"
                                    ? card.visualCard.slides.length - 1
                                    : 0)
                                : prev - 1
                            )
                          }
                          className="px-1.5 py-0.5 rounded bg-black/15 hover:bg-black/25 cursor-pointer"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          onClick={() => setSlideIdx((prev) => prev + 1)}
                          className="px-1.5 py-0.5 rounded bg-black/15 hover:bg-black/25 cursor-pointer"
                        >
                          Swipe →
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-rule flex gap-2">
                <button
                  type="button"
                  disabled={isCompleting}
                  onClick={() =>
                    startComplete(() =>
                      onFinishOnboarding(card.id, "schedule")
                    )
                  }
                  className="flex-1 py-2.5 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-xs font-medium rounded-lg transition-colors cursor-pointer"
                >
                  Post / Schedule
                </button>
                <button
                  type="button"
                  disabled={isCompleting}
                  onClick={() =>
                    startComplete(() => onFinishOnboarding(card.id, "edit"))
                  }
                  className="px-3 py-2.5 border border-rule text-xs rounded-lg hover:border-ink cursor-pointer"
                >
                  Edit
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          disabled={isCompleting}
          onClick={() =>
            startComplete(() => onFinishOnboarding(undefined, "enter_workspace"))
          }
          className="text-xs font-medium text-ink-soft hover:text-ink underline underline-offset-4 cursor-pointer"
        >
          Skip scheduling for now → Enter Workspace
        </button>
      </div>
    </section>
  );
}
