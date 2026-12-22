"use client";

import { WORKSPACE_FEATURE_AREAS } from "@brandtopost/config";
import type {
  NudgeChannel,
  PlanTier,
  PlatformRole,
  SubscriptionStatus,
} from "@brandtopost/contracts";
import type {
  AdminWorkspaceDetailDto,
  NudgeDeliveryRecord,
  ProductEventRecord,
  WorkspaceBehaviorSummary,
} from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AdminBadge,
  AdminKpiCard,
  AdminPageHeader,
  formatCompactNumber,
  formatShortDate,
  formatUsd,
} from "../../../_components/admin-ui";
import {
  grantBonusQuotaAction,
  resetWorkspaceOnboardingAction,
  revokeWorkspaceMcpTokensAction,
  sendTargetedNudgeAction,
  setUserPlatformRoleAction,
  setWorkspaceStatusAction,
  updateWorkspaceNotesAction,
  updateWorkspacePlanAction,
} from "../../../actions";

export function UserDetailView({
  detail,
  journeyEvents,
  behaviorSummary,
  nudgeDeliveries,
  canMutate,
  isSuperadmin,
  currentAdminUserId,
}: {
  detail: AdminWorkspaceDetailDto;
  journeyEvents: ProductEventRecord[];
  behaviorSummary: WorkspaceBehaviorSummary;
  nudgeDeliveries: NudgeDeliveryRecord[];
  canMutate: boolean;
  isSuperadmin: boolean;
  currentAdminUserId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const s = detail.summary;

  // Plan & Comp controls
  const [plan, setPlan] = useState<PlanTier>(s.plan);
  const [subStatus, setSubStatus] = useState<SubscriptionStatus>(
    s.subscriptionStatus
  );
  const [planReason, setPlanReason] = useState("");

  // Bonus quota controls
  const [bonusVisuals, setBonusVisuals] = useState(String(s.bonusVisuals));
  const [bonusCalls, setBonusCalls] = useState(String(s.bonusCallMinutes));
  const [quotaReason, setQuotaReason] = useState("");

  // Suspension controls
  const [suspendReason, setSuspendReason] = useState("");

  // Support notes
  const [notes, setNotes] = useState(detail.adminNotes);

  // Role controls (superadmin only)
  const [targetRole, setTargetRole] = useState<PlatformRole>(s.platformRole);
  const [roleReason, setRoleReason] = useState("");

  // Targeted Nudge / Email controls
  const [nudgeChannel, setNudgeChannel] = useState<NudgeChannel>("in_app");
  const [nudgeHeadline, setNudgeHeadline] = useState("");
  const [nudgeBody, setNudgeBody] = useState("");
  const [nudgeCtaLabel, setNudgeCtaLabel] = useState("Open Calling Assistant");
  const [nudgeCtaHref, setNudgeCtaHref] = useState("/voice");
  const [nudgeReason, setNudgeReason] = useState("");

  function runAction(
    fn: () => Promise<{ ok: boolean; error?: string }>,
    successMsg: string
  ) {
    setFeedback(null);
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        setFeedback({ tone: "ok", text: successMsg });
        router.refresh();
      } else {
        setFeedback({
          tone: "err",
          text: res.error ?? "Action failed.",
        });
      }
    });
  }

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Workspace 360° Inspector"
        title={s.workspaceName}
        description={`${s.ownerEmail} · Workspace ID: ${s.workspaceId} · TZ: ${detail.timezone}`}
        actions={
          <div className="flex items-center gap-2">
            <AdminBadge
              tone={s.status === "suspended" ? "red" : "emerald"}
            >
              {s.status}
            </AdminBadge>
            <AdminBadge
              tone={
                s.plan === "team"
                  ? "cobalt"
                  : s.plan === "pro"
                    ? "emerald"
                    : "neutral"
              }
            >
              {s.plan} · {s.subscriptionStatus}
            </AdminBadge>
            <Link
              href="/admin/users"
              className="px-2.5 py-1.5 rounded-lg border border-rule text-xs font-medium text-ink-soft hover:text-ink bg-white"
            >
              ← Directory
            </Link>
          </div>
        }
      />

      <div className="p-6 space-y-6 max-w-7xl">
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

        {/* Top KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <AdminKpiCard
            label="Visuals Quota (Mo)"
            value={`${s.visualsUsed} / ${s.visualsLimit}`}
            sub={
              s.bonusVisuals > 0
                ? `Includes +${s.bonusVisuals} admin bonus visuals`
                : "Standard plan quota"
            }
          />
          <AdminKpiCard
            label="Call Minutes (Mo)"
            value={`${s.callMinutesUsed} / ${s.callMinutesLimit}m`}
            sub={
              s.bonusCallMinutes > 0
                ? `Includes +${s.bonusCallMinutes}m admin bonus`
                : "Standard plan call allowance"
            }
          />
          <AdminKpiCard
            label="AI Spend (30d)"
            value={formatUsd(s.aiSpendMicros30d / 1_000_000, 4)}
            sub={`${s.aiCallsCount30d} recorded AI/vendor calls`}
          />
          <AdminKpiCard
            label="Health & Friction"
            value={`${s.healthScore ?? 50}/100 · F:${s.frictionScore ?? 0}`}
            sub={`${s.lifecycleStage} · ${
              s.onboardingCompleted
                ? `${s.postsPublished} pub / ${s.postsTotal} posts`
                : `Onboarding Step ${s.onboardingStep}/8`
            }`}
            tone={
              (s.frictionScore ?? 0) >= 40
                ? "danger"
                : (s.healthScore ?? 50) >= 75
                  ? "positive"
                  : "neutral"
            }
          />
        </div>

        {/* Two-column layout: Left = Diagnostics, Right = Audited Admin Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Columns: Integrations, AI Spend Breakdown, Posts, Audit */}
          <div className="lg:col-span-2 space-y-5">
            {/* Integrations & Identity */}
            <div className="bg-white border border-rule rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-ink">
                Integrations &amp; Billing Metadata
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-sidebar/60 border border-rule">
                  <div className="text-[10px] font-mono uppercase text-muted">
                    LinkedIn Connection
                  </div>
                  {detail.linkedinProfile ? (
                    <div className="mt-1 space-y-0.5">
                      <div className="font-semibold text-ink">
                        {detail.linkedinProfile.displayName}
                      </div>
                      <div className="text-muted font-mono text-[11px]">
                        {detail.linkedinProfile.linkedinSlug
                          ? `linkedin.com/in/${detail.linkedinProfile.linkedinSlug}`
                          : "Connected via bundle.social"}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-muted">Not connected</div>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-sidebar/60 border border-rule">
                  <div className="text-[10px] font-mono uppercase text-muted">
                    Company Brand DNA
                  </div>
                  {detail.brandDna?.websiteUrl ? (
                    <div className="mt-1 space-y-0.5">
                      <div className="font-semibold text-ink truncate">
                        {detail.brandDna.websiteUrl}
                      </div>
                      <div className="text-muted font-mono text-[11px] flex items-center gap-2">
                        <span>Crawl: {detail.brandDna.crawlStatus}</span>
                        <span
                          className="inline-block w-3 h-3 rounded border border-rule"
                          style={{ background: detail.brandDna.primaryHex }}
                        />
                        <span>{detail.brandDna.primaryHex}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-muted">Personal brand only</div>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-sidebar/60 border border-rule">
                  <div className="text-[10px] font-mono uppercase text-muted">
                    Stripe Identifiers
                  </div>
                  <div className="mt-1 font-mono text-[11px] space-y-0.5">
                    <div>
                      Customer:{" "}
                      {detail.stripeCustomerId ? (
                        <a
                          href={`https://dashboard.stripe.com/customers/${detail.stripeCustomerId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-cobalt hover:underline"
                        >
                          {detail.stripeCustomerId} ↗
                        </a>
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                    </div>
                    <div>
                      Sub:{" "}
                      <span className="text-muted">
                        {detail.stripeSubscriptionId ?? "None"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-sidebar/60 border border-rule">
                  <div className="text-[10px] font-mono uppercase text-muted">
                    Active MCP Clients ({detail.mcpConnections.length})
                  </div>
                  <div className="mt-1 text-[11px] text-ink-soft">
                    {detail.mcpConnections.length === 0
                      ? "No active OAuth tokens"
                      : detail.mcpConnections
                          .map((c) => c.clientName)
                          .join(", ")}
                  </div>
                </div>
              </div>
            </div>

            {/* AI Spend By Task */}
            <div className="bg-white border border-rule rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-rule">
                <h2 className="text-sm font-semibold text-ink">
                  AI &amp; Vendor Cost Breakdown (30d)
                </h2>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-rule text-[10px] font-mono uppercase text-muted bg-sidebar/60">
                    <th className="py-2 px-4">Task</th>
                    <th className="py-2 px-3">Calls</th>
                    <th className="py-2 px-3">In / Out Tokens</th>
                    <th className="py-2 px-4 text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule font-mono text-[11px]">
                  {detail.aiSpendByTask.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-6 text-center text-muted"
                      >
                        No AI calls recorded for this workspace in the last 30d.
                      </td>
                    </tr>
                  ) : (
                    detail.aiSpendByTask.map((row) => (
                      <tr key={row.task}>
                        <td className="py-2.5 px-4 font-sans font-medium text-ink">
                          {row.task}
                        </td>
                        <td className="py-2.5 px-3">{row.calls}</td>
                        <td className="py-2.5 px-3 text-muted">
                          {formatCompactNumber(row.inputTokens)} /{" "}
                          {formatCompactNumber(row.outputTokens)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-ink">
                          {formatUsd(row.costMicros / 1_000_000, 4)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Recent Posts */}
            <div className="bg-white border border-rule rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-rule">
                <h2 className="text-sm font-semibold text-ink">
                  Recent Posts ({detail.recentPosts.length})
                </h2>
              </div>
              <div className="divide-y divide-rule">
                {detail.recentPosts.length === 0 ? (
                  <div className="p-6 text-xs text-muted text-center font-mono">
                    No posts created yet.
                  </div>
                ) : (
                  detail.recentPosts.slice(0, 10).map((post) => (
                    <div
                      key={post.id}
                      className="px-5 py-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <AdminBadge
                            tone={
                              post.status === "published"
                                ? "emerald"
                                : post.status === "failed"
                                  ? "red"
                                  : post.status === "scheduled"
                                    ? "cobalt"
                                    : "neutral"
                            }
                          >
                            {post.status}
                          </AdminBadge>
                          <AdminBadge tone="neutral">
                            {post.sourceKind}
                          </AdminBadge>
                          <AdminBadge
                            tone={
                              post.visualStatus === "degraded_text_only"
                                ? "amber"
                                : "neutral"
                            }
                          >
                            vis: {post.visualStatus}
                          </AdminBadge>
                        </div>
                        <p className="text-xs text-ink-soft mt-1.5 line-clamp-2">
                          {post.bodyPreview}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono text-muted shrink-0">
                        {formatShortDate(post.createdAtIso)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 9-Studio Feature Adoption & Behavioral Summary */}
            <div className="bg-white border border-rule rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Feature Discovery &amp; Habit Matrix
                  </h2>
                  <p className="text-[11px] text-muted">
                    {behaviorSummary.totalEvents30d} events (30d) ·{" "}
                    {behaviorSummary.frictionEvents7d} friction signals (7d) ·{" "}
                    {behaviorSummary.visualRegens24h} visual regens (24h)
                  </p>
                </div>
                <AdminBadge
                  tone={
                    behaviorSummary.visitedStudios30d.length >= 4
                      ? "emerald"
                      : "neutral"
                  }
                >
                  {behaviorSummary.visitedStudios30d.length}/9 studios
                </AdminBadge>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {WORKSPACE_FEATURE_AREAS.map((studio) => {
                  const active7d = behaviorSummary.visitedStudios7d.includes(
                    studio.key
                  );
                  const discovered30d =
                    behaviorSummary.visitedStudios30d.includes(studio.key);
                  return (
                    <div
                      key={studio.key}
                      className={`px-2.5 py-2 rounded-lg border text-xs flex items-center justify-between ${
                        active7d
                          ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                          : discovered30d
                            ? "bg-blue-50/60 border-blue-200 text-cobalt"
                            : "bg-paper border-rule text-muted"
                      }`}
                    >
                      <span className="truncate font-medium">{studio.label}</span>
                      <span className="text-[9.5px] font-mono uppercase shrink-0 ml-1">
                        {active7d ? "7d" : discovered30d ? "30d" : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* User Journey Timeline */}
            <div className="bg-white border border-rule rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-rule flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  User Journey Timeline ({journeyEvents.length})
                </h2>
                <span className="text-[10.5px] font-mono text-muted">
                  Structured telemetry · Zero draft text
                </span>
              </div>
              <div className="divide-y divide-rule max-h-80 overflow-y-auto">
                {journeyEvents.length === 0 ? (
                  <div className="p-6 text-xs text-muted text-center font-mono">
                    No behavioral events recorded for this workspace yet.
                  </div>
                ) : (
                  journeyEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="px-5 py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <AdminBadge
                            tone={
                              ev.category === "friction"
                                ? "red"
                                : ev.category === "activation"
                                  ? "emerald"
                                  : ev.category === "nudge"
                                    ? "cobalt"
                                    : "neutral"
                            }
                          >
                            {ev.category}
                          </AdminBadge>
                          <span className="font-mono text-[11px] font-semibold text-ink">
                            {ev.eventName}
                          </span>
                          <span className="font-mono text-[10.5px] text-muted">
                            {ev.path}
                          </span>
                          {ev.durationMs ? (
                            <span className="font-mono text-[10px] text-muted">
                              ({Math.round(ev.durationMs / 1000)}s)
                            </span>
                          ) : null}
                        </div>
                        {Object.keys(ev.properties).length > 0 ? (
                          <div className="text-[10.5px] font-mono text-muted mt-0.5 truncate">
                            {JSON.stringify(ev.properties)}
                          </div>
                        ) : null}
                      </div>
                      <span className="text-[10px] font-mono text-muted shrink-0">
                        {formatShortDate(ev.createdAtIso)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Nudge Delivery History */}
            <div className="bg-white border border-rule rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-rule">
                <h2 className="text-sm font-semibold text-ink">
                  Contextual Nudges &amp; Lifecycle Emails ({nudgeDeliveries.length})
                </h2>
              </div>
              <div className="divide-y divide-rule">
                {nudgeDeliveries.length === 0 ? (
                  <div className="p-6 text-xs text-muted text-center font-mono">
                    No nudges sent to this workspace yet.
                  </div>
                ) : (
                  nudgeDeliveries.map((d) => (
                    <div
                      key={d.id}
                      className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2 flex-wrap">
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
                        <span className="font-mono text-[11px] font-semibold text-ink">
                          {d.ruleKey}
                        </span>
                        <span className="text-[11px] text-muted">
                          ({d.channel})
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-muted shrink-0">
                        {formatShortDate(d.shownAtIso)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Workspace Admin Audit Trail */}
            <div className="bg-white border border-rule rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-rule">
                <h2 className="text-sm font-semibold text-ink">
                  Workspace Admin Audit Log
                </h2>
              </div>
              <div className="divide-y divide-rule">
                {detail.recentAuditLogs.length === 0 ? (
                  <div className="p-6 text-xs text-muted text-center font-mono">
                    No admin actions recorded for this workspace.
                  </div>
                ) : (
                  detail.recentAuditLogs.map((a) => (
                    <div
                      key={a.id}
                      className="px-5 py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-semibold text-ink">
                          {a.action}{" "}
                          <span className="font-normal text-muted">
                            by {a.adminEmail}
                          </span>
                        </div>
                        {a.reason ? (
                          <div className="text-[11px] text-ink-soft mt-0.5">
                            Reason: {a.reason}
                          </div>
                        ) : null}
                      </div>
                      <span className="text-[10px] font-mono text-muted shrink-0">
                        {formatShortDate(a.createdAtIso)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Audited Governance Controls */}
          <div className="space-y-4">
            {!canMutate ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
                You are signed in with a read-only <strong>support</strong>{" "}
                role. Mutations require an <strong>admin</strong> or{" "}
                <strong>superadmin</strong> role.
              </div>
            ) : null}

            {/* 1. Plan & Subscription Override */}
            <div className="bg-white border border-rule rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink">
                Plan &amp; Subscription Tier
              </h3>
              <div className="flex gap-1.5">
                {(["free", "pro", "team"] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    disabled={!canMutate || isPending}
                    onClick={() => setPlan(tier)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                      plan === tier
                        ? "bg-ink text-paper border-ink"
                        : "bg-paper text-ink-soft border-rule"
                    }`}
                  >
                    {tier}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  ["active", "comped", "trialing", "past_due", "canceled", "none"] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={!canMutate || isPending}
                    onClick={() => setSubStatus(st)}
                    className={`px-2 py-0.5 rounded text-[10.5px] font-mono border ${
                      subStatus === st
                        ? "bg-cobalt text-white border-cobalt"
                        : "bg-paper text-muted border-rule"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={planReason}
                onChange={(e) => setPlanReason(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="Audit reason (e.g. Founding customer comp)…"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
              <button
                type="button"
                disabled={!canMutate || isPending || planReason.trim().length < 3}
                onClick={() =>
                  runAction(
                    () =>
                      updateWorkspacePlanAction({
                        workspaceId: s.workspaceId,
                        plan,
                        subscriptionStatus: subStatus,
                        reason: planReason.trim(),
                      }),
                    `Updated workspace plan to ${plan} (${subStatus}).`
                  )
                }
                className="w-full py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
              >
                Apply Plan Change
              </button>
            </div>

            {/* 2. Bonus Quotas */}
            <div className="bg-white border border-rule rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink">
                Bonus Monthly Quotas
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10.5px] font-mono text-muted block mb-1">
                    Bonus Visuals
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={bonusVisuals}
                    onChange={(e) => setBonusVisuals(e.target.value)}
                    disabled={!canMutate || isPending}
                    className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-mono text-muted block mb-1">
                    Bonus Call Mins
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={bonusCalls}
                    onChange={(e) => setBonusCalls(e.target.value)}
                    disabled={!canMutate || isPending}
                    className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
              <input
                type="text"
                value={quotaReason}
                onChange={(e) => setQuotaReason(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="Audit reason (e.g. Support goodwill bonus)…"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
              <button
                type="button"
                disabled={!canMutate || isPending || quotaReason.trim().length < 3}
                onClick={() =>
                  runAction(
                    () =>
                      grantBonusQuotaAction({
                        workspaceId: s.workspaceId,
                        bonusVisuals: Math.max(0, Number(bonusVisuals) || 0),
                        bonusCallMinutes: Math.max(0, Number(bonusCalls) || 0),
                        reason: quotaReason.trim(),
                      }),
                    "Updated bonus monthly quotas."
                  )
                }
                className="w-full py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
              >
                Save Bonus Quotas
              </button>
            </div>

            {/* 3. Account Governance (Suspend / Reset / Revoke MCP) */}
            <div className="bg-white border border-rule rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink">
                Governance &amp; Support Actions
              </h3>
              <input
                type="text"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="Reason for status/reset/revoke action…"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
              <div className="space-y-2">
                {s.status === "suspended" ? (
                  <button
                    type="button"
                    disabled={
                      !canMutate || isPending || suspendReason.trim().length < 3
                    }
                    onClick={() =>
                      runAction(
                        () =>
                          setWorkspaceStatusAction({
                            workspaceId: s.workspaceId,
                            status: "active",
                            reason: suspendReason.trim(),
                          }),
                        "Workspace unsuspended."
                      )
                    }
                    className="w-full py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium disabled:opacity-50"
                  >
                    Unsuspend Workspace
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      !canMutate || isPending || suspendReason.trim().length < 3
                    }
                    onClick={() =>
                      runAction(
                        () =>
                          setWorkspaceStatusAction({
                            workspaceId: s.workspaceId,
                            status: "suspended",
                            reason: suspendReason.trim(),
                          }),
                        "Workspace suspended."
                      )
                    }
                    className="w-full py-1.5 rounded-lg bg-red-700 text-white text-xs font-medium disabled:opacity-50"
                  >
                    Suspend Workspace
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    !canMutate || isPending || suspendReason.trim().length < 3
                  }
                  onClick={() =>
                    runAction(
                      () =>
                        resetWorkspaceOnboardingAction({
                          workspaceId: s.workspaceId,
                          targetStep: 1,
                          reason: suspendReason.trim(),
                        }),
                      "Reset workspace onboarding to Step 1."
                    )
                  }
                  className="w-full py-1.5 rounded-lg border border-rule bg-paper hover:bg-surface text-xs font-medium text-ink disabled:opacity-50"
                >
                  Reset Onboarding (Step 1)
                </button>

                <button
                  type="button"
                  disabled={
                    !canMutate || isPending || suspendReason.trim().length < 3
                  }
                  onClick={() =>
                    runAction(
                      () =>
                        revokeWorkspaceMcpTokensAction({
                          workspaceId: s.workspaceId,
                          reason: suspendReason.trim(),
                        }),
                      "Revoked all active MCP tokens."
                    )
                  }
                  className="w-full py-1.5 rounded-lg border border-rule bg-paper hover:bg-surface text-xs font-medium text-ink disabled:opacity-50"
                >
                  Revoke All MCP Tokens ({detail.mcpConnections.length})
                </button>
              </div>
            </div>

            {/* 4. Internal Support Notes */}
            <div className="bg-white border border-rule rounded-xl p-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink">
                Internal Customer Notes
              </h3>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="Private CRM/support context (never visible to user)…"
                className="clean-input w-full px-2.5 py-2 rounded-lg text-xs resize-y"
              />
              <button
                type="button"
                disabled={!canMutate || isPending}
                onClick={() =>
                  runAction(
                    () =>
                      updateWorkspaceNotesAction({
                        workspaceId: s.workspaceId,
                        notes,
                      }),
                    "Saved internal customer notes."
                  )
                }
                className="w-full py-1.5 rounded-lg border border-rule bg-paper hover:bg-surface text-xs font-medium text-ink disabled:opacity-50"
              >
                Save Notes
              </button>
            </div>

            {/* 4b. Send Targeted In-App Tip or Email */}
            <div className="bg-white border border-rule rounded-xl p-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink">
                Send Targeted Tip / Rescue Email
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {(["in_app", "email"] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    disabled={!canMutate || isPending}
                    onClick={() => setNudgeChannel(ch)}
                    className={`py-1 rounded-md text-[11px] font-mono border ${
                      nudgeChannel === ch
                        ? "bg-ink text-paper border-ink"
                        : "bg-paper text-ink-soft border-rule"
                    }`}
                  >
                    {ch === "in_app" ? "In-App Card" : "Resend Email"}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={nudgeHeadline}
                onChange={(e) => setNudgeHeadline(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="Headline / Email subject…"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
              <textarea
                rows={3}
                value={nudgeBody}
                onChange={(e) => setNudgeBody(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="Personalized message or helpful next step…"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={nudgeCtaLabel}
                  onChange={(e) => setNudgeCtaLabel(e.target.value)}
                  disabled={!canMutate || isPending}
                  placeholder="CTA label"
                  className="clean-input w-full px-2 py-1 rounded-lg text-[11px]"
                />
                <input
                  type="text"
                  value={nudgeCtaHref}
                  onChange={(e) => setNudgeCtaHref(e.target.value)}
                  disabled={!canMutate || isPending}
                  placeholder="/voice"
                  className="clean-input w-full px-2 py-1 rounded-lg text-[11px] font-mono"
                />
              </div>
              <input
                type="text"
                value={nudgeReason}
                onChange={(e) => setNudgeReason(e.target.value)}
                disabled={!canMutate || isPending}
                placeholder="Audit reason (min 3 chars)…"
                className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
              />
              <button
                type="button"
                disabled={
                  !canMutate ||
                  isPending ||
                  nudgeHeadline.trim().length < 3 ||
                  nudgeBody.trim().length < 5 ||
                  nudgeReason.trim().length < 3
                }
                onClick={() =>
                  runAction(async () => {
                    const res = await sendTargetedNudgeAction({
                      workspaceId: s.workspaceId,
                      channel: nudgeChannel,
                      headline: nudgeHeadline.trim(),
                      body: nudgeBody.trim(),
                      ctaLabel: nudgeCtaLabel.trim() || "Open Workspace",
                      ctaHref: nudgeCtaHref.trim() || "/posts",
                      reason: nudgeReason.trim(),
                    });
                    if (res.ok) {
                      setNudgeHeadline("");
                      setNudgeBody("");
                      setNudgeReason("");
                    }
                    return res;
                  }, nudgeChannel === "email" ? "Sent targeted rescue email via Resend." : "Queued targeted in-app tip for next workspace load.")
                }
                className="w-full py-1.5 rounded-lg bg-cobalt hover:opacity-90 text-white text-xs font-medium disabled:opacity-50"
              >
                {nudgeChannel === "email"
                  ? "Send Rescue Email"
                  : "Queue In-App Tip"}
              </button>
            </div>

            {/* 5. Superadmin Role Assignment */}
            {isSuperadmin ? (
              <div className="bg-white border border-rule rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink">
                  Platform Role (Superadmin Only)
                </h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["user", "support", "admin", "superadmin"] as const).map(
                    (role) => (
                      <button
                        key={role}
                        type="button"
                        disabled={
                          isPending ||
                          (s.ownerUserId === currentAdminUserId &&
                            role !== "superadmin")
                        }
                        onClick={() => setTargetRole(role)}
                        className={`py-1 rounded-md text-[11px] font-mono border ${
                          targetRole === role
                            ? "bg-ink text-paper border-ink"
                            : "bg-paper text-ink-soft border-rule"
                        }`}
                      >
                        {role}
                      </button>
                    )
                  )}
                </div>
                <input
                  type="text"
                  value={roleReason}
                  onChange={(e) => setRoleReason(e.target.value)}
                  disabled={isPending}
                  placeholder="Reason for role update…"
                  className="clean-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                />
                <button
                  type="button"
                  disabled={isPending || roleReason.trim().length < 3}
                  onClick={() =>
                    runAction(
                      () =>
                        setUserPlatformRoleAction({
                          userId: s.ownerUserId,
                          email: s.ownerEmail,
                          platformRole: targetRole,
                          reason: roleReason.trim(),
                        }),
                      `Updated platform role to ${targetRole}.`
                    )
                  }
                  className="w-full py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium disabled:opacity-50"
                >
                  Update Role
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
