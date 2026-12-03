"use client";

import {
  cleanDomainFromUrl,
  CREATOR_STYLE_BY_ICP,
  getAllCuratedCreators,
  ICP_CATALOG,
  type CuratedCreatorVoice,
  type VisualThemeMood,
} from "@brandtopost/core/catalog";
import type { OnboardingWorkspaceState } from "@brandtopost/db";
import { useMemo, useState, useTransition } from "react";

const HEX_SWATCHES = ["#134E8E", "#1B4332", "#9A3412", "#18181B"] as const;

const THEME_OPTIONS: ReadonlyArray<{
  value: VisualThemeMood;
  shortLabel: string;
}> = [
  { value: "Bold Brand Color", shortLabel: "Brand Color" },
  { value: "Light Editorial Paper", shortLabel: "Light Paper" },
  { value: "Dark Minimal Obsidian", shortLabel: "Dark Obsidian" },
];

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

  const [searchQuery, setSearchQuery] = useState("");
  const [showAllCreators, setShowAllCreators] = useState(false);
  const [cloneUrl, setCloneUrl] = useState("");
  const [isCloning, startClone] = useTransition();
  const [isGenerating, startGenerate] = useTransition();

  const allLibraryCreators = useMemo(() => getAllCuratedCreators(), []);

  const customAsCreators: CuratedCreatorVoice[] = useMemo(
    () =>
      state.clonedStyles.map((s) => ({
        id: s.id,
        name: s.name,
        initials: s.initials,
        avatarBg: s.avatarBg,
        avatarUrl: s.avatarUrl,
        shortTag: s.shortTag,
        styleMode: s.styleMode,
        niche: s.niche,
        isCustomCloned: true,
        sourceUrl: s.sourceUrl,
      })),
    [state.clonedStyles]
  );

  const visibleCreators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return [...customAsCreators, ...allLibraryCreators].filter((c) =>
        `${c.name} ${c.shortTag} ${c.niche}`.toLowerCase().includes(q)
      );
    }

    if (showAllCreators) {
      return [...customAsCreators, ...allLibraryCreators];
    }

    const matched = CREATOR_STYLE_BY_ICP[state.icpRole];
    const list: CuratedCreatorVoice[] = [...customAsCreators];
    const seenIds = new Set(list.map((c) => c.id));
    const seenNames = new Set(list.map((c) => c.name.toLowerCase()));

    if (state.selectedVoiceId !== "own") {
      const chosen = allLibraryCreators.find(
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

    for (const c of matched) {
      if (!seenIds.has(c.id) && !seenNames.has(c.name.toLowerCase())) {
        list.push(c);
        seenIds.add(c.id);
        seenNames.add(c.name.toLowerCase());
      }
    }

    return list;
  }, [
    allLibraryCreators,
    customAsCreators,
    searchQuery,
    showAllCreators,
    state.icpRole,
    state.selectedVoiceId,
  ]);

  const activeVoiceName = useMemo(() => {
    if (state.selectedVoiceId === "own") return null;
    const found = [...customAsCreators, ...allLibraryCreators].find(
      (c) => c.id === state.selectedVoiceId
    );
    return found?.name ?? null;
  }, [allLibraryCreators, customAsCreators, state.selectedVoiceId]);

  function handleCloneSubmit() {
    if (!cloneUrl.trim()) return;
    const targetUrl = cloneUrl.trim();
    startClone(async () => {
      await onCloneCreatorUrl(targetUrl);
      setCloneUrl("");
      setSearchQuery("");
      setShowAllCreators(false);
    });
  }

  return (
    <section id="step-7" className="max-w-4xl mx-auto">
      <div className="text-center mb-5">
        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-emerald-800">
          ✓ Everything Synced &amp; Combined
        </span>
        <h2 className="serif-heading text-4xl sm:text-[42px] leading-tight font-normal text-ink mt-1 mb-1">
          Your complete Brand Brain is ready.
        </h2>
        <p className="text-sm text-ink-soft">
          Your LinkedIn voice, brand colors, autonomous visuals, and spoken
          story—all locked in one place. Click anything to tweak.
        </p>
      </div>

      {/* 2x2 Unified Synthesis Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Pillar 1 */}
        <div className="bg-white border border-rule rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-rule">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-800">
              1 · LinkedIn Voice &amp; Guardrails
            </span>
            <span className="text-[11px] font-medium text-ink">
              {state.linkedinAccount
                ? `${state.linkedinAccount.displayName.split(" ")[0]} · ${state.analyzedPostsCount} posts analyzed ✓`
                : "Voice profile calibrated ✓"}
            </span>
          </div>
          <div className="text-xs">
            <div className="text-[10px] uppercase tracking-wider text-muted mb-0.5">
              Path &amp; Personality
            </div>
            <input
              type="text"
              defaultValue={state.roleVibeOverride || defaultRoleVibe}
              onBlur={(e) =>
                void onPatchSynthesis({ roleVibeOverride: e.target.value })
              }
              className="w-full text-ink font-semibold bg-transparent focus:outline-none focus:bg-paper/60 rounded px-1 -mx-1"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {state.selectedPeeves.slice(0, 4).map((peeve) => (
              <span
                key={peeve}
                className="px-2 py-0.5 bg-red-50 border border-red-200 text-red-800 rounded text-[10px] font-medium"
              >
                {peeve}
              </span>
            ))}
          </div>
        </div>

        {/* Pillar 2 */}
        <div className="bg-white border border-rule rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-rule">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cobalt">
              {state.hasCompanyBrand
                ? "2 · Fetched Website Brand Kit"
                : "2 · Personal Brand Kit"}
            </span>
            <span className="text-[11px] font-medium text-ink">
              {state.hasCompanyBrand
                ? `${domain} · ${state.crawledPagesCount} pages ✓`
                : "Pure Personal Mode ✓"}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-lg text-paper font-serif text-sm font-semibold flex items-center justify-center transition-colors"
                style={{ backgroundColor: state.primaryHex }}
              >
                {state.hasCompanyBrand
                  ? domain.charAt(0).toUpperCase()
                  : "ME"}
              </div>
              <div className="text-xs">
                <div className="font-medium text-ink">Brand Palette</div>
                <div className="font-mono text-[11px] text-muted">
                  {state.primaryHex}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {HEX_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Select color ${hex}`}
                  onClick={() => void onPatchSynthesis({ primaryHex: hex })}
                  className={`w-6 h-6 rounded-full cursor-pointer ${
                    state.primaryHex.toUpperCase() === hex.toUpperCase()
                      ? "ring-2 ring-offset-1 ring-ink"
                      : ""
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="text-xs pt-0.5">
            <div className="text-[10px] uppercase tracking-wider text-muted mb-0.5">
              {state.hasCompanyBrand
                ? "Extracted Offer & Positioning"
                : "Primary Personal Brand Focus"}
            </div>
            <input
              type="text"
              defaultValue={defaultOffer}
              onBlur={(e) =>
                void onPatchSynthesis({
                  extractedOfferSummary: e.target.value,
                })
              }
              className="w-full text-ink leading-snug bg-transparent focus:outline-none focus:bg-paper/60 rounded px-1 -mx-1"
            />
          </div>
        </div>

        {/* Pillar 3 */}
        <div className="bg-white border border-rule rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between pb-2 border-b border-rule">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cobalt">
              3 · Captured From Voice Interview
            </span>
            <span className="text-[11px] font-medium text-emerald-800">
              ✓ Grounded in Your Words
            </span>
          </div>
          <div className="text-xs">
            <div className="text-[10px] uppercase tracking-wider text-muted mb-0.5">
              Core Take &amp; Real Proof
            </div>
            <textarea
              rows={2}
              defaultValue={state.voiceTakeOverride || defaultVoiceTake}
              onBlur={(e) =>
                void onPatchSynthesis({ voiceTakeOverride: e.target.value })
              }
              className="w-full text-ink leading-relaxed italic bg-transparent resize-none focus:outline-none focus:bg-paper/60 rounded px-1 -mx-1"
            />
          </div>
        </div>

        {/* Pillar 4 */}
        <div className="bg-white border border-rule rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between pb-2 border-b border-rule">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-purple-800">
              4 · Autonomous Visual Engine
            </span>
            <span className="text-[11px] font-medium text-ink">
              {state.visualTheme} · Auto 4:5 ✓
            </span>
          </div>
          <div className="text-xs">
            <div className="text-[10px] uppercase tracking-wider text-muted mb-1.5">
              Post-Matched Graphics &amp; Default Backdrop
            </div>
            <div className="flex flex-wrap gap-1.5">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    void onPatchSynthesis({ visualTheme: opt.value })
                  }
                  className={`tap-pill px-2.5 py-1 text-[11px] font-medium rounded-full border border-rule bg-paper ${
                    state.visualTheme === opt.value ? "selected" : ""
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Writing Voice Picker */}
      <div className="mt-3.5 bg-white border border-rule rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cobalt">
              Writing Voice
            </span>
            <div className="text-xs text-ink-soft mt-0.5">
              Use your own voice, search {allLibraryCreators.length} creators in
              our library, or add a LinkedIn link
            </div>
          </div>

          <button
            type="button"
            onClick={() => void onPatchSynthesis({ selectedVoiceId: "own" })}
            className={`tap-pill flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-rule bg-paper text-xs font-medium ${
              state.selectedVoiceId === "own" ? "selected" : ""
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-cobalt text-white text-[9px] font-semibold flex items-center justify-center">
              ME
            </span>
            <span>
              {state.linkedinAccount
                ? `My own voice (${state.analyzedPostsCount} posts)`
                : "My own voice"}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-3">
          <div className="relative flex items-center">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search creator library (Sahil, Elena, Hormozi...)"
              className="clean-input w-full rounded-xl pl-3.5 pr-24 py-2 text-xs text-ink"
            />
            <button
              type="button"
              onClick={() => {
                if (searchQuery || showAllCreators) {
                  setSearchQuery("");
                  setShowAllCreators(false);
                } else {
                  setShowAllCreators(true);
                }
              }}
              className="absolute right-2.5 text-[11px] font-medium text-cobalt hover:underline cursor-pointer"
            >
              {searchQuery || showAllCreators
                ? "Clear"
                : `Browse (${allLibraryCreators.length})`}
            </button>
          </div>

          <div className="flex gap-1.5">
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
              placeholder="Add via link: linkedin.com/in/creator..."
              className="clean-input flex-1 min-w-0 rounded-xl px-3 py-2 text-xs text-ink"
            />
            <button
              type="button"
              disabled={isCloning}
              onClick={handleCloneSubmit}
              className="px-3.5 py-2 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-xs font-medium rounded-xl transition-colors shrink-0 cursor-pointer"
            >
              {isCloning ? "Cloning..." : "+ Add voice"}
            </button>
          </div>
        </div>

        {searchQuery || showAllCreators ? (
          <div className="flex items-center justify-between text-[11px] text-muted mb-2 px-0.5">
            <span>
              {searchQuery
                ? `${visibleCreators.length} creator${visibleCreators.length === 1 ? "" : "s"} matching “${searchQuery}”`
                : `Browsing full library (${visibleCreators.length} creators)`}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setShowAllCreators(false);
              }}
              className="text-cobalt hover:underline cursor-pointer"
            >
              Reset to top 4
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {visibleCreators.length === 0 ? (
            <div className="col-span-2 sm:col-span-4 py-4 px-4 rounded-xl border border-dashed border-rule bg-paper text-center text-xs text-muted">
              No creator named “{searchQuery}” in library yet — paste their{" "}
              <strong>linkedin.com/in/...</strong> link on the right to add
              their voice!
            </div>
          ) : (
            visibleCreators.map((creator) => {
              const isSelected = state.selectedVoiceId === creator.id;
              return (
                <button
                  key={creator.id}
                  type="button"
                  onClick={() =>
                    void onPatchSynthesis({ selectedVoiceId: creator.id })
                  }
                  className={`tap-card text-left px-3 py-2.5 rounded-xl border border-rule bg-paper flex items-center gap-2.5 ${
                    isSelected ? "selected" : ""
                  }`}
                >
                  <span
                    className="w-9 h-9 rounded-full text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0 overflow-hidden"
                    style={{ backgroundColor: creator.avatarBg }}
                  >
                    {creator.initials}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {creator.name}
                    </div>
                    <div className="sub text-[11px] text-muted truncate">
                      {creator.shortTag}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="text-xs text-muted hover:text-ink cursor-pointer"
        >
          ← Back
        </button>
        <button
          type="button"
          disabled={isGenerating}
          onClick={() => startGenerate(onGenerateStarterPosts)}
          className="px-8 py-3.5 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-sm font-medium rounded-xl transition-colors cursor-pointer"
        >
          {isGenerating
            ? "Generating 3 Posts + Visuals…"
            : activeVoiceName
              ? `Generate 3 Posts in ${activeVoiceName}’s Style →`
              : "Generate My First 3 Posts + Visuals →"}
        </button>
      </div>
    </section>
  );
}
