"use client";

import {
  PLAN_PRICING_USD_MONTHLY,
  PLAN_QUOTAS,
} from "@brandtopost/config";
import type { PaidPlanTier, PlanTier, SubscriptionStatus } from "@brandtopost/contracts";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";
import {
  openStripeBillingPortalAction,
  startStripeUpgradeCheckoutAction,
} from "../analytics/actions";

export interface SubscriptionBannerProps {
  plan: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
}

interface BannerCopy {
  badge: string;
  message: string;
  ctaLabel: string;
  targetPlan: PaidPlanTier;
  tone: "cobalt" | "urgent" | "team";
}

function resolveFreeBannerCopy(input: {
  pathname: string;
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
}): BannerCopy {
  const { pathname, visualsUsed, visualsLimit, callMinutesUsed, callMinutesLimit } =
    input;
  const visualsRemaining = Math.max(0, visualsLimit - visualsUsed);
  const callsRemaining = Math.max(0, callMinutesLimit - callMinutesUsed);
  const visualsPct = Math.round(
    (visualsUsed / Math.max(visualsLimit, 1)) * 100
  );
  const callsPct = Math.round(
    (callMinutesUsed / Math.max(callMinutesLimit, 1)) * 100
  );
  const maxPct = Math.max(visualsPct, callsPct);

  const proPrice = PLAN_PRICING_USD_MONTHLY.pro;
  const teamPrice = PLAN_PRICING_USD_MONTHLY.team;
  const proVisuals = PLAN_QUOTAS.pro.monthlyVisualsLimit;
  const proCalls = PLAN_QUOTAS.pro.monthlyCallMinutesLimit;
  const teamVisuals = PLAN_QUOTAS.team.monthlyVisualsLimit;
  const teamCalls = PLAN_QUOTAS.team.monthlyCallMinutesLimit;

  if (visualsUsed >= visualsLimit || callMinutesUsed >= callMinutesLimit) {
    return {
      badge: "Limit reached",
      message: `You've maxed out your Free plan (${visualsUsed}/${visualsLimit} visuals · ${callMinutesUsed}/${callMinutesLimit}m calls). Upgrade to Pro now for ${proVisuals} AI visuals & ${proCalls}m of voice calls every month.`,
      ctaLabel: `Unlock Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      tone: "urgent",
    };
  }

  if (maxPct >= 60) {
    return {
      badge: "Almost out",
      message: `Only ${visualsRemaining} AI visual${visualsRemaining === 1 ? "" : "s"} & ${callsRemaining}m of voice calls left this month — upgrade to Pro for 4× visuals & 6× call minutes.`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      tone: "cobalt",
    };
  }

  if (pathname.startsWith("/team")) {
    return {
      badge: "Free plan",
      message: `Scaling LinkedIn across multiple executives? Upgrade to Team for ${teamVisuals} AI visuals/mo, ${teamCalls}m voice calls & multi-leader publishing.`,
      ctaLabel: `Upgrade to Team · $${teamPrice}/mo`,
      targetPlan: "team",
      tone: "team",
    };
  }

  if (pathname.startsWith("/voice")) {
    return {
      badge: "Free plan",
      message: `Free caps AI Voice Calls at ${callMinutesLimit}m/mo (${callMinutesUsed}m used) — go Pro to unlock ${proCalls}m/mo of daily founder interviews.`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      tone: "cobalt",
    };
  }

  if (pathname.startsWith("/posts")) {
    return {
      badge: "Free starter",
      message: `You're on Free (${visualsUsed}/${visualsLimit} AI visuals used) — subscribe to Pro for ${proVisuals} AI visuals/mo, ${proCalls}m voice calls & priority generation.`,
      ctaLabel: `Subscribe to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      tone: "cobalt",
    };
  }

  if (pathname.startsWith("/calendar")) {
    return {
      badge: "Free starter",
      message: `Keep your LinkedIn queue full all month — upgrade to Pro for 4× AI visuals (${proVisuals}/mo) & 6× voice call minutes (${proCalls}m/mo).`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      tone: "cobalt",
    };
  }

  return {
    badge: "Free starter",
    message: `Unlock full BrandToPost Pro (${proVisuals} AI visuals/mo · ${proCalls}m daily AI calls · priority generation) — ${visualsUsed}/${visualsLimit} visuals used this month.`,
    ctaLabel: `Subscribe to Pro · $${proPrice}/mo`,
    targetPlan: "pro",
    tone: "cobalt",
  };
}

export function SubscriptionBanner({
  plan,
  subscriptionStatus,
  visualsUsed,
  visualsLimit,
  callMinutesUsed,
  callMinutesLimit,
}: SubscriptionBannerProps) {
  const pathname = usePathname() || "/posts";
  const [modalOpen, setModalOpen] = useState(false);
  const [pendingTarget, setPendingTarget] = useState<PaidPlanTier | "portal" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!modalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setModalOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  useEffect(() => {
    if (!errorMsg) return;
    const t = window.setTimeout(() => setErrorMsg(null), 4500);
    return () => window.clearTimeout(t);
  }, [errorMsg]);

  const hasPaymentIssue = subscriptionStatus === "past_due";
  const proAtLimit =
    plan === "pro" &&
    (visualsUsed >= visualsLimit || callMinutesUsed >= callMinutesLimit);

  if (!hasPaymentIssue && plan !== "free" && !proAtLimit) {
    return null;
  }

  function handleCheckout(targetPlan: PaidPlanTier) {
    if (isPending) return;
    setErrorMsg(null);
    setPendingTarget(targetPlan);
    startTransition(async () => {
      try {
        const { checkoutUrl } = await startStripeUpgradeCheckoutAction({
          plan: targetPlan,
        });
        window.location.assign(checkoutUrl);
      } catch {
        setPendingTarget(null);
        setErrorMsg("Could not open Stripe checkout right now — please try again.");
      }
    });
  }

  function handleOpenBillingPortal() {
    if (isPending) return;
    setErrorMsg(null);
    setPendingTarget("portal");
    startTransition(async () => {
      try {
        const { portalUrl } = await openStripeBillingPortalAction();
        window.location.assign(portalUrl);
      } catch {
        setPendingTarget(null);
        setErrorMsg("Could not open billing portal right now — please try again.");
      }
    });
  }

  // Case 1: Past-due / unpaid billing recovery banner
  if (hasPaymentIssue) {
    return (
      <div
        role="region"
        aria-label="Billing payment notice"
        className="shrink-0 w-full bg-gradient-to-r from-[#2A0A0A] via-[#7F1D1D] to-[#B91C1C] text-white border-b border-red-400/30 px-4 py-2 z-30"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-mono font-semibold uppercase tracking-[0.08em] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
              Payment issue
            </span>
            <p className="text-[12px] font-medium text-white/95 truncate">
              Your subscription payment needs attention — update your card now to keep Pro visuals &amp; daily AI calls active.
            </p>
          </div>
          <button
            type="button"
            disabled={isPending}
            data-track="subscription_banner_fix_billing"
            onClick={handleOpenBillingPortal}
            className="px-3 py-1 rounded-lg bg-white text-red-700 hover:bg-red-50 text-[11.5px] font-semibold transition-colors shadow-xs shrink-0 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
          >
            {isPending && pendingTarget === "portal" ? (
              <CircularProgressSpinner percent={78} size="xs" tone="dark" />
            ) : null}
            <span>Update billing →</span>
          </button>
        </div>
        {errorMsg && (
          <div className="mt-1 text-[11px] text-amber-200">{errorMsg}</div>
        )}
      </div>
    );
  }

  // Case 2: Pro user who hit monthly cap -> upgrade to Team
  if (proAtLimit) {
    const teamPrice = PLAN_PRICING_USD_MONTHLY.team;
    return (
      <div
        role="region"
        aria-label="Plan capacity banner"
        className="shrink-0 w-full bg-gradient-to-r from-[#0A0A0A] via-[#0F2C6E] to-[#0562EF] text-white border-b border-cobalt/35 px-4 py-2 z-30"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/35 text-amber-200 text-[10px] font-mono font-semibold uppercase tracking-[0.08em] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
              Pro cap reached
            </span>
            <p className="text-[12px] font-medium text-white/95 truncate">
              You&apos;ve used {visualsUsed}/{visualsLimit} visuals &amp; {callMinutesUsed}/{callMinutesLimit}m calls on Pro — move to Team for {PLAN_QUOTAS.team.monthlyVisualsLimit} visuals &amp; {PLAN_QUOTAS.team.monthlyCallMinutesLimit}m calls.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-track="subscription_banner_compare"
              onClick={() => setModalOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11.5px] font-medium text-white/90 hover:text-white transition-colors cursor-pointer"
            >
              Compare plans
            </button>
            <button
              type="button"
              disabled={isPending}
              data-track="subscription_banner_upgrade_team"
              onClick={() => handleCheckout("team")}
              className="px-3 py-1 rounded-lg bg-white text-cobalt hover:bg-blue-50 text-[11.5px] font-semibold transition-colors shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
            >
              {isPending && pendingTarget === "team" ? (
                <CircularProgressSpinner percent={78} size="xs" tone="dark" />
              ) : null}
              <span>Upgrade to Team · ${teamPrice}/mo →</span>
            </button>
          </div>
        </div>
        {errorMsg && (
          <div className="mt-1 text-[11px] text-amber-200">{errorMsg}</div>
        )}
        {modalOpen && (
          <UpgradePlansModal
            currentPlan={plan}
            visualsUsed={visualsUsed}
            visualsLimit={visualsLimit}
            callMinutesUsed={callMinutesUsed}
            callMinutesLimit={callMinutesLimit}
            isPending={isPending}
            pendingTarget={pendingTarget}
            errorMsg={errorMsg}
            onClose={() => setModalOpen(false)}
            onSelectPlan={handleCheckout}
          />
        )}
      </div>
    );
  }

  // Case 3: Persistent Free Plan Subscription Strip
  const copy = resolveFreeBannerCopy({
    pathname,
    visualsUsed,
    visualsLimit,
    callMinutesUsed,
    callMinutesLimit,
  });
  const visualsPct = Math.min(
    100,
    Math.round((visualsUsed / Math.max(visualsLimit, 1)) * 100)
  );
  const stripGradient =
    copy.tone === "urgent"
      ? "bg-gradient-to-r from-[#1A0D07] via-[#7C2D12] to-[#C2410C] border-amber-400/35"
      : "bg-gradient-to-r from-[#0A0A0A] via-[#0B2A6B] to-[#0562EF] border-cobalt/35";

  return (
    <>
      <div
        role="region"
        aria-label="Subscription upgrade banner"
        className={`shrink-0 w-full ${stripGradient} text-white border-b px-4 py-2 z-30`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold uppercase tracking-[0.08em] shrink-0 ${
                copy.tone === "urgent"
                  ? "bg-amber-400/20 border-amber-300/40 text-amber-200"
                  : "bg-white/12 border-white/20 text-blue-100"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                  copy.tone === "urgent" ? "bg-amber-300" : "bg-sky-300"
                }`}
              />
              {copy.badge}
            </span>

            <p className="text-[12px] font-medium text-white/95 truncate">
              {copy.message}
            </p>

            {/* Compact live quota bar on wider screens */}
            <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-white/15 shrink-0">
              <div className="w-16 h-1.5 rounded-full bg-white/20 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    visualsPct >= 100
                      ? "bg-amber-300"
                      : visualsPct >= 60
                        ? "bg-sky-300"
                        : "bg-white"
                  }`}
                  style={{ width: `${visualsPct}%` }}
                />
              </div>
              <span className="font-mono text-[10.5px] text-white/80 tabular-nums">
                {visualsUsed}/{visualsLimit} vis · {callMinutesUsed}/{callMinutesLimit}m
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-track="subscription_banner_compare"
              onClick={() => setModalOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/18 border border-white/20 text-[11.5px] font-medium text-white/95 transition-colors cursor-pointer"
            >
              Compare plans
            </button>
            <button
              type="button"
              disabled={isPending}
              data-track={`subscription_banner_upgrade_${copy.targetPlan}`}
              onClick={() => handleCheckout(copy.targetPlan)}
              className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-all shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-70 ${
                copy.tone === "urgent"
                  ? "bg-white text-[#9A3412] hover:bg-amber-50"
                  : "bg-white text-cobalt hover:bg-blue-50"
              }`}
            >
              {isPending && pendingTarget === copy.targetPlan ? (
                <CircularProgressSpinner percent={78} size="xs" tone="dark" />
              ) : null}
              <span>{copy.ctaLabel} →</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-1 text-[11px] text-amber-200">{errorMsg}</div>
        )}
      </div>

      {modalOpen && (
        <UpgradePlansModal
          currentPlan={plan}
          visualsUsed={visualsUsed}
          visualsLimit={visualsLimit}
          callMinutesUsed={callMinutesUsed}
          callMinutesLimit={callMinutesLimit}
          isPending={isPending}
          pendingTarget={pendingTarget}
          errorMsg={errorMsg}
          onClose={() => setModalOpen(false)}
          onSelectPlan={handleCheckout}
        />
      )}
    </>
  );
}

interface UpgradePlansModalProps {
  currentPlan: PlanTier;
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
  isPending: boolean;
  pendingTarget: PaidPlanTier | "portal" | null;
  errorMsg: string | null;
  onClose: () => void;
  onSelectPlan: (plan: PaidPlanTier) => void;
}

function UpgradePlansModal({
  currentPlan,
  visualsUsed,
  visualsLimit,
  callMinutesUsed,
  callMinutesLimit,
  isPending,
  pendingTarget,
  errorMsg,
  onClose,
  onSelectPlan,
}: UpgradePlansModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Upgrade BrandToPost membership"
        className="bg-white border border-rule rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden sim-pop-in text-ink"
      >
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-[#0A0A0A] via-[#0B2A6B] to-[#0562EF] text-white px-6 py-5 flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/12 border border-white/20 text-[10px] font-mono uppercase tracking-[0.1em] text-blue-100">
              BrandToPost Membership
            </div>
            <h2 className="font-display text-lg font-semibold mt-2 tracking-tight">
              Stop hitting limits. Turn your voice into a LinkedIn engine.
            </h2>
            <p className="text-xs text-blue-100/90 mt-1">
              Current usage this month:{" "}
              <span className="font-mono font-semibold text-white">
                {visualsUsed}/{visualsLimit} AI visuals
              </span>{" "}
              ·{" "}
              <span className="font-mono font-semibold text-white">
                {callMinutesUsed}/{callMinutesLimit}m voice calls
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade modal"
            className="text-white/75 hover:text-white rounded-lg p-1 transition-colors cursor-pointer"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* 3-Column Tier Grid */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4 bg-sidebar/50">
          {/* Free Tier */}
          <div className="rounded-xl border border-rule bg-white p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-ink">Free Starter</div>
                {currentPlan === "free" && (
                  <span className="px-2 py-0.5 rounded-full bg-surface text-cobalt text-[10px] font-mono font-semibold uppercase">
                    Current
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-2xl font-bold text-ink">
                  ${PLAN_PRICING_USD_MONTHLY.free}
                </span>
                <span className="text-xs text-muted">/month</span>
              </div>
              <p className="text-[11.5px] text-muted leading-relaxed">
                For testing your voice clone and publishing your first few drafts.
              </p>
              <ul className="space-y-2 text-xs text-ink-soft pt-2 border-t border-rule/80">
                <li className="flex items-center gap-2">
                  <span className="text-muted">✓</span>
                  <span>{PLAN_QUOTAS.free.monthlyVisualsLimit} AI visuals / month</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-muted">✓</span>
                  <span>{PLAN_QUOTAS.free.monthlyCallMinutesLimit}m AI voice calls / month</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-muted">✓</span>
                  <span>1 personal LinkedIn profile</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-muted">✓</span>
                  <span>Writing styles &amp; MCP access</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              disabled
              className="w-full py-2 px-3 rounded-lg border border-rule bg-sidebar text-muted text-xs font-medium cursor-not-allowed"
            >
              {currentPlan === "free" ? "Your current plan" : "Starter tier"}
            </button>
          </div>

          {/* Pro Tier (Recommended) */}
          <div className="rounded-xl border-2 border-cobalt bg-white p-4 flex flex-col justify-between space-y-4 shadow-[0_12px_32px_-14px_rgba(5,98,239,0.35)] relative">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-ink">Pro</div>
                <span className="px-2 py-0.5 rounded-full bg-cobalt text-white text-[10px] font-mono font-semibold uppercase">
                  Most popular
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-2xl font-bold text-ink">
                  ${PLAN_PRICING_USD_MONTHLY.pro}
                </span>
                <span className="text-xs text-muted">/month</span>
              </div>
              <p className="text-[11.5px] text-ink-soft leading-relaxed">
                For founders &amp; operators publishing consistently every week.
              </p>
              <ul className="space-y-2 text-xs text-ink pt-2 border-t border-rule/80">
                <li className="flex items-center gap-2 font-medium">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>
                    {PLAN_QUOTAS.pro.monthlyVisualsLimit} AI visuals / mo{" "}
                    <span className="text-cobalt font-mono text-[10.5px]">(4×)</span>
                  </span>
                </li>
                <li className="flex items-center gap-2 font-medium">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>
                    {PLAN_QUOTAS.pro.monthlyCallMinutesLimit}m AI voice calls / mo{" "}
                    <span className="text-cobalt font-mono text-[10.5px]">(6×)</span>
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>Daily outbound AI interview calls</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>Priority visual &amp; PDF carousel studio</span>
                </li>
              </ul>
            </div>

            {currentPlan === "pro" ? (
              <button
                type="button"
                disabled
                className="w-full py-2 px-3 rounded-lg bg-surface text-cobalt text-xs font-semibold cursor-not-allowed"
              >
                Your current plan
              </button>
            ) : (
              <button
                type="button"
                disabled={isPending}
                data-track="subscription_modal_checkout_pro"
                onClick={() => onSelectPlan("pro")}
                className="w-full py-2.5 px-3 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
              >
                {isPending && pendingTarget === "pro" ? (
                  <>
                    <CircularProgressSpinner percent={78} size="xs" tone="light" />
                    <span>Opening Stripe…</span>
                  </>
                ) : (
                  <span>Subscribe to Pro · ${PLAN_PRICING_USD_MONTHLY.pro}/mo →</span>
                )}
              </button>
            )}
          </div>

          {/* Team Tier */}
          <div className="rounded-xl border border-rule bg-white p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-ink">Team</div>
                <span className="px-2 py-0.5 rounded-full bg-ink text-white text-[10px] font-mono font-semibold uppercase">
                  Scale
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-2xl font-bold text-ink">
                  ${PLAN_PRICING_USD_MONTHLY.team}
                </span>
                <span className="text-xs text-muted">/month</span>
              </div>
              <p className="text-[11.5px] text-muted leading-relaxed">
                For executive teams, ghostwriters &amp; high-output agencies.
              </p>
              <ul className="space-y-2 text-xs text-ink-soft pt-2 border-t border-rule/80">
                <li className="flex items-center gap-2 font-medium text-ink">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>
                    {PLAN_QUOTAS.team.monthlyVisualsLimit} AI visuals / mo{" "}
                    <span className="text-cobalt font-mono text-[10.5px]">(20×)</span>
                  </span>
                </li>
                <li className="flex items-center gap-2 font-medium text-ink">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>
                    {PLAN_QUOTAS.team.monthlyCallMinutesLimit}m AI voice calls / mo{" "}
                    <span className="text-cobalt font-mono text-[10.5px]">(24×)</span>
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>Multi-executive Team Posts &amp; approvals</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-cobalt font-bold">✓</span>
                  <span>Shared Company Brand Kit &amp; priority support</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              disabled={isPending}
              data-track="subscription_modal_checkout_team"
              onClick={() => onSelectPlan("team")}
              className="w-full py-2.5 px-3 rounded-lg bg-ink hover:bg-cobalt text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
            >
              {isPending && pendingTarget === "team" ? (
                <>
                  <CircularProgressSpinner percent={78} size="xs" tone="light" />
                  <span>Opening Stripe…</span>
                </>
              ) : (
                <span>Subscribe to Team · ${PLAN_PRICING_USD_MONTHLY.team}/mo →</span>
              )}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-white border-t border-rule flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <span>
            Instant activation via Stripe · Cancel or switch plans anytime · Your drafts &amp; voice profile stay intact.
          </span>
          {errorMsg ? (
            <span className="text-red-600 font-medium">{errorMsg}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
