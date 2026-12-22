"use client";

import type { VisualThemeMood } from "@brandtopost/core";
import type { StarterPostCardRecord } from "@brandtopost/db";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  LinkedInDocumentViewer,
  LinkedInPostCard,
  deriveLinkedInInitials,
  formatLinkedInDocumentTitle,
  type LinkedInDocumentSlideFallback,
} from "@/app/_components/linkedin";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";
import { SkeletonBone, SkeletonLinkedInCard } from "@/app/_components/skeleton";

export interface Step8StarterPostsProps {
  cards: StarterPostCardRecord[];
  activeVoiceLabel: string;
  authorName?: string;
  authorHeadline?: string;
  authorAvatarUrl?: string;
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

  if (!logoUrl && !badgeLetter.trim()) {
    return null;
  }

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
      className="w-6 h-6 rounded-full text-[10px] font-display font-semibold flex items-center justify-center shrink-0 border"
      style={{
        background: accentBg,
        color: accentFg,
        borderColor: "rgba(10,10,10,0.14)",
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
      bg: "#0A0A0A",
      fg: "#FFFFFF",
      sub: "#94A3B8",
      border: "1px solid #1E293B",
      accentBar: primaryHex || "#0562EF",
      badgeBg: "#1E293B",
      badgeFg: "#FFFFFF",
    };
  }
  return {
    bg: paperHex || "#F8FAFC",
    fg: inkHex || "#0A0A0A",
    sub: "#475569",
    border: "1px solid #E2E8F0",
    accentBar: primaryHex || "#0562EF",
    badgeBg: "#FFFFFF",
    badgeFg: "#0A0A0A",
  };
}

export function Step8StarterPosts({
  cards,
  activeVoiceLabel,
  authorName = "Your Name",
  authorHeadline = "LinkedIn Creator",
  authorAvatarUrl = "",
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

  const resolvedAuthorName = authorName.trim() || "Your Name";
  const resolvedAuthorHeadline =
    authorHeadline.trim() ||
    (hasCompanyBrand && brandName ? `Building ${brandName}` : "LinkedIn Creator");
  const authorInitials = deriveLinkedInInitials(resolvedAuthorName);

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
    <section id="step-8" className="w-full max-w-[1240px] mx-auto">
      <div className="text-center mb-6">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">
          {cards.length > 0
            ? "✓ Complete Posts + LinkedIn Visuals Ready"
            : "Crafting Your Starter Pack"}
        </span>
        <h2 className="font-display font-semibold tracking-[-0.03em] text-4xl sm:text-[42px] leading-tight text-ink mt-1.5 mb-1.5">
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
            className="ml-2 text-xs font-medium text-cobalt hover:underline underline-offset-4 cursor-pointer disabled:opacity-50"
          >
            Change voice
          </button>
          {onRegenerate ? (
            <button
              type="button"
              disabled={isBusyGenerating}
              onClick={() => startRegenerate(() => onRegenerate())}
              className="ml-3 text-xs text-ink-soft hover:text-cobalt underline underline-offset-4 cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {isBusyGenerating ? (
                <>
                  <CircularProgressSpinner
                    percent={generateProgress?.percent ?? 42}
                    size="xs"
                    tone="cobalt"
                  />
                  <span>{generateProgress?.label || "Regenerating…"}</span>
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
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white border border-[#0562EF]/20 text-xs text-ink-soft shadow-xs">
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
          <div
            role="status"
            aria-busy="true"
            aria-live="polite"
            aria-label="Generating 3 starter LinkedIn posts"
            className="grid grid-cols-1 lg:grid-cols-3 gap-5"
          >
            {[0, 1, 2].map((idx) => (
              <div key={`starter-skeleton-${idx}`} className="flex flex-col gap-2.5">
                <SkeletonLinkedInCard withMedia staggerIndex={idx} />
                <SkeletonBone
                  tone="cobalt"
                  delayMs={idx * 90}
                  className="h-9 w-full rounded-lg"
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 lg:grid-cols-3 gap-5 items-start transition-opacity ${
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
            const plateKey = `${card.id}-plate`;
            const bodyText =
              card.bodyText?.trim() || card.lines.join("\n\n").trim();

            const pdfUrl =
              isCarousel && isLiveMode && card.finalAssetR2Key
                ? `/api/posts/${card.id}/asset?kind=final&v=${card.version}`
                : null;
            const pdfDownloadUrl =
              isCarousel && card.finalAssetR2Key
                ? `/api/posts/${card.id}/asset?kind=final&download=1&v=${card.version}`
                : null;

            const carouselFallbackSlides: LinkedInDocumentSlideFallback[] =
              card.visualSpec?.slides && card.visualSpec.slides.length > 0
                ? card.visualSpec.slides.map((sl, idx) => ({
                    eyebrow: sl.eyebrow,
                    headline: sl.headline,
                    supportingText: sl.supportingText,
                    layoutMode: sl.layoutMode,
                    coverImageUrl:
                      idx === 0 && card.cleanPlateR2Key
                        ? `/api/posts/${card.id}/asset?kind=plate&v=${card.version}`
                        : null,
                  }))
                : card.visualCard.kind === "pdf_carousel"
                  ? card.visualCard.slides.map((slideText, idx) => ({
                      headline: slideText,
                      coverImageUrl:
                        idx === 0 && card.cleanPlateR2Key
                          ? `/api/posts/${card.id}/asset?kind=plate&v=${card.version}`
                          : null,
                    }))
                  : [{ headline: card.lines[0] ?? card.tag }];

            const docTitle = formatLinkedInDocumentTitle(
              card.visualSpec?.slides?.[0]?.headline ??
                (card.visualCard.kind === "pdf_carousel"
                  ? card.visualCard.slides[0]
                  : card.lines[0]),
              "LinkedIn Carousel Deck"
            );

            let mediaSlot: React.ReactNode = null;

            if (
              card.visualStatus === "degraded_text_only" &&
              !hasRenderedAsset &&
              !(card.cleanPlateR2Key && !imgErrors[plateKey])
            ) {
              mediaSlot = (
                <div className="mx-4 mb-3 rounded-lg border border-dashed border-rule bg-sidebar p-3.5 flex items-center justify-between text-xs">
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
              );
            } else if (isCarousel) {
              mediaSlot = (
                <LinkedInDocumentViewer
                  documentTitle={docTitle}
                  pdfUrl={pdfUrl}
                  downloadUrl={pdfDownloadUrl}
                  enableLivePdf={isLiveMode}
                  fallbackSlides={carouselFallbackSlides}
                  fallbackStyle={{
                    accentHex: primaryHex || "#0562EF",
                    paperHex: vStyle.bg,
                    inkHex: vStyle.fg,
                    darkCover: visualTheme === "Bold Brand Color",
                    footerSignature: hasCompanyBrand
                      ? brandName?.trim() || card.visualCard.footerLabel
                      : "",
                    badgeMark: hasCompanyBrand
                      ? card.visualCard.badgeLetter
                      : "",
                    logoUrl: hasCompanyBrand ? logoUrl : null,
                  }}
                />
              );
            } else if (hasRenderedAsset) {
              mediaSlot = (
                <div className="border-y border-black/[0.08] bg-[#F3F2EF] relative group">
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
                    <span className="absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-full bg-black/75 text-white text-[10.5px] font-medium">
                      Expand HD ↗
                    </span>
                  </button>
                </div>
              );
            } else if (card.cleanPlateR2Key && !imgErrors[plateKey]) {
              mediaSlot = (
                <div className="border-y border-black/[0.08] bg-sidebar text-ink flex flex-col justify-between aspect-[4/5] relative group">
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
                        className="absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-full bg-white/95 border border-rule text-ink text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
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
                  <div className="h-[34%] p-4 border-t border-rule/80 bg-sidebar flex flex-col justify-between">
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
                      <div className="font-display font-semibold tracking-[-0.02em] text-[16px] leading-tight text-ink line-clamp-2">
                        {card.visualSpec?.slides[0]?.headline ??
                          (card.visualCard.kind === "quote_card"
                            ? card.visualCard.quoteHeadline
                            : card.visualCard.kind === "comparison_card"
                              ? `${card.visualCard.compLeftTitle} to ${card.visualCard.compRightTitle}`
                              : card.tag)}
                      </div>
                      {card.visualSpec?.slides[0]?.supportingText ? (
                        <p className="text-[11px] text-ink-soft mt-1 line-clamp-1">
                          {card.visualSpec.slides[0].supportingText}
                        </p>
                      ) : null}
                    </div>
                    {hasCompanyBrand &&
                    (logoUrl || brandName?.trim() || card.visualCard.footerLabel) ? (
                      <div className="flex items-center justify-between pt-1.5 border-t border-rule/70 text-[10px] text-muted">
                        <span className="truncate pr-2">
                          {brandName?.trim() || card.visualCard.footerLabel}
                        </span>
                        <BrandBadge
                          logoUrl={logoUrl}
                          badgeLetter={card.visualCard.badgeLetter}
                          brandName={brandName}
                          accentBg="#FFFFFF"
                          accentFg="#0A0A0A"
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            } else if (card.visualCard.kind === "quote_card") {
              mediaSlot = (
                <div
                  className="border-y border-black/[0.08] p-5 flex flex-col justify-between aspect-[4/5]"
                  style={{
                    background: vStyle.bg,
                    color: vStyle.fg,
                  }}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span
                      className="inline-block w-7 h-0.5 rounded-full"
                      style={{ background: vStyle.accentBar }}
                    />
                    {hasCompanyBrand ? (
                      <BrandBadge
                        logoUrl={logoUrl}
                        badgeLetter={card.visualCard.badgeLetter}
                        brandName={brandName}
                        accentBg={vStyle.badgeBg}
                        accentFg={vStyle.badgeFg}
                      />
                    ) : null}
                  </div>
                  <div className="font-display font-semibold tracking-[-0.02em] text-[22px] leading-snug my-auto">
                    {card.visualCard.quoteHeadline}
                  </div>
                  {hasCompanyBrand && (brandName?.trim() || card.visualCard.footerLabel) ? (
                    <div
                      className="text-[10.5px] flex items-center justify-between pt-2.5 border-t border-current/15"
                      style={{ color: vStyle.sub }}
                    >
                      <span>{brandName?.trim() || card.visualCard.footerLabel}</span>
                    </div>
                  ) : (
                    <div />
                  )}
                </div>
              );
            } else if (card.visualCard.kind === "comparison_card") {
              mediaSlot = (
                <div
                  className="border-y border-black/[0.08] p-5 flex flex-col justify-between aspect-[4/5]"
                  style={{
                    background: vStyle.bg,
                    color: vStyle.fg,
                  }}
                >
                  <div className="flex items-center justify-between text-[10px] mb-2">
                    <span
                      className="inline-block w-7 h-0.5 rounded-full"
                      style={{ background: vStyle.accentBar }}
                    />
                    {hasCompanyBrand ? (
                      <BrandBadge
                        logoUrl={logoUrl}
                        badgeLetter={card.visualCard.badgeLetter}
                        brandName={brandName}
                        accentBg={vStyle.badgeBg}
                        accentFg={vStyle.badgeFg}
                      />
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 my-auto">
                    <div className="rounded-lg p-3 border border-current/12 bg-black/[0.03]">
                      <div
                        className="text-[9px] uppercase font-mono"
                        style={{ color: vStyle.sub }}
                      >
                        Before
                      </div>
                      <div className="text-[12px] font-semibold mt-1 leading-tight">
                        {card.visualCard.compLeftTitle}
                      </div>
                      <div
                        className="text-[10.5px] mt-1.5 leading-snug"
                        style={{ color: vStyle.sub }}
                      >
                        {card.visualCard.compLeftStat}
                      </div>
                    </div>
                    <div
                      className="rounded-lg p-3 border"
                      style={{
                        borderColor: `${vStyle.accentBar}44`,
                        background: `${vStyle.accentBar}12`,
                      }}
                    >
                      <div
                        className="text-[9px] uppercase font-mono font-semibold"
                        style={{ color: vStyle.accentBar }}
                      >
                        After
                      </div>
                      <div className="text-[12px] font-semibold mt-1 leading-tight">
                        {card.visualCard.compRightTitle}
                      </div>
                      <div
                        className="text-[10.5px] mt-1.5 leading-snug"
                        style={{ color: vStyle.sub }}
                      >
                        {card.visualCard.compRightStat}
                      </div>
                    </div>
                  </div>
                  {hasCompanyBrand && (brandName?.trim() || card.visualCard.footerLabel) ? (
                    <div
                      className="text-[10.5px] flex items-center justify-between pt-2.5 border-t border-current/15 mt-2"
                      style={{ color: vStyle.sub }}
                    >
                      <span>{brandName?.trim() || card.visualCard.footerLabel}</span>
                    </div>
                  ) : (
                    <div />
                  )}
                </div>
              );
            }

            return (
              <div key={card.id} className="flex flex-col gap-2.5">
                {/* Quiet BrandToPost Meta Strip Above LinkedIn Replica */}
                <div className="px-1 flex items-center justify-between gap-2">
                  <span
                    className={`text-[11.5px] font-semibold truncate ${
                      isCarousel ? "text-emerald-700" : "text-cobalt"
                    }`}
                  >
                    {card.tag}
                  </span>
                  {isCarousel && pdfDownloadUrl ? (
                    <a
                      href={pdfDownloadUrl}
                      className="text-[10.5px] font-medium px-2 py-0.5 rounded-full shrink-0 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                    >
                      PDF ↗
                    </a>
                  ) : (
                    <span
                      className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full shrink-0 border ${
                        isCarousel
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-surface text-cobalt border-[#0562EF]/20"
                      }`}
                    >
                      {isCarousel ? "Swipeable PDF" : "Editorial 4:5"}
                    </span>
                  )}
                </div>

                {/* Exact LinkedIn Feed Post Replica */}
                <LinkedInPostCard
                  author={{
                    name: resolvedAuthorName,
                    headline: resolvedAuthorHeadline,
                    avatarUrl: authorAvatarUrl || null,
                    initials: authorInitials,
                    avatarBg: primaryHex || "#0562EF",
                    connectionDegree: "You",
                    timestampLabel: "Just now",
                  }}
                  bodyText={bodyText}
                  hasMedia={Boolean(mediaSlot)}
                  mediaSlot={mediaSlot}
                  engagement={{
                    mode: "preview",
                    rightLabel: isCarousel ? "Document carousel" : "LinkedIn preview",
                  }}
                />

                {isLiveMode &&
                !isCarousel &&
                imgErrors[card.id] &&
                card.visualStatus !== "degraded_text_only" ? (
                  <div className="flex justify-end px-1">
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
                      <span>
                        {isRetryingThis ? "Retrying…" : "↻ Retry visual"}
                      </span>
                    </button>
                  </div>
                ) : null}

                {/* BrandToPost Action Buttons Below LinkedIn Post */}
                <div className="flex gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={finishDisabled}
                    onClick={() =>
                      triggerFinish(`schedule:${card.id}`, card.id, "schedule")
                    }
                    className="flex-1 py-2.5 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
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
                    className="px-4 py-2.5 border border-rule bg-white text-xs font-medium text-ink rounded-xl hover:border-cobalt hover:text-cobalt disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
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

      <div className="mt-7 flex justify-end">
        <button
          type="button"
          disabled={isCompleting || pendingAction !== null}
          onClick={() => triggerFinish("enter", undefined, "enter_workspace")}
          className="text-xs font-medium text-ink-soft hover:text-cobalt underline underline-offset-4 cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
        >
          {pendingAction === "enter" ? (
            <CircularProgressSpinner percent={82} size="xs" tone="cobalt" />
          ) : null}
          <span>Skip scheduling for now → Enter Workspace</span>
        </button>
      </div>

      {lightboxCard ? (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxCard(null)}
        >
          <div
            className="bg-paper border border-rule rounded-2xl max-w-lg w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display text-xs font-semibold text-ink truncate">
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
                  className="px-3 py-1.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                >
                  Download PNG ↗
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxCard(null)}
                  className="px-3 py-1.5 border border-rule text-xs rounded-lg hover:border-cobalt hover:text-cobalt cursor-pointer"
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
