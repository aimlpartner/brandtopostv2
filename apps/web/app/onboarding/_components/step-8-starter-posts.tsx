"use client";

import type { VisualThemeMood } from "@brandtopost/core";
import type { StarterPostCardRecord } from "@brandtopost/db";
import { useEffect, useRef, useState, useTransition } from "react";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";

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
  isLiveMode?: boolean;
  hasCompanyBrand?: boolean;
  generateProgress?: { active: boolean; percent: number; label: string };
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
        className="w-5 h-5 rounded-md object-contain bg-white/95 p-0.5 shrink-0 border border-rule"
      />
    );
  }

  return (
    <span
      className="w-6 h-6 rounded-full text-[10px] font-serif font-semibold flex items-center justify-center shrink-0 border"
      style={{
        background: accentBg,
        color: accentFg,
        borderColor: "rgba(18,18,16,0.16)",
      }}
    >
      {badgeLetter}
    </span>
  );
}

function resolveEditorialSurface(
  theme: VisualThemeMood,
  primaryHex: string,
  paperHex?: string,
  inkHex?: string
) {
  if (theme === "Dark Minimal Obsidian") {
    return {
      bg: "#121210",
      fg: "#F7F6F2",
      sub: "#A8A7A0",
      border: "1px solid #272723",
      accentBar: primaryHex || "#134E8E",
      badgeBg: "#1F1F1C",
      badgeFg: "#F7F6F2",
    };
  }
  return {
    bg: paperHex || "#F7F6F2",
    fg: inkHex || "#121210",
    sub: "#5C5B54",
    border: "1px solid #DDDAD0",
    accentBar: primaryHex || "#134E8E",
    badgeBg: "#FFFFFF",
    badgeFg: "#121210",
  };
}

export function Step8StarterPosts({
  cards,
  activeVoiceLabel,
  visualTheme,
  primaryHex,
  paperHex,
  inkHex,
  brandName,
  logoUrl,
  isLiveMode = false,
  hasCompanyBrand = true,
  generateProgress,
  onChangeVoice,
  onRegenerate,
  onRetryVisual,
  onFinishOnboarding,
}: Step8StarterPostsProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [lightboxCard, setLightboxCard] =
    useState<StarterPostCardRecord | null>(null);
  const [isCompleting, startComplete] = useTransition();
  const [isRetrying, startRetry] = useTransition();
  const [isRegenerating, startRegenerate] = useTransition();
  const autoTriggeredRef = useRef(false);

  const isBusyGenerating = Boolean(
    isRegenerating || generateProgress?.active
  );

  useEffect(() => {
    if (autoTriggeredRef.current) return;
    if (!isLiveMode || !onRegenerate || isBusyGenerating) return;

    const needsInitialGenerate = cards.length === 0;
    const hasStaleDummyPersonalCards =
      !hasCompanyBrand &&
      cards.length > 0 &&
      cards.every((c) => !c.finalAssetR2Key) &&
      cards.some((c) => /\bbrandtopost\b/i.test(c.bodyText));

    if (needsInitialGenerate || hasStaleDummyPersonalCards) {
      autoTriggeredRef.current = true;
      void onRegenerate();
    }
  }, [isLiveMode, hasCompanyBrand, cards, onRegenerate, isBusyGenerating]);

  useEffect(() => {
    if (!lightboxCard) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLightboxCard(null);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [lightboxCard]);

  const vStyle = resolveEditorialSurface(
    visualTheme,
    primaryHex,
    paperHex,
    inkHex
  );

  function triggerFinish(
    actionKey: string,
    postId: string | undefined,
    mode: "schedule" | "edit" | "enter_workspace"
  ) {
    if (isCompleting || pendingAction !== null) return;
    setPendingAction(actionKey);
    startComplete(async () => {
      try {
        await onFinishOnboarding(postId, mode);
      } catch (err) {
        setPendingAction(null);
        throw err;
      }
    });
  }

  return (
    <section id="step-8" className="max-w-5xl mx-auto">
      <div className="text-center mb-5">
        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-emerald-800">
          {cards.length > 0
            ? "✓ Complete Posts + LinkedIn Visuals Ready"
            : "Crafting Your Starter Pack"}
        </span>
        <h2 className="serif-heading text-4xl sm:text-[42px] leading-tight font-normal text-ink mt-1 mb-1">
          Pick a post + visual to publish.
        </h2>
        <p className="text-sm text-ink-soft inline-flex flex-wrap items-center justify-center gap-y-1">
          <span>
            Written in {activeVoiceLabel}
            {hasCompanyBrand && brandName ? ` · Grounded in ${brandName}` : ""}.
          </span>
          <button
            type="button"
            disabled={isBusyGenerating}
            onClick={onChangeVoice}
            className="ml-2 text-xs text-cobalt hover:underline underline-offset-4 cursor-pointer disabled:opacity-50"
          >
            Change voice
          </button>
          {onRegenerate ? (
            <button
              type="button"
              disabled={isBusyGenerating}
              onClick={() => startRegenerate(() => onRegenerate())}
              className="ml-3 text-xs text-ink-soft hover:text-ink underline underline-offset-4 cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {isBusyGenerating ? (
                <>
                  <CircularProgressSpinner
                    percent={generateProgress?.percent ?? 42}
                    size="xs"
                    tone="cobalt"
                  />
                  <span>
                    {generateProgress?.label || "Regenerating…"}
                  </span>
                </>
              ) : (
                "↻ Regenerate"
              )}
            </button>
          ) : null}
        </p>
      </div>

      {cards.length === 0 ? (
        <div className="space-y-4">
          <div className="flex justify-center">
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white border border-rule text-xs text-ink-soft shadow-xs">
              <CircularProgressSpinner
                percent={generateProgress?.percent ?? 24}
                size="xs"
                tone="cobalt"
              />
              <span>
                {generateProgress?.label ||
                  "Writing 3 personalized posts & art-directed visuals…"}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={`starter-skeleton-${idx}`}
                className="bg-white border border-rule rounded-2xl p-5 space-y-3 animate-pulse"
              >
                <div className="h-3 w-2/3 rounded bg-surface" />
                <div className="space-y-2 pt-1">
                  <div className="h-3 w-full rounded bg-surface" />
                  <div className="h-3 w-5/6 rounded bg-surface" />
                  <div className="h-3 w-3/4 rounded bg-surface" />
                </div>
                <div className="aspect-[4/5] w-full rounded-xl bg-surface" />
                <div className="h-9 w-full rounded-lg bg-surface" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 md:grid-cols-3 gap-4 transition-opacity ${
            isBusyGenerating ? "opacity-60 pointer-events-none" : ""
          }`}
        >
          {cards.map((card) => {
            const isCarousel =
              card.visualFormat === "pdf_deck" ||
              card.visualCard.kind === "pdf_carousel";
            const hasRenderedAsset =
              Boolean(card.finalAssetR2Key) && !imgErrors[card.id];
            const isRetryingThis =
              isRetrying && pendingAction === `retry:${card.id}`;
            const isSchedulingThis =
              (isCompleting || pendingAction !== null) &&
              pendingAction === `schedule:${card.id}`;
            const isEditingThis =
              (isCompleting || pendingAction !== null) &&
              pendingAction === `edit:${card.id}`;
            const finishDisabled = isCompleting || pendingAction !== null;
            const slideCount =
              card.visualCard.kind === "pdf_carousel"
                ? Math.max(1, card.visualCard.slides.length)
                : 1;
            const activeCarouselIdx = slideIdx % slideCount;
            const plateKey = `${card.id}-plate`;
            const hasCoverPlate =
              isCarousel &&
              activeCarouselIdx === 0 &&
              Boolean(card.cleanPlateR2Key) &&
              !imgErrors[plateKey];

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
                    {isCarousel && card.finalAssetR2Key ? (
                      <a
                        href={`/api/posts/${card.id}/asset?kind=final&download=1&v=${card.version}`}
                        className="text-[10px] px-2 py-0.5 rounded shrink-0 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors"
                      >
                        PDF ↗
                      </a>
                    ) : (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded shrink-0 ${
                          isCarousel
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-surface text-ink-soft"
                        }`}
                      >
                        {isCarousel ? "Swipeable PDF" : "Editorial 4:5"}
                      </span>
                    )}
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

                  {card.visualStatus === "degraded_text_only" &&
                  !hasRenderedAsset &&
                  !(card.cleanPlateR2Key && !imgErrors[plateKey]) ? (
                    <div className="mt-3.5 rounded-xl border border-dashed border-rule bg-paper p-4 flex items-center justify-between text-xs">
                      <span className="text-muted">
                        Text-only ready (visual skipped)
                      </span>
                      <button
                        type="button"
                        disabled={isRetrying}
                        onClick={() => {
                          setPendingAction(`retry:${card.id}`);
                          startRetry(async () => {
                            try {
                              await onRetryVisual(card.id);
                            } finally {
                              setPendingAction(null);
                            }
                          });
                        }}
                        className="font-medium text-cobalt hover:underline cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {isRetryingThis ? (
                          <CircularProgressSpinner
                            percent={65}
                            size="xs"
                            tone="cobalt"
                          />
                        ) : null}
                        <span>
                          {isRetryingThis ? "Retrying…" : "↻ Retry visual"}
                        </span>
                      </button>
                    </div>
                  ) : !isCarousel && hasRenderedAsset ? (
                    <div className="mt-3.5 rounded-xl overflow-hidden border border-rule bg-surface relative group">
                      <button
                        type="button"
                        onClick={() => setLightboxCard(card)}
                        className="block w-full text-left cursor-pointer"
                        title="Expand high-resolution visual"
                      >
                        <img
                          src={`/api/posts/${card.id}/asset?kind=final&v=${card.version}`}
                          alt={
                            card.visualSpec?.slides[0]?.headline ??
                            card.lines[0] ??
                            card.tag
                          }
                          onError={() =>
                            setImgErrors((prev) => ({
                              ...prev,
                              [card.id]: true,
                            }))
                          }
                          className="w-full aspect-[4/5] object-cover block"
                        />
                        <span className="absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-full bg-ink/85 text-paper text-[10px] font-medium">
                          Expand HD ↗
                        </span>
                      </button>
                    </div>
                  ) : !isCarousel &&
                    card.cleanPlateR2Key &&
                    !imgErrors[plateKey] ? (
                    <div className="mt-3.5 rounded-xl overflow-hidden border border-rule bg-[#F7F6F2] text-ink flex flex-col justify-between aspect-[4/5] relative group">
                      <div className="relative h-[66%] w-full overflow-hidden">
                        <img
                          src={`/api/posts/${card.id}/asset?kind=plate&v=${card.version}`}
                          alt={
                            card.visualSpec?.slides[0]?.headline ??
                            card.lines[0] ??
                            card.tag
                          }
                          onError={() =>
                            setImgErrors((prev) => ({
                              ...prev,
                              [plateKey]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                        {isLiveMode ? (
                          <button
                            type="button"
                            disabled={isRetrying}
                            onClick={() => {
                              setPendingAction(`retry:${card.id}`);
                              startRetry(async () => {
                                try {
                                  await onRetryVisual(card.id);
                                } finally {
                                  setPendingAction(null);
                                }
                              });
                            }}
                            className="absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-full bg-paper/90 border border-rule text-ink text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isRetryingThis ? (
                              <CircularProgressSpinner
                                percent={65}
                                size="xs"
                                tone="dark"
                              />
                            ) : null}
                            <span>
                              {isRetryingThis ? "Rendering…" : "Render HD ↻"}
                            </span>
                          </button>
                        ) : null}
                      </div>
                      <div className="h-[34%] p-3.5 border-t border-rule/80 bg-[#F7F6F2] flex flex-col justify-between">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span
                              className="inline-block w-5 h-0.5 rounded-full"
                              style={{ background: vStyle.accentBar }}
                            />
                            {card.visualSpec?.slides[0]?.eyebrow ? (
                              <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted truncate">
                                {card.visualSpec.slides[0].eyebrow}
                              </span>
                            ) : null}
                          </div>
                          <div className="serif-heading text-[16px] leading-tight text-ink line-clamp-2">
                            {card.visualSpec?.slides[0]?.headline ??
                              (card.visualCard.kind === "quote_card"
                                ? card.visualCard.quoteHeadline
                                : card.visualCard.kind === "comparison_card"
                                  ? `${card.visualCard.compLeftTitle} to ${card.visualCard.compRightTitle}`
                                  : card.tag)}
                          </div>
                          {card.visualSpec?.slides[0]?.supportingText ? (
                            <p className="text-[10.5px] text-ink-soft mt-1 line-clamp-1">
                              {card.visualSpec.slides[0].supportingText}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex items-center justify-between pt-1.5 border-t border-rule/70 text-[10px] text-muted">
                          <span className="truncate pr-2">
                            {card.visualCard.footerLabel}
                          </span>
                          <BrandBadge
                            logoUrl={hasCompanyBrand ? logoUrl : undefined}
                            badgeLetter={card.visualCard.badgeLetter}
                            brandName={hasCompanyBrand ? brandName : undefined}
                            accentBg="#FFFFFF"
                            accentFg="#121210"
                          />
                        </div>
                      </div>
                    </div>
                  ) : card.visualCard.kind === "pdf_carousel" ? (
                    <div
                      className="mt-3.5 rounded-xl overflow-hidden flex flex-col justify-between aspect-[4/5]"
                      style={{
                        background: vStyle.bg,
                        color: vStyle.fg,
                        border: vStyle.border,
                      }}
                    >
                      {hasCoverPlate ? (
                        <div className="relative h-[56%] w-full overflow-hidden border-b border-rule/70">
                          <img
                            src={`/api/posts/${card.id}/asset?kind=plate&v=${card.version}`}
                            alt={card.visualCard.slides[0] ?? "Carousel cover"}
                            onError={() =>
                              setImgErrors((prev) => ({
                                ...prev,
                                [plateKey]: true,
                              }))
                            }
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-paper/90 text-ink font-mono text-[10px] font-semibold border border-rule/80">
                            01 /{" "}
                            {String(card.visualCard.slides.length).padStart(
                              2,
                              "0"
                            )}
                          </span>
                        </div>
                      ) : null}

                      <div className="p-4 flex-1 flex flex-col justify-between">
                        {!hasCoverPlate ? (
                          <div className="flex justify-between items-center text-[10px]">
                            <div className="flex items-center gap-2">
                              <span
                                className="inline-block w-6 h-0.5 rounded-full"
                                style={{ background: vStyle.accentBar }}
                              />
                              <span
                                className="font-mono font-semibold"
                                style={{ color: vStyle.sub }}
                              >
                                {String(activeCarouselIdx + 1).padStart(2, "0")}{" "}
                                /{" "}
                                {String(
                                  card.visualCard.slides.length
                                ).padStart(2, "0")}
                              </span>
                            </div>
                            <BrandBadge
                              logoUrl={hasCompanyBrand ? logoUrl : undefined}
                              badgeLetter={card.visualCard.badgeLetter}
                              brandName={hasCompanyBrand ? brandName : undefined}
                              accentBg={vStyle.badgeBg}
                              accentFg={vStyle.badgeFg}
                            />
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="inline-block w-7 h-0.5 rounded-full"
                              style={{ background: vStyle.accentBar }}
                            />
                            <BrandBadge
                              logoUrl={hasCompanyBrand ? logoUrl : undefined}
                              badgeLetter={card.visualCard.badgeLetter}
                              brandName={hasCompanyBrand ? brandName : undefined}
                              accentBg={vStyle.badgeBg}
                              accentFg={vStyle.badgeFg}
                            />
                          </div>
                        )}

                        <div
                          className={`serif-heading leading-snug my-1.5 ${
                            hasCoverPlate ? "text-[17px]" : "text-[20px]"
                          }`}
                        >
                          {card.visualCard.slides[activeCarouselIdx] ?? ""}
                        </div>

                        <div
                          className="flex items-center justify-between text-[10px] pt-2 border-t border-current/12"
                          style={{ color: vStyle.sub }}
                        >
                          <span className="truncate pr-2">
                            {card.visualCard.footerLabel}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setSlideIdx((prev) =>
                                  prev === 0 ? slideCount - 1 : prev - 1
                                )
                              }
                              className="px-2 py-0.5 rounded border border-current/20 hover:bg-current/10 cursor-pointer"
                            >
                              ←
                            </button>
                            <button
                              type="button"
                              onClick={() => setSlideIdx((prev) => prev + 1)}
                              className="px-2 py-0.5 rounded border border-current/20 hover:bg-current/10 cursor-pointer font-medium"
                            >
                              Swipe →
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : card.visualCard.kind === "quote_card" ? (
                    <div
                      className="mt-3.5 rounded-xl p-4 flex flex-col justify-between min-h-[168px]"
                      style={{
                        background: vStyle.bg,
                        color: vStyle.fg,
                        border: vStyle.border,
                      }}
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span
                          className="inline-block w-7 h-0.5 rounded-full"
                          style={{ background: vStyle.accentBar }}
                        />
                        <BrandBadge
                          logoUrl={hasCompanyBrand ? logoUrl : undefined}
                          badgeLetter={card.visualCard.badgeLetter}
                          brandName={hasCompanyBrand ? brandName : undefined}
                          accentBg={vStyle.badgeBg}
                          accentFg={vStyle.badgeFg}
                        />
                      </div>
                      <div className="serif-heading text-[19px] leading-snug my-3">
                        {card.visualCard.quoteHeadline}
                      </div>
                      <div
                        className="text-[10px] flex items-center justify-between pt-2 border-t border-current/12"
                        style={{ color: vStyle.sub }}
                      >
                        <span>{card.visualCard.footerLabel}</span>
                        <span>4:5 Editorial</span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="mt-3.5 rounded-xl p-4 flex flex-col justify-between min-h-[168px]"
                      style={{
                        background: vStyle.bg,
                        color: vStyle.fg,
                        border: vStyle.border,
                      }}
                    >
                      <div className="flex items-center justify-between text-[10px] mb-2">
                        <span
                          className="inline-block w-7 h-0.5 rounded-full"
                          style={{ background: vStyle.accentBar }}
                        />
                        <BrandBadge
                          logoUrl={hasCompanyBrand ? logoUrl : undefined}
                          badgeLetter={card.visualCard.badgeLetter}
                          brandName={hasCompanyBrand ? brandName : undefined}
                          accentBg={vStyle.badgeBg}
                          accentFg={vStyle.badgeFg}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 my-1">
                        <div className="rounded-lg p-2.5 border border-current/12 bg-black/[0.03]">
                          <div
                            className="text-[9px] uppercase font-mono"
                            style={{ color: vStyle.sub }}
                          >
                            Before
                          </div>
                          <div className="text-[11px] font-semibold mt-0.5 leading-tight">
                            {card.visualCard.compLeftTitle}
                          </div>
                          <div
                            className="text-[10px] mt-1 leading-tight"
                            style={{ color: vStyle.sub }}
                          >
                            {card.visualCard.compLeftStat}
                          </div>
                        </div>
                        <div
                          className="rounded-lg p-2.5 border"
                          style={{
                            borderColor: `${vStyle.accentBar}44`,
                            background: `${vStyle.accentBar}10`,
                          }}
                        >
                          <div
                            className="text-[9px] uppercase font-mono font-semibold"
                            style={{ color: vStyle.accentBar }}
                          >
                            After
                          </div>
                          <div className="text-[11px] font-semibold mt-0.5 leading-tight">
                            {card.visualCard.compRightTitle}
                          </div>
                          <div
                            className="text-[10px] mt-1 leading-tight"
                            style={{ color: vStyle.sub }}
                          >
                            {card.visualCard.compRightStat}
                          </div>
                        </div>
                      </div>
                      <div
                        className="text-[10px] flex items-center justify-between pt-2 border-t border-current/12 mt-1"
                        style={{ color: vStyle.sub }}
                      >
                        <span>{card.visualCard.footerLabel}</span>
                        <span>4:5 Shift</span>
                      </div>
                    </div>
                  )}

                  {isLiveMode &&
                  !isCarousel &&
                  imgErrors[card.id] &&
                  card.visualStatus !== "degraded_text_only" ? (
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        disabled={isRetrying}
                        onClick={() => {
                          setPendingAction(`retry:${card.id}`);
                          startRetry(async () => {
                            try {
                              await onRetryVisual(card.id);
                              setImgErrors((prev) => ({
                                ...prev,
                                [card.id]: false,
                              }));
                            } finally {
                              setPendingAction(null);
                            }
                          });
                        }}
                        className="text-[11px] font-medium text-cobalt hover:underline cursor-pointer inline-flex items-center gap-1"
                      >
                        {isRetryingThis ? (
                          <CircularProgressSpinner
                            percent={65}
                            size="xs"
                            tone="cobalt"
                          />
                        ) : null}
                        <span>{isRetryingThis ? "Retrying…" : "↻ Retry visual"}</span>
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 pt-3 border-t border-rule flex gap-2">
                  <button
                    type="button"
                    disabled={finishDisabled}
                    onClick={() =>
                      triggerFinish(`schedule:${card.id}`, card.id, "schedule")
                    }
                    className="flex-1 py-2.5 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-xs font-medium rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    {isSchedulingThis ? (
                      <>
                        <CircularProgressSpinner
                          percent={76}
                          size="xs"
                          tone="light"
                        />
                        <span>Opening…</span>
                      </>
                    ) : (
                      <span>Post / Schedule</span>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={finishDisabled}
                    onClick={() =>
                      triggerFinish(`edit:${card.id}`, card.id, "edit")
                    }
                    className="px-3 py-2.5 border border-rule text-xs rounded-lg hover:border-ink disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    {isEditingThis ? (
                      <CircularProgressSpinner
                        percent={76}
                        size="xs"
                        tone="dark"
                      />
                    ) : null}
                    <span>Edit</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          disabled={isCompleting || pendingAction !== null}
          onClick={() => triggerFinish("enter", undefined, "enter_workspace")}
          className="text-xs font-medium text-ink-soft hover:text-ink underline underline-offset-4 cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
        >
          {pendingAction === "enter" ? (
            <CircularProgressSpinner percent={82} size="xs" tone="dark" />
          ) : null}
          <span>Skip scheduling for now → Enter Workspace</span>
        </button>
      </div>

      {lightboxCard ? (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxCard(null)}
        >
          <div
            className="bg-paper border border-rule rounded-2xl max-w-lg w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink truncate">
                  {lightboxCard.visualSpec?.slides[0]?.headline ??
                    lightboxCard.tag}
                </div>
                <div className="text-[11px] font-mono text-muted">
                  1080 × 1350 LinkedIn 4:5 HD
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/posts/${lightboxCard.id}/asset?kind=final&download=1&v=${lightboxCard.version}`}
                  className="px-3 py-1.5 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
                >
                  Download PNG ↗
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxCard(null)}
                  className="px-3 py-1.5 border border-rule text-xs rounded-lg hover:border-ink cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="rounded-xl overflow-hidden border border-rule bg-surface">
              <img
                src={`/api/posts/${lightboxCard.id}/asset?kind=final&v=${lightboxCard.version}`}
                alt={
                  lightboxCard.visualSpec?.slides[0]?.headline ??
                  lightboxCard.tag
                }
                className="w-full aspect-[4/5] object-cover block"
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
