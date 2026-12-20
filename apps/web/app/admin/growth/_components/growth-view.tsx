"use client";

import type { WaitlistSignupRecord, WaitlistStats } from "@brandtopost/db";
import { useMemo, useState, useTransition } from "react";
import {
  AdminBadge,
  AdminKpiCard,
  AdminPageHeader,
  formatShortDate,
} from "../../_components/admin-ui";
import { inviteWaitlistUserAction } from "../../actions";

export function GrowthView({
  stats,
  initialItems,
  roleBreakdown,
  canMutate,
}: {
  stats: WaitlistStats;
  initialItems: WaitlistSignupRecord[];
  roleBreakdown: Array<{ role: string; count: number }>;
  canMutate: boolean;
}) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [isPending, startTransition] = useTransition();
  const [inviteStatus, setInviteStatus] = useState<{
    email: string;
    message: string;
    previewUrl?: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialItems.filter((item) => {
      if (roleFilter !== "all" && item.role !== roleFilter) return false;
      if (!q) return true;
      return `${item.email} ${item.role} ${item.challenge ?? ""} ${item.referralCode} ${item.referredBy ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [initialItems, search, roleFilter]);

  function handleExportCsv() {
    const header = [
      "email",
      "role",
      "challenge",
      "referral_code",
      "referred_by",
      "queue_position",
      "created_at",
    ];
    const escape = (val: string | number | null) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;
    const lines = [
      header.join(","),
      ...filtered.map((r) =>
        [
          escape(r.email),
          escape(r.role),
          escape(r.challenge),
          escape(r.referralCode),
          escape(r.referredBy),
          escape(r.queuePosition),
          escape(r.createdAt),
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `brandtopost-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleInvite(email: string) {
    setInviteStatus(null);
    startTransition(async () => {
      const res = await inviteWaitlistUserAction({
        email,
        reason: "Waitlist Cohort 01 invite from Admin Console",
      });
      if (res.ok) {
        setInviteStatus({
          email,
          message: `Magic-link invite sent to ${email}.`,
          previewUrl: res.previewUrl,
        });
      } else {
        setInviteStatus({
          email,
          message: res.error,
        });
      }
    });
  }

  const referredCount = initialItems.filter((i) => Boolean(i.referredBy)).length;

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Acquisition & Waitlist"
        title="Waitlist Queue & Invitations"
        description="Inspect ICP roles, customer challenges, referral boosts, export CSVs, and send 1-click magic-link invites."
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-lg border border-rule bg-white text-xs font-medium text-ink hover:bg-surface"
          >
            Export CSV ({filtered.length})
          </button>
        }
      />

      <div className="p-6 space-y-6 max-w-7xl">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <AdminKpiCard
            label={`${stats.cohortLabel} Total`}
            value={`${stats.totalCount}`}
            sub={`${stats.spotsRemaining} spots remaining in current cohort`}
          />
          <AdminKpiCard
            label="Recorded Signups"
            value={`${initialItems.length}`}
            sub={`${referredCount} referral-boosted signups`}
          />
          <AdminKpiCard
            label="Top ICP Role"
            value={roleBreakdown[0]?.role ?? "—"}
            sub={
              roleBreakdown[0]
                ? `${roleBreakdown[0].count} signups in top segment`
                : "No signups yet"
            }
          />
        </div>

        {inviteStatus ? (
          <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
            <div className="font-medium">{inviteStatus.message}</div>
            {inviteStatus.previewUrl ? (
              <div className="font-mono text-[11px] break-all">
                Direct sign-in preview link:{" "}
                <a
                  href={inviteStatus.previewUrl}
                  className="text-cobalt underline"
                >
                  {inviteStatus.previewUrl}
                </a>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Filter Controls */}
        <div className="bg-white border border-rule rounded-xl p-4 space-y-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email, challenge text, or referral code…"
            className="clean-input w-full px-3 py-1.5 rounded-lg text-xs"
          />
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setRoleFilter("all")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono border ${
                roleFilter === "all"
                  ? "bg-ink text-paper border-ink"
                  : "bg-paper text-ink-soft border-rule"
              }`}
            >
              All ({initialItems.length})
            </button>
            {roleBreakdown.map((r) => (
              <button
                key={r.role}
                type="button"
                onClick={() => setRoleFilter(r.role)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono border ${
                  roleFilter === r.role
                    ? "bg-cobalt text-white border-cobalt"
                    : "bg-paper text-ink-soft border-rule"
                }`}
              >
                {r.role} ({r.count})
              </button>
            ))}
          </div>
        </div>

        {/* Waitlist Table */}
        <div className="bg-white border border-rule rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-rule text-[10px] font-mono uppercase text-muted bg-sidebar/60">
                <th className="py-2.5 px-4">Queue #</th>
                <th className="py-2.5 px-3">Email &amp; Role</th>
                <th className="py-2.5 px-3">Stated Challenge</th>
                <th className="py-2.5 px-3">Referral</th>
                <th className="py-2.5 px-3">Joined</th>
                <th className="py-2.5 px-4 text-right">Invite</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-muted font-mono"
                  >
                    No waitlist signups match your search.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-surface/40">
                    <td className="py-3 px-4 font-mono text-[11px] text-muted">
                      #{item.queuePosition}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-ink">{item.email}</div>
                      <div className="mt-0.5">
                        <AdminBadge tone="neutral">{item.role}</AdminBadge>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-ink-soft max-w-md">
                      {item.challenge ?? (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div>{item.referralCode}</div>
                      {item.referredBy ? (
                        <div className="text-emerald-700 text-[10px]">
                          Boosted via {item.referredBy}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-muted whitespace-nowrap">
                      {formatShortDate(item.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canMutate ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleInvite(item.email)}
                          className="px-2.5 py-1 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
                        >
                          Invite →
                        </button>
                      ) : (
                        <span className="text-muted text-[11px]">Read-only</span>
                      )}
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
