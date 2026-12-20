"use client";

import type { ErrorCategory } from "@brandtopost/contracts";
import type { AdminOperationsSnapshotDto } from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  AdminBadge,
  AdminPageHeader,
  formatShortDate,
} from "../../_components/admin-ui";
import {
  resolveIncidentAction,
  retryFailedPublishAction,
} from "../../actions";

export function OperationsView({
  snapshot,
  canMutate,
}: {
  snapshot: AdminOperationsSnapshotDto;
  canMutate: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [incidentFilter, setIncidentFilter] = useState<
    "open" | "resolved" | "all"
  >("open");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ErrorCategory>(
    "all"
  );
  const [toast, setToast] = useState<string | null>(null);

  const visibleIncidents = useMemo(() => {
    return snapshot.incidents.filter((inc) => {
      if (incidentFilter === "open" && inc.resolvedAtIso) return false;
      if (incidentFilter === "resolved" && !inc.resolvedAtIso) return false;
      if (categoryFilter !== "all" && inc.category !== categoryFilter)
        return false;
      return true;
    });
  }, [snapshot.incidents, incidentFilter, categoryFilter]);

  function handleRetryPublish(workspaceId: string, postId: string) {
    setToast(null);
    startTransition(async () => {
      const res = await retryFailedPublishAction({ workspaceId, postId });
      setToast(
        res.ok ? "Re-queued post for LinkedIn publishing." : res.error
      );
      router.refresh();
    });
  }

  function handleToggleIncident(incidentId: string, resolved: boolean) {
    setToast(null);
    startTransition(async () => {
      const res = await resolveIncidentAction({ incidentId, resolved });
      setToast(
        res.ok
          ? resolved
            ? "Incident marked resolved."
            : "Incident reopened."
          : res.error
      );
      router.refresh();
    });
  }

  return (
    <div className="flex-1 pb-12">
      <AdminPageHeader
        eyebrow="Reliability & Ops"
        title="Operations, Publish Queue & Incidents"
        description="Monitor live provider uptime, retry failed LinkedIn publish jobs, and inspect persisted webhooks & classified errors."
      />

      <div className="p-6 space-y-6 max-w-7xl">
        {toast ? (
          <div className="px-4 py-2 rounded-lg bg-surface border border-rule text-xs font-medium text-ink">
            {toast}
          </div>
        ) : null}

        {/* Provider Health Matrix (24h) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {snapshot.providerHealth24h.map((prov) => (
            <div
              key={prov.provider}
              className="bg-white border border-rule rounded-xl p-4 flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-ink">
                  {prov.provider}
                </div>
                <div className="text-[11px] font-mono text-muted mt-1">
                  {prov.calls24h} calls · avg {prov.avgLatencyMs}ms ·{" "}
                  {prov.errors24h} err
                </div>
              </div>
              <AdminBadge
                tone={
                  prov.status === "degraded"
                    ? "red"
                    : prov.status === "healthy"
                      ? "emerald"
                      : "neutral"
                }
              >
                {prov.status === "idle"
                  ? "idle"
                  : `${prov.successRatePct}% ok`}
              </AdminBadge>
            </div>
          ))}
        </div>

        {/* Publish Queue */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                LinkedIn Publish Queue ({snapshot.publishQueue.length})
              </h2>
              <p className="text-[11px] text-muted">
                Scheduled, in-flight, retrying, and failed LinkedIn posts across
                all workspaces.
              </p>
            </div>
          </div>
          <div className="divide-y divide-rule">
            {snapshot.publishQueue.length === 0 ? (
              <div className="p-6 text-xs text-muted text-center font-mono">
                Publish queue is clear.
              </div>
            ) : (
              snapshot.publishQueue.map((item) => (
                <div
                  key={item.postId}
                  className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <AdminBadge
                        tone={
                          item.status === "failed"
                            ? "red"
                            : item.status === "retrying"
                              ? "amber"
                              : "cobalt"
                        }
                      >
                        {item.status}
                      </AdminBadge>
                      <Link
                        href={`/admin/users/${item.workspaceId}`}
                        className="font-semibold text-ink hover:text-cobalt"
                      >
                        {item.workspaceName}
                      </Link>
                      <span className="text-[11px] font-mono text-muted">
                        Sched: {formatShortDate(item.scheduledForIso)}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-soft mt-1 line-clamp-1">
                      {item.bodyPreview}
                    </p>
                  </div>
                  {item.status === "failed" && canMutate ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        handleRetryPublish(item.workspaceId, item.postId)
                      }
                      className="px-3 py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium shrink-0 disabled:opacity-50"
                    >
                      ↻ Retry Publish
                    </button>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Classified System Incidents */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Persisted System Incidents ({snapshot.incidentCounts.open} open)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-rule">
                {(["open", "resolved", "all"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setIncidentFilter(st)}
                    className={`seg-btn ${incidentFilter === st ? "active" : ""}`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    "all",
                    "TRANSIENT",
                    "PERMANENT",
                    "QUOTA",
                    "USER_ACTION_REQUIRED",
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-1 rounded text-[10px] font-mono border ${
                      categoryFilter === cat
                        ? "bg-ink text-paper border-ink"
                        : "bg-paper text-muted border-rule"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="divide-y divide-rule">
            {visibleIncidents.length === 0 ? (
              <div className="p-6 text-xs text-muted text-center font-mono">
                No incidents match the selected filters.
              </div>
            ) : (
              visibleIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="px-5 py-3 flex items-start justify-between gap-4 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <AdminBadge
                        tone={
                          inc.category === "PERMANENT"
                            ? "red"
                            : inc.category === "QUOTA"
                              ? "amber"
                              : "neutral"
                        }
                      >
                        {inc.category}
                      </AdminBadge>
                      {inc.code ? (
                        <span className="font-mono text-[11px] font-semibold text-ink">
                          {inc.code}
                        </span>
                      ) : null}
                      {inc.source ? (
                        <span className="font-mono text-[10.5px] text-muted">
                          {inc.source}
                        </span>
                      ) : null}
                      <span className="font-mono text-[10px] text-muted">
                        corr: {inc.correlationId}
                      </span>
                    </div>
                    <p className="text-ink-soft">{inc.message}</p>
                    <div className="text-[10.5px] font-mono text-muted">
                      {formatShortDate(inc.createdAtIso)}
                      {inc.workspaceId ? (
                        <>
                          {" "}
                          ·{" "}
                          <Link
                            href={`/admin/users/${inc.workspaceId}`}
                            className="text-cobalt hover:underline"
                          >
                            Workspace {inc.workspaceId.slice(0, 8)}…
                          </Link>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {canMutate ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        handleToggleIncident(inc.id, !inc.resolvedAtIso)
                      }
                      className="px-2.5 py-1 rounded-lg border border-rule text-[11px] font-medium text-ink hover:bg-surface shrink-0 disabled:opacity-50"
                    >
                      {inc.resolvedAtIso ? "Reopen" : "Resolve"}
                    </button>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Webhook Inspector */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule">
            <h2 className="text-sm font-semibold text-ink">
              Webhook Inspector ({snapshot.webhooks.length})
            </h2>
          </div>
          <div className="divide-y divide-rule">
            {snapshot.webhooks.length === 0 ? (
              <div className="p-6 text-xs text-muted text-center font-mono">
                No webhook deliveries logged yet.
              </div>
            ) : (
              snapshot.webhooks.slice(0, 40).map((wh) => (
                <div
                  key={wh.id}
                  className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <AdminBadge tone="cobalt">{wh.provider}</AdminBadge>
                      <span className="font-mono text-[11px] text-ink">
                        {wh.externalEventId}
                      </span>
                    </div>
                    <div className="text-[10.5px] font-mono text-muted mt-0.5 truncate">
                      {JSON.stringify(wh.payload).slice(0, 160)}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-muted shrink-0">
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
