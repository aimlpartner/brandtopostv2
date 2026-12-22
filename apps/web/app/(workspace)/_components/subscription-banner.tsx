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
        className="shrink-0 w-full bg-red-50/90 border-b border-red-200/80 px-7 py-2 text-xs"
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
          className="shrink-0 w-full bg-surface border-b border-cobalt/15 px-7 py-2 text-xs"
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
        ) : null}
      </>
    );
  }

  // Case 3: Persistent Free Plan Strip (matches BrandToPost editorial UI)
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
        className={`shrink-0 w-full border-b px-7 py-2 text-xs ${
          copy.atLimit
            ? "bg-amber-50/90 border-amber-200/80"
            : "bg-surface/85 border-cobalt/15"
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
      ) : null}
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
      className="fixed inset-0 z-50 bg-ink/35 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Compare BrandToPost plans"
        className="bg-paper border border-rule rounded-xl max-w-3xl w-full shadow-xl overflow-hidden text-ink"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-rule bg-paper flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-[15px] font-semibold text-ink tracking-tight">
              Choose your plan
            </h2>
            <p className="text-xs text-muted mt-0.5">
              This month:{" "}
              <span className="font-mono text-ink-soft">
                {visualsUsed}/{visualsLimit} visuals
              </span>{" "}
              ·{" "}
              <span className="font-mono text-ink-soft">
                {callMinutesUsed}/{callMinutesLimit}m calls
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plans dialog"
            className="text-muted hover:text-ink text-sm px-1 transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* 3-Column Tier Grid */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4 bg-sidebar/60">
          {/* Free Tier */}
          <div className="rounded-xl border border-rule bg-paper p-4 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-ink">Free Starter</div>
                {currentPlan === "free" ? (
                  <span className="text-[10px] font-mono uppercase tracking-wider text-muted">
                    Current
                  </span>
                ) : null}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                  ${PLAN_PRICING_USD_MONTHLY.free}
                </span>
                <span className="text-xs text-muted">/mo</span>
              </div>
              <p className="text-[11.5px] text-muted leading-relaxed">
                For trying your voice clone and drafting your first posts.
              </p>
              <ul className="space-y-2 text-xs text-ink-soft pt-3 border-t border-rule">
                <li>{PLAN_QUOTAS.free.monthlyVisualsLimit} AI visuals / month</li>
                <li>{PLAN_QUOTAS.free.monthlyCallMinutesLimit}m AI voice calls / month</li>
                <li>1 personal LinkedIn profile</li>
                <li>Writing styles &amp; MCP access</li>
              </ul>
            </div>

            <button
              type="button"
              disabled
              className="w-full py-2 px-3 rounded-lg border border-rule bg-sidebar text-muted text-xs font-medium cursor-not-allowed"
            >
              {currentPlan === "free" ? "Current plan" : "Starter tier"}
            </button>
          </div>

          {/* Pro Tier */}
          <div className="rounded-xl border border-cobalt bg-paper p-4 flex flex-col justify-between space-y-5 ring-1 ring-cobalt/15">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-ink">Pro</div>
                <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-cobalt">
                  Recommended
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                  ${PLAN_PRICING_USD_MONTHLY.pro}
                </span>
                <span className="text-xs text-muted">/mo</span>
              </div>
              <p className="text-[11.5px] text-ink-soft leading-relaxed">
                For founders and operators publishing consistently every week.
              </p>
              <ul className="space-y-2 text-xs text-ink pt-3 border-t border-rule">
                <li>
                  <span className="font-medium">
                    {PLAN_QUOTAS.pro.monthlyVisualsLimit} AI visuals / mo
                  </span>{" "}
                  <span className="font-mono text-[10.5px] text-cobalt">4×</span>
                </li>
                <li>
                  <span className="font-medium">
                    {PLAN_QUOTAS.pro.monthlyCallMinutesLimit}m AI voice calls / mo
                  </span>{" "}
                  <span className="font-mono text-[10.5px] text-cobalt">6×</span>
                </li>
                <li>Daily outbound AI interview calls</li>
                <li>Priority visual &amp; PDF carousel studio</li>
              </ul>
            </div>

            {currentPlan === "pro" ? (
              <button
                type="button"
                disabled
                className="w-full py-2 px-3 rounded-lg bg-surface text-cobalt text-xs font-semibold cursor-not-allowed"
              >
                Current plan
              </button>
            ) : (
              <button
                type="button"
                disabled={isPending}
                data-track="subscription_modal_checkout_pro"
                onClick={() => onSelectPlan("pro")}
                className="w-full py-2 px-3 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isPending && pendingTarget === "pro" ? (
                  <>
                    <CircularProgressSpinner percent={78} size="xs" tone="light" />
                    <span>Opening checkout…</span>
                  </>
                ) : (
                  <span>Upgrade to Pro · ${PLAN_PRICING_USD_MONTHLY.pro}/mo</span>
                )}
              </button>
            )}
          </div>

          {/* Team Tier */}
          <div className="rounded-xl border border-rule bg-paper p-4 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-ink">Team</div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted">
                  Multi-exec
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                  ${PLAN_PRICING_USD_MONTHLY.team}
                </span>
                <span className="text-xs text-muted">/mo</span>
              </div>
              <p className="text-[11.5px] text-muted leading-relaxed">
                For leadership teams, ghostwriters, and agencies.
              </p>
              <ul className="space-y-2 text-xs text-ink-soft pt-3 border-t border-rule">
                <li className="text-ink">
                  <span className="font-medium">
                    {PLAN_QUOTAS.team.monthlyVisualsLimit} AI visuals / mo
                  </span>{" "}
                  <span className="font-mono text-[10.5px] text-cobalt">20×</span>
                </li>
                <li className="text-ink">
                  <span className="font-medium">
                    {PLAN_QUOTAS.team.monthlyCallMinutesLimit}m AI voice calls / mo
                  </span>{" "}
                  <span className="font-mono text-[10.5px] text-cobalt">24×</span>
                </li>
                <li>Multi-executive Team Posts &amp; approvals</li>
                <li>Shared Company Brand kit &amp; priority support</li>
              </ul>
            </div>

            <button
              type="button"
              disabled={isPending}
              data-track="subscription_modal_checkout_team"
              onClick={() => onSelectPlan("team")}
              className="w-full py-2 px-3 rounded-lg bg-ink hover:bg-cobalt text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isPending && pendingTarget === "team" ? (
                <>
                  <CircularProgressSpinner percent={78} size="xs" tone="light" />
                  <span>Opening checkout…</span>
                </>
              ) : (
                <span>Upgrade to Team · ${PLAN_PRICING_USD_MONTHLY.team}/mo</span>
              )}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-paper border-t border-rule flex items-center justify-between gap-3 text-[11px] text-muted">
          <span>
            Instant activation via Stripe · Cancel or switch plans anytime · Drafts &amp; voice profile stay intact.
          </span>
          {errorMsg ? (
            <span className="text-red-600 font-medium shrink-0">{errorMsg}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
