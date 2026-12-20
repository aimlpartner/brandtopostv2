"use client";

import type { LifecycleStage } from "@brandtopost/contracts";
import type { AdminProductAnalyticsOverviewDto } from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AdminBadge,
  AdminKpiCard,
  AdminMiniBarChart,
  AdminPageHeader,
  formatCompactNumber,
  formatShortDate,
} from "../../_components/admin-ui";
import { triggerHealthScoringAction } from "../../actions";

function lifecycleTone(
  stage: LifecycleStage
): "emerald" | "cobalt" | "amber" | "red" | "neutral" {
  switch (stage) {
    case "power_user":
      return "emerald";
    case "activated":
      return "cobalt";
    case "onboarding":
      return "neutral";
    case "stuck":
      return "amber";
    case "at_risk":
      return "red";
    case "dormant":
      return "neutral";
  }
}

export function ProductAnalyticsView({
  data,
  canMutate,
  posthogEnabled,
}: {
  data: AdminProductAnalyticsOverviewDto;
  canMutate: boolean;
  posthogEnabled: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function handleRecalculateHealth() {
    setStatusMsg(null);
    startTransition(async () => {
      const res = await triggerHealthScoringAction();
      if (res.ok) {
        setStatusMsg(
          `Scored ${res.scoredCount} workspaces (${res.powerUsersCount} power users, ${res.atRiskCount} at-risk, ${res.stuckCount} stuck).`
        );
        router.refresh();
      } else {
        setStatusMsg(`Error: ${res.error}`);
      }
    });
  }

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Phase 3 · Behavioral Intelligence"
        title="Product Analytics &amp; Friction Radar"
        description="First-party structured telemetry, onboarding & core-loop funnels, 9-studio feature adoption, friction detectors, and workspace health scoring."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <AdminBadge tone={posthogEnabled ? "emerald" : "neutral"}>
              PostHog Mirror: {posthogEnabled ? "Active" : "Optional (Off)"}
            </AdminBadge>
            <div className="flex items-center rounded-lg border border-rule bg-white overflow-hidden">
              {([7, 30, 90] as const).map((days) => (
                <Link
                  key={days}
                  href={`/admin/product-analytics?range=${days}`}
                  className={`px-2.5 py-1 text-[11px] font-mono ${
                    data.rangeDays === days
                      ? "bg-ink text-paper"
                      : "text-ink-soft hover:bg-surface"
                  }`}
                >
                  {days}d
                </Link>
              ))}
            </div>
            {canMutate ? (
              <button
                type="button"
                disabled={isPending}
                onClick={handleRecalculateHealth}
                className="px-3 py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium transition-colors disabled:opacity-50"
              >
                {isPending ? "Scoring…" : "Recalculate Health Scores"}
              </button>
            ) : null}
          </div>
        }
      />

      <div className="p-6 space-y-6 max-w-[1440px]">
        {statusMsg ? (
          <div className="px-4 py-2.5 rounded-xl border border-blue-200 bg-blue-50 text-xs text-cobalt font-medium">
            {statusMsg}
          </div>
        ) : null}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
          <AdminKpiCard
            label={`Tracked Events (${data.rangeDays}d)`}
            value={formatCompactNumber(data.kpis.totalEvents)}
            sub={`${data.kpis.trackedWorkspaces} active workspaces`}
          />
          <AdminKpiCard
            label="Avg Health Score"
            value={`${data.kpis.avgHealthScore}/100`}
            sub="Setup + Loop + Habit − Friction"
            tone={
              data.kpis.avgHealthScore >= 70
                ? "positive"
                : data.kpis.avgHealthScore >= 45
                  ? "neutral"
                  : "warn"
            }
          />
          <AdminKpiCard
            label="Core-Loop Activation"
            value={`${data.kpis.activationRatePct}%`}
            sub="Reached scheduled/published"
            tone={data.kpis.activationRatePct >= 40 ? "positive" : "neutral"}
          />
          <AdminKpiCard
            label="Friction Signals (7d)"
            value={String(data.kpis.frictionSignals7d)}
            sub="Ping-pong, rage, retries, exits"
            tone={
              data.kpis.frictionSignals7d === 0
                ? "positive"
                : data.kpis.frictionSignals7d >= 10
                  ? "danger"
                  : "warn"
            }
          />
          <AdminKpiCard
            label="Upgrade-Ready (PQL)"
            value={String(data.kpis.pqlUpgradeCandidates)}
            sub="Free workspaces ≥80% quota or ≥75 health"
            tone="positive"
          />
          <AdminKpiCard
            label="Daily Event Trend"
            value={String(
              data.dailyEventSeries[data.dailyEventSeries.length - 1]?.events ??
                0
            )}
            sub="Events logged today (UTC)"
          />
        </div>

        {/* Funnels: Onboarding 8-Step + Core Loop */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-rule rounded-xl p-5 space-y-3.5">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Onboarding 8-Step Funnel
              </h2>
              <p className="text-[11px] text-muted">
                Workspaces reaching each step alongside average measured dwell time.
              </p>
            </div>
            <div className="space-y-2.5">
              {data.onboardingFunnel.map((row) => (
                <div key={row.step} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">{row.label}</span>
                    <span className="font-mono text-[11px] text-muted">
                      {row.workspacesReached} ws · {row.pctOfTotal}%
                      {row.avgDwellSec > 0 ? ` · ${row.avgDwellSec}s avg` : ""}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface overflow-hidden">
                    <div
                      className="h-full rounded-full bg-cobalt"
                      style={{ width: `${Math.max(2, row.pctOfTotal)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-rule rounded-xl p-5 space-y-3.5">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Core-Loop Activation Funnel
              </h2>
              <p className="text-[11px] text-muted">
                Signup → Onboarded → First Draft → First Visual → LinkedIn → Shipped.
              </p>
            </div>
            <div className="space-y-2.5">
              {data.coreLoopFunnel.map((row) => (
                <div key={row.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">{row.stage}</span>
                    <span className="font-mono text-[11px] text-muted">
                      {row.count} ws ({row.pctOfTotal}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${Math.max(2, row.pctOfTotal)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-rule">
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-muted mb-2">
                Lifecycle Distribution
              </div>
              <div className="flex flex-wrap gap-2">
                {data.lifecycleDistribution.map((s) => (
                  <AdminBadge key={s.stage} tone={lifecycleTone(s.stage)}>
                    {s.stage}: {s.count} ({s.pct}%)
                  </AdminBadge>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 9-Studio Feature Adoption Matrix + Daily Event Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white border border-rule rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-rule flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  9-Studio Feature Adoption &amp; Habit Matrix
                </h2>
                <p className="text-[11px] text-muted">
                  Discovered ({data.rangeDays}d) vs. weekly active (7d) across all BrandToPost studios.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-surface/60 border-b border-rule text-[10.5px] font-mono uppercase text-muted">
                  <tr>
                    <th className="text-left px-4 py-2.5">Studio</th>
                    <th className="text-right px-4 py-2.5">Discovered</th>
                    <th className="text-right px-4 py-2.5">Weekly Active</th>
                    <th className="text-right px-4 py-2.5">Adoption</th>
                    <th className="text-right px-4 py-2.5">Events</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {data.featureAdoptionMatrix.map((row) => (
                    <tr key={row.key} className="hover:bg-surface/35">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-ink">{row.label}</div>
                        <div className="text-[10.5px] font-mono text-muted">
                          {row.path}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {row.discoveredWorkspaces}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {row.weeklyActiveWorkspaces}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        <AdminBadge
                          tone={
                            row.adoptionPct >= 50
                              ? "emerald"
                              : row.adoptionPct >= 20
                                ? "cobalt"
                                : "neutral"
                          }
                        >
                          {row.adoptionPct}%
                        </AdminBadge>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-muted">
                        {formatCompactNumber(row.totalEvents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-5">
            {/* Friction Signal Breakdown */}
            <div className="bg-white border border-rule rounded-xl p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Friction Detectors (7d)
                </h2>
                <p className="text-[11px] text-muted">
                  Zero keylogging — structural behavioral struggle signals only.
                </p>
              </div>
              <div className="space-y-2">
                {data.frictionBreakdown.map((f) => (
                  <div
                    key={f.eventName}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-rule bg-paper/60"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink truncate">
                        {f.label}
                      </div>
                      <div className="text-[10px] font-mono text-muted">
                        {f.eventName} · {f.affectedWorkspaces} ws
                      </div>
                    </div>
                    <AdminBadge
                      tone={
                        f.count7d === 0
                          ? "neutral"
                          : f.count7d >= 5
                            ? "red"
                            : "amber"
                      }
                    >
                      {f.count7d}
                    </AdminBadge>
                  </div>
                ))}
              </div>
            </div>

            {/* Daily Event Volume */}
            <div className="bg-white border border-rule rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-semibold text-ink">
                Daily Telemetry Volume
              </h2>
              <AdminMiniBarChart
                data={data.dailyEventSeries.map((d) => ({
                  label: d.label,
                  value: d.events,
                  secondary: `${d.friction} friction`,
                }))}
                valueFormatter={(v) => `${v} events`}
                emptyLabel="No behavioral events captured in this window yet."
              />
            </div>
          </div>
        </div>

        {/* Workspaces Needing Attention (Friction / Low Health) */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Workspace Health &amp; Struggle Watchlist
              </h2>
              <p className="text-[11px] text-muted">
                Ranked by friction score, struggle signals, and low health — click any workspace to inspect their full journey or send a rescue tip.
              </p>
            </div>
            <Link
              href="/admin/engagement"
              className="text-xs font-medium text-cobalt hover:underline"
            >
              Manage Nudge Playbooks →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface/60 border-b border-rule text-[10.5px] font-mono uppercase text-muted">
                <tr>
                  <th className="text-left px-4 py-2.5">Workspace</th>
                  <th className="text-left px-4 py-2.5">Stage</th>
                  <th className="text-right px-4 py-2.5">Health</th>
                  <th className="text-right px-4 py-2.5">Friction</th>
                  <th className="text-right px-4 py-2.5">Signals (7d)</th>
                  <th className="text-left px-4 py-2.5">Onboarding</th>
                  <th className="text-right px-4 py-2.5">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.strugglingWorkspaces.map((w) => (
                  <tr key={w.workspaceId} className="hover:bg-surface/35">
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/admin/users/${w.workspaceId}`}
                        className="font-medium text-ink hover:text-cobalt"
                      >
                        {w.workspaceName}
                      </Link>
                      <div className="text-[10.5px] text-muted">
                        {w.ownerEmail} · {w.plan}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <AdminBadge tone={lifecycleTone(w.lifecycleStage)}>
                        {w.lifecycleStage}
                      </AdminBadge>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      <AdminBadge
                        tone={
                          w.healthScore >= 75
                            ? "emerald"
                            : w.healthScore >= 45
                              ? "neutral"
                              : "amber"
                        }
                      >
                        {w.healthScore}/100
                      </AdminBadge>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      <AdminBadge
                        tone={
                          w.frictionScore >= 40
                            ? "red"
                            : w.frictionScore >= 15
                              ? "amber"
                              : "neutral"
                        }
                      >
                        {w.frictionScore}
                      </AdminBadge>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {w.frictionEvents7d}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-muted">
                      {w.onboardingCompleted
                        ? "Done"
                        : `Step ${w.onboardingStep}/8`}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[11px] text-muted">
                      {formatShortDate(w.lastSeenAtIso)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
