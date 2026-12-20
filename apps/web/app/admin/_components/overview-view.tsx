"use client";

import type { AdminOverviewDto } from "@brandtopost/db";
import Link from "next/link";
import { useState } from "react";
import {
  AdminBadge,
  AdminKpiCard,
  AdminMiniBarChart,
  AdminPageHeader,
  formatCompactNumber,
  formatShortDate,
  formatUsd,
} from "./admin-ui";

export function OverviewView({ snapshot }: { snapshot: AdminOverviewDto }) {
  const [chartMetric, setChartMetric] = useState<"cost" | "calls">("cost");
  const { kpis, health } = snapshot;

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Executive Command Center"
        title="Platform Overview"
        description="Real-time subscriptions, unit economics, AI/vendor COGS, and operational reliability."
        actions={
          <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-rule">
            {([7, 30, 90] as const).map((days) => (
              <Link
                key={days}
                href={`/admin?range=${days}`}
                className={`seg-btn ${snapshot.rangeDays === days ? "active" : ""}`}
              >
                {days}d
              </Link>
            ))}
          </div>
        }
      />

      <div className="p-6 space-y-6 max-w-7xl">
        {/* Primary Business & Unit Economics KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <AdminKpiCard
            label="Workspaces & Users"
            value={`${kpis.totalWorkspaces}`}
            sub={`DAU ${kpis.dau} · WAU ${kpis.wau} · MAU ${kpis.mau}`}
          />
          <AdminKpiCard
            label="Est. MRR / Paid"
            value={formatUsd(kpis.estimatedMrrUsd, 0)}
            sub={`${kpis.paidWorkspaces} paid (${kpis.proWorkspaces} Pro · ${kpis.teamWorkspaces} Team) · ARR ${formatUsd(kpis.estimatedArrUsd, 0)}`}
            tone={kpis.estimatedMrrUsd > 0 ? "positive" : "neutral"}
          />
          <AdminKpiCard
            label="AI & Vendor COGS (MTD)"
            value={formatUsd(kpis.aiSpendMtdUsd, 2)}
            sub={`${formatCompactNumber(kpis.aiTokensMtd)} tokens billed this month`}
          />
          <AdminKpiCard
            label="Live Gross Margin"
            value={kpis.estimatedMrrUsd > 0 ? `${kpis.grossMarginPct}%` : "—"}
            sub={
              kpis.suspendedWorkspaces > 0
                ? `${kpis.suspendedWorkspaces} suspended · Waitlist ${kpis.waitlistCount}`
                : `Waitlist queue: ${kpis.waitlistCount}`
            }
            tone={
              kpis.estimatedMrrUsd === 0
                ? "neutral"
                : kpis.grossMarginPct >= 70
                  ? "positive"
                  : kpis.grossMarginPct >= 40
                    ? "warn"
                    : "danger"
            }
          />
        </div>

        {/* System Health Strip */}
        <div className="bg-white border border-rule rounded-xl p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-rule">
          <div className="pt-2 sm:pt-0">
            <div className="text-[10px] font-mono uppercase text-muted">
              Failed Publishes (24h)
            </div>
            <div
              className={`text-lg font-mono font-semibold mt-0.5 ${
                health.failedPublishes24h > 0 ? "text-red-700" : "text-emerald-700"
              }`}
            >
              {health.failedPublishes24h}
            </div>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <div className="text-[10px] font-mono uppercase text-muted">
              Open Incidents
            </div>
            <div
              className={`text-lg font-mono font-semibold mt-0.5 ${
                health.openIncidents > 0 ? "text-amber-700" : "text-emerald-700"
              }`}
            >
              {health.openIncidents}
            </div>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <div className="text-[10px] font-mono uppercase text-muted">
              AI Error Rate (24h)
            </div>
            <div
              className={`text-lg font-mono font-semibold mt-0.5 ${
                health.aiErrorRate24hPct > 10
                  ? "text-red-700"
                  : health.aiErrorRate24hPct > 3
                    ? "text-amber-700"
                    : "text-ink"
              }`}
            >
              {health.aiErrorRate24hPct}%
            </div>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <div className="text-[10px] font-mono uppercase text-muted">
              Avg AI Latency (24h)
            </div>
            <div className="text-lg font-mono font-semibold text-ink mt-0.5">
              {health.aiAvgLatency24hMs}ms
            </div>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <div className="text-[10px] font-mono uppercase text-muted">
              Stuck Onboarding
            </div>
            <div className="text-lg font-mono font-semibold text-ink mt-0.5">
              {health.stuckOnboardingCount}
            </div>
          </div>
          <div className="pt-2 sm:pt-0 sm:pl-4">
            <div className="text-[10px] font-mono uppercase text-muted">
              Degraded Visuals
            </div>
            <div className="text-lg font-mono font-semibold text-ink mt-0.5">
              {health.visualDegradedCount}
            </div>
          </div>
        </div>

        {/* Daily AI Spend & Call Volume Chart */}
        <div className="bg-white border border-rule rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Daily AI &amp; Vendor Consumption ({snapshot.rangeDays}d)
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Hover bars to inspect daily cost, call volume, and token burn.
              </p>
            </div>
            <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-rule">
              <button
                type="button"
                onClick={() => setChartMetric("cost")}
                className={`seg-btn ${chartMetric === "cost" ? "active" : ""}`}
              >
                Spend ($)
              </button>
              <button
                type="button"
                onClick={() => setChartMetric("calls")}
                className={`seg-btn ${chartMetric === "calls" ? "active" : ""}`}
              >
                API Calls
              </button>
            </div>
          </div>

          <AdminMiniBarChart
            data={snapshot.dailySeries.map((d) => ({
              label: d.label,
              value: chartMetric === "cost" ? d.costUsd : d.calls,
              secondary:
                chartMetric === "cost"
                  ? `${d.calls} calls · ${formatCompactNumber(d.tokens)} tok`
                  : `${formatUsd(d.costUsd, 4)} · ${d.errors} err`,
            }))}
            valueFormatter={(v) =>
              chartMetric === "cost" ? formatUsd(v, 4) : `${v} calls`
            }
          />
        </div>

        {/* Two-Column: Top Spend Margin Alert + Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-rule rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-rule flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Top Spend Workspaces (30d)
                </h2>
                <p className="text-[11px] text-muted">
                  Unit margin watch — catches runaway token burn immediately.
                </p>
              </div>
              <Link
                href="/admin/billing"
                className="text-xs font-medium text-cobalt hover:underline"
              >
                Full margin table →
              </Link>
            </div>

            <div className="divide-y divide-rule">
              {snapshot.topSpendWorkspaces.length === 0 ? (
                <div className="p-6 text-xs text-muted text-center font-mono">
                  No workspaces recorded yet.
                </div>
              ) : (
                snapshot.topSpendWorkspaces.map((ws) => (
                  <div
                    key={ws.workspaceId}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-surface/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/admin/users/${ws.workspaceId}`}
                        className="text-xs font-semibold text-ink hover:text-cobalt truncate block"
                      >
                        {ws.workspaceName}
                      </Link>
                      <div className="text-[11px] text-muted truncate">
                        {ws.ownerEmail} · {ws.calls} calls
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <AdminBadge
                        tone={
                          ws.plan === "team"
                            ? "cobalt"
                            : ws.plan === "pro"
                              ? "emerald"
                              : "neutral"
                        }
                      >
                        {ws.plan}
                      </AdminBadge>
                      <div className="text-right">
                        <div className="text-xs font-mono font-semibold text-ink">
                          {formatUsd(ws.spendUsd, 4)}
                        </div>
                        <div
                          className={`text-[10px] font-mono ${
                            ws.marginUsd < 0 ? "text-red-700" : "text-emerald-700"
                          }`}
                        >
                          Margin {formatUsd(ws.marginUsd, 2)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-rule rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-rule flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Recent Platform Activity
                </h2>
                <p className="text-[11px] text-muted">
                  Admin actions, classified incidents, and verified webhooks.
                </p>
              </div>
              <Link
                href="/admin/operations"
                className="text-xs font-medium text-cobalt hover:underline"
              >
                Ops console →
              </Link>
            </div>

            <div className="divide-y divide-rule">
              {snapshot.recentActivity.length === 0 ? (
                <div className="p-6 text-xs text-muted text-center font-mono">
                  No recent activity recorded yet.
                </div>
              ) : (
                snapshot.recentActivity.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-start justify-between gap-3 hover:bg-surface/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <AdminBadge
                          tone={
                            item.severity === "error"
                              ? "red"
                              : item.severity === "warn"
                                ? "amber"
                                : "cobalt"
                          }
                        >
                          {item.kind === "admin_audit"
                            ? "audit"
                            : item.kind}
                        </AdminBadge>
                        {item.href ? (
                          <Link
                            href={item.href}
                            className="text-xs font-medium text-ink hover:text-cobalt truncate"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          <span className="text-xs font-medium text-ink truncate">
                            {item.title}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted mt-1 line-clamp-2">
                        {item.detail}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-muted shrink-0">
                      {formatShortDate(item.timestampIso)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
