"use client";

import type { AdminBillingSnapshotDto } from "@brandtopost/db";
import Link from "next/link";
import {
  AdminBadge,
  AdminKpiCard,
  AdminPageHeader,
  formatShortDate,
  formatUsd,
} from "../../_components/admin-ui";

export function BillingView({
  snapshot,
}: {
  snapshot: AdminBillingSnapshotDto;
}) {
  const totalPlans =
    snapshot.planCounts.free +
    snapshot.planCounts.pro +
    snapshot.planCounts.team;

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Revenue & Subscriptions"
        title="Billing, MRR & Customer Margins"
        description="Track paid conversion, per-customer gross margin after AI COGS, upgrade-ready accounts, and Stripe webhooks."
      />

      <div className="p-6 space-y-6 max-w-7xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <AdminKpiCard
            label="Estimated MRR"
            value={formatUsd(snapshot.estimatedMrrUsd, 0)}
            sub={`ARR ${formatUsd(snapshot.estimatedArrUsd, 0)}`}
            tone={snapshot.estimatedMrrUsd > 0 ? "positive" : "neutral"}
          />
          <AdminKpiCard
            label="Free → Paid Conversion"
            value={`${snapshot.freeToPaidConversionPct}%`}
            sub={`${snapshot.planCounts.free} Free · ${snapshot.planCounts.pro} Pro · ${snapshot.planCounts.team} Team`}
          />
          <AdminKpiCard
            label="Past-Due Subscriptions"
            value={`${snapshot.pastDueCount}`}
            sub="Requires payment recovery follow-up"
            tone={snapshot.pastDueCount > 0 ? "danger" : "positive"}
          />
          <AdminKpiCard
            label="Comped / Upgrade-Ready"
            value={`${snapshot.compedCount} / ${snapshot.upgradeCandidates.length}`}
            sub={`${snapshot.compedCount} comped · ${snapshot.upgradeCandidates.length} at ≥80% quota`}
          />
        </div>

        {/* Plan Distribution Bar */}
        <div className="bg-white border border-rule rounded-xl p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-ink">
              Plan Mix ({totalPlans} workspaces)
            </span>
            <span className="font-mono text-muted">
              Free {snapshot.planCounts.free} · Pro {snapshot.planCounts.pro} ·
              Team {snapshot.planCounts.team}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-surface overflow-hidden flex">
            {totalPlans > 0 ? (
              <>
                <div
                  className="bg-slate-400 h-full"
                  style={{
                    width: `${(snapshot.planCounts.free / totalPlans) * 100}%`,
                  }}
                />
                <div
                  className="bg-cobalt h-full"
                  style={{
                    width: `${(snapshot.planCounts.pro / totalPlans) * 100}%`,
                  }}
                />
                <div
                  className="bg-emerald-600 h-full"
                  style={{
                    width: `${(snapshot.planCounts.team / totalPlans) * 100}%`,
                  }}
                />
              </>
            ) : null}
          </div>
        </div>

        {/* Upgrade Candidates (>= 80% Quota) */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule">
            <h2 className="text-sm font-semibold text-ink">
              High-Intent Upgrade Candidates (≥ 80% Monthly Quota)
            </h2>
            <p className="text-[11px] text-muted">
              Workspaces actively hitting visual or AI call limits this billing
              cycle.
            </p>
          </div>
          <div className="divide-y divide-rule">
            {snapshot.upgradeCandidates.length === 0 ? (
              <div className="p-6 text-xs text-muted text-center font-mono">
                No workspaces currently above 80% quota.
              </div>
            ) : (
              snapshot.upgradeCandidates.map((cand) => (
                <div
                  key={cand.workspaceId}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <Link
                      href={`/admin/users/${cand.workspaceId}`}
                      className="font-semibold text-ink hover:text-cobalt"
                    >
                      {cand.workspaceName}
                    </Link>
                    <div className="text-[11px] text-muted">
                      {cand.ownerEmail} · Visuals {cand.visualsUsed}/
                      {cand.visualsLimit} · Calls {cand.callMinutesUsed}/
                      {cand.callMinutesLimit}m
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <AdminBadge tone="neutral">{cand.plan}</AdminBadge>
                    <AdminBadge tone="amber">{cand.quotaPct}% used</AdminBadge>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Per-Customer Profitability / Margin Table */}
        <div className="bg-white border border-rule rounded-xl overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-rule">
            <h2 className="text-sm font-semibold text-ink">
              Per-Workspace Unit Profitability (Sorted by Lowest Margin)
            </h2>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-rule text-[10px] font-mono uppercase text-muted bg-sidebar/60">
                <th className="py-2.5 px-4">Workspace</th>
                <th className="py-2.5 px-3">Plan / Sub</th>
                <th className="py-2.5 px-3">Stripe</th>
                <th className="py-2.5 px-3">Quota</th>
                <th className="py-2.5 px-3 text-right">Est. Rev/mo</th>
                <th className="py-2.5 px-3 text-right">AI COGS (30d)</th>
                <th className="py-2.5 px-4 text-right">Net Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {snapshot.customerMargins.map((row) => (
                <tr key={row.workspaceId} className="hover:bg-surface/40">
                  <td className="py-2.5 px-4">
                    <Link
                      href={`/admin/users/${row.workspaceId}`}
                      className="font-semibold text-ink hover:text-cobalt"
                    >
                      {row.workspaceName}
                    </Link>
                    <div className="text-[11px] text-muted">
                      {row.ownerEmail}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      <AdminBadge
                        tone={
                          row.plan === "team"
                            ? "cobalt"
                            : row.plan === "pro"
                              ? "emerald"
                              : "neutral"
                        }
                      >
                        {row.plan}
                      </AdminBadge>
                      <span className="text-[10.5px] font-mono text-muted">
                        {row.subscriptionStatus}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    {row.stripeCustomerId ? (
                      <a
                        href={`https://dashboard.stripe.com/customers/${row.stripeCustomerId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-cobalt hover:underline"
                      >
                        {row.stripeCustomerId.slice(0, 14)}… ↗
                      </a>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    {row.visualsUsed}/{row.visualsLimit} ({row.quotaPct}%)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    {formatUsd(row.monthlyRevenueUsd, 2)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-muted">
                    {formatUsd(row.aiCost30dUsd, 4)}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono font-semibold ${
                      row.netMarginUsd < 0
                        ? "text-red-700"
                        : "text-emerald-700"
                    }`}
                  >
                    {formatUsd(row.netMarginUsd, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Stripe Webhooks Log */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule">
            <h2 className="text-sm font-semibold text-ink">
              Persisted Stripe Webhook Events
            </h2>
          </div>
          <div className="divide-y divide-rule">
            {snapshot.recentStripeWebhooks.length === 0 ? (
              <div className="p-6 text-xs text-muted text-center font-mono">
                No Stripe webhooks received yet.
              </div>
            ) : (
              snapshot.recentStripeWebhooks.map((wh) => (
                <div
                  key={wh.id}
                  className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-semibold text-ink">
                      {wh.externalEventId}
                    </div>
                    <div className="text-[11px] font-mono text-muted truncate">
                      {JSON.stringify(wh.payload).slice(0, 140)}
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono text-muted shrink-0">
                    {formatShortDate(wh.createdAtIso)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
