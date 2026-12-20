"use client";

import type { NudgeTone } from "@brandtopost/contracts";
import type { AdminEngagementOverviewDto } from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AdminBadge,
  AdminKpiCard,
  AdminPageHeader,
  formatShortDate,
} from "../../_components/admin-ui";
import {
  triggerChurnRescueEmailsAction,
  upsertNudgeRuleAction,
} from "../../actions";

type EnrichedRule = AdminEngagementOverviewDto["rules"][number];

function RuleEditorCard({
  rule,
  canMutate,
  isPending,
  onSave,
}: {
  rule: EnrichedRule;
  canMutate: boolean;
  isPending: boolean;
  onSave: (payload: Parameters<typeof upsertNudgeRuleAction>[0]) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [enabled, setEnabled] = useState(rule.enabled);
  const [priority, setPriority] = useState(String(rule.priority));
  const [cooldownHours, setCooldownHours] = useState(String(rule.cooldownHours));
  const [headline, setHeadline] = useState(rule.headline);
  const [body, setBody] = useState(rule.body);
  const [ctaLabel, setCtaLabel] = useState(rule.ctaLabel);
  const [ctaHref, setCtaHref] = useState(rule.ctaHref);
  const [tone, setTone] = useState<NudgeTone>(rule.tone);
  const [targetPathsText, setTargetPathsText] = useState(
    rule.targetPaths.join(", ")
  );
  const [reason, setReason] = useState("");

  function handleQuickToggle() {
    const nextEnabled = !enabled;
    setEnabled(nextEnabled);
    onSave({
      key: rule.key,
      name: rule.name,
      description: rule.description,
      channel: rule.channel,
      triggerType: rule.triggerType,
      enabled: nextEnabled,
      priority: rule.priority,
      cooldownHours: rule.cooldownHours,
      targetPaths: rule.targetPaths,
      headline: rule.headline,
      body: rule.body,
      ctaLabel: rule.ctaLabel,
      ctaHref: rule.ctaHref,
      tone: rule.tone,
      goalEvent: rule.goalEvent,
      reason: nextEnabled ? `Enable ${rule.key} playbook` : `Pause ${rule.key} playbook`,
    });
  }

  function handleSaveEdits() {
    const paths = targetPathsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    onSave({
      key: rule.key,
      name: rule.name,
      description: rule.description,
      channel: rule.channel,
      triggerType: rule.triggerType,
      enabled,
      priority: Number(priority) || rule.priority,
      cooldownHours: Number(cooldownHours) || rule.cooldownHours,
      targetPaths: paths,
      headline: headline.trim(),
      body: body.trim(),
      ctaLabel: ctaLabel.trim(),
      ctaHref: ctaHref.trim(),
      tone,
      goalEvent: rule.goalEvent,
      reason: reason.trim() || `Update copy/cooldown for ${rule.key}`,
    });
    setReason("");
    setExpanded(false);
  }

  return (
    <div className="bg-white border border-rule rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink">{rule.name}</span>
            <AdminBadge tone={enabled ? "emerald" : "neutral"}>
              {enabled ? "Active" : "Paused"}
            </AdminBadge>
            <AdminBadge tone={rule.channel === "email" ? "cobalt" : "neutral"}>
              {rule.channel === "email" ? "Resend Email" : "In-App Card"}
            </AdminBadge>
            <span className="text-[10.5px] font-mono text-muted">
              P{rule.priority} · {rule.cooldownHours}h cooldown · goal:{" "}
              {rule.goalEvent}
            </span>
          </div>
          <p className="text-xs text-ink-soft mt-1">{rule.description}</p>
          <div className="mt-2 p-2.5 rounded-lg bg-paper border border-rule text-xs">
            <div className="font-semibold text-ink">{rule.headline}</div>
            <div className="text-ink-soft mt-0.5">{rule.body}</div>
            <div className="text-[10.5px] font-mono text-muted mt-1">
              CTA: &ldquo;{rule.ctaLabel}&rdquo; → {rule.ctaHref}
              {rule.targetPaths.length > 0
                ? ` · Surfaces: ${rule.targetPaths.join(", ")}`
                : " · All surfaces"}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-surface text-ink">
              {rule.channel === "email"
                ? `${rule.emailed30d} sent`
                : `${rule.shown30d} shown`}
            </span>
            {rule.channel === "in_app" ? (
              <span className="px-2 py-0.5 rounded bg-blue-50 text-cobalt">
                CTR {rule.ctrPct}%
              </span>
            ) : null}
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
              Conv {rule.conversionPct}% ({rule.converted30d})
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {canMutate ? (
              <button
                type="button"
                disabled={isPending}
                onClick={handleQuickToggle}
                className="px-2.5 py-1 rounded-lg border border-rule bg-paper hover:bg-surface text-[11px] font-medium text-ink disabled:opacity-50"
              >
                {enabled ? "Pause" : "Enable"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="px-2.5 py-1 rounded-lg border border-rule bg-white hover:bg-surface text-[11px] font-medium text-ink-soft"
            >
              {expanded ? "Close" : "Edit Copy & Timing"}
            </button>
          </div>
        </div>
      </div>

      {expanded ? (
        <div className="pt-3 border-t border-rule space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                Priority (0–1000)
              </label>
              <input
                type="number"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                disabled={!canMutate || isPending}
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                Cooldown (Hours)
              </label>
              <input
                type="number"
                value={cooldownHours}
                onChange={(e) => setCooldownHours(e.target.value)}
                disabled={!canMutate || isPending}
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                Visual Tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as NudgeTone)}
                disabled={!canMutate || isPending}
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              >
                <option value="cobalt">Cobalt (Guidance)</option>
                <option value="emerald">Emerald (Momentum / Upgrade)</option>
                <option value="amber">Amber (Rescue / Urgent)</option>
                <option value="neutral">Neutral (Discovery)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                Headline
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                disabled={!canMutate || isPending}
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                Target Paths (comma-separated)
              </label>
              <input
                type="text"
                value={targetPathsText}
                onChange={(e) => setTargetPathsText(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="/posts, /calendar"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
              Body Copy
            </label>
            <textarea
              rows={2}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={!canMutate || isPending}
              className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                CTA Label
              </label>
              <input
                type="text"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                disabled={!canMutate || isPending}
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                CTA Destination
              </label>
              <input
                type="text"
                value={ctaHref}
                onChange={(e) => setCtaHref(e.target.value)}
                disabled={!canMutate || isPending}
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-mono uppercase text-muted mb-1">
                Audit Reason
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="e.g. Tighten copy for higher CTR"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
            </div>
          </div>

          {canMutate ? (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveEdits}
                className="px-3.5 py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
              >
                Save Playbook (Audited)
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function EngagementView({
  data,
  canMutate,
  globalNudgesEnabled,
}: {
  data: AdminEngagementOverviewDto;
  canMutate: boolean;
  globalNudgesEnabled: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  function handleSaveRule(payload: Parameters<typeof upsertNudgeRuleAction>[0]) {
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertNudgeRuleAction(payload);
      if (res.ok) {
        setFeedback({
          tone: "ok",
          text: `Saved playbook "${payload.name}" and logged to admin audit trail.`,
        });
        router.refresh();
      } else {
        setFeedback({ tone: "err", text: res.error });
      }
    });
  }

  function handleRunChurnSweep(dryRun: boolean) {
    setFeedback(null);
    startTransition(async () => {
      const res = await triggerChurnRescueEmailsAction({ dryRun });
      if (res.ok) {
        if (res.skippedReason) {
          setFeedback({
            tone: "err",
            text: `Churn sweep skipped: ${res.skippedReason}`,
          });
        } else {
          setFeedback({
            tone: "ok",
            text: dryRun
              ? `Dry run checked ${res.checkedCount} workspaces — ${res.eligibleCount} eligible for 5-day churn rescue email.`
              : `Checked ${res.checkedCount} workspaces — sent ${res.sentCount} personalized churn-rescue email(s).`,
          });
        }
        router.refresh();
      } else {
        setFeedback({ tone: "err", text: res.error });
      }
    });
  }

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Phase 4 · Contextual Personalization Engine"
        title="Engagement &amp; Smart Nudge Playbooks"
        description="Calm, deterministic in-app guidance (max 1 per session, strict cooldowns) + automated 5-day churn-rescue Resend emails."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <AdminBadge tone={globalNudgesEnabled ? "emerald" : "red"}>
              Kill Switch: {globalNudgesEnabled ? "Enabled" : "Paused"}
            </AdminBadge>
            <Link
              href="/admin/settings"
              className="px-2.5 py-1.5 rounded-lg border border-rule bg-white text-xs font-medium text-ink-soft hover:text-ink"
            >
              Kill Switch Settings
            </Link>
            {canMutate ? (
              <>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleRunChurnSweep(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-rule bg-white hover:bg-surface text-xs font-medium text-ink disabled:opacity-50"
                >
                  Preview Churn Sweep
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleRunChurnSweep(false)}
                  className="px-3 py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
                >
                  Send Churn-Rescue Emails
                </button>
              </>
            ) : null}
          </div>
        }
      />

      <div className="p-6 space-y-6 max-w-[1440px]">
        {feedback ? (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
              feedback.tone === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <AdminKpiCard
            label="In-App Shown (30d)"
            value={String(data.kpis.shown30d)}
            sub={`${data.kpis.dismissed30d} dismissed`}
          />
          <AdminKpiCard
            label="Click-Through Rate"
            value={`${data.kpis.ctrPct}%`}
            sub={`${data.kpis.clicked30d} CTA clicks`}
            tone={data.kpis.ctrPct >= 15 ? "positive" : "neutral"}
          />
          <AdminKpiCard
            label="Goal Conversions (72h)"
            value={String(data.kpis.converted30d)}
            sub="Attributed to playbook goalEvent"
            tone={data.kpis.converted30d > 0 ? "positive" : "neutral"}
          />
          <AdminKpiCard
            label="Conversion Rate"
            value={`${data.kpis.conversionPct}%`}
            sub="Shown/Emailed → Goal Completed"
            tone={data.kpis.conversionPct >= 10 ? "positive" : "neutral"}
          />
          <AdminKpiCard
            label="Lifecycle Emails (30d)"
            value={String(data.kpis.emailed30d)}
            sub="Resend churn-rescue & targeted"
          />
        </div>

        {/* Playbooks List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Playbook Rules ({data.rules.length})
              </h2>
              <p className="text-[11px] text-muted">
                Evaluated in priority order. Each rule respects cooldowns and never blocks workspace workflows.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {data.rules.map((rule) => (
              <RuleEditorCard
                key={rule.key}
                rule={rule}
                canMutate={canMutate}
                isPending={isPending}
                onSave={handleSaveRule}
              />
            ))}
          </div>
        </div>

        {/* Recent Delivery & Conversion Log */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule">
            <h2 className="text-sm font-semibold text-ink">
              Recent Nudge Deliveries &amp; Conversions (30d)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface/60 border-b border-rule text-[10.5px] font-mono uppercase text-muted">
                <tr>
                  <th className="text-left px-4 py-2.5">Workspace</th>
                  <th className="text-left px-4 py-2.5">Playbook</th>
                  <th className="text-left px-4 py-2.5">Channel</th>
                  <th className="text-left px-4 py-2.5">Status</th>
                  <th className="text-left px-4 py-2.5">Surface</th>
                  <th className="text-right px-4 py-2.5">Shown / Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {data.recentDeliveries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-muted font-mono"
                    >
                      No nudges delivered in the last 30 days.
                    </td>
                  </tr>
                ) : (
                  data.recentDeliveries.map((d) => (
                    <tr key={d.id} className="hover:bg-surface/35">
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/admin/users/${d.workspaceId}`}
                          className="font-medium text-ink hover:text-cobalt"
                        >
                          {d.workspaceName}
                        </Link>
                        <div className="text-[10.5px] text-muted">
                          {d.ownerEmail}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-ink">{d.ruleName}</div>
                        <div className="text-[10px] font-mono text-muted">
                          {d.ruleKey}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <AdminBadge
                          tone={d.channel === "email" ? "cobalt" : "neutral"}
                        >
                          {d.channel}
                        </AdminBadge>
                      </td>
                      <td className="px-4 py-2.5">
                        <AdminBadge
                          tone={
                            d.status === "converted"
                              ? "emerald"
                              : d.status === "clicked" || d.status === "emailed"
                                ? "cobalt"
                                : d.status === "dismissed"
                                  ? "amber"
                                  : "neutral"
                          }
                        >
                          {d.status}
                        </AdminBadge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-muted">
                        {d.path ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[11px] text-muted">
                        {formatShortDate(d.shownAtIso)}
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
