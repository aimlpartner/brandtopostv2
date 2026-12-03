"use client";

import type { IcpRole } from "@brandtopost/contracts";
import {
  cleanDomainFromUrl,
  getAllCuratedCreators,
  ICP_CATALOG,
  type VisualThemeMood,
} from "@brandtopost/core/catalog";
import type {
  OnboardingWorkspaceState,
  StarterPostCardRecord,
} from "@brandtopost/db";
import { useEffect, useMemo, useState } from "react";
import {
  cloneCreatorStyleAction,
  completeOnboardingAction,
  connectLinkedInOneClickAction,
  finalizeBrainAndGenerateStarterAction,
  retryStarterVisualAction,
  saveBrandScopeAction,
  saveKickoffStoryAction,
  saveOnboardingGoalsAction,
  saveOnboardingIcpAction,
  saveVoiceGuardrailsAction,
  setOnboardingStepAction,
  skipLinkedInConnectAction,
  updateBrainSynthesisAction,
} from "../actions";
import { Step1Icp } from "./step-1-icp";
import { Step2Goals } from "./step-2-goals";
import { Step3LinkedIn } from "./step-3-linkedin";
import { Step4BrandScope } from "./step-4-brand-scope";
import { Step5Guardrails } from "./step-5-guardrails";
import { Step6VoiceKickoff } from "./step-6-voice-kickoff";
import { Step7BrandBrain } from "./step-7-brand-brain";
import { Step8StarterPosts } from "./step-8-starter-posts";

export interface OnboardingFlowProps {
  initialState: OnboardingWorkspaceState;
}

export function OnboardingFlow({ initialState }: OnboardingFlowProps) {
  const [state, setState] = useState<OnboardingWorkspaceState>(initialState);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [tickerPct, setTickerPct] = useState<number>(30);

  const cfg = ICP_CATALOG[state.icpRole];
  const displayRole =
    state.icpRole === "custom"
      ? state.customRoleLabel || "Independent Creator"
      : cfg.label;
  const domain = cleanDomainFromUrl(state.websiteUrl, cfg.sitePlaceholder);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  }

  // Subscribe to zero-polling SSE Realtime channel (Section 9.1)
  useEffect(() => {
    const source = new EventSource("/api/onboarding/events");
    source.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data as string) as {
          table?: string;
          payload?: Record<string, unknown>;
        };
        if (parsed.table === "onboarding_runs" && parsed.payload) {
          setState((prev) => ({
            ...prev,
            linkedinScanStatus:
              typeof parsed.payload?.linkedinScanStatus === "string"
                ? (parsed.payload.linkedinScanStatus as OnboardingWorkspaceState["linkedinScanStatus"])
                : prev.linkedinScanStatus,
            siteCrawlStatus:
              typeof parsed.payload?.siteCrawlStatus === "string"
                ? (parsed.payload.siteCrawlStatus as OnboardingWorkspaceState["siteCrawlStatus"])
                : prev.siteCrawlStatus,
            primaryHex:
              typeof parsed.payload?.primaryHex === "string"
                ? parsed.payload.primaryHex
                : prev.primaryHex,
            extractedOfferSummary:
              typeof parsed.payload?.extractedOfferSummary === "string"
                ? parsed.payload.extractedOfferSummary
                : prev.extractedOfferSummary,
          }));
          setTickerPct(100);
        } else if (
          parsed.table === "writing_styles" &&
          Array.isArray(parsed.payload?.clonedStyles)
        ) {
          setState((prev) => ({
            ...prev,
            clonedStyles:
              parsed.payload?.clonedStyles as OnboardingWorkspaceState["clonedStyles"],
          }));
        } else if (
          parsed.table === "posts" &&
          Array.isArray(parsed.payload?.starterPosts)
        ) {
          setState((prev) => ({
            ...prev,
            starterPostsStatus: "ready",
            starterPosts: parsed.payload?.starterPosts as StarterPostCardRecord[],
          }));
        }
      } catch {
        // Ignore keepalive frames
      }
    };

    return () => {
      source.close();
    };
  }, []);

  // Support optional URL hash jump (#step=7) on initial mount
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const params = new URLSearchParams(hash);
    const stepNum = Number(params.get("step"));
    if (stepNum >= 1 && stepNum <= 8 && stepNum !== state.onboardingStep) {
      void setOnboardingStepAction({ step: stepNum }).then(setState);
    }
  }, [state.onboardingStep]);

  // Smooth background progress bar when user is on Steps 5-6
  useEffect(() => {
    if (state.onboardingStep < 5 || state.onboardingStep > 6) return;
    if (
      state.siteCrawlStatus === "ready" ||
      state.linkedinScanStatus === "ready"
    ) {
      setTickerPct(100);
      return;
    }
    const timer = setInterval(() => {
      setTickerPct((prev) => (prev < 92 ? prev + 14 : 100));
    }, 1200);
    return () => clearInterval(timer);
  }, [
    state.onboardingStep,
    state.siteCrawlStatus,
    state.linkedinScanStatus,
  ]);

  const progressWidthPct = Math.min(
    100,
    Math.round(10 + (state.onboardingStep / 8) * 90)
  );

  const activeVoiceLabel = useMemo(() => {
    if (state.selectedVoiceId === "own") return "Your own voice";
    const custom = state.clonedStyles.find(
      (s) => s.id === state.selectedVoiceId
    );
    if (custom) return `${custom.name}’s style`;
    const lib = getAllCuratedCreators().find(
      (c) => c.id === state.selectedVoiceId
    );
    return lib ? `${lib.name}’s style` : "Your own voice";
  }, [state.clonedStyles, state.selectedVoiceId]);

  async function goToStep(step: number) {
    const updated = await setOnboardingStepAction({ step });
    setState(updated);
  }

  return (
    <div
      className="min-h-screen flex flex-col justify-between bg-paper text-ink"
      style={{ ["--brand-primary" as string]: state.primaryHex }}
    >
      {/* Clean Unnumbered Top Bar */}
      <header className="w-full border-b border-rule/80 bg-paper/95 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold tracking-[0.2em] uppercase text-ink">
              BrandToPost
            </span>
            <span className="hidden sm:inline-block text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-surface text-ink-soft border border-rule">
              {state.hasCompanyBrand ? cfg.badge : `${cfg.badge} · Personal`}
            </span>
          </div>

          <div className="flex items-center gap-3 flex-1 max-w-xs mx-4">
            <div className="w-full h-1.5 bg-rule/70 rounded-full overflow-hidden">
              <div
                className="h-full bg-ink rounded-full transition-all duration-300"
                style={{ width: `${progressWidthPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void goToStep(8)}
            className="text-xs text-muted hover:text-ink transition-colors shrink-0 cursor-pointer"
          >
            Skip
          </button>
        </div>

        {/* Persistent Live Background Fetch Ticker on Steps 5 & 6 */}
        {state.onboardingStep >= 5 && state.onboardingStep <= 6 ? (
          <div className="border-t border-rule/80 bg-surface/90">
            <div className="max-w-5xl mx-auto px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    tickerPct >= 100
                      ? "bg-emerald-600"
                      : "bg-cobalt animate-pulse"
                  }`}
                />
                <span className="font-medium text-ink">
                  {tickerPct >= 100
                    ? state.hasCompanyBrand
                      ? `✓ ${domain} Brand Kit + Creator Voices Ready!`
                      : "✓ Personal Voice + Creator Library Ready!"
                    : state.hasCompanyBrand
                      ? `Scanning ${domain} & LinkedIn in background...`
                      : "Calibrating your LinkedIn voice & matching creators..."}
                </span>
                <span className="text-[11px] font-mono text-cobalt font-semibold">
                  {tickerPct}%
                </span>
              </div>

              <div className="flex items-center gap-3.5 text-[11px] text-muted">
                <span
                  className={
                    tickerPct >= 55 ? "text-emerald-700 font-medium" : ""
                  }
                >
                  {tickerPct >= 55 ? "✓" : "○"}{" "}
                  {state.hasCompanyBrand ? "Website" : "Profile"}
                </span>
                <span
                  className={
                    tickerPct >= 75 ? "text-emerald-700 font-medium" : ""
                  }
                >
                  {tickerPct >= 75 ? "✓" : "○"}{" "}
                  {state.hasCompanyBrand ? "Colors & Logo" : "Past Posts"}
                </span>
                <span
                  className={
                    tickerPct >= 90 ? "text-emerald-700 font-medium" : ""
                  }
                >
                  {tickerPct >= 90 ? "✓" : "○"} LinkedIn Voice
                </span>
                <span
                  className={
                    tickerPct >= 100 ? "text-emerald-700 font-medium" : ""
                  }
                >
                  {tickerPct >= 100 ? "✓" : "○"} Creator Library
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </header>

      {/* Main Stage */}
      <main className="flex-1 flex items-center justify-center px-6 py-6">
        <div className="w-full max-w-5xl">
          {state.onboardingStep === 1 ? (
            <Step1Icp
              initialIcp={state.icpRole}
              initialCustomRole={state.customRoleLabel}
              onSelectIcpPreview={(icp: IcpRole, customRole: string) => {
                const nextCfg = ICP_CATALOG[icp];
                setState((prev) => ({
                  ...prev,
                  icpRole: icp,
                  customRoleLabel: customRole,
                  hasCompanyBrand: nextCfg.defaultWebsite,
                }));
              }}
              onNext={async (icpRole, customRoleLabel) => {
                const updated = await saveOnboardingIcpAction({
                  icpRole,
                  customRoleLabel,
                });
                setState(updated);
              }}
            />
          ) : null}

          {state.onboardingStep === 2 ? (
            <Step2Goals
              roleLabel={cfg.label}
              availableGoals={
                state.hasCompanyBrand ? cfg.goalsWebsite : cfg.goalsPersonal
              }
              selectedGoals={state.selectedGoals}
              onBack={() => void goToStep(1)}
              onNext={async (goals) => {
                const updated = await saveOnboardingGoalsAction({ goals });
                setState(updated);
              }}
            />
          ) : null}

          {state.onboardingStep === 3 ? (
            <Step3LinkedIn
              linkedinAccount={state.linkedinAccount}
              analyzedPostsCount={state.analyzedPostsCount}
              scanStatus={state.linkedinScanStatus}
              onConnectOneClick={async () => {
                const updated = await connectLinkedInOneClickAction();
                setState(updated);
                showToast(
                  "LinkedIn connected — reading past posts & matching creators!"
                );
              }}
              onSkip={async () => {
                const updated = await skipLinkedInConnectAction();
                setState(updated);
              }}
              onBack={() => void goToStep(2)}
              onContinue={() => void goToStep(4)}
            />
          ) : null}

          {state.onboardingStep === 4 ? (
            <Step4BrandScope
              config={cfg}
              initialHasWebsite={state.hasCompanyBrand}
              initialWebsiteUrl={state.websiteUrl}
              onModePreviewChange={(hasWebsite) =>
                setState((prev) => ({ ...prev, hasCompanyBrand: hasWebsite }))
              }
              onBack={() => void goToStep(3)}
              onNext={async (hasCompanyBrand, websiteUrl) => {
                setTickerPct(30);
                const updated = await saveBrandScopeAction({
                  hasCompanyBrand,
                  websiteUrl,
                });
                setState(updated);
              }}
            />
          ) : null}

          {state.onboardingStep === 5 ? (
            <Step5Guardrails
              availableVibes={cfg.vibes}
              availablePeeves={cfg.peeves}
              initialVibes={state.selectedVibes}
              initialPeeves={state.selectedPeeves}
              onBack={() => void goToStep(4)}
              onNext={async (vibes, peeves) => {
                const updated = await saveVoiceGuardrailsAction({
                  vibes,
                  peeves,
                });
                setState(updated);
              }}
            />
          ) : null}

          {state.onboardingStep === 6 ? (
            <Step6VoiceKickoff
              displayRole={displayRole}
              primaryVibe={
                state.selectedVibes[0] ?? cfg.vibes[0]?.title ?? "Blunt & Direct"
              }
              interview={cfg.interview}
              initialAnswer1={state.spokenAnswer1}
              initialAnswer2={state.spokenAnswer2}
              onToast={showToast}
              onBack={() => void goToStep(5)}
              onNext={async (spokenAnswer1, spokenAnswer2) => {
                const updated = await saveKickoffStoryAction({
                  spokenAnswer1,
                  spokenAnswer2,
                });
                setState(updated);
              }}
            />
          ) : null}

          {state.onboardingStep === 7 ? (
            <Step7BrandBrain
              state={state}
              onPatchSynthesis={async (patch: {
                primaryHex?: string;
                visualTheme?: VisualThemeMood;
                selectedVoiceId?: string;
                extractedOfferSummary?: string;
                roleVibeOverride?: string;
                voiceTakeOverride?: string;
              }) => {
                const updated = await updateBrainSynthesisAction(patch);
                setState(updated);
                if (patch.primaryHex) {
                  showToast(`Brand color updated (${patch.primaryHex})`);
                }
              }}
              onCloneCreatorUrl={async (linkedinUrl) => {
                const res = await cloneCreatorStyleAction({ linkedinUrl });
                setState(res.state);
                if (res.ok && res.creatorName) {
                  showToast(`✓ Cloned ${res.creatorName}’s voice from link!`);
                } else if (res.error) {
                  showToast(res.error);
                }
              }}
              onBack={() => void goToStep(6)}
              onGenerateStarterPosts={async () => {
                const updated = await finalizeBrainAndGenerateStarterAction();
                setState(updated);
              }}
            />
          ) : null}

          {state.onboardingStep === 8 ? (
            <Step8StarterPosts
              cards={state.starterPosts}
              activeVoiceLabel={activeVoiceLabel}
              visualTheme={state.visualTheme}
              primaryHex={state.primaryHex}
              onChangeVoice={() => void goToStep(7)}
              onRetryVisual={async (postId) => {
                const updated = await retryStarterVisualAction({ postId });
                setState(updated);
                showToast("✓ Visual regenerated cleanly");
              }}
              onFinishOnboarding={async (selectedPostId, mode) => {
                await completeOnboardingAction({ selectedPostId, mode });
              }}
            />
          ) : null}
        </div>
      </main>

      {/* Footer + Quick Step Jump Bar */}
      <footer className="w-full py-3 px-6 border-t border-rule/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted max-w-5xl mx-auto">
        <span>BrandToPost · Zero-Step-Number Onboarding</span>
        <div className="flex items-center gap-1.5 text-[10px]">
          <span className="text-muted/70">Jump:</span>
          {[
            { s: 1, label: "ICP" },
            { s: 2, label: "Goal" },
            { s: 3, label: "LinkedIn" },
            { s: 4, label: "Site" },
            { s: 5, label: "Vibe" },
            { s: 6, label: "Voice" },
            { s: 7, label: "Brain" },
            { s: 8, label: "Posts+Images" },
          ].map((item, idx) => (
            <span key={item.s} className="inline-flex items-center gap-1.5">
              {idx > 0 ? <span>·</span> : null}
              <button
                type="button"
                onClick={() => void goToStep(item.s)}
                className={`hover:text-ink underline cursor-pointer ${
                  state.onboardingStep === item.s
                    ? "text-ink font-semibold"
                    : ""
                }`}
              >
                {item.label}
              </button>
            </span>
          ))}
        </div>
      </footer>

      {toastMessage ? (
        <div className="fixed bottom-5 right-5 z-50 bg-ink text-paper text-xs px-4 py-2.5 rounded-lg shadow-md">
          {toastMessage}
        </div>
      ) : null}
    </div>
  );
}
