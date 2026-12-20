"use client";

import type { PlanTier } from "@brandtopost/contracts";
import type { AdminWorkspaceListItem } from "@brandtopost/db";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AdminBadge,
  AdminPageHeader,
  formatShortDate,
  formatUsd,
} from "../../_components/admin-ui";

type PlanFilter = "all" | PlanTier;
type StatusFilter = "all" | "active" | "suspended" | "stuck" | "linkedin";
type SortMode = "newest" | "spend" | "posts" | "last_seen";

export function UsersDirectory({
  initialWorkspaces,
}: {
  initialWorkspaces: AdminWorkspaceListItem[];
}) {
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("newest");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialWorkspaces
      .filter((w) => {
        if (planFilter !== "all" && w.plan !== planFilter) return false;
        if (statusFilter === "active" && w.status !== "active") return false;
        if (statusFilter === "suspended" && w.status !== "suspended")
          return false;
        if (statusFilter === "stuck" && w.onboardingCompleted) return false;
        if (statusFilter === "linkedin" && !w.linkedinConnected) return false;
        if (q) {
          const hay =
            `${w.ownerEmail} ${w.ownerName} ${w.workspaceName} ${w.workspaceId} ${w.icpRole}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortMode === "spend") return b.aiSpendMicros30d - a.aiSpendMicros30d;
        if (sortMode === "posts") return b.postsTotal - a.postsTotal;
        if (sortMode === "last_seen") {
          return (b.lastSeenAtIso ?? "").localeCompare(a.lastSeenAtIso ?? "");
        }
        return b.createdAtIso.localeCompare(a.createdAtIso);
      });
  }, [initialWorkspaces, search, planFilter, statusFilter, sortMode]);

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Workspace Governance"
        title="Users & Workspaces"
        description={`${initialWorkspaces.length} total workspaces · inspect usage, AI spend, quotas, and apply audited controls.`}
      />

      <div className="p-6 space-y-4 max-w-7xl">
        {/* Search + Filter Controls (zero native <select>) */}
        <div className="bg-white border border-rule rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email, founder name, workspace ID, or ICP role…"
              className="clean-input flex-1 min-w-[240px] px-3 py-1.5 rounded-lg text-xs text-ink"
            />
            <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-rule">
              {(
                [
                  ["newest", "Newest"],
                  ["spend", "Highest Spend"],
                  ["posts", "Most Posts"],
                  ["last_seen", "Last Active"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSortMode(key)}
                  className={`seg-btn ${sortMode === key ? "active" : ""}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "free", "pro", "team"] as const).map((plan) => (
                <button
                  key={plan}
                  type="button"
                  onClick={() => setPlanFilter(plan)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                    planFilter === plan
                      ? "bg-ink text-paper border-ink"
                      : "bg-paper text-ink-soft border-rule hover:border-cobalt/50"
                  }`}
                >
                  {plan === "all" ? "All Plans" : plan.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "All States"],
                  ["active", "Active"],
                  ["suspended", "Suspended"],
                  ["stuck", "Incomplete Onboarding"],
                  ["linkedin", "LinkedIn Connected"],
                ] as const
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md text-[11px] border transition-colors ${
                    statusFilter === st
                      ? "bg-cobalt text-white border-cobalt"
                      : "bg-paper text-ink-soft border-rule hover:border-cobalt/50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Dense Workspace Table */}
        <div className="bg-white border border-rule rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-rule text-[10.5px] font-mono uppercase text-muted bg-sidebar/60">
                <th className="py-2.5 px-4">User / Workspace</th>
                <th className="py-2.5 px-3">Plan &amp; Status</th>
                <th className="py-2.5 px-3">Onboarding</th>
                <th className="py-2.5 px-3">Usage (Mo)</th>
                <th className="py-2.5 px-3">Posts</th>
                <th className="py-2.5 px-3">AI Spend (30d)</th>
                <th className="py-2.5 px-3">Last Active</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 text-center text-muted font-mono"
                  >
                    No workspaces match your current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((ws) => (
                  <tr
                    key={ws.workspaceId}
                    className="hover:bg-surface/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-ink">
                        {ws.ownerName}
                        {ws.platformRole !== "user" ? (
                          <span className="ml-1.5 text-[9.5px] font-mono uppercase px-1.5 py-0.5 rounded bg-surface text-cobalt border border-rule">
                            {ws.platformRole}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted">
                        {ws.ownerEmail} ·{" "}
                        <span className="font-mono">{ws.icpRole}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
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
                        {ws.status === "suspended" ? (
                          <AdminBadge tone="red">suspended</AdminBadge>
                        ) : ws.subscriptionStatus === "past_due" ? (
                          <AdminBadge tone="amber">past_due</AdminBadge>
                        ) : ws.subscriptionStatus === "comped" ? (
                          <AdminBadge tone="cobalt">comped</AdminBadge>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <AdminBadge
                          tone={ws.onboardingCompleted ? "emerald" : "amber"}
                        >
                          {ws.onboardingCompleted
                            ? "Done"
                            : `Step ${ws.onboardingStep}/8`}
                        </AdminBadge>
                        {ws.linkedinConnected ? (
                          <span
                            title="LinkedIn Connected"
                            className="text-[10px] font-mono text-emerald-700"
                          >
                            LI✓
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div>
                        Vis: {ws.visualsUsed}/{ws.visualsLimit}
                        {ws.bonusVisuals > 0 ? (
                          <span className="text-cobalt">
                            {" "}
                            (+{ws.bonusVisuals})
                          </span>
                        ) : null}
                      </div>
                      <div className="text-muted">
                        Call: {ws.callMinutesUsed}/{ws.callMinutesLimit}m
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div>{ws.postsTotal} total</div>
                      <div className="text-muted">
                        {ws.postsPublished} pub · {ws.postsScheduled} sched
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div className="font-semibold text-ink">
                        {formatUsd(ws.aiSpendMicros30d / 1_000_000, 4)}
                      </div>
                      <div className="text-muted">
                        {ws.aiCallsCount30d} calls
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-muted">
                      {formatShortDate(ws.lastSeenAtIso)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/admin/users/${ws.workspaceId}`}
                        className="inline-flex items-center px-2.5 py-1 rounded-lg border border-rule bg-paper text-xs font-medium text-ink hover:border-cobalt hover:text-cobalt transition-colors"
                      >
                        Inspect →
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
