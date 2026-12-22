"use client";

import {
  PLAN_PRICING_USD_MONTHLY,
  PLAN_QUOTAS,
} from "@brandtopost/config";
import type {
  PaidPlanTier,
  PlanTier,
  SubscriptionStatus,
} from "@brandtopost/contracts";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";
import {
  openStripeBillingPortalAction,
  startStripeUpgradeCheckoutAction,
} from "../analytics/actions";
import { PlansUpgradeModal } from "./plans-pricing-view";

export interface SubscriptionBannerProps {
  plan: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
}

interface FreeStripCopy {
  lead: string;
  detail: string;
  ctaLabel: string;
  targetPlan: PaidPlanTier;
  atLimit: boolean;
}

function resolveFreeStripCopy(input: {
  pathname: string;
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
}): FreeStripCopy {
  const {
    pathname,
    visualsUsed,
    visualsLimit,
    callMinutesUsed,
    callMinutesLimit,
  } = input;

  const visualsAtLimit = visualsUsed >= visualsLimit;
  const callsAtLimit = callMinutesUsed >= callMinutesLimit;
  const visualsRemaining = Math.max(0, visualsLimit - visualsUsed);
  const callsRemaining = Math.max(0, callMinutesLimit - callMinutesUsed);

  const proPrice = PLAN_PRICING_USD_MONTHLY.pro;
  const teamPrice = PLAN_PRICING_USD_MONTHLY.team;
  const proVisuals = PLAN_QUOTAS.pro.monthlyVisualsLimit;
  const proCalls = PLAN_QUOTAS.pro.monthlyCallMinutesLimit;
  const teamVisuals = PLAN_QUOTAS.team.monthlyVisualsLimit;
  const teamCalls = PLAN_QUOTAS.team.monthlyCallMinutesLimit;

  if (visualsAtLimit && callsAtLimit) {
    return {
      lead: "Monthly Free limits reached.",
      detail: `Upgrade to Pro for ${proVisuals} visuals and ${proCalls}m of voice calls each month.`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      atLimit: true,
    };
  }

  if (visualsAtLimit) {
    return {
      lead: `Free visual limit reached (${visualsUsed}/${visualsLimit}).`,
      detail: `Upgrade to Pro for ${proVisuals} visuals/mo and ${proCalls}m of voice calls.`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      atLimit: true,
    };
  }

  if (callsAtLimit) {
    return {
      lead: `Free call minutes reached (${callMinutesUsed}/${callMinutesLimit}m).`,
      detail: `Upgrade to Pro for ${proCalls}m/mo of AI voice calls and ${proVisuals} visuals.`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      atLimit: true,
    };
  }

  if (pathname.startsWith("/team")) {
    return {
      lead: "Free plan.",
      detail: `Upgrade to Team for ${teamVisuals} visuals/mo, ${teamCalls}m calls, and multi-exec publishing.`,
      ctaLabel: `Upgrade to Team · $${teamPrice}/mo`,
      targetPlan: "team",
      atLimit: false,
    };
  }

  if (pathname.startsWith("/voice")) {
    return {
      lead: `Free plan · ${callsRemaining}m of voice calls left.`,
      detail: `Upgrade to Pro for ${proCalls}m/mo of daily founder interviews.`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      atLimit: false,
    };
  }

  if (pathname.startsWith("/calendar")) {
    return {
      lead: `Free plan · ${visualsRemaining} visual${visualsRemaining === 1 ? "" : "s"} left this month.`,
      detail: `Upgrade to Pro for ${proVisuals} visuals/mo and ${proCalls}m voice capture.`,
      ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
      targetPlan: "pro",
      atLimit: false,
    };
  }

  return {
    lead: `Free plan · ${visualsUsed}/${visualsLimit} visuals used.`,
    detail: `Subscribe to Pro for ${proVisuals} visuals/mo and ${proCalls}m of voice calls.`,
    ctaLabel: `Upgrade to Pro · $${proPrice}/mo`,
    targetPlan: "pro",
    atLimit: false,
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
  const [pendingTarget, setPendingTarget] = useState<
    PaidPlanTier | "portal" | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!errorMsg) return;
    const t = window.setTimeout(() => setErrorMsg(null), 4500);
    return () => window.clearTimeout(t);
  }, [errorMsg]);

  const hasPaymentIssue = subscriptionStatus === "past_due";
  const proAtLimit =
    plan === "pro" &&
    (visualsUsed >= visualsLimit || callMinutesUsed >= callMinutesLimit);

  if (!hasPaymentIssue && pathname === "/plans") {
    return null;
  }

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
        setErrorMsg("Could not open checkout right now — please try again.");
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

  // Case 1: Past-due billing recovery strip
  if (hasPaymentIssue) {
    return (
      <div
        role="region"
        aria-label="Billing payment notice"
        className="shrink-0 w-full bg-red-50/82 backdrop-blur-md border-b border-red-200/80 px-7 py-2 text-xs"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600 shrink-0" />
            <p className="text-red-950 truncate">
              <strong className="font-semibold">Payment action required.</strong>{" "}
              <span className="text-red-900/85">
                Update your billing method to keep Pro visuals and daily AI calls active.
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={isPending}
            data-track="subscription_banner_fix_billing"
            onClick={handleOpenBillingPortal}
            className="px-3 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors shrink-0 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isPending && pendingTarget === "portal" ? (
              <CircularProgressSpinner percent={78} size="xs" tone="light" />
            ) : null}
            <span>Update billing →</span>
          </button>
        </div>
        {errorMsg ? (
          <div className="mt-1 text-[11px] text-red-700">{errorMsg}</div>
        ) : null}
      </div>
    );
  }

  // Case 2: Pro user at monthly cap -> clean upgrade to Team strip
  if (proAtLimit) {
    const teamPrice = PLAN_PRICING_USD_MONTHLY.team;
    return (
      <>
        <div
          role="region"
          aria-label="Plan capacity notice"
          className="shrink-0 w-full bg-white/58 backdrop-blur-md border-b border-[#0562EF]/12 px-7 py-2 text-xs"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-cobalt shrink-0" />
              <p className="text-ink truncate">
                <strong className="font-semibold">
                  Pro monthly limit reached ({visualsUsed}/{visualsLimit} visuals · {callMinutesUsed}/{callMinutesLimit}m calls).
                </strong>{" "}
                <span className="text-ink-soft">
                  Move to Team for {PLAN_QUOTAS.team.monthlyVisualsLimit} visuals and {PLAN_QUOTAS.team.monthlyCallMinutesLimit}m calls.
                </span>
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                data-track="subscription_banner_compare"
                onClick={() => setModalOpen(true)}
                className="text-xs font-medium text-ink-soft hover:text-ink transition-colors cursor-pointer"
              >
                Compare plans
              </button>
              <button
                type="button"
                disabled={isPending}
                data-track="subscription_banner_upgrade_team"
                onClick={() => handleCheckout("team")}
                className="px-3 py-1 rounded-md bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isPending && pendingTarget === "team" ? (
                  <CircularProgressSpinner percent={78} size="xs" tone="light" />
                ) : null}
                <span>Upgrade to Team · ${teamPrice}/mo</span>
              </button>
            </div>
          </div>
          {errorMsg ? (
            <div className="mt-1 text-[11px] text-red-600">{errorMsg}</div>
          ) : null}
        </div>

        {modalOpen ? (
          <PlansUpgradeModal
            currentPlan={plan}
            subscriptionStatus={subscriptionStatus}
            visualsUsed={visualsUsed}
            visualsLimit={visualsLimit}
            callMinutesUsed={callMinutesUsed}
            callMinutesLimit={callMinutesLimit}
            isPending={isPending}
            pendingTarget={pendingTarget}
            errorMsg={errorMsg}
            onClose={() => setModalOpen(false)}
            onSelectPlan={handleCheckout}
            onOpenBillingPortal={handleOpenBillingPortal}
          />
        ) : null}
      </>
    );
  }

  // Case 3: Persistent Free Plan Strip (matches BrandToPost serene glass shell)
  const copy = resolveFreeStripCopy({
    pathname,
    visualsUsed,
    visualsLimit,
    callMinutesUsed,
    callMinutesLimit,
  });

  return (
    <>
      <div
        role="region"
        aria-label="Subscription upgrade banner"
        className={`shrink-0 w-full border-b px-7 py-2 text-xs backdrop-blur-md ${
          copy.atLimit
            ? "bg-amber-50/76 border-amber-200/75"
            : "bg-white/56 border-[#0562EF]/12"
        }`}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                copy.atLimit ? "bg-amber-600" : "bg-cobalt"
              }`}
            />
            <p className="text-ink truncate">
              <strong className="font-semibold">{copy.lead}</strong>{" "}
              <span className="text-ink-soft">{copy.detail}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              data-track="subscription_banner_compare"
              onClick={() => setModalOpen(true)}
              className="text-xs font-medium text-ink-soft hover:text-ink transition-colors cursor-pointer"
            >
              View plans
            </button>
            <button
              type="button"
              disabled={isPending}
              data-track={`subscription_banner_upgrade_${copy.targetPlan}`}
              onClick={() => handleCheckout(copy.targetPlan)}
              className="px-3 py-1 rounded-md bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isPending && pendingTarget === copy.targetPlan ? (
                <CircularProgressSpinner percent={78} size="xs" tone="light" />
              ) : null}
              <span>{copy.ctaLabel}</span>
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div className="mt-1 text-[11px] text-red-600">{errorMsg}</div>
        ) : null}
      </div>

      {modalOpen ? (
        <PlansUpgradeModal
          currentPlan={plan}
          subscriptionStatus={subscriptionStatus}
          visualsUsed={visualsUsed}
          visualsLimit={visualsLimit}
          callMinutesUsed={callMinutesUsed}
          callMinutesLimit={callMinutesLimit}
          isPending={isPending}
          pendingTarget={pendingTarget}
          errorMsg={errorMsg}
          onClose={() => setModalOpen(false)}
          onSelectPlan={handleCheckout}
          onOpenBillingPortal={handleOpenBillingPortal}
        />
      ) : null}
    </>
  );
}
