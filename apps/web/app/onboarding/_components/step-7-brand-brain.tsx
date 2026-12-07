"use client";

import {
  cleanDomainFromUrl,
  CREATOR_STYLE_BY_ICP,
  getAllCuratedCreators,
  getAllIcpLibraryCreators,
  getIcpCreatorsForRole,
  ICP_CATALOG,
  type CuratedCreatorVoice,
  type VisualThemeMood,
} from "@brandtopost/core/catalog";
import type { OnboardingWorkspaceState } from "@brandtopost/db";
import { useEffect, useMemo, useState, useTransition } from "react";

const HEX_SWATCHES = ["#134E8E", "#1B4332", "#9A3412", "#18181B"] as const;

const THEME_OPTIONS: ReadonlyArray<{
  value: VisualThemeMood;
  shortLabel: string;
}> = [
  { value: "Bold Brand Color", shortLabel: "Brand Color" },
  { value: "Light Editorial Paper", shortLabel: "Light Paper" },
  { value: "Dark Minimal Obsidian", shortLabel: "Dark Obsidian" },
];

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
  onPatchSynthesis: (patch: {
    primaryHex?: string;
    visualTheme?: VisualThemeMood;
    selectedVoiceId?: string;
    extractedOfferSummary?: string;
    roleVibeOverride?: string;
    voiceTakeOverride?: string;
  }) => Promise<void>;
  onCloneCreatorUrl: (linkedinUrl: string) => Promise<void>;
  onBack: () => void;
  onGenerateStarterPosts: () => Promise<void>;
}

export function Step7BrandBrain({
  state,
  onPatchSynthesis,
  onCloneCreatorUrl,
  onBack,
  onGenerateStarterPosts,
}: Step7BrandBrainProps) {
  const cfg = ICP_CATALOG[state.icpRole];
  const displayRole =
    state.icpRole === "custom"
      ? state.customRoleLabel || "Independent Creator"
      : cfg.label;
  const domain = cleanDomainFromUrl(state.websiteUrl, cfg.sitePlaceholder);

  const defaultRoleVibe = `${displayRole} · ${
    state.selectedVibes.length > 0
      ? state.selectedVibes.join(" · ")
      : (cfg.vibes[0]?.title ?? "Blunt & Direct")
  }`;

  const defaultOffer = state.hasCompanyBrand
    ? state.extractedOfferSummary ||
      `Pulled from ${domain}: helping ${cfg.label.toLowerCase()} buyers get results with authentic operator voice.`
    : state.selectedGoals.join(" · ") || (cfg.goalsPersonal[0] ?? "");

  const defaultVoiceTake = `${state.spokenAnswer1 || cfg.interview.a1} → ${
    state.spokenAnswer2 || cfg.interview.a2
  }`;

  const [expandedRow, setExpandedRow] = useState<ExpandedRow>(null);
  const [voicePanelMode, setVoicePanelMode] = useState<"own" | "creator">(
    state.selectedVoiceId === "own" ? "own" : "creator"
  );
  const [roleVibeDraft, setRoleVibeDraft] = useState(
    state.roleVibeOverride || defaultRoleVibe
  );
  const [offerDraft, setOfferDraft] = useState(defaultOffer);
  const [offerEditedByUser, setOfferEditedByUser] = useState(false);
  const [storyDraft, setStoryDraft] = useState(
    state.voiceTakeOverride || defaultVoiceTake
  );

  // Sync newly extracted crawl offer summary into the Brand Brain card when the background job completes
  useEffect(() => {
    if (!offerEditedByUser && state.extractedOfferSummary) {
      setOfferDraft(state.extractedOfferSummary);
    }
  }, [offerEditedByUser, state.extractedOfferSummary]);

  const [voiceTab, setVoiceTab] = useState<
    "icp_creators" | "all_creators" | "archetypes"
  >("icp_creators");
  const [voiceSearch, setVoiceSearch] = useState("");
  const [cloneUrl, setCloneUrl] = useState("");
  const [isCloning, startClone] = useTransition();
  const [isGenerating, startGenerate] = useTransition();

  const allArchetypes = useMemo(() => getAllCuratedCreators(), []);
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
      voiceTab === "icp_creators"
        ? icpCreators
        : voiceTab === "all_creators"
          ? allIcpCreators
          : state.icpRole
            ? [
                ...CREATOR_STYLE_BY_ICP[state.icpRole],
                ...allArchetypes.filter(
                  (a) =>
                    !CREATOR_STYLE_BY_ICP[state.icpRole].some(
                      (m) => m.id === a.id
                    )
                ),
              ]
            : allArchetypes;

    const list: CuratedCreatorVoice[] = [...customAsCreators];
    const seenIds = new Set(list.map((c) => c.id));
    const seenNames = new Set(list.map((c) => c.name.toLowerCase()));

    if (state.selectedVoiceId !== "own") {
      const chosen = [...allIcpCreators, ...allArchetypes].find(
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
    allArchetypes,
    allIcpCreators,
    customAsCreators,
    icpCreators,
    state.icpRole,
    state.selectedVoiceId,
    voiceSearch,
    voiceTab,
  ]);

  const activeVoiceSelection = useMemo(() => {
    if (state.selectedVoiceId === "own") return null;
    const found = [
      ...customAsCreators,
      ...allIcpCreators,
      ...allArchetypes,
    ].find((c) => c.id === state.selectedVoiceId);
    return found ?? null;
  }, [allArchetypes, allIcpCreators, customAsCreators, state.selectedVoiceId]);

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

  const activeThemeShort =
    THEME_OPTIONS.find((t) => t.value === state.visualTheme)?.shortLabel ??
    "Brand Color";

  const quickPreviewCreators = icpCreators.slice(0, 3);

  return (
    <section id="step-7" className="w-full max-w-5xl mx-auto">
      {/* Compact Widescreen Header */}
      <div className="mb-5">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50/90 border border-emerald-200/80 text-[11px] font-medium text-emerald-800">
          ✓ Ready to generate
        </span>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mt-1.5">
          <h2 className="serif-heading text-3xl sm:text-[40px] leading-[1.1] font-normal text-ink">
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
                  Brand &amp; Visuals
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-5 h-5 rounded-md text-paper font-serif text-[11px] font-semibold inline-flex items-center justify-center shrink-0"
                      style={{ backgroundColor: state.primaryHex }}
                    >
                      {state.hasCompanyBrand
                        ? domain.charAt(0).toUpperCase()
                        : "M"}
                    </span>
                    <span className="text-xs sm:text-[13px] font-semibold text-ink truncate">
                      {state.hasCompanyBrand ? domain : "Personal Brand"}
                    </span>
                    <span className="text-muted text-xs">·</span>
                    <span className="text-xs text-ink-soft shrink-0">
                      {activeThemeShort}
                    </span>
                    {state.hasCompanyBrand &&
                    state.siteCrawlStatus === "running" ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-cobalt bg-cobalt/10 px-2 py-0.5 rounded-full shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-cobalt animate-pulse" />
                        Crawling…
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-muted line-clamp-2 leading-relaxed mt-0.5">
                    {offerDraft}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className="w-3.5 h-3.5 rounded-full border border-black/10"
                  style={{ backgroundColor: state.primaryHex }}
                />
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
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-muted mb-1">
                      Accent Color ({state.primaryHex})
                    </div>
                    <div className="flex items-center gap-2">
                      {HEX_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Select color ${hex}`}
                          onClick={() =>
                            void onPatchSynthesis({ primaryHex: hex })
                          }
                          className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                            state.primaryHex.toUpperCase() === hex.toUpperCase()
                              ? "ring-2 ring-offset-2 ring-ink scale-105"
                              : "opacity-80 hover:opacity-100"
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-muted mb-1">
                      Default Backdrop
                    </div>
                    <div className="inline-flex flex-wrap gap-1 bg-paper p-1 rounded-xl border border-rule">
                      {THEME_OPTIONS.map((opt) => {
                        const active = state.visualTheme === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              void onPatchSynthesis({ visualTheme: opt.value })
                            }
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                              active
                                ? "bg-white text-ink shadow-xs"
                                : "text-muted hover:text-ink"
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-muted mb-1">
                    {state.hasCompanyBrand
                      ? "Offer & Positioning"
                      : "Primary Brand Focus"}
                  </label>
                  <input
                    type="text"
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
                    className="clean-input w-full rounded-xl px-3 py-1.5 text-xs text-ink"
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
                <p className="text-xs text-ink-soft leading-relaxed line-clamp-2 italic min-w-0 flex-1">
                  {storyDraft}
                </p>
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
                      {
                        key: "archetypes" as const,
                        label: "Archetypes",
                      },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setVoiceTab(tab.key)}
                        className={`px-2 py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                          voiceTab === tab.key
                            ? "bg-ink text-paper"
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
                            ? "bg-white border-ink shadow-xs"
                            : "bg-paper/65 border-rule hover:bg-white hover:border-muted/60"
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
                          <span className="w-4 h-4 rounded-full bg-ink text-paper text-[10px] flex items-center justify-center shrink-0">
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
                    className="px-3 py-1.5 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-xs font-medium rounded-xl transition-colors shrink-0 cursor-pointer"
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
          disabled={isGenerating}
          onClick={() => startGenerate(onGenerateStarterPosts)}
          className="w-full sm:w-auto px-7 py-3 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-sm font-medium rounded-xl transition-colors shadow-xs cursor-pointer"
        >
          {isGenerating
            ? "Generating 3 Posts + Visuals…"
            : activeVoiceSelection
              ? activeVoiceSelection.isCustomCloned
                ? `Generate 3 Posts in ${activeVoiceSelection.name}’s Style →`
                : `Generate 3 Posts in ${activeVoiceSelection.name} Mode →`
              : "Generate My First 3 Posts + Visuals →"}
        </button>
      </div>
    </section>
  );
}
