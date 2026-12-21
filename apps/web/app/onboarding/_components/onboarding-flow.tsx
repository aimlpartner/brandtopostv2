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
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CircularProgressSpinner,
  consumeNdjsonStream,
  useSmoothServerProgress,
} from "@/app/_components/progress-spinner";
import {
  cloneCreatorStyleAction,
  completeOnboardingAction,
  connectLinkedInOneClickAction,
  finalizeBrainAndGenerateStarterAction,
  getOnboardingStatusAction,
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
  isLiveMode?: boolean;
}

export function OnboardingFlow({
  initialState,
  isLiveMode = false,
}: OnboardingFlowProps) {
  const [state, setState] = useState<OnboardingWorkspaceState>(initialState);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [tickerPct, setTickerPct] = useState<number>(30);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const starterProgress = useSmoothServerProgress();
  const generatingStarterRef = useRef(false);
  const stepEnteredAtRef = useRef<{ step: number; enteredAt: number }>({
    step: initialState.onboardingStep,
    enteredAt: Date.now(),
  });

  useEffect(() => {
    const win = window as typeof window & {
      __btpTrack?: (ev: {
        eventName: string;
        category?: string;
        path?: string;
        durationMs?: number;
        properties?: Record<string, unknown>;
      }) => void;
    };
    const now = Date.now();
    const prev = stepEnteredAtRef.current;
    if (prev.step !== state.onboardingStep) {
      win.__btpTrack?.({
        eventName: "onboarding.step_completed",
        category: "onboarding",
        path: "/onboarding",
        durationMs: Math.min(now - prev.enteredAt, 600_000),
        properties: { step: prev.step, nextStep: state.onboardingStep },
      });
      stepEnteredAtRef.current = { step: state.onboardingStep, enteredAt: now };
    }
    win.__btpTrack?.({
      eventName: "onboarding.step_viewed",
      category: "onboarding",
      path: "/onboarding",
      properties: { step: state.onboardingStep },
    });

    if (state.onboardingStep === 3) {
      const dwellTimer = window.setTimeout(() => {
        win.__btpTrack?.({
          eventName: "onboarding.step_dwell",
          category: "onboarding",
          path: "/onboarding",
          durationMs: 22_000,
          properties: { step: 3 },
        });
      }, 22_000);
      return () => window.clearTimeout(dwellTimer);
    }
    return undefined;
  }, [state.onboardingStep]);

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Redirect to login even if request fails
    }
    window.location.assign("/login?logged_out=1");
  }

  async function streamGenerateStarterPosts(isRegen = false) {
    if (generatingStarterRef.current) return;
    generatingStarterRef.current = true;
    starterProgress.start(
      isRegen
        ? "Regenerating 3 personalized posts & visuals…"
        : "Writing 3 personalized posts & editorial visuals…"
    );
    try {
      if (!isLiveMode) {
        const updated = await finalizeBrainAndGenerateStarterAction();
        await starterProgress.finish("Starter posts ready");
        setState(updated);
        if (isRegen) {
          showToast("✓ Generated fresh starter posts");
        }
        return;
      }

      const res = await fetch("/api/onboarding/starter-posts", {
        method: "POST",
      });
      const result = await consumeNdjsonStream<{
        type: "done";
        state: OnboardingWorkspaceState;
      }>(res, (evt) => {
        starterProgress.pushServerEvent(evt);
      });
      await starterProgress.finish("Starter posts ready");
      setState(result.state);
      if (isRegen) {
        showToast("✓ Generated fresh starter posts & visuals");
      }
    } catch (err) {
      starterProgress.reset();
      showToast(
        err instanceof Error && err.message.trim().length > 0
          ? err.message.slice(0, 180)
          : "Could not generate starter posts — please try again."
      );
    } finally {
      generatingStarterRef.current = false;
    }
  }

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
            brandName:
              typeof parsed.payload?.brandName === "string"
                ? parsed.payload.brandName
                : prev.brandName,
            logoUrl:
              typeof parsed.payload?.logoUrl === "string"
                ? parsed.payload.logoUrl
                : prev.logoUrl,
            primaryHex:
              typeof parsed.payload?.primaryHex === "string"
                ? parsed.payload.primaryHex
                : prev.primaryHex,
            secondaryHex:
              typeof parsed.payload?.secondaryHex === "string"
                ? parsed.payload.secondaryHex
                : prev.secondaryHex,
            paperHex:
              typeof parsed.payload?.paperHex === "string"
                ? parsed.payload.paperHex
                : prev.paperHex,
            inkHex:
              typeof parsed.payload?.inkHex === "string"
                ? parsed.payload.inkHex
                : prev.inkHex,
            paletteHexes: Array.isArray(parsed.payload?.paletteHexes)
              ? (parsed.payload?.paletteHexes as string[])
              : prev.paletteHexes,
            displayFont:
              typeof parsed.payload?.displayFont === "string"
                ? parsed.payload.displayFont
                : prev.displayFont,
            bodyFont:
              typeof parsed.payload?.bodyFont === "string"
                ? parsed.payload.bodyFont
                : prev.bodyFont,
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

  const hasRunningBackgroundJob =
    state.siteCrawlStatus === "running" ||
    state.linkedinScanStatus === "running" ||
    state.starterPostsStatus === "running" ||
    state.clonedStyles.some((s) => s.status === "analyzing");

  // Serverless-safe Postgres refresh while any background Inngest job is running
  // (visibility-aware + capped at 2.5m so stalled jobs never loop indefinitely)
  useEffect(() => {
    if (!hasRunningBackgroundJob) return;
    let cancelled = false;
    let pollCount = 0;
    const MAX_POLLS = 38;

    const poll = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      pollCount += 1;
      if (pollCount > MAX_POLLS) return;
      try {
        const fresh = await getOnboardingStatusAction();
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          linkedinScanStatus: fresh.linkedinScanStatus,
          analyzedPostsCount: fresh.analyzedPostsCount,
          siteCrawlStatus: fresh.siteCrawlStatus,
          brandName: fresh.brandName ?? prev.brandName,
          logoUrl: fresh.logoUrl ?? prev.logoUrl,
          primaryHex:
            fresh.siteCrawlStatus === "ready" ? fresh.primaryHex : prev.primaryHex,
          secondaryHex: fresh.secondaryHex ?? prev.secondaryHex,
          paperHex: fresh.paperHex ?? prev.paperHex,
          inkHex: fresh.inkHex ?? prev.inkHex,
          paletteHexes: fresh.paletteHexes ?? prev.paletteHexes,
          displayFont: fresh.displayFont ?? prev.displayFont,
          bodyFont: fresh.bodyFont ?? prev.bodyFont,
          extractedOfferSummary:
            fresh.extractedOfferSummary || prev.extractedOfferSummary,
          crawledPagesCount: fresh.crawledPagesCount,
          clonedStyles: fresh.clonedStyles,
          starterPostsStatus: fresh.starterPostsStatus,
          starterPosts:
            fresh.starterPosts.length > 0
              ? fresh.starterPosts
              : prev.starterPosts,
        }));
      } catch {
        // Ignore transient network errors while polling
      }
    };

    const intervalId = setInterval(() => {
      if (pollCount >= MAX_POLLS) {
        clearInterval(intervalId);
        return;
      }
      void poll();
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [hasRunningBackgroundJob]);

  // Smooth background progress bar when user is on Steps 5-6
  useEffect(() => {
    if (state.onboardingStep < 5 || state.onboardingStep > 6) return;
    const activeCrawlDone =
      !state.hasCompanyBrand ||
      state.siteCrawlStatus === "ready" ||
      state.siteCrawlStatus === "skipped";
    const activeLiDone =
      !state.linkedinAccount ||
      state.linkedinScanStatus === "ready" ||
      state.linkedinScanStatus === "skipped";

    if (activeCrawlDone && activeLiDone) {
      setTickerPct(100);
      return;
    }
    if (
      state.siteCrawlStatus === "failed" &&
      state.linkedinScanStatus !== "running"
    ) {
      return;
    }
    const timer = setInterval(() => {
      setTickerPct((prev) => (prev < 92 ? Math.min(92, prev + 10) : 92));
    }, 1500);
    return () => clearInterval(timer);
  }, [
    state.onboardingStep,
    state.hasCompanyBrand,
    state.linkedinAccount,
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
    return lib ? `${lib.name} mode` : "Your own voice";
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
      <header className="w-full border-b border-[#0562EF]/15 bg-paper/95 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={24}
              height={24}
              className="w-6 h-6 object-contain shrink-0"
            />
            <span className="font-display text-sm font-semibold text-ink">
              BrandToPost
            </span>
            <span className="hidden sm:inline-block text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-surface text-cobalt border border-[#0562EF]/20">
              {state.hasCompanyBrand ? cfg.badge : `${cfg.badge} · Personal`}
            </span>
          </div>

          <div className="flex items-center gap-3 flex-1 max-w-xs mx-4">
            <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden">
              <div
                className="h-full bg-cobalt rounded-full transition-all duration-300"
                style={{ width: `${progressWidthPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {state.onboardingStep >= 5 && state.onboardingStep <= 6 ? (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface/90 border border-rule/80 text-[11px] text-ink-soft">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    state.siteCrawlStatus === "failed"
                      ? "bg-amber-500"
                      : tickerPct >= 100
                        ? "bg-emerald-600"
                        : "bg-cobalt animate-pulse"
                  }`}
                />
                <span>
                  {state.siteCrawlStatus === "failed"
                    ? "Site sync skipped · editable in Brain"
                    : tickerPct >= 100
                      ? "Brand synced"
                      : `Syncing ${state.hasCompanyBrand ? domain : "profile"} · ${tickerPct}%`}
                </span>
              </span>
            ) : null}

            {state.onboardingStep < 8 ? (
              <button
                type="button"
                onClick={() => void goToStep(8)}
                className="text-xs text-muted hover:text-ink transition-colors cursor-pointer"
              >
                Skip
              </button>
            ) : null}
            <span className="h-3.5 w-px bg-rule/80" aria-hidden="true" />
            <button
              type="button"
              disabled={isLoggingOut}
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink transition-colors cursor-pointer disabled:opacity-60"
            >
              {isLoggingOut ? (
                <CircularProgressSpinner percent={72} size="xs" tone="dark" />
              ) : null}
              <span>{isLoggingOut ? "Signing out…" : "Log out"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 flex items-center justify-center px-6 py-4">
        <div
          className={`w-full ${
            state.onboardingStep === 8 ? "max-w-[1240px]" : "max-w-5xl"
          }`}
        >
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
              isLiveMode={isLiveMode}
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
              isLiveMode={isLiveMode}
              onPatchSynthesis={async (patch: {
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
              generateProgress={starterProgress.progress}
              onGenerateStarterPosts={() => streamGenerateStarterPosts(false)}
            />
          ) : null}

          {state.onboardingStep === 8 ? (
            <Step8StarterPosts
              cards={state.starterPosts}
              activeVoiceLabel={activeVoiceLabel}
              authorName={
                state.linkedinAccount?.displayName ||
                state.fullName ||
                "Your Name"
              }
              authorHeadline={
                state.linkedinAccount?.headline ||
                (state.hasCompanyBrand && state.brandName
                  ? `${displayRole} at ${state.brandName}`
                  : displayRole)
              }
              authorAvatarUrl={state.linkedinAccount?.avatarUrl || ""}
              visualTheme={state.visualTheme}
              primaryHex={state.primaryHex}
              secondaryHex={state.secondaryHex}
              paperHex={state.paperHex}
              inkHex={state.inkHex}
              brandName={state.brandName}
              logoUrl={state.logoUrl}
              displayFont={state.displayFont}
              isLiveMode={isLiveMode}
              hasCompanyBrand={state.hasCompanyBrand}
              generateProgress={starterProgress.progress}
              onChangeVoice={() => void goToStep(7)}
              onRegenerate={() => streamGenerateStarterPosts(true)}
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
        <span>BrandToPost</span>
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
