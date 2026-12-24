"use client";

import type { AnalyticsRangeKey, AnalyticsSortKey } from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  CircularProgressSpinner,
  useTimedStageProgress,
} from "../../../_components/progress-spinner";
import {
  getAnalyticsWorkspaceSnapshotAction,
  mintWorkspaceMcpTokenAction,
  openStripeBillingPortalAction,
  preparePdfCarouselDraftAction,
  repurposeAnalyticsPostAction,
  revokeWorkspaceMcpConnectionAction,
  startStripeUpgradeCheckoutAction,
  syncAnalyticsNowAction,
  testLiveMcpServerAction,
  type AnalyticsWorkspaceSnapshot,
} from "../actions";

type AnalyticsTab = "analytics" | "mcp";
type McpClientApp = "claude" | "chatgpt" | "cursor";

const CANONICAL_MCP_DISPLAY_URL = "https://mcp.brandtopost.com/mcp";

export function AnalyticsStudio({
  initialSnapshot,
  initialTab = "analytics",
}: {
  initialSnapshot: AnalyticsWorkspaceSnapshot;
  initialTab?: AnalyticsTab;
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] =
    useState<AnalyticsWorkspaceSnapshot>(initialSnapshot);
  const [tab, setTab] = useState<AnalyticsTab>(initialTab);
  const [range, setRange] = useState<AnalyticsRangeKey>("30d");
  const [sortBy, setSortBy] = useState<AnalyticsSortKey>("impressions");
  const [mcpApp, setMcpApp] = useState<McpClientApp>("claude");
  const [mintedBearerToken, setMintedBearerToken] = useState<string | null>(
    null
  );
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);
  const syncProgress = useTimedStageProgress([
    { upToPercent: 35, label: "Connecting to LinkedIn…" },
    { upToPercent: 75, label: "Fetching post metrics…" },
    { upToPercent: 95, label: "Computing rollups…" },
  ]);

  const { ws, analytics, mcpConnections, usageSummary, mcpEndpointUrl, linkedinConnected } =
    snapshot;

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as { table?: string };
        if (parsed.table === "posts") {
          void getAnalyticsWorkspaceSnapshotAction().then((snap) => {
            setSnapshot(snap);
          });
        }
      } catch {
        // ignore keepalive
      }
    };
    return () => es.close();
  }, []);

  function showToast(msg: string) {
    setToast(msg);
  }

  function copyToClipboard(text: string, label: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    showToast(label);
  }

  const activeRangeData = analytics.ranges[range];
  const maxBarValue = useMemo(
    () => Math.max(...activeRangeData.bars.map((b) => b.val), 1),
    [activeRangeData.bars]
  );

  const sortedPosts = useMemo(
    () =>
      [...analytics.posts].sort((a, b) => {
        if (sortBy === "comments") return b.comments - a.comments;
        if (sortBy === "outlier") return b.outlier - a.outlier;
        if (b.impressions !== a.impressions) return b.impressions - a.impressions;
        return (
          b.likes + b.comments * 2 + b.reposts * 3 -
          (a.likes + a.comments * 2 + a.reposts * 3)
        );
      }),
    [analytics.posts, sortBy]
  );

  const isLocalMcpEndpoint =
    !mcpEndpointUrl ||
    mcpEndpointUrl.includes("localhost") ||
    mcpEndpointUrl.includes("127.0.0.1");
  const primaryMcpDisplayUrl = isLocalMcpEndpoint
    ? CANONICAL_MCP_DISPLAY_URL
    : mcpEndpointUrl;

  const cursorMcpJson = useMemo(() => {
    const serverEntry: Record<string, unknown> = {
      url: mcpEndpointUrl || CANONICAL_MCP_DISPLAY_URL,
    };
    if (mintedBearerToken) {
      serverEntry.headers = {
        Authorization: `Bearer ${mintedBearerToken}`,
      };
    }
    return JSON.stringify(
      { mcpServers: { brandtopost: serverEntry } },
      null,
      2
    );
  }, [mcpEndpointUrl, mintedBearerToken]);

  return (
    <section className="flex flex-col h-full overflow-hidden bg-transparent">
      <header className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="font-display text-[15px] font-semibold text-ink shrink-0">
            Analytics &amp; MCP
          </h1>
          <div className="inline-flex bg-surface p-0.5 rounded-lg border border-[#0562EF]/15 shrink-0">
            <button
              type="button"
              onClick={() => setTab("analytics")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                tab === "analytics"
                  ? "bg-cobalt text-white"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              LinkedIn Analytics
            </button>
            <button
              type="button"
              onClick={() => setTab("mcp")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                tab === "mcp"
                  ? "bg-cobalt text-white"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              Connect ChatGPT / Claude
            </button>
          </div>
        </div>

        {tab === "analytics" ? (
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex bg-surface p-0.5 rounded-lg border border-rule/80 text-[11px]">
              {(["7d", "30d", "90d"] as const).map((rKey) => {
                const active = range === rKey;
                return (
                  <button
                    key={rKey}
                    type="button"
                    onClick={() => setRange(rKey)}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      active
                        ? "bg-white text-ink shadow-sm"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    {rKey}
                  </button>
                );
              })}
            </div>
            {linkedinConnected ? (
              <button
                type="button"
                disabled={isPending || syncProgress.isRunning}
                onClick={() => {
                  void syncProgress.runWithProgress(async () => {
                    try {
                      const snap = await syncAnalyticsNowAction({ range });
                      setSnapshot(snap);
                      showToast(
                        snap.error ??
                          snap.notice ??
                          "Synced latest LinkedIn metrics"
                      );
                    } catch (err) {
                      showToast(
                        err instanceof Error
                          ? err.message
                          : "Could not sync LinkedIn right now — try again."
                      );
                    }
                  });
                }}
                className="px-3 py-1.5 bg-white border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors disabled:opacity-75 inline-flex items-center gap-1.5"
              >
                {syncProgress.isRunning ? (
                  <>
                    <CircularProgressSpinner
                      percent={syncProgress.progress.percent}
                      size="xs"
                      tone="dark"
                    />
                    <span>Syncing…</span>
                  </>
                ) : (
                  "Sync LinkedIn"
                )}
              </button>
            ) : (
              <a
                href="/api/linkedin/connect?returnTo=/analytics"
                className="px-3 py-1.5 bg-linkedin hover:bg-cobalt text-white text-xs font-medium rounded-lg transition-colors"
              >
                Connect LinkedIn →
              </a>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-muted shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
            <span>Free on all plans · OAuth 2.1 PKCE Live</span>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-8 py-7 bg-white/28">
        {tab === "analytics" ? (
          /* ============================================================= */
          /* TAB 1: LINKEDIN ANALYTICS (Full-Width, Un-Boxed Editorial)    */
          /* ============================================================= */
          <div className="max-w-[1440px] mx-auto space-y-8">
            {analytics.syncNotice && (
              <div className="px-4 py-2.5 rounded-xl bg-surface/80 border border-rule text-xs text-ink-soft flex items-center justify-between gap-3">
                <span>{analytics.syncNotice}</span>
                {analytics.lastSyncedAtIso && (
                  <span className="font-mono text-[10.5px] text-muted shrink-0">
                    Last sync · {new Date(analytics.lastSyncedAtIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x divide-rule pb-7 border-b border-rule">
              {activeRangeData.kpis.map((kpi, idx) => (
                <div
                  key={kpi.title}
                  className={`${idx > 0 ? "lg:pl-7" : ""} ${
                    idx < 3 ? "lg:pr-7" : ""
                  }`}
                >
                  <div className="text-[11px] font-medium text-muted uppercase tracking-wider">
                    {kpi.title}
                  </div>
                  <div className="font-mono text-3xl font-semibold text-ink mt-1.5 tracking-tight">
                    {kpi.value}
                  </div>
                  <div
                    className={`text-xs mt-1 ${
                      kpi.positive
                        ? "text-emerald-700 font-medium"
                        : "text-muted"
                    }`}
                  >
                    {kpi.sub}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b border-rule">
              <div className="lg:col-span-8 space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      LinkedIn Reach Trend
                    </div>
                    <div className="text-xs text-ink-soft mt-0.5">
                      Daily impressions synced via official bundle.social API ·
                      Hover any bar for exact reach
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-700">
                    {activeRangeData.peakLabel}
                  </span>
                </div>

                <div className="h-48 pt-6 flex items-end gap-2.5 border-b border-rule pb-2">
                  {activeRangeData.bars.length === 0 ? (
                    <div className="w-full h-full flex items-center justify-center text-xs text-muted">
                      {linkedinConnected
                        ? "No LinkedIn reach history synced for this range yet."
                        : "Connect your LinkedIn account to pull real reach trends."}
                    </div>
                  ) : (
                    activeRangeData.bars.map((bar, barIdx) => {
                      const pct = Math.max(
                        10,
                        Math.round((bar.val / maxBarValue) * 100)
                      );
                      return (
                        <div
                          key={`${bar.label}-${barIdx}`}
                          className="flex-1 flex flex-col items-center justify-end gap-2 h-full group"
                        >
                          <div className="w-full flex-1 flex items-end justify-center relative">
                            <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-5 font-mono text-[10px] font-semibold text-ink whitespace-nowrap">
                              {bar.val.toLocaleString()}
                            </span>
                            <div
                              style={{ height: `${pct}%` }}
                              className={`w-full max-w-[44px] rounded-t-md transition-all ${
                                bar.peak
                                  ? "bg-cobalt"
                                  : "bg-cobalt/80 group-hover:bg-cobalt"
                              }`}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-muted">
                            {bar.label}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="lg:col-span-4 lg:border-l lg:border-rule lg:pl-8 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    What’s Actually Working For You
                  </div>
                  <div className="space-y-3.5 text-xs">
                    {analytics.formatBreakdown.map((fmt) => (
                      <div key={fmt.label}>
                        <div className="flex justify-between mb-1">
                          <span className="font-medium text-ink">
                            {fmt.label}
                          </span>
                          <span
                            className={`font-mono ${
                              fmt.tone === "emerald"
                                ? "text-emerald-700 font-semibold"
                                : fmt.tone === "ink"
                                  ? "text-ink-soft"
                                  : "text-muted"
                            }`}
                          >
                            {fmt.badgeText}
                          </span>
                        </div>
                        <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                          <div
                            style={{ width: `${fmt.barWidthPct}%` }}
                            className={`h-full ${
                              fmt.tone === "emerald"
                                ? "bg-cobalt"
                                : fmt.tone === "ink"
                                  ? "bg-cobalt/75"
                                  : "bg-muted/60"
                            }`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-rule/80 space-y-3">
                  <p className="text-xs text-ink-soft leading-relaxed">
                    <strong className="text-ink">
                      {analytics.topPatternInsight.leadBold}
                    </strong>{" "}
                    {analytics.topPatternInsight.bodyText}
                    <strong className="text-ink">
                      {analytics.topPatternInsight.highlightStat}
                    </strong>
                    {analytics.topPatternInsight.tailText}
                  </p>

                  <div className="p-3 rounded-lg bg-surface/70 border border-rule/80 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                        Personal Brain Loop
                      </span>
                      {ws.brain.performanceMemory?.enabled === false ? (
                        <span className="font-mono text-[10px] font-medium text-amber-700">
                          Paused
                        </span>
                      ) : (ws.brain.performanceMemory?.evaluatedPostsCount ?? 0) >
                        0 ? (
                        <span className="font-mono text-[10px] font-medium text-emerald-700">
                          Improving My Brain ✓
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-muted">
                          Ready on first sync
                        </span>
                      )}
                    </div>
                    <p className="text-[11.5px] text-ink-soft leading-relaxed">
                      {ws.brain.performanceMemory &&
                      ws.brain.performanceMemory.evaluatedPostsCount > 0
                        ? `${ws.brain.performanceMemory.summaryTakeaway} (${ws.brain.performanceMemory.winningHookPatterns.length} learned ${ws.brain.performanceMemory.winningHookPatterns.length === 1 ? "rule" : "rules"} feeding your Co-Writer & Ideas)`
                        : "Sync LinkedIn metrics to automatically distill winning hooks, topics, and formats into My Brain."}
                    </p>
                    <Link
                      href="/brain?tab=performance"
                      className="inline-block text-[11.5px] font-medium text-cobalt hover:underline"
                    >
                      Inspect learned rules in My Brain →
                    </Link>
                  </div>

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      startTransition(async () => {
                        await preparePdfCarouselDraftAction();
                        router.push("/posts");
                      });
                    }}
                    className="text-xs font-semibold text-cobalt hover:underline"
                  >
                    {ws.brain.performanceMemory?.enabled !== false &&
                    ws.brain.performanceMemory?.bestVisualFormat === "single"
                      ? "Draft another single-visual post →"
                      : ws.brain.performanceMemory?.enabled !== false &&
                          ws.brain.performanceMemory?.bestVisualFormat === "none"
                        ? "Draft another text-only post →"
                        : "Draft another PDF carousel →"}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Post-by-Post Performance (Synced Daily via bundle.social)
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <span className="text-muted">Sort:</span>
                  {(
                    [
                      { key: "impressions", label: "Top Reach" },
                      { key: "comments", label: "Most Comments" },
                      { key: "outlier", label: "Outlier Score" },
                    ] as const
                  ).map((sOpt) => {
                    const active = sortBy === sOpt.key;
                    return (
                      <button
                        key={sOpt.key}
                        type="button"
                        onClick={() => setSortBy(sOpt.key)}
                        className={`pb-0.5 transition-colors ${
                          active
                            ? "font-semibold text-ink border-b-2 border-ink"
                            : "font-medium text-muted hover:text-ink"
                        }`}
                      >
                        {sOpt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-y border-rule text-muted">
                      <th className="py-2.5 pr-4 font-medium">Post Hook</th>
                      <th className="py-2.5 px-3 font-medium">Date</th>
                      <th className="py-2.5 px-3 font-medium">Format</th>
                      <th className="py-2.5 px-3 font-medium">Voice</th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Impressions
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Likes
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Comments
                      </th>
                      <th className="py-2.5 px-3 font-medium text-right">
                        Outlier
                      </th>
                      <th className="py-2.5 pl-4 font-medium text-right">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule/70">
                    {sortedPosts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="py-10 text-center text-xs text-muted"
                        >
                          {linkedinConnected
                            ? "No published posts synced yet. Click Sync LinkedIn above once your first posts go live."
                            : "Connect your LinkedIn account to sync real post impressions and engagement."}
                        </td>
                      </tr>
                    ) : (
                      sortedPosts.map((row) => (
                        <tr
                          key={row.id}
                          className="hover:bg-surface/40 transition-colors"
                        >
                          <td className="py-3.5 pr-4 font-medium text-[13px] text-ink max-w-md">
                            {row.hook}
                          </td>
                          <td className="py-3.5 px-3 font-mono text-[11px] text-muted whitespace-nowrap">
                            {row.dateLabel}
                          </td>
                          <td className="py-3.5 px-3 text-ink-soft whitespace-nowrap">
                            {row.format}
                          </td>
                          <td className="py-3.5 px-3 text-ink-soft whitespace-nowrap">
                            {row.voice}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-ink font-medium">
                            {row.impressions.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-ink-soft">
                            {row.likes}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono text-ink-soft">
                            {row.comments}
                          </td>
                          <td className="py-3.5 px-3 text-right">
                            <span
                              className={`font-mono text-[11px] font-semibold ${
                                row.outlier >= 2.0
                                  ? "text-emerald-700"
                                  : "text-muted"
                              }`}
                            >
                              {row.outlier.toFixed(1)}×
                            </span>
                          </td>
                          <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => {
                                startTransition(async () => {
                                  await repurposeAnalyticsPostAction({
                                    analyticsRowId: row.id,
                                  });
                                  router.push("/posts");
                                });
                              }}
                              className="text-xs font-medium text-cobalt hover:underline"
                            >
                              Repurpose →
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* ============================================================= */
          /* TAB 2: CONNECT CHATGPT / CLAUDE (Calm 4-Row Linear Settings)  */
          /* ============================================================= */
          <div className="max-w-2xl mx-auto py-2 space-y-6">
            <div className="pb-5 border-b border-rule flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-ink">
                  Connect ChatGPT or Claude
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Write and plan LinkedIn posts from your AI chat app using your
                  real voice and calendar.
                </p>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  startTransition(async () => {
                    const probe = await testLiveMcpServerAction();
                    if (probe.ok) {
                      showToast(
                        `MCP Live (${probe.protocolVersion}) · ${probe.toolsCount} tools verified for ${ws.brain.displayName}`
                      );
                    } else {
                      showToast("MCP verification failed");
                    }
                  });
                }}
                className="px-3 py-1.5 rounded-lg border border-rule bg-white hover:border-ink text-xs font-medium text-ink-soft hover:text-ink transition-colors shrink-0 disabled:opacity-60"
              >
                Test
              </button>
            </div>

            <div className="divide-y divide-rule/80 border-b border-rule">
              {/* Row 1: Connection URL */}
              <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-4">
                  <div className="text-xs font-medium text-ink">
                    Connection URL
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    Paste into your AI app
                  </div>
                </div>
                <div className="sm:col-span-8 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 px-3 py-2 rounded-lg bg-white border border-rule font-mono text-xs text-ink truncate">
                      {primaryMcpDisplayUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          primaryMcpDisplayUrl,
                          "Copied MCP URL!"
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors shrink-0"
                    >
                      Copy
                    </button>
                  </div>
                  {isLocalMcpEndpoint && mcpEndpointUrl && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted px-0.5">
                      <span className="font-mono truncate">
                        Local dev: {mcpEndpointUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            mcpEndpointUrl,
                            "Copied local MCP URL!"
                          )
                        }
                        className="text-cobalt font-medium hover:underline shrink-0"
                      >
                        Copy local URL
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Setup Guide */}
              <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-4 pt-1">
                  <div className="text-xs font-medium text-ink">Setup guide</div>
                  <div className="text-[11px] text-muted mt-0.5">
                    Takes 30 seconds
                  </div>
                </div>
                <div className="sm:col-span-8 space-y-3">
                  <div className="inline-flex bg-surface p-0.5 rounded-lg border border-rule/80 text-xs">
                    {(
                      [
                        { id: "claude", label: "Claude" },
                        { id: "chatgpt", label: "ChatGPT" },
                        { id: "cursor", label: "Cursor" },
                      ] as const
                    ).map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => setMcpApp(client.id)}
                        className={`px-3 py-1 rounded-md font-medium transition-colors ${
                          mcpApp === client.id
                            ? "bg-white text-ink shadow-sm"
                            : "text-ink-soft hover:text-ink"
                        }`}
                      >
                        {client.label}
                      </button>
                    ))}
                  </div>

                  {mcpApp === "claude" && (
                    <ol className="space-y-1.5 text-xs text-ink-soft list-decimal list-inside leading-relaxed">
                      <li>
                        In Claude, open{" "}
                        <span className="text-ink font-medium">
                          Settings → Connectors → Add custom connector
                        </span>
                        .
                      </li>
                      <li>
                        Name it{" "}
                        <span className="text-ink font-medium">BrandToPost</span>{" "}
                        and paste the URL above.
                      </li>
                      <li>
                        Sign in once via OAuth 2.1 PKCE when prompted to link
                        your workspace.
                      </li>
                    </ol>
                  )}

                  {mcpApp === "chatgpt" && (
                    <ol className="space-y-1.5 text-xs text-ink-soft list-decimal list-inside leading-relaxed">
                      <li>
                        In ChatGPT, open{" "}
                        <span className="text-ink font-medium">
                          Settings → Apps &amp; Connectors → Add MCP Server
                        </span>
                        .
                      </li>
                      <li>
                        Paste the URL above and choose{" "}
                        <span className="text-ink font-medium">OAuth</span>{" "}
                        sign-in.
                      </li>
                      <li>
                        Mention{" "}
                        <span className="text-ink font-medium">
                          @BrandToPost
                        </span>{" "}
                        in any chat to draft or plan posts.
                      </li>
                    </ol>
                  )}

                  {mcpApp === "cursor" && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-ink-soft">
                        <span>
                          Add to{" "}
                          <code className="font-mono text-ink">
                            ~/.cursor/mcp.json
                          </code>{" "}
                          and reload:
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              startTransition(async () => {
                                const res = await mintWorkspaceMcpTokenAction({
                                  clientName: "Cursor IDE",
                                });
                                setMintedBearerToken(res.accessToken);
                                setSnapshot(res.snapshot);
                                showToast(
                                  "Minted personal Bearer token for Cursor!"
                                );
                              });
                            }}
                            className="text-cobalt font-medium hover:underline"
                          >
                            Generate token
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              copyToClipboard(
                                cursorMcpJson,
                                "Copied Cursor MCP config!"
                              )
                            }
                            className="text-ink font-medium hover:underline"
                          >
                            Copy JSON
                          </button>
                        </div>
                      </div>
                      <pre className="p-3 rounded-lg bg-white border border-rule font-mono text-[11px] text-ink overflow-x-auto">
                        {cursorMcpJson}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 3: Safety Permissions */}
              <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-4">
                  <div className="text-xs font-medium text-ink">Safety</div>
                  <div className="text-[11px] text-muted mt-0.5">
                    What your AI can do
                  </div>
                </div>
                <div className="sm:col-span-8 space-y-1.5 text-xs text-ink-soft">
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-700 font-medium">✓</span>
                    <span>Reads your My Brain, Brand DNA, and analytics</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-700 font-medium">✓</span>
                    <span>
                      Creates drafts and adds safe Planned idea slots
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-ink">
                    <span className="text-amber-700 font-medium">!</span>
                    <span>
                      Never posts live to LinkedIn or deletes without your
                      explicit confirmation
                    </span>
                  </div>
                </div>
              </div>

              {/* Row 4: Example Prompts */}
              <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-4 pt-1">
                  <div className="text-xs font-medium text-ink">Try asking</div>
                  <div className="text-[11px] text-muted mt-0.5">
                    Click any prompt to copy
                  </div>
                </div>
                <div className="sm:col-span-8 divide-y divide-rule/60 text-xs">
                  {[
                    {
                      display:
                        "“Draft 2 LinkedIn posts from my Story Vault in my real voice.”",
                      raw: "Draft 2 LinkedIn posts from my Story Vault in my real voice.",
                    },
                    {
                      display:
                        "“Plan 2 post ideas on my calendar for Tuesday and Thursday.”",
                      raw: "Plan 2 post ideas on my calendar for Tuesday and Thursday next week.",
                    },
                    {
                      display:
                        "“Which post format got me the most profile visits this month?”",
                      raw: "Look at my last 30 days on LinkedIn and tell me which post format got the most profile visits.",
                    },
                  ].map((prompt) => (
                    <button
                      key={prompt.raw}
                      type="button"
                      onClick={() =>
                        copyToClipboard(prompt.raw, "Prompt copied!")
                      }
                      className="w-full py-2 flex items-center justify-between gap-3 text-left text-ink-soft hover:text-ink transition-colors group"
                    >
                      <span>{prompt.display}</span>
                      <span className="text-[11px] text-muted group-hover:text-ink shrink-0">
                        Copy
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 5: Active OAuth Connections & Plan Quotas */}
              <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-4">
                  <div className="text-xs font-medium text-ink">
                    Plan &amp; sessions
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    Stripe quotas &amp; linked apps
                  </div>
                </div>
                <div className="sm:col-span-8 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-rule rounded-lg px-3 py-2.5">
                    <div>
                      <span className="font-semibold text-ink uppercase font-mono text-[11px]">
                        {usageSummary.plan} plan
                      </span>
                      <span className="text-muted ml-2 font-mono text-[11px]">
                        {usageSummary.visualsUsed}/{usageSummary.visualsLimit}{" "}
                        visuals · {usageSummary.callMinutesUsed}/
                        {usageSummary.callMinutesLimit}m calls
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Link
                        href="/plans"
                        prefetch={false}
                        className="text-[11px] font-medium text-ink-soft hover:text-cobalt transition-colors"
                      >
                        Compare plans
                      </Link>
                      {usageSummary.plan === "free" ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            startTransition(async () => {
                              const { checkoutUrl } =
                                await startStripeUpgradeCheckoutAction({
                                  plan: "pro",
                                });
                              window.location.assign(checkoutUrl);
                            });
                          }}
                          className="px-2.5 py-1 rounded-md bg-cobalt hover:bg-cobalt-hover text-white text-[11px] font-semibold transition-colors"
                        >
                          Upgrade to Pro ($39/mo)
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            startTransition(async () => {
                              const { portalUrl } =
                                await openStripeBillingPortalAction();
                              window.location.assign(portalUrl);
                            });
                          }}
                          className="text-[11px] font-medium text-cobalt hover:underline"
                        >
                          Manage Stripe billing →
                        </button>
                      )}
                    </div>
                  </div>

                  {mcpConnections.length > 0 && (
                    <div className="divide-y divide-rule/60 border border-rule rounded-lg bg-white px-3">
                      {mcpConnections.map((conn) => (
                        <div
                          key={conn.id}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-ink truncate">
                              {conn.clientName}
                            </div>
                            <div className="font-mono text-[10px] text-muted">
                              {conn.scopes.join(" · ")}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              startTransition(async () => {
                                const updated =
                                  await revokeWorkspaceMcpConnectionAction({
                                    connectionId: conn.id,
                                  });
                                setSnapshot(updated);
                                showToast(`Revoked ${conn.clientName}`);
                              });
                            }}
                            className="text-[11px] text-rose-700 hover:underline shrink-0"
                          >
                            Revoke
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-muted">
              Included free on all plans. Streamable HTTP MCP server (`
              {mcpEndpointUrl}`) secured via OAuth 2.1 PKCE (`S256`) &amp;
              Dynamic Client Registration.
            </p>
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-3.5 py-2 rounded-lg shadow-lg">
          {toast}
        </div>
      )}
    </section>
  );
}
