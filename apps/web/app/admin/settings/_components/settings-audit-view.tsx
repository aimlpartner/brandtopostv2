"use client";

import type { PlanTier } from "@brandtopost/contracts";
import type { AdminAuditLogRecord, FeatureFlagRecord } from "@brandtopost/db";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  AdminBadge,
  AdminPageHeader,
  formatShortDate,
} from "../../_components/admin-ui";
import { upsertFeatureFlagAction } from "../../actions";

export function SettingsAuditView({
  initialFlags,
  auditLogs,
  canMutate,
}: {
  initialFlags: FeatureFlagRecord[];
  auditLogs: AdminAuditLogRecord[];
  canMutate: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"flags" | "audit">("flags");
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);
  const [auditSearch, setAuditSearch] = useState("");

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((a) =>
      `${a.adminEmail} ${a.action} ${a.reason ?? ""} ${a.targetWorkspaceId ?? ""} ${a.correlationId}`
        .toLowerCase()
        .includes(q)
    );
  }, [auditLogs, auditSearch]);

  function toggleFlag(flag: FeatureFlagRecord) {
    setFeedback(null);
    startTransition(async () => {
      const nextEnabled = !flag.enabled;
      const res = await upsertFeatureFlagAction({
        key: flag.key,
        description: flag.description,
        enabled: nextEnabled,
        allowedPlans: flag.allowedPlans,
        allowedWorkspaceIds: flag.allowedWorkspaceIds,
        configJson: flag.configJson,
        reason: `${nextEnabled ? "Enabled" : "Disabled"} ${flag.key} from Admin Console`,
      });
      if (res.ok) {
        setFeedback({
          tone: "ok",
          text: `Flag "${flag.key}" is now ${nextEnabled ? "ON" : "OFF"}.`,
        });
        router.refresh();
      } else {
        setFeedback({ tone: "err", text: res.error });
      }
    });
  }

  function toggleFlagPlan(flag: FeatureFlagRecord, plan: PlanTier) {
    setFeedback(null);
    const has = flag.allowedPlans.includes(plan);
    const nextPlans: PlanTier[] = has
      ? flag.allowedPlans.filter((p) => p !== plan)
      : [...flag.allowedPlans, plan];

    startTransition(async () => {
      const res = await upsertFeatureFlagAction({
        key: flag.key,
        description: flag.description,
        enabled: flag.enabled,
        allowedPlans: nextPlans,
        allowedWorkspaceIds: flag.allowedWorkspaceIds,
        configJson: flag.configJson,
        reason: `Updated allowed plans for ${flag.key} to [${nextPlans.join(", ")}]`,
      });
      if (res.ok) {
        setFeedback({
          tone: "ok",
          text: `Updated plan scope for "${flag.key}".`,
        });
        router.refresh();
      } else {
        setFeedback({ tone: "err", text: res.error });
      }
    });
  }

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Platform Governance"
        title="Feature Flags, Kill Switches & Audit Log"
        description="Toggle global safety switches without redeploying and inspect every immutable admin mutation."
        actions={
          <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-rule">
            <button
              type="button"
              onClick={() => setTab("flags")}
              className={`seg-btn ${tab === "flags" ? "active" : ""}`}
            >
              Feature Flags ({initialFlags.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("audit")}
              className={`seg-btn ${tab === "audit" ? "active" : ""}`}
            >
              Audit Log ({auditLogs.length})
            </button>
          </div>
        }
      />

      <div className="p-6 space-y-5 max-w-6xl">
        {feedback ? (
          <div
            className={`px-4 py-2.5 rounded-lg border text-xs font-medium ${
              feedback.tone === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {tab === "flags" ? (
          <div className="bg-white border border-rule rounded-xl divide-y divide-rule">
            {initialFlags.map((flag) => (
              <div
                key={flag.key}
                className="p-5 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">
                      {flag.key}
                    </span>
                    <AdminBadge tone={flag.enabled ? "emerald" : "neutral"}>
                      {flag.enabled ? "ENABLED" : "DISABLED"}
                    </AdminBadge>
                    {flag.key === "maintenance_mode" && flag.enabled ? (
                      <AdminBadge tone="red">LIVE MAINTENANCE</AdminBadge>
                    ) : null}
                  </div>
                  <p className="text-xs text-ink-soft">{flag.description}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-mono uppercase text-muted mr-1">
                      Plan scope:
                    </span>
                    {(["free", "pro", "team"] as const).map((tier) => {
                      const active = flag.allowedPlans.includes(tier);
                      return (
                        <button
                          key={tier}
                          type="button"
                          disabled={!canMutate || isPending}
                          onClick={() => toggleFlagPlan(flag, tier)}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-mono border transition-colors ${
                            active
                              ? "bg-cobalt text-white border-cobalt"
                              : "bg-paper text-muted border-rule"
                          }`}
                        >
                          {tier}
                        </button>
                      );
                    })}
                    <span className="text-[10.5px] font-mono text-muted ml-2">
                      Updated {formatShortDate(flag.updatedAtIso)} by{" "}
                      {flag.updatedBy ?? "system"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={flag.enabled}
                  disabled={!canMutate || isPending}
                  onClick={() => toggleFlag(flag)}
                  className={`toggle-track mt-1 shrink-0 ${flag.enabled ? "on" : ""}`}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter audit log by admin email, action, workspace ID, reason, or correlation ID…"
              className="clean-input w-full px-3 py-2 rounded-lg text-xs"
            />

            <div className="bg-white border border-rule rounded-xl divide-y divide-rule">
              {filteredAudits.length === 0 ? (
                <div className="p-8 text-center text-xs font-mono text-muted">
                  No admin audit entries recorded yet.
                </div>
              ) : (
                filteredAudits.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminBadge tone="cobalt">{entry.action}</AdminBadge>
                        <span className="font-medium text-ink">
                          {entry.adminEmail}
                        </span>
                        <span className="font-mono text-[10px] text-muted">
                          {entry.correlationId}
                        </span>
                      </div>
                      {entry.reason ? (
                        <div className="text-ink-soft">
                          Reason: {entry.reason}
                        </div>
                      ) : null}
                      {entry.beforeJson || entry.afterJson ? (
                        <div className="font-mono text-[10.5px] text-muted bg-sidebar/70 border border-rule rounded-md px-2.5 py-1.5 overflow-x-auto">
                          {entry.beforeJson ? (
                            <div>
                              before: {JSON.stringify(entry.beforeJson)}
                            </div>
                          ) : null}
                          {entry.afterJson ? (
                            <div className="text-ink">
                              after: {JSON.stringify(entry.afterJson)}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    <span className="text-[10.5px] font-mono text-muted shrink-0">
                      {formatShortDate(entry.createdAtIso)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
