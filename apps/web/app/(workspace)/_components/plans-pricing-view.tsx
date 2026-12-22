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
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";
import {
  openStripeBillingPortalAction,
  startStripeUpgradeCheckoutAction,
} from "../analytics/actions";

export interface PlansPricingProps {
  currentPlan: PlanTier;
  subscriptionStatus?: SubscriptionStatus;
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
  isPending?: boolean;
  pendingTarget?: PaidPlanTier | "portal" | null;
  errorMsg?: string | null;
  onSelectPlan?: (plan: PaidPlanTier) => void;
  onOpenBillingPortal?: () => void;
  onClose?: () => void;
  mode?: "modal" | "page";
}

interface PlanComparisonRow {
  label: string;
  hint?: string;
  free: string | boolean;
  pro: string | boolean;
  team: string | boolean;
}

interface PlanComparisonGroup {
  group: string;
  rows: ReadonlyArray<PlanComparisonRow>;
}

const COMPARISON_GROUPS: ReadonlyArray<PlanComparisonGroup> = [
  {
    group: "Monthly capacity",
    rows: [
      {
        label: "AI visuals & PDF carousels",
        hint: "Art-directed 4:5 plates & swipeable decks",
        free: `${PLAN_QUOTAS.free.monthlyVisualsLimit} / mo`,
        pro: `${PLAN_QUOTAS.pro.monthlyVisualsLimit} / mo`,
        team: `${PLAN_QUOTAS.team.monthlyVisualsLimit} / mo`,
      },
      {
        label: "AI voice capture & calls",
        hint: "Browser voice notes & outbound interviews",
        free: `${PLAN_QUOTAS.free.monthlyCallMinutesLimit} min / mo`,
        pro: `${PLAN_QUOTAS.pro.monthlyCallMinutesLimit} min / mo`,
        team: `${PLAN_QUOTAS.team.monthlyCallMinutesLimit} min / mo`,
      },
    ],
  },
  {
    group: "Voice, brain & studio",
    rows: [
      {
        label: "Personal Brand Brain & Story Vault",
        free: true,
        pro: true,
        team: true,
      },
      {
        label: "Writing Styles & creator voice cloning",
        free: true,
        pro: true,
        team: true,
      },
      {
        label: "Approval-first Calendar & scheduling",
        free: true,
        pro: true,
        team: true,
      },
      {
        label: "Daily outbound AI interview calls",
        hint: "Opt-in scheduled phone interviews",
        free: false,
        pro: true,
        team: true,
      },
      {
        label: "Priority visual studio & Brand Kit lock",
        free: false,
        pro: true,
        team: true,
      },
    ],
  },
  {
    group: "Team, analytics & integrations",
    rows: [
      {
        label: "Remote MCP server",
        hint: "Claude, ChatGPT & Cursor via OAuth 2.1",
        free: true,
        pro: true,
        team: true,
      },
      {
        label: "LinkedIn analytics & repurposing",
        free: "Basic",
        pro: "Full suite",
        team: "Full suite",
      },
      {
        label: "Multi-exec Team Posts & approvals",
        hint: "Staggered team broadcast & review links",
        free: false,
        pro: false,
        team: true,
      },
      {
        label: "Shared Company Brand DNA & support",
        free: "Standard",
        pro: "Priority email",
        team: "Dedicated",
      },
    ],
  },
];

function CheckIcon({
  tone = "neutral",
}: {
  tone?: "neutral" | "cobalt" | "ink";
}) {
  const styles =
    tone === "cobalt"
      ? "bg-[#0562EF]/10 text-cobalt"
      : tone === "ink"
        ? "bg-ink/8 text-ink"
        : "bg-slate-100 text-ink-soft";
  return (
    <span
      className={`w-[18px] h-[18px] rounded-full inline-flex items-center justify-center shrink-0 mt-[1px] ${styles}`}
      aria-hidden="true"
    >
      <svg
        className="w-2.5 h-2.5"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3.2 8.4 6.4 11.6 12.8 4.6" />
      </svg>
    </span>
  );
}

function ComparisonCell({
  value,
  highlighted = false,
}: {
  value: string | boolean;
  highlighted?: boolean;
}) {
  if (typeof value === "boolean") {
    if (!value) {
      return (
        <span className="text-slate-300 text-xs select-none" aria-label="Not included">
          —
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center justify-center w-5 h-5 rounded-full ${
          highlighted
            ? "bg-cobalt/12 text-cobalt"
            : "bg-slate-100 text-ink-soft"
        }`}
        aria-label="Included"
      >
        <svg
          className="w-3 h-3"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3.2 8.4 6.4 11.6 12.8 4.6" />
        </svg>
      </span>
    );
  }
  return (
    <span
      className={`text-xs ${
        highlighted ? "font-semibold text-ink" : "font-medium text-ink-soft"
      }`}
    >
      {value}
    </span>
  );
}

export function PlansPricingContent({
  currentPlan,
  subscriptionStatus = "active",
  visualsUsed,
  visualsLimit,
  callMinutesUsed,
  callMinutesLimit,
  isPending: externalPending,
  pendingTarget: externalPendingTarget,
  errorMsg: externalErrorMsg,
  onSelectPlan: externalSelectPlan,
  onOpenBillingPortal: externalOpenPortal,
  onClose,
  mode = "modal",
}: PlansPricingProps) {
  const [internalPending, startTransition] = useTransition();
  const [internalTarget, setInternalTarget] = useState<
    PaidPlanTier | "portal" | null
  >(null);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [showComparison, setShowComparison] = useState(mode === "page");

  const isPending = externalPending ?? internalPending;
  const pendingTarget =
    externalPendingTarget !== undefined ? externalPendingTarget : internalTarget;
  const errorMsg = externalErrorMsg !== undefined ? externalErrorMsg : internalError;

  useEffect(() => {
    if (!internalError) return;
    const t = window.setTimeout(() => setInternalError(null), 4500);
    return () => window.clearTimeout(t);
  }, [internalError]);

  function triggerCheckout(targetPlan: PaidPlanTier) {
    if (externalSelectPlan) {
      externalSelectPlan(targetPlan);
      return;
    }
    if (isPending) return;
    setInternalError(null);
    setInternalTarget(targetPlan);
    startTransition(async () => {
      try {
        const { checkoutUrl } = await startStripeUpgradeCheckoutAction({
          plan: targetPlan,
        });
        window.location.assign(checkoutUrl);
      } catch {
        setInternalTarget(null);
        setInternalError("Could not open checkout right now — please try again.");
      }
    });
  }

  function triggerBillingPortal() {
    if (externalOpenPortal) {
      externalOpenPortal();
      return;
    }
    if (isPending) return;
    setInternalError(null);
    setInternalTarget("portal");
    startTransition(async () => {
      try {
        const { portalUrl } = await openStripeBillingPortalAction();
        window.location.assign(portalUrl);
      } catch {
        setInternalTarget(null);
        setInternalError(
          "Could not open billing portal right now — please try again."
        );
      }
    });
  }

  const visualsAtLimit = visualsUsed >= visualsLimit;
  const callsAtLimit = callMinutesUsed >= callMinutesLimit;
  const anyAtLimit = visualsAtLimit || callsAtLimit;
  const visualsPct = Math.min(
    100,
    Math.round((visualsUsed / Math.max(visualsLimit, 1)) * 100)
  );
  const callsPct = Math.min(
    100,
    Math.round((callMinutesUsed / Math.max(callMinutesLimit, 1)) * 100)
  );

  const proVisualMultiplier = Math.round(
    PLAN_QUOTAS.pro.monthlyVisualsLimit /
      Math.max(1, PLAN_QUOTAS.free.monthlyVisualsLimit)
  );
  const proCallsMultiplier = Math.round(
    PLAN_QUOTAS.pro.monthlyCallMinutesLimit /
      Math.max(1, PLAN_QUOTAS.free.monthlyCallMinutesLimit)
  );
  const teamVisualMultiplier = Math.round(
    PLAN_QUOTAS.team.monthlyVisualsLimit /
      Math.max(1, PLAN_QUOTAS.free.monthlyVisualsLimit)
  );
  const teamCallsMultiplier = Math.round(
    PLAN_QUOTAS.team.monthlyCallMinutesLimit /
      Math.max(1, PLAN_QUOTAS.free.monthlyCallMinutesLimit)
  );

  const headline =
    currentPlan === "free" && anyAtLimit
      ? "Unlock your full publishing rhythm"
      : currentPlan === "pro"
        ? "Scale across your leadership team"
        : "Plans built for consistent founders";

  const subtitle =
    currentPlan === "free" && anyAtLimit
      ? "Keep every draft, Brand Brain memory, and voice clone intact — expand monthly visuals, AI voice calls, and team workflows whenever you're ready."
      : "Every tier includes your Brand Brain, Writing Styles, approval-first Calendar, and remote MCP access. Upgrade only when you need more capacity.";

  const currentPlanName =
    currentPlan === "free"
      ? "Free Starter"
      : currentPlan === "team"
        ? "Team"
        : "Pro";

  const isModal = mode === "modal";

  return (
    <div className="flex flex-col text-ink">
      {/* Top Editorial Header with Soft Cobalt-Mist Wash */}
      <div
        className={`relative px-6 sm:px-8 border-b border-[#0562EF]/10 ${
          isModal
            ? "pt-5 pb-4 bg-gradient-to-b from-[#F1F6FF]/95 via-[#F8FBFF]/80 to-white"
            : "pt-6 sm:pt-7 pb-6 bg-transparent"
        }`}
      >
        {/* Top Metadata Row */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 ${
            isModal ? "mb-3" : "mb-4"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/90 border border-[#0562EF]/15 text-[11px] font-medium text-cobalt shadow-[0_1px_2px_rgba(5,98,239,0.05)]">
              <span className="w-1.5 h-1.5 rounded-full bg-cobalt" />
              <span>BrandToPost Plans</span>
            </span>

            {subscriptionStatus === "past_due" ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-[11px] font-medium text-red-700">
                <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                <span>Payment update needed</span>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {mode === "modal" ? (
              <Link
                href="/plans"
                onClick={onClose}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium text-ink-soft hover:text-cobalt hover:bg-surface/80 transition-colors"
              >
                <span>Open full page</span>
                <svg
                  className="w-3 h-3"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 4h6v6" />
                  <path d="M12 4 4.5 11.5" />
                </svg>
              </Link>
            ) : null}

            {subscriptionStatus === "past_due" ? (
              <button
                type="button"
                disabled={isPending}
                onClick={triggerBillingPortal}
                className="px-3 py-1.5 rounded-lg border border-red-200 bg-red-50/90 hover:bg-red-100 text-xs font-medium text-red-700 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isPending && pendingTarget === "portal" ? (
                  <CircularProgressSpinner percent={76} size="xs" tone="dark" />
                ) : null}
                <span>Update payment method</span>
              </button>
            ) : null}

            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close plans dialog"
                className="w-8 h-8 rounded-full border border-rule/80 bg-white/85 hover:bg-surface hover:border-[#0562EF]/30 text-muted hover:text-ink inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M4 4l8 8" />
                  <path d="M12 4l-8 8" />
                </svg>
              </button>
            ) : null}
          </div>
        </div>

        {/* Title + Live Workspace Quota Telemetry */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-1.5 max-w-xl">
            <h2 className="font-display text-[24px] sm:text-[28px] font-semibold tracking-[-0.03em] text-ink leading-[1.15]">
              {headline}
            </h2>
            <p className="text-[13px] sm:text-[13.5px] text-ink-soft leading-relaxed">
              {subtitle}
            </p>
          </div>

          {/* Refined Current Usage Card */}
          <div className="shrink-0 rounded-xl border border-[#0562EF]/12 bg-white/88 backdrop-blur-sm px-4 py-3 shadow-[0_2px_10px_-4px_rgba(5,98,239,0.08)] min-w-[260px]">
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-[11px] font-medium text-muted">
                This month on{" "}
                <strong className="font-semibold text-ink">
                  {currentPlanName}
                </strong>
              </span>
              {anyAtLimit ? (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200/80">
                  Limit reached
                </span>
              ) : (
                <span className="text-[10px] font-medium text-emerald-700">
                  Active
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="text-muted">Visuals</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      visualsAtLimit ? "text-amber-700" : "text-ink"
                    }`}
                  >
                    {visualsUsed}/{visualsLimit}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-surface overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      visualsAtLimit ? "bg-amber-500" : "bg-cobalt"
                    }`}
                    style={{ width: `${visualsPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="text-muted">Voice calls</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      callsAtLimit ? "text-amber-700" : "text-ink"
                    }`}
                  >
                    {callMinutesUsed}/{callMinutesLimit}m
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-surface overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      callsAtLimit ? "bg-amber-500" : "bg-[#3B82F6]"
                    }`}
                    style={{ width: `${callsPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main 3-Column Architectural Pricing Grid */}
      <div
        className={`px-6 sm:px-8 ${
          isModal ? "py-5 space-y-4" : "py-6 sm:py-7 space-y-6"
        }`}
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {/* ======================== FREE STARTER ======================== */}
          <div
            className={`rounded-2xl border border-rule/90 bg-white/92 backdrop-blur-sm flex flex-col justify-between transition-shadow hover:shadow-[0_12px_28px_-16px_rgba(15,23,42,0.12)] ${
              isModal ? "p-5" : "p-6"
            }`}
          >
            <div className={isModal ? "space-y-4" : "space-y-5"}>
              {/* Name + Status */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[16px] font-semibold text-ink tracking-tight">
                    Free Starter
                  </h3>
                  {currentPlan === "free" ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200/80 text-[10.5px] font-medium text-ink-soft">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Current plan
                    </span>
                  ) : (
                    <span className="text-[10.5px] font-medium text-muted">
                      Baseline
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-ink-soft leading-relaxed min-h-[38px]">
                  Explore your voice clone, build your Brand Brain, and draft your first posts.
                </p>
              </div>

              {/* Price */}
              <div>
                <div className="flex items-baseline gap-1">
                  <span className="font-display text-[40px] font-semibold tracking-[-0.04em] leading-none text-ink tabular-nums">
                    ${PLAN_PRICING_USD_MONTHLY.free}
                  </span>
                  <span className="text-xs font-medium text-muted">/ month</span>
                </div>
                <div className="text-[11px] text-muted mt-1.5">
                  Free forever · No credit card required
                </div>
              </div>

              {/* Action CTA (Aligned across all 3 columns) */}
              <button
                type="button"
                disabled
                className="w-full h-10 px-4 rounded-xl border border-rule bg-slate-50/90 text-muted text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
              >
                {currentPlan === "free" ? (
                  <>
                    <svg
                      className="w-3.5 h-3.5 text-emerald-600"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3.2 8.4 6.4 11.6 12.8 4.6" />
                    </svg>
                    <span>Current plan</span>
                  </>
                ) : (
                  <span>Included baseline</span>
                )}
              </button>

              {/* Capacity Strip */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-[#F8FAFD] border border-rule/80 px-3 py-2.5">
                  <div className="text-[10.5px] font-medium text-muted">
                    AI Visuals
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="font-display text-[17px] font-semibold text-ink tabular-nums">
                      {PLAN_QUOTAS.free.monthlyVisualsLimit}
                    </span>
                    <span className="text-[10.5px] text-muted">/ mo</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#F8FAFD] border border-rule/80 px-3 py-2.5">
                  <div className="text-[10.5px] font-medium text-muted">
                    Voice Calls
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="font-display text-[17px] font-semibold text-ink tabular-nums">
                      {PLAN_QUOTAS.free.monthlyCallMinutesLimit}m
                    </span>
                    <span className="text-[10.5px] text-muted">/ mo</span>
                  </div>
                </div>
              </div>

              {/* Features */}
              <div className="pt-3.5 border-t border-rule/80 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  Included in Starter
                </div>
                <ul className="space-y-2 text-[12px] text-ink-soft leading-snug">
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="neutral" />
                    <span>1 personal LinkedIn profile</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="neutral" />
                    <span>Personal Brand Brain &amp; Story Vault</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="neutral" />
                    <span>Writing Styles &amp; creator voice cloning</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="neutral" />
                    <span>Approval-first Calendar &amp; scheduling</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="neutral" />
                    <span>Remote MCP (Claude, ChatGPT, Cursor)</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* ======================== PRO (HERO TIER) ======================== */}
          <div
            className={`relative rounded-2xl border-[1.5px] border-[#0562EF]/45 bg-gradient-to-b from-[#F1F6FF] via-white to-white flex flex-col justify-between shadow-[0_22px_48px_-24px_rgba(5,98,239,0.34),0_2px_10px_-2px_rgba(5,98,239,0.08)] overflow-hidden ${
              isModal ? "p-5" : "p-6"
            }`}
          >
            {/* Crisp Signature Cobalt Top Accent Line */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#0562EF] via-[#3B82F6] to-[#60A5FA]"
              aria-hidden="true"
            />

            <div className={`relative ${isModal ? "space-y-4" : "space-y-5"}`}>
              {/* Name + Badge */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[16px] font-semibold text-ink tracking-tight">
                    Pro
                  </h3>
                  {currentPlan === "pro" ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cobalt/10 border border-cobalt/25 text-[10.5px] font-semibold text-cobalt">
                      <span className="w-1.5 h-1.5 rounded-full bg-cobalt" />
                      Current plan
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cobalt text-white text-[10.5px] font-semibold tracking-wide shadow-[0_3px_10px_-2px_rgba(5,98,239,0.45)]">
                      Most popular
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-ink-soft leading-relaxed min-h-[38px]">
                  For founders and consultants publishing consistently every single week.
                </p>
              </div>

              {/* Price */}
              <div>
                <div className="flex items-baseline gap-1">
                  <span className="font-display text-[40px] font-semibold tracking-[-0.04em] leading-none text-ink tabular-nums">
                    ${PLAN_PRICING_USD_MONTHLY.pro}
                  </span>
                  <span className="text-xs font-medium text-muted">/ month</span>
                </div>
                <div className="text-[11px] text-ink-soft/80 mt-1.5">
                  Billed monthly · Cancel or switch anytime
                </div>
              </div>

              {/* Primary Hero CTA */}
              {currentPlan === "pro" ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={triggerBillingPortal}
                  className="w-full h-10 px-4 rounded-xl border border-cobalt/25 bg-surface hover:bg-[#DCEBFF] text-cobalt text-[12.5px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isPending && pendingTarget === "portal" ? (
                    <CircularProgressSpinner percent={78} size="xs" tone="dark" />
                  ) : null}
                  <span>Manage Pro billing</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  data-track="subscription_modal_checkout_pro"
                  onClick={() => triggerCheckout("pro")}
                  className="w-full h-10 px-4 rounded-xl bg-cobalt hover:bg-cobalt-hover text-white text-[13px] font-semibold shadow-[0_8px_20px_-6px_rgba(5,98,239,0.55)] transition-all inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isPending && pendingTarget === "pro" ? (
                    <>
                      <CircularProgressSpinner
                        percent={78}
                        size="xs"
                        tone="light"
                      />
                      <span>Opening checkout…</span>
                    </>
                  ) : (
                    <>
                      <span>Upgrade to Pro</span>
                      <svg
                        className="w-3.5 h-3.5"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3.5 8h9" />
                        <path d="M8.75 4.25 12.5 8l-3.75 3.75" />
                      </svg>
                    </>
                  )}
                </button>
              )}

              {/* Highlighted Capacity Strip */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-[#EEF5FF]/90 border border-[#0562EF]/15 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-medium text-ink-soft">
                      AI Visuals
                    </span>
                    <span className="text-[10px] font-semibold font-mono text-cobalt bg-white/90 px-1.5 py-0.2 rounded-md border border-[#0562EF]/15">
                      {proVisualMultiplier}×
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="font-display text-[17px] font-semibold text-ink tabular-nums">
                      {PLAN_QUOTAS.pro.monthlyVisualsLimit}
                    </span>
                    <span className="text-[10.5px] text-ink-soft">/ mo</span>
                  </div>
                </div>

                <div className="rounded-xl bg-[#EEF5FF]/90 border border-[#0562EF]/15 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-medium text-ink-soft">
                      Voice Calls
                    </span>
                    <span className="text-[10px] font-semibold font-mono text-cobalt bg-white/90 px-1.5 py-0.2 rounded-md border border-[#0562EF]/15">
                      {proCallsMultiplier}×
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="font-display text-[17px] font-semibold text-ink tabular-nums">
                      {PLAN_QUOTAS.pro.monthlyCallMinutesLimit}m
                    </span>
                    <span className="text-[10.5px] text-ink-soft">/ mo</span>
                  </div>
                </div>
              </div>

              {/* Features */}
              <div className="pt-3.5 border-t border-[#0562EF]/12 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-cobalt">
                  Everything in Starter, plus
                </div>
                <ul className="space-y-2 text-[12px] text-ink leading-snug">
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="cobalt" />
                    <span>Priority visual studio &amp; PDF carousels</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="cobalt" />
                    <span>Daily outbound AI interview calls (opt-in)</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="cobalt" />
                    <span>Brand Kit palette &amp; typography locking</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="cobalt" />
                    <span>LinkedIn analytics &amp; post repurposing</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="cobalt" />
                    <span>Priority generation queue &amp; support</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* ======================== TEAM TIER ======================== */}
          <div
            className={`rounded-2xl border border-rule/90 bg-gradient-to-b from-[#F8FAFD] via-white to-white flex flex-col justify-between transition-shadow hover:shadow-[0_14px_32px_-16px_rgba(15,23,42,0.16)] ${
              isModal ? "p-5" : "p-6"
            }`}
          >
            <div className={isModal ? "space-y-4" : "space-y-5"}>
              {/* Name + Badge */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[16px] font-semibold text-ink tracking-tight">
                    Team
                  </h3>
                  {currentPlan === "team" ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-ink text-paper text-[10.5px] font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Current plan
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#EEF3FB] border border-[#0562EF]/15 text-[10.5px] font-medium text-ink-soft">
                      Multi-exec
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-ink-soft leading-relaxed min-h-[38px]">
                  For leadership teams, ghostwriters, and agencies managing multiple voices.
                </p>
              </div>

              {/* Price */}
              <div>
                <div className="flex items-baseline gap-1">
                  <span className="font-display text-[40px] font-semibold tracking-[-0.04em] leading-none text-ink tabular-nums">
                    ${PLAN_PRICING_USD_MONTHLY.team}
                  </span>
                  <span className="text-xs font-medium text-muted">/ month</span>
                </div>
                <div className="text-[11px] text-muted mt-1.5">
                  High-volume team capacity · Instant activation
                </div>
              </div>

              {/* Action CTA */}
              {currentPlan === "team" ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={triggerBillingPortal}
                  className="w-full h-10 px-4 rounded-xl border border-rule bg-white hover:border-ink text-ink text-[12.5px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isPending && pendingTarget === "portal" ? (
                    <CircularProgressSpinner percent={78} size="xs" tone="dark" />
                  ) : null}
                  <span>Manage Team billing</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  data-track="subscription_modal_checkout_team"
                  onClick={() => triggerCheckout("team")}
                  className="w-full h-10 px-4 rounded-xl bg-ink hover:bg-cobalt text-white text-[13px] font-semibold shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isPending && pendingTarget === "team" ? (
                    <>
                      <CircularProgressSpinner
                        percent={78}
                        size="xs"
                        tone="light"
                      />
                      <span>Opening checkout…</span>
                    </>
                  ) : (
                    <>
                      <span>Upgrade to Team</span>
                      <svg
                        className="w-3.5 h-3.5"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3.5 8h9" />
                        <path d="M8.75 4.25 12.5 8l-3.75 3.75" />
                      </svg>
                    </>
                  )}
                </button>
              )}

              {/* Capacity Strip */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-[#F4F7FC] border border-rule/80 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-medium text-muted">
                      AI Visuals
                    </span>
                    <span className="text-[10px] font-semibold font-mono text-ink-soft bg-white px-1.5 py-0.2 rounded-md border border-rule">
                      {teamVisualMultiplier}×
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="font-display text-[17px] font-semibold text-ink tabular-nums">
                      {PLAN_QUOTAS.team.monthlyVisualsLimit}
                    </span>
                    <span className="text-[10.5px] text-muted">/ mo</span>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F4F7FC] border border-rule/80 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-medium text-muted">
                      Voice Calls
                    </span>
                    <span className="text-[10px] font-semibold font-mono text-ink-soft bg-white px-1.5 py-0.2 rounded-md border border-rule">
                      {teamCallsMultiplier}×
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="font-display text-[17px] font-semibold text-ink tabular-nums">
                      {PLAN_QUOTAS.team.monthlyCallMinutesLimit}m
                    </span>
                    <span className="text-[10.5px] text-muted">/ mo</span>
                  </div>
                </div>
              </div>

              {/* Features */}
              <div className="pt-3.5 border-t border-rule/80 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-soft">
                  Everything in Pro, plus
                </div>
                <ul className="space-y-2 text-[12px] text-ink-soft leading-snug">
                  <li className="flex items-start gap-2.5 text-ink">
                    <CheckIcon tone="ink" />
                    <span>Multi-executive Team Posts &amp; review links</span>
                  </li>
                  <li className="flex items-start gap-2.5 text-ink">
                    <CheckIcon tone="ink" />
                    <span>Staggered multi-voice team broadcasting</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="ink" />
                    <span>Shared Company Brand DNA &amp; assets</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="ink" />
                    <span>Agency-scale visuals &amp; voice call pools</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon tone="ink" />
                    <span>Priority onboarding &amp; dedicated support</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Progressive-Disclosure Full Feature Comparison Table */}
        <div className="pt-1">
          {mode === "modal" ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowComparison((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-rule bg-white/85 hover:border-cobalt/40 hover:text-cobalt text-xs font-medium text-ink-soft transition-colors cursor-pointer"
              >
                <span>
                  {showComparison
                    ? "Hide full comparison"
                    : "Compare all features"}
                </span>
                <svg
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    showComparison ? "rotate-180" : ""
                  }`}
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m4 6 4 4 4-4" />
                </svg>
              </button>
            </div>
          ) : null}

          {showComparison ? (
            <div className="mt-4 rounded-2xl border border-rule/90 bg-white/92 backdrop-blur-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[600px]">
                  <thead>
                    <tr className="border-b border-rule bg-[#F7FAFF]/80">
                      <th className="py-3.5 px-5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted w-[46%]">
                        Feature breakdown
                      </th>
                      <th className="py-3.5 px-4 text-center text-xs font-semibold text-ink-soft w-[18%]">
                        Starter
                        <span className="block font-mono text-[10.5px] font-normal text-muted mt-0.5">
                          ${PLAN_PRICING_USD_MONTHLY.free}/mo
                        </span>
                      </th>
                      <th className="py-3.5 px-4 text-center text-xs font-semibold text-cobalt bg-[#EEF5FF]/70 w-[18%]">
                        Pro
                        <span className="block font-mono text-[10.5px] font-normal text-cobalt/80 mt-0.5">
                          ${PLAN_PRICING_USD_MONTHLY.pro}/mo
                        </span>
                      </th>
                      <th className="py-3.5 px-4 text-center text-xs font-semibold text-ink w-[18%]">
                        Team
                        <span className="block font-mono text-[10.5px] font-normal text-muted mt-0.5">
                          ${PLAN_PRICING_USD_MONTHLY.team}/mo
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {COMPARISON_GROUPS.map((section) => (
                      <FragmentSection key={section.group} section={section} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Calm Reassurance Footer */}
      <div
        className={`px-6 sm:px-8 py-3.5 border-t border-[#0562EF]/10 flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-ink-soft ${
          isModal ? "bg-[#F8FBFF]/85" : "bg-transparent"
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="inline-flex items-center gap-1.5">
            <svg
              className="w-3.5 h-3.5 text-cobalt/80 shrink-0"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect width="10" height="7" x="3" y="7" rx="1.5" />
              <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
            </svg>
            <span>Instant activation via Stripe</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg
              className="w-3.5 h-3.5 text-cobalt/80 shrink-0"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 8a5 5 0 0 1 8.5-3.5L13 6" />
              <path d="M13 3v3h-3" />
              <path d="M13 8a5 5 0 0 1-8.5 3.5L3 10" />
              <path d="M3 13v-3h3" />
            </svg>
            <span>Cancel or switch anytime</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg
              className="w-3.5 h-3.5 text-cobalt/80 shrink-0"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 2 13 4v4c0 3.2-2.1 5.3-5 6-2.9-.7-5-2.8-5-6V4l5-2Z" />
              <path d="m6 8.2 1.4 1.4 2.8-3" />
            </svg>
            <span>Drafts, Brand Brain &amp; voice clone stay intact</span>
          </span>
        </div>

        {errorMsg ? (
          <span className="text-red-600 font-medium shrink-0">{errorMsg}</span>
        ) : null}
      </div>
    </div>
  );
}

function FragmentSection({ section }: { section: PlanComparisonGroup }) {
  return (
    <>
      <tr className="bg-slate-50/70 border-y border-rule/80">
        <td
          colSpan={4}
          className="py-2 px-5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-muted"
        >
          {section.group}
        </td>
      </tr>
      {section.rows.map((row) => (
        <tr
          key={row.label}
          className="border-b border-rule/60 last:border-b-0 hover:bg-[#F7FAFF]/50 transition-colors"
        >
          <td className="py-3 px-5">
            <div className="text-xs font-medium text-ink">{row.label}</div>
            {row.hint ? (
              <div className="text-[11px] text-muted mt-0.5">{row.hint}</div>
            ) : null}
          </td>
          <td className="py-3 px-4 text-center">
            <ComparisonCell value={row.free} />
          </td>
          <td className="py-3 px-4 text-center bg-[#EEF5FF]/45">
            <ComparisonCell value={row.pro} highlighted />
          </td>
          <td className="py-3 px-4 text-center">
            <ComparisonCell value={row.team} />
          </td>
        </tr>
      ))}
    </>
  );
}

export function PlansUpgradeModal(props: Omit<PlansPricingProps, "mode">) {
  const { onClose } = props;

  useEffect(() => {
    if (!onClose) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose?.();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const modalNode = (
    <div
      className="fixed inset-0 z-[100] bg-[#0B1930]/38 backdrop-blur-[6px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Compare BrandToPost plans"
        className="w-full max-w-[1060px] max-h-[92vh] overflow-y-auto rounded-[22px] bg-white/97 backdrop-blur-xl border border-white/90 shadow-[0_32px_90px_-24px_rgba(11,25,48,0.34),0_0_0_1px_rgba(5,98,239,0.10)]"
      >
        <PlansPricingContent {...props} mode="modal" />
      </div>
    </div>
  );

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(modalNode, document.body);
}
