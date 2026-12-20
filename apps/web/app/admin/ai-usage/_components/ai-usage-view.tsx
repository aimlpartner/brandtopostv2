"use client";

import type { AdminAiUsageSnapshotDto } from "@brandtopost/db";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AdminBadge,
  AdminKpiCard,
  AdminMiniBarChart,
  AdminPageHeader,
  formatCompactNumber,
  formatShortDate,
  formatUsd,
} from "../../_components/admin-ui";

export function AiUsageView({
  snapshot,
}: {
  snapshot: AdminAiUsageSnapshotDto;
}) {
  const [search, setSearch] = useState("");
  const [failedOnly, setFailedOnly] = useState(false);

  const filteredCalls = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.recentCalls.filter((c) => {
      if (failedOnly && c.succeeded) return false;
      if (!q) return true;
      return `${c.task} ${c.model} ${c.workspaceId ?? ""} ${c.correlationId} ${c.errorCode ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [snapshot.recentCalls, search, failedOnly]);

  const { totals } = snapshot;

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="AI & Vendor Ledger"
        title="Token Usage, Models & COGS"
        description="Real-time token burn, latency percentiles, failover rates, and metered external vendor costs."
        actions={
          <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-rule">
            {([7, 30, 90] as const).map((days) => (
              <Link
                key={days}
                href={`/admin/ai-usage?range=${days}`}
                className={`seg-btn ${snapshot.rangeDays === days ? "active" : ""}`}
              >
                {days}d
              </Link>
            ))}
          </div>
        }
      />

      <div className="p-6 space-y-6 max-w-7xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <AdminKpiCard
            label={`Est. Total Cost (${snapshot.rangeDays}d)`}
            value={formatUsd(totals.totalCostUsd, 4)}
            sub={`${totals.calls} recorded AI & vendor calls`}
          />
          <AdminKpiCard
            label="Total Tokens"
            value={formatCompactNumber(totals.totalTokens)}
            sub={`In: ${formatCompactNumber(totals.inputTokens)} · Out: ${formatCompactNumber(totals.outputTokens)}`}
          />
          <AdminKpiCard
            label="Success Rate"
            value={`${totals.successRatePct}%`}
            sub={`${totals.succeededCalls} ok · ${totals.failedCalls} failed`}
            tone={
              totals.successRatePct >= 97
                ? "positive"
                : totals.successRatePct >= 90
                  ? "warn"
                  : "danger"
            }
          />
          <AdminKpiCard
            label="Latency (Avg / p95)"
            value={`${totals.avgLatencyMs}ms`}
            sub={`p95: ${totals.p95LatencyMs}ms`}
          />
        </div>

        {/* Daily Cost Chart */}
        <div className="bg-white border border-rule rounded-xl p-5">
          <h2 className="text-sm font-semibold text-ink mb-3">
            Daily Spend Trend ({snapshot.rangeDays}d)
          </h2>
          <AdminMiniBarChart
            data={snapshot.dailySeries.map((d) => ({
              label: d.label,
              value: d.costUsd,
              secondary: `${d.calls} calls · ${formatCompactNumber(d.tokens)} tok · ${d.errors} err`,
            }))}
            valueFormatter={(v) => formatUsd(v, 4)}
          />
        </div>

        {/* By Task + By Model Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-rule rounded-xl overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-rule">
              <h2 className="text-sm font-semibold text-ink">
                Breakdown by Task / Feature
              </h2>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-rule text-[10px] font-mono uppercase text-muted bg-sidebar/60">
                  <th className="py-2 px-4">Task</th>
                  <th className="py-2 px-3">Calls</th>
                  <th className="py-2 px-3">Avg ms</th>
                  <th className="py-2 px-3">Err %</th>
                  <th className="py-2 px-4 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule font-mono text-[11px]">
                {snapshot.byTask.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-muted">
                      No task telemetry recorded yet.
                    </td>
                  </tr>
                ) : (
                  snapshot.byTask.map((row) => (
                    <tr key={row.task} className="hover:bg-surface/40">
                      <td className="py-2.5 px-4 font-sans font-medium text-ink">
                        {row.task}
                      </td>
                      <td className="py-2.5 px-3">{row.calls}</td>
                      <td className="py-2.5 px-3 text-muted">
                        {row.avgLatencyMs}ms
                      </td>
                      <td
                        className={`py-2.5 px-3 ${
                          row.errorRatePct > 5 ? "text-red-700" : "text-muted"
                        }`}
                      >
                        {row.errorRatePct}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-ink">
                        {formatUsd(row.costUsd, 4)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-rule rounded-xl overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-rule">
              <h2 className="text-sm font-semibold text-ink">
                Breakdown by Model / Vendor
              </h2>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-rule text-[10px] font-mono uppercase text-muted bg-sidebar/60">
                  <th className="py-2 px-4">Model</th>
                  <th className="py-2 px-3">Calls</th>
                  <th className="py-2 px-3">p95 ms</th>
                  <th className="py-2 px-3">Err %</th>
                  <th className="py-2 px-4 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule font-mono text-[11px]">
                {snapshot.byModel.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-muted">
                      No model telemetry recorded yet.
                    </td>
                  </tr>
                ) : (
                  snapshot.byModel.map((row) => (
                    <tr key={row.model} className="hover:bg-surface/40">
                      <td className="py-2.5 px-4 text-ink font-medium">
                        {row.model}
                      </td>
                      <td className="py-2.5 px-3">{row.calls}</td>
                      <td className="py-2.5 px-3 text-muted">
                        {row.p95LatencyMs}ms
                      </td>
                      <td
                        className={`py-2.5 px-3 ${
                          row.errorRatePct > 5 ? "text-red-700" : "text-muted"
                        }`}
                      >
                        {row.errorRatePct}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-ink">
                        {formatUsd(row.costUsd, 4)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent AI Calls Ledger */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink">
              Recent AI &amp; Vendor Calls ({filteredCalls.length})
            </h2>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter task, model, workspace, error…"
                className="clean-input px-2.5 py-1 rounded-lg text-xs w-64"
              />
              <button
                type="button"
                onClick={() => setFailedOnly((v) => !v)}
                className={`px-2.5 py-1 rounded-lg text-xs border ${
                  failedOnly
                    ? "bg-red-700 text-white border-red-700"
                    : "bg-paper text-ink-soft border-rule"
                }`}
              >
                Failed only
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-rule text-[10px] font-mono uppercase text-muted bg-sidebar/60">
                  <th className="py-2 px-4">Time</th>
                  <th className="py-2 px-3">Task &amp; Model</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Tokens (In/Out)</th>
                  <th className="py-2 px-3">Latency</th>
                  <th className="py-2 px-3">Cost</th>
                  <th className="py-2 px-4">Correlation ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule font-mono text-[11px]">
                {filteredCalls.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted">
                      No matching calls found.
                    </td>
                  </tr>
                ) : (
                  filteredCalls.slice(0, 80).map((c) => (
                    <tr key={c.id} className="hover:bg-surface/40">
                      <td className="py-2 px-4 text-muted whitespace-nowrap">
                        {formatShortDate(c.createdAtIso)}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-sans font-medium text-ink">
                          {c.task}
                        </div>
                        <div className="text-[10px] text-muted">{c.model}</div>
                      </td>
                      <td className="py-2 px-3">
                        {c.succeeded ? (
                          <AdminBadge tone="emerald">ok</AdminBadge>
                        ) : (
                          <AdminBadge tone="red">
                            {c.errorCode ?? "failed"}
                          </AdminBadge>
                        )}
                      </td>
                      <td className="py-2 px-3 text-muted">
                        {c.inputTokens} / {c.outputTokens}
                      </td>
                      <td className="py-2 px-3 text-muted">{c.latencyMs}ms</td>
                      <td className="py-2 px-3 font-semibold text-ink">
                        {formatUsd(c.costMicros / 1_000_000, 5)}
                      </td>
                      <td className="py-2 px-4 text-muted truncate max-w-[180px]">
                        {c.correlationId}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
