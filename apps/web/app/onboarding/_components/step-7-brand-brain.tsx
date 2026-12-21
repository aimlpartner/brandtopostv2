"use client";

import {
  cleanDomainFromUrl,
  getAllIcpLibraryCreators,
  getIcpCreatorsForRole,
  ICP_CATALOG,
  type CuratedCreatorVoice,
  type VisualThemeMood,
} from "@brandtopost/core/catalog";
import type { OnboardingWorkspaceState } from "@brandtopost/db";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";

type ExpandedRow = "tone" | "brand" | "story" | null;

function CreatorVoiceAvatar({
  voice,
  sizeClass = "w-8 h-8",
}: {
  voice: CuratedCreatorVoice;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (voice.avatarUrl && !failed) {
    return (
      <img
        src={voice.avatarUrl}
        alt={voice.name}
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-rule shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full text-white text-[10px] font-semibold inline-flex items-center justify-center shrink-0`}
      style={{ backgroundColor: voice.avatarBg }}
    >
      {voice.initials}
    </span>
  );
}

export interface Step7BrandBrainProps {
  state: OnboardingWorkspaceState;
  isLiveMode?: boolean;
  onPatchSynthesis: (patch: {
    brandName?: string;
    logoUrl?: string;
    primaryHex?: string;
    secondaryHex?: string;
    paperHex?: string;
    inkHex?: string;
    displayFont?: string;
    bodyFont?: string;
    visualTheme?: VisualThemeMood;
    selectedVoiceId?: string;
    extractedOfferSummary?: string;
    roleVibeOverride?: string;
    voiceTakeOverride?: string;
  }) => Promise<void>;
  onCloneCreatorUrl: (linkedinUrl: string) => Promise<void>;
  onBack: () => void;
  generateProgress?: { active: boolean; percent: number; label: string };
  onGenerateStarterPosts: () => Promise<void>;
}

export function Step7BrandBrain({
  state,
  isLiveMode = false,
  onPatchSynthesis,
  onCloneCreatorUrl,
  onBack,
  generateProgress,
  onGenerateStarterPosts,
}: Step7BrandBrainProps) {
  const cfg = ICP_CATALOG[state.icpRole];
  const displayRole =
    state.icpRole === "custom"
      ? state.customRoleLabel || "Independent Creator"
      : cfg.label;
  const domain = state.hasCompanyBrand
    ? cleanDomainFromUrl(state.websiteUrl, isLiveMode ? "" : cfg.sitePlaceholder)
    : "";
  const strippedHost = domain.replace(
    /^(?:www|uat|staging|stage|dev|app|beta)\./i,
    ""
  );
  const derivedBrandName = state.hasCompanyBrand
    ? state.brandName?.trim() ||
      (strippedHost
        ? (strippedHost.split(".")[0] ?? "Brand").replace(/^./, (c) =>
            c.toUpperCase()
          )
        : "Brand")
    : "";

  const defaultRoleVibe = `${displayRole} · ${
    state.selectedVibes.length > 0
      ? state.selectedVibes.join(" · ")
      : (cfg.vibes[0]?.title ?? "Blunt & Direct")
  }`;

  const defaultOffer = state.hasCompanyBrand
    ? state.extractedOfferSummary ||
      (isLiveMode
        ? ""
        : `Pulled from ${domain}: helping ${cfg.label.toLowerCase()} buyers get results with authentic operator voice.`)
    : state.selectedGoals.join(" · ") || (cfg.goalsPersonal[0] ?? "");

  const defaultVoiceTake = [state.spokenAnswer1, state.spokenAnswer2]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" → ");

  const [expandedRow, setExpandedRow] = useState<ExpandedRow>(null);
  const [voicePanelMode, setVoicePanelMode] = useState<"own" | "creator">(
    state.selectedVoiceId === "own" ? "own" : "creator"
  );
  const [brandNameDraft, setBrandNameDraft] = useState(derivedBrandName);
  const [displayFontDraft, setDisplayFontDraft] = useState(
    state.displayFont || "Instrument Serif"
  );
  const [bodyFontDraft, setBodyFontDraft] = useState(
    state.bodyFont || "Inter"
  );
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [roleVibeDraft, setRoleVibeDraft] = useState(
    state.roleVibeOverride || defaultRoleVibe
  );
  const [offerDraft, setOfferDraft] = useState(defaultOffer);
  const [offerEditedByUser, setOfferEditedByUser] = useState(false);
  const [storyDraft, setStoryDraft] = useState(
    state.voiceTakeOverride || defaultVoiceTake
  );

  // Sync newly extracted crawl offer summary & brand kit into the Brand Brain card when the background job completes
  useEffect(() => {
    if (!offerEditedByUser && state.extractedOfferSummary) {
      setOfferDraft(state.extractedOfferSummary);
    }
    if (state.brandName) {
      setBrandNameDraft(state.brandName);
    }
    if (state.displayFont) {
      setDisplayFontDraft(state.displayFont);
    }
    if (state.bodyFont) {
      setBodyFontDraft(state.bodyFont);
    }
    setLogoImgFailed(false);
  }, [
    offerEditedByUser,
    state.extractedOfferSummary,
    state.brandName,
    state.displayFont,
    state.bodyFont,
    state.logoUrl,
  ]);

  const [voiceTab, setVoiceTab] = useState<"icp_creators" | "all_creators">(
    "icp_creators"
  );
  const [voiceSearch, setVoiceSearch] = useState("");
  const [cloneUrl, setCloneUrl] = useState("");
  const [isCloning, startClone] = useTransition();
  const [isGenerating, startGenerate] = useTransition();

  const icpCreators = useMemo(
    () => getIcpCreatorsForRole(state.icpRole),
    [state.icpRole]
  );
  const allIcpCreators = useMemo(() => getAllIcpLibraryCreators(), []);

  const customAsCreators: CuratedCreatorVoice[] = useMemo(
    () =>
      state.clonedStyles.map((s) => ({
        id: s.id,
        name: s.name,
        initials: s.initials,
        avatarBg: s.avatarBg,
        avatarUrl: s.avatarUrl,
        shortTag:
          s.status === "analyzing"
            ? "Cloning via Apify…"
            : s.shortTag || "Cloned via link ✓",
        styleMode: s.styleMode,
        niche: s.niche,
        isCustomCloned: true,
        sourceUrl: s.sourceUrl,
      })),
    [state.clonedStyles]
  );

  const visibleVoices = useMemo(() => {
    const basePool: CuratedCreatorVoice[] =
      voiceTab === "icp_creators" ? icpCreators : allIcpCreators;

    const list: CuratedCreatorVoice[] = [...customAsCreators];
    const seenIds = new Set(list.map((c) => c.id));
    const seenNames = new Set(list.map((c) => c.name.toLowerCase()));

    if (state.selectedVoiceId !== "own") {
      const chosen = allIcpCreators.find(
        (c) => c.id === state.selectedVoiceId
      );
      if (
        chosen &&
        !seenIds.has(chosen.id) &&
        !seenNames.has(chosen.name.toLowerCase())
      ) {
        list.push(chosen);
        seenIds.add(chosen.id);
        seenNames.add(chosen.name.toLowerCase());
      }
    }

    for (const c of basePool) {
      if (!seenIds.has(c.id) && !seenNames.has(c.name.toLowerCase())) {
        list.push(c);
        seenIds.add(c.id);
        seenNames.add(c.name.toLowerCase());
      }
    }

    const q = voiceSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) =>
      `${c.name} ${c.shortTag} ${c.niche}`.toLowerCase().includes(q)
    );
  }, [
    allIcpCreators,
    customAsCreators,
    icpCreators,
    state.selectedVoiceId,
    voiceSearch,
    voiceTab,
  ]);

  const activeVoiceSelection = useMemo(() => {
    if (state.selectedVoiceId === "own") return null;
    const found = [...customAsCreators, ...allIcpCreators].find(
      (c) => c.id === state.selectedVoiceId
    );
    return found ?? null;
  }, [allIcpCreators, customAsCreators, state.selectedVoiceId]);

  function toggleRow(row: Exclude<ExpandedRow, null>) {
    setExpandedRow((prev) => (prev === row ? null : row));
  }

  function handleCloneSubmit() {
    if (!cloneUrl.trim()) return;
    const targetUrl = cloneUrl.trim();
    startClone(async () => {
      await onCloneCreatorUrl(targetUrl);
      setCloneUrl("");
      setVoicePanelMode("creator");
    });
  }

  function handleLogoUpload(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoImgFailed(false);
        void onPatchSynthesis({ logoUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  }

  const brandPaletteDots = useMemo(
    () =>
      Array.from(
        new Set(
          [
            state.primaryHex,
            state.secondaryHex,
            state.paperHex,
            state.inkHex,
            ...(state.paletteHexes ?? []),
          ].filter((x): x is string => Boolean(x))
        )
      ).slice(0, 5),
    [
      state.primaryHex,
      state.secondaryHex,
      state.paperHex,
      state.inkHex,
      state.paletteHexes,
    ]
  );

  const quickPreviewCreators = icpCreators.slice(0, 3);

  return (
    <section id="step-7" className="w-full max-w-5xl mx-auto">
      {/* Compact Widescreen Header */}
      <div className="mb-5">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface border border-[#0562EF]/20 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-cobalt">
          ✓ Ready to generate
        </span>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mt-1.5">
          <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl sm:text-[40px] leading-[1.1] text-ink">
            Your complete Brand Brain is ready.
          </h2>
          <p className="text-xs sm:text-sm text-ink-soft shrink-0">
            Review your profile on the left · Pick your voice on the right
          </p>
        </div>
      </div>

      {/* Widescreen Side-by-Side Split: Left = Brand Profile (7 cols), Right = Writing Voice (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Cohesive 3-Row Brand Profile Card */}
        <div className="lg:col-span-7 bg-white border border-rule rounded-2xl divide-y divide-rule/80 shadow-[0_2px_16px_rgba(18,18,16,0.03)] flex flex-col">
          {/* Row 1: Tone & Guardrails */}
          <div className="flex-1 flex flex-col justify-center p-4 sm:px-5 sm:py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 min-w-0 flex-1">
                <span className="text-xs font-medium text-muted sm:w-28 shrink-0">
                  Tone &amp; Rules
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-[13px] font-semibold text-ink">
                    {roleVibeDraft}
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    {state.linkedinAccount
                      ? `${state.analyzedPostsCount} LinkedIn posts analyzed`
                      : "Voice calibrated"}{" "}
                    · {state.selectedPeeves.length} blocked phrase
                    {state.selectedPeeves.length === 1 ? "" : "s"}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleRow("tone")}
                className="text-xs font-medium text-muted hover:text-ink transition-colors shrink-0 cursor-pointer"
              >
                {expandedRow === "tone" ? "Done" : "Edit"}
              </button>
            </div>

            {expandedRow === "tone" ? (
              <div className="mt-3 pt-3 border-t border-rule/60 sm:pl-32 space-y-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-muted mb-1">
                    Role &amp; Personality
                  </label>
                  <input
                    type="text"
                    value={roleVibeDraft}
                    onChange={(e) => setRoleVibeDraft(e.target.value)}
                    onBlur={(e) =>
                      void onPatchSynthesis({
                        roleVibeOverride: e.target.value,
                      })
                    }
                    className="clean-input w-full rounded-xl px-3 py-1.5 text-xs text-ink"
                  />
                </div>

                {state.selectedPeeves.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {state.selectedPeeves.map((peeve) => (
                      <span
                        key={peeve}
                        className="px-2.5 py-0.5 bg-paper border border-rule text-ink-soft rounded-full text-[11px]"
                      >
                        {peeve}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Row 2: Brand & Visuals */}
          <div className="flex-1 flex flex-col justify-center p-4 sm:px-5 sm:py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4 min-w-0 flex-1">
                <span className="text-xs font-medium text-muted sm:w-28 shrink-0">
                  Brand Kit
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {state.logoUrl && !logoImgFailed ? (
                      <img
                        src={state.logoUrl}
                        alt={derivedBrandName}
                        onError={() => setLogoImgFailed(true)}
                        className="w-6 h-6 rounded-md object-contain bg-surface border border-rule shrink-0"
                      />
                    ) : (
                      <span
                        className="w-6 h-6 rounded-md text-paper font-serif text-[11px] font-semibold inline-flex items-center justify-center shrink-0"
                        style={{ backgroundColor: state.primaryHex }}
                      >
                        {derivedBrandName.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="text-xs sm:text-[13px] font-semibold text-ink truncate">
                      {state.hasCompanyBrand ? derivedBrandName : "Personal Brand"}
                    </span>
                    {state.hasCompanyBrand && domain ? (
                      <span className="text-[11px] text-muted truncate">
                        {domain}
                      </span>
                    ) : null}
                    {displayFontDraft ? (
                      <span className="text-[11px] text-ink-soft hidden sm:inline shrink-0">
                        · {displayFontDraft} / {bodyFontDraft}
                      </span>
                    ) : null}
                    {state.hasCompanyBrand &&
                    state.siteCrawlStatus === "running" ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-cobalt bg-cobalt/10 px-2 py-0.5 rounded-full shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-cobalt animate-pulse" />
                        Scanning site…
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-muted line-clamp-2 leading-relaxed mt-1">
                    {offerDraft ||
                      (state.siteCrawlStatus === "running"
                        ? "Scanning your website for positioning, colors, fonts & logo…"
                        : "Click Edit to add your positioning summary & brand kit.")}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden sm:flex items-center gap-1">
                  {brandPaletteDots.slice(0, 4).map((hex) => (
                    <span
                      key={hex}
                      title={hex}
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => toggleRow("brand")}
                  className="text-xs font-medium text-muted hover:text-ink transition-colors cursor-pointer"
                >
                  {expandedRow === "brand" ? "Done" : "Edit"}
                </button>
              </div>
            </div>

            {expandedRow === "brand" ? (
              <div className="mt-3 pt-3 border-t border-rule/60 sm:pl-32 space-y-3">
                {/* Brand Name + Logo Upload */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2.5">
                    {state.logoUrl && !logoImgFailed ? (
                      <img
                        src={state.logoUrl}
                        alt={brandNameDraft}
                        onError={() => setLogoImgFailed(true)}
                        className="w-9 h-9 rounded-lg object-contain bg-surface border border-rule"
                      />
                    ) : (
                      <span
                        className="w-9 h-9 rounded-lg text-paper font-serif text-sm font-semibold inline-flex items-center justify-center"
                        style={{ backgroundColor: state.primaryHex }}
                      >
                        {brandNameDraft.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <label className="px-2.5 py-1.5 rounded-lg border border-rule bg-paper hover:border-ink text-[11px] font-medium text-ink cursor-pointer transition-colors">
                      Upload logo
                      <input
                        type="file"
                        accept="image/svg+xml,image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handleLogoUpload(e.target.files?.[0] ?? null)
                        }
                      />
                    </label>
                  </div>

                  <div className="flex-1 min-w-[160px]">
                    <label className="block text-[10px] font-medium text-muted mb-0.5">
                      Brand Name
                    </label>
                    <input
                      type="text"
                      value={brandNameDraft}
                      onChange={(e) => setBrandNameDraft(e.target.value)}
                      onBlur={(e) =>
                        void onPatchSynthesis({ brandName: e.target.value })
                      }
                      className="clean-input w-full rounded-lg px-2.5 py-1 text-xs text-ink"
                    />
                  </div>
                </div>

                {/* Extracted Palette */}
                <div>
                  <div className="text-[11px] font-medium text-muted mb-1.5">
                    Brand Color Palette
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {[
                      {
                        label: "Primary",
                        val: state.primaryHex,
                        key: "primaryHex" as const,
                      },
                      {
                        label: "Accent",
                        val: state.secondaryHex || state.primaryHex,
                        key: "secondaryHex" as const,
                      },
                      {
                        label: "Surface",
                        val: state.paperHex || "#F7F6F2",
                        key: "paperHex" as const,
                      },
                      {
                        label: "Ink",
                        val: state.inkHex || "#121210",
                        key: "inkHex" as const,
                      },
                    ].map((swatch) => (
                      <label
                        key={swatch.key}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-rule bg-paper text-[11px] cursor-pointer hover:border-ink/50"
                      >
                        <input
                          type="color"
                          value={swatch.val}
                          onChange={(e) =>
                            void onPatchSynthesis({
                              [swatch.key]: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-4 h-4 rounded border-0 p-0 bg-transparent cursor-pointer"
                        />
                        <span className="text-muted">{swatch.label}</span>
                        <span className="font-mono text-[10px] text-ink">
                          {swatch.val}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Extracted Typography */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-medium text-muted mb-0.5">
                      Display Font
                    </label>
                    <input
                      type="text"
                      value={displayFontDraft}
                      onChange={(e) => setDisplayFontDraft(e.target.value)}
                      onBlur={(e) =>
                        void onPatchSynthesis({ displayFont: e.target.value })
                      }
                      className="clean-input w-full rounded-lg px-2.5 py-1 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-muted mb-0.5">
                      Body Font
                    </label>
                    <input
                      type="text"
                      value={bodyFontDraft}
                      onChange={(e) => setBodyFontDraft(e.target.value)}
                      onBlur={(e) =>
                        void onPatchSynthesis({ bodyFont: e.target.value })
                      }
                      className="clean-input w-full rounded-lg px-2.5 py-1 text-xs text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-muted mb-1">
                    {state.hasCompanyBrand
                      ? "Offer & Positioning"
                      : "Primary Brand Focus"}
                  </label>
                  <textarea
                    rows={3}
                    value={offerDraft}
                    onChange={(e) => {
                      setOfferEditedByUser(true);
                      setOfferDraft(e.target.value);
                    }}
                    onBlur={(e) =>
                      void onPatchSynthesis({
                        extractedOfferSummary: e.target.value,
                      })
                    }
                    placeholder="What your company builds, who it serves, and why buyers trust it…"
                    className="clean-input w-full rounded-xl px-3 py-2 text-xs text-ink leading-relaxed resize-none"
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* Row 3: Core Story */}
          <div className="flex-1 flex flex-col justify-center p-4 sm:px-5 sm:py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 min-w-0 flex-1">
                <span className="text-xs font-medium text-muted sm:w-28 shrink-0">
                  Core Story
                </span>
                {storyDraft.trim() ? (
                  <p className="text-xs text-ink-soft leading-relaxed line-clamp-2 italic min-w-0 flex-1">
                    {storyDraft}
                  </p>
                ) : (
                  <p className="text-xs text-muted leading-relaxed min-w-0 flex-1">
                    No personal story added yet — click Edit to add a contrarian
                    take or proof point, or we’ll write posts directly from your
                    site &amp; positioning.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => toggleRow("story")}
                className="text-xs font-medium text-muted hover:text-ink transition-colors shrink-0 cursor-pointer"
              >
                {expandedRow === "story" ? "Done" : "Edit"}
              </button>
            </div>

            {expandedRow === "story" ? (
              <div className="mt-3 pt-3 border-t border-rule/60 sm:pl-32">
                <textarea
                  rows={2}
                  value={storyDraft}
                  onChange={(e) => setStoryDraft(e.target.value)}
                  onBlur={(e) =>
                    void onPatchSynthesis({ voiceTakeOverride: e.target.value })
                  }
                  placeholder="Optional: paste a real conviction, customer story, or proof point…"
                  className="clean-input w-full rounded-xl px-3 py-2 text-xs text-ink leading-relaxed resize-none"
                />
              </div>
            ) : null}
          </div>
        </div>

        {/* Right Column: Dedicated Writing Voice Panel */}
        <div className="lg:col-span-5 bg-white border border-rule rounded-2xl p-5 shadow-[0_2px_16px_rgba(18,18,16,0.03)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <span className="text-xs font-semibold text-ink">
                Writing Voice
              </span>

              <div className="inline-flex items-center p-1 rounded-xl bg-surface/90 border border-rule/80">
                <button
                  type="button"
                  onClick={() => {
                    void onPatchSynthesis({ selectedVoiceId: "own" });
                    setVoicePanelMode("own");
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                    voicePanelMode === "own"
                      ? "bg-white text-ink shadow-xs"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {state.selectedVoiceId === "own" ? (
                    <span className="text-emerald-700 text-[11px]">✓</span>
                  ) : null}
                  <span>My own voice</span>
                </button>

                <button
                  type="button"
                  onClick={() => setVoicePanelMode("creator")}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                    voicePanelMode === "creator"
                      ? "bg-white text-ink shadow-xs"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {activeVoiceSelection ? (
                    <>
                      <span className="text-emerald-700 text-[11px]">✓</span>
                      <span className="max-w-[110px] truncate">
                        {activeVoiceSelection.name}
                      </span>
                    </>
                  ) : (
                    <span>Creator style</span>
                  )}
                </button>
              </div>
            </div>

            {voicePanelMode === "own" ? (
              <div className="space-y-3.5">
                <div className="rounded-xl bg-paper/75 border border-rule/80 p-3.5 flex items-start gap-3">
                  <span
                    className="w-9 h-9 rounded-full text-paper text-xs font-semibold inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: state.primaryHex }}
                  >
                    ME
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink">
                      Writing in your calibrated voice
                    </div>
                    <p className="text-xs text-muted leading-relaxed mt-0.5">
                      {state.linkedinAccount
                        ? `Trained on your ${state.analyzedPostsCount} past LinkedIn posts, chosen tone, and guardrails.`
                        : "Grounded in your chosen tone, story, and anti-cringe guardrails."}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-muted mb-2">
                    <span>Or try a matched creator voice:</span>
                    <button
                      type="button"
                      onClick={() => setVoicePanelMode("creator")}
                      className="text-cobalt font-medium hover:underline cursor-pointer"
                    >
                      Browse all ({allIcpCreators.length}) →
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {quickPreviewCreators.map((creator) => (
                      <button
                        key={creator.id}
                        type="button"
                        onClick={() => {
                          void onPatchSynthesis({
                            selectedVoiceId: creator.id,
                          });
                          setVoicePanelMode("creator");
                        }}
                        className="text-left px-3 py-2 rounded-xl border border-rule/80 bg-paper/45 hover:bg-paper hover:border-muted/60 transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CreatorVoiceAvatar
                            voice={creator}
                            sizeClass="w-7 h-7"
                          />
                          <div className="min-w-0">
                            <span className="text-xs font-medium text-ink truncate block">
                              {creator.name}
                            </span>
                          </div>
                        </div>
                        <span className="text-[11px] text-muted truncate max-w-[140px]">
                          {creator.shortTag}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="inline-flex items-center gap-1">
                    {[
                      {
                        key: "icp_creators" as const,
                        label: `Top (${icpCreators.length})`,
                      },
                      {
                        key: "all_creators" as const,
                        label: `All (${allIcpCreators.length})`,
                      },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setVoiceTab(tab.key)}
                        className={`px-2 py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                          voiceTab === tab.key
                            ? "bg-cobalt text-white"
                            : "bg-paper text-ink-soft hover:text-ink border border-rule"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="search"
                    value={voiceSearch}
                    onChange={(e) => setVoiceSearch(e.target.value)}
                    placeholder="Search…"
                    className="clean-input rounded-lg px-2.5 py-1 text-xs text-ink w-28 sm:w-32"
                  />
                </div>

                <div className="grid grid-cols-1 gap-1.5 max-h-[154px] overflow-y-auto pr-1">
                  {visibleVoices.map((voice) => {
                    const isSelected = state.selectedVoiceId === voice.id;
                    return (
                      <button
                        key={voice.id}
                        type="button"
                        onClick={() =>
                          void onPatchSynthesis({ selectedVoiceId: voice.id })
                        }
                        className={`text-left px-3 py-2 rounded-xl border transition-colors flex items-center justify-between gap-2.5 cursor-pointer ${
                          isSelected
                            ? "bg-[#EEF4FF]/45 border-cobalt shadow-xs"
                            : "bg-paper/65 border-rule hover:bg-white hover:border-cobalt/40"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CreatorVoiceAvatar
                            voice={voice}
                            sizeClass="w-7 h-7"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink truncate">
                              {voice.name}
                            </div>
                            <div className="text-[11px] text-muted truncate">
                              {voice.shortTag}
                            </div>
                          </div>
                        </div>

                        {isSelected ? (
                          <span className="w-4 h-4 rounded-full bg-cobalt text-white text-[10px] flex items-center justify-center shrink-0">
                            ✓
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-rule/60 flex gap-1.5">
                  <input
                    type="url"
                    value={cloneUrl}
                    onChange={(e) => setCloneUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleCloneSubmit();
                      }
                    }}
                    placeholder="Paste LinkedIn URL to clone…"
                    className="clean-input flex-1 min-w-0 rounded-xl px-2.5 py-1.5 text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={isCloning}
                    onClick={handleCloneSubmit}
                    className="px-3 py-1.5 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors shrink-0 cursor-pointer"
                  >
                    {isCloning ? "…" : "Clone"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Primary Action Bar — Anchored & Always Above the Fold */}
      <div className="mt-5 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="text-xs text-muted hover:text-ink transition-colors cursor-pointer"
        >
          ← Back
        </button>

        <button
          type="button"
          disabled={isGenerating || Boolean(generateProgress?.active)}
          onClick={() => startGenerate(onGenerateStarterPosts)}
          className="w-full sm:w-auto px-7 py-3 bg-cobalt hover:bg-cobalt-hover disabled:opacity-75 text-white text-sm font-semibold rounded-xl transition-colors shadow-xs cursor-pointer inline-flex items-center justify-center gap-2.5"
        >
          {generateProgress?.active ? (
            <>
              <CircularProgressSpinner
                percent={generateProgress.percent}
                size="xs"
                tone="light"
              />
              <span>
                {generateProgress.label || "Generating 3 Posts + Visuals…"}
              </span>
            </>
          ) : isGenerating ? (
            "Generating 3 Posts + Visuals…"
          ) : activeVoiceSelection ? (
            activeVoiceSelection.isCustomCloned ? (
              `Generate 3 Posts in ${activeVoiceSelection.name}’s Style →`
            ) : (
              `Generate 3 Posts in ${activeVoiceSelection.name} Mode →`
            )
          ) : (
            "Generate My First 3 Posts + Visuals →"
          )}
        </button>
      </div>
    </section>
  );
}
