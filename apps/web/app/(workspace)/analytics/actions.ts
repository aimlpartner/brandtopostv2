"use server";

import { getEnv } from "@brandtopost/config";
import { DEFAULT_MCP_SCOPES, PaidPlanTierSchema } from "@brandtopost/contracts";
import {
  applyWorkspacePlanTierWorkflow,
  handleMcpJsonRpcRequest,
  mintPersonalWorkspaceMcpTokenWorkflow,
  openStripeCustomerPortalWorkflow,
  runSyncWorkspaceAnalyticsWorkflow,
  startStripeCheckoutWorkflow,
} from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  getExistingOnboardingState,
  getOrCreateWorkspaceAnalyticsState,
  getOrCreateWorkspaceCoreState,
  getWorkspaceMonthlyUsageSummary,
  listWorkspaceMcpConnections,
  revokeMcpConnectionById,
  updateWorkspaceCoreState,
  type McpConnectionSummary,
  type McpTokenRecord,
  type WorkspaceAnalyticsState,
  type WorkspaceCoreState,
  type WorkspaceMonthlyUsageSummary,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import type { AuthenticatedSessionUser } from "@brandtopost/providers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

async function requireAuthenticatedUser(): Promise<AuthenticatedSessionUser> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export interface AnalyticsWorkspaceSnapshot {
  ws: WorkspaceCoreState;
  analytics: WorkspaceAnalyticsState;
  mcpConnections: McpConnectionSummary[];
  usageSummary: WorkspaceMonthlyUsageSummary;
  mcpEndpointUrl: string;
  linkedinConnected: boolean;
  notice?: string;
  error?: string;
}

function buildAnalyticsSnapshotForUser(
  user: AuthenticatedSessionUser
): AnalyticsWorkspaceSnapshot {
  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const ob = getExistingOnboardingState(user.workspaceId);
  const analytics = getOrCreateWorkspaceAnalyticsState(user.workspaceId);
  const mcpConnections = listWorkspaceMcpConnections(user.workspaceId);
  const usageSummary = getWorkspaceMonthlyUsageSummary(user.workspaceId);
  const env = getEnv();
  const base = env.MCP_BASE_URL.replace(/\/$/, "");
  const mcpEndpointUrl =
    base.endsWith("/mcp") || base.endsWith("/api/mcp") ? base : `${base}/mcp`;

  return {
    ws,
    analytics,
    mcpConnections,
    usageSummary,
    mcpEndpointUrl,
    linkedinConnected: Boolean(
      ob?.linkedinAccount?.externalAccountId || ws.linkedinConnected
    ),
  };
}

export async function getAnalyticsWorkspaceSnapshotAction(): Promise<AnalyticsWorkspaceSnapshot> {
  const user = await requireAuthenticatedUser();
  return buildAnalyticsSnapshotForUser(user);
}

const SyncAnalyticsSchema = z.object({
  range: z.enum(["7d", "30d", "90d"]).default("30d"),
});

export async function syncAnalyticsNowAction(
  rawInput?: z.input<typeof SyncAnalyticsSchema>
): Promise<AnalyticsWorkspaceSnapshot> {
  const input = SyncAnalyticsSchema.parse(rawInput ?? {});
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        const days = input.range === "7d" ? 7 : input.range === "90d" ? 90 : 30;
        const synced = await runSyncWorkspaceAnalyticsWorkflow({
          workspaceId: user.workspaceId,
          days,
        });
        revalidatePath("/analytics");
        return {
          ...buildAnalyticsSnapshotForUser(user),
          notice:
            synced.syncNotice ??
            "Synced latest LinkedIn metrics for your account.",
        };
      } catch (err) {
        return {
          ...buildAnalyticsSnapshotForUser(user),
          error:
            err instanceof Error && err.message.trim().length > 0
              ? err.message.slice(0, 220)
              : "Could not sync LinkedIn metrics right now — please try again.",
        };
      }
    }
  );
}

const RepurposePostSchema = z.object({
  analyticsRowId: z.string().min(1).max(100),
});

export async function repurposeAnalyticsPostAction(
  rawInput: z.input<typeof RepurposePostSchema>
): Promise<{ ok: boolean }> {
  const input = RepurposePostSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  const analytics = getOrCreateWorkspaceAnalyticsState(user.workspaceId);
  const row = analytics.posts.find((p) => p.id === input.analyticsRowId);
  if (!row) {
    return { ok: false };
  }

  const requestedVisualFormat =
    row.format === "Multi-Slide PDF"
      ? "pdf_deck"
      : row.format === "Single Visual"
        ? "single"
        : "none";

  updateWorkspaceCoreState(user.workspaceId, (draft) => {
    draft.draftPrefill = {
      source: "analytics",
      postType: "story",
      topic: `Follow-up angle on: ${row.hook}`,
      proof: `Original post hit ${row.impressions.toLocaleString()} views (${row.outlier}x outlier)`,
      requestedVisualFormat,
    };
  });

  revalidatePath("/posts");
  return { ok: true };
}

export async function preparePdfCarouselDraftAction(): Promise<{ ok: boolean }> {
  const user = await requireAuthenticatedUser();

  updateWorkspaceCoreState(user.workspaceId, (draft) => {
    const brandName = draft.brand.companyBrandEnabled
      ? draft.brand.brandName.trim()
      : "";
    const learnedFormat =
      draft.brain.performanceMemory?.enabled !== false &&
      draft.brain.performanceMemory?.bestVisualFormat
        ? draft.brain.performanceMemory.bestVisualFormat
        : "pdf_deck";
    const learnedPostType =
      draft.brain.performanceMemory?.enabled !== false &&
      draft.brain.performanceMemory?.bestPostTypes[0]
        ? draft.brain.performanceMemory.bestPostTypes[0]
        : "howto";
    draft.draftPrefill = {
      source: "analytics",
      postType: learnedPostType,
      topic: brandName
        ? `Step-by-step breakdown from our recent work at ${brandName}`
        : "Step-by-step breakdown of a real lesson from this week",
      proof: "",
      requestedVisualFormat: learnedFormat,
    };
  });

  revalidatePath("/posts");
  return { ok: true };
}

const MintTokenSchema = z.object({
  clientName: z.string().trim().min(2).max(80).default("Cursor / Direct MCP"),
});

export async function mintWorkspaceMcpTokenAction(
  rawInput?: z.input<typeof MintTokenSchema>
): Promise<{
  accessToken: string;
  snapshot: AnalyticsWorkspaceSnapshot;
}> {
  const input = MintTokenSchema.parse(rawInput ?? {});
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const issued = mintPersonalWorkspaceMcpTokenWorkflow({
        workspaceId: user.workspaceId,
        userId: user.userId,
        clientName: input.clientName,
      });
      revalidatePath("/analytics");
      return {
        accessToken: issued.accessToken,
        snapshot: buildAnalyticsSnapshotForUser(user),
      };
    }
  );
}

const RevokeMcpSchema = z.object({
  connectionId: z.string().min(1).max(120),
});

export async function revokeWorkspaceMcpConnectionAction(
  rawInput: z.input<typeof RevokeMcpSchema>
): Promise<AnalyticsWorkspaceSnapshot> {
  const input = RevokeMcpSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      revokeMcpConnectionById(user.workspaceId, input.connectionId);
      revalidatePath("/analytics");
      return buildAnalyticsSnapshotForUser(user);
    }
  );
}

export async function testLiveMcpServerAction(): Promise<{
  ok: boolean;
  toolsCount: number;
  protocolVersion: string;
}> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const nowIso = new Date().toISOString();
      const ephemeralToken: McpTokenRecord = {
        id: "ephemeral_health_probe",
        workspaceId: user.workspaceId,
        userId: user.userId,
        clientId: "mcp_health_probe",
        clientName: "MCP Health Probe",
        accessTokenHash: "ephemeral",
        refreshTokenHash: null,
        scopes: [...DEFAULT_MCP_SCOPES],
        accessExpiresAtIso: new Date(Date.now() + 60_000).toISOString(),
        refreshExpiresAtIso: null,
        lastUsedAtIso: nowIso,
        revokedAtIso: null,
        createdAtIso: nowIso,
      };

      const initRes = await handleMcpJsonRpcRequest({
        token: ephemeralToken,
        rawBody: { jsonrpc: "2.0", id: 1, method: "initialize" },
      });
      const listRes = await handleMcpJsonRpcRequest({
        token: ephemeralToken,
        rawBody: { jsonrpc: "2.0", id: 2, method: "tools/list" },
      });
      const resourcesRes = await handleMcpJsonRpcRequest({
        token: ephemeralToken,
        rawBody: { jsonrpc: "2.0", id: 3, method: "resources/list" },
      });

      const protocolVersion =
        initRes.kind === "response" &&
        typeof (initRes.body.result as { protocolVersion?: unknown })
          ?.protocolVersion === "string"
          ? (initRes.body.result as { protocolVersion: string }).protocolVersion
          : "2025-03-26";

      const toolsList =
        listRes.kind === "response" &&
        Array.isArray((listRes.body.result as { tools?: unknown[] })?.tools)
          ? (listRes.body.result as { tools: unknown[] }).tools
          : [];

      const resourcesList =
        resourcesRes.kind === "response" &&
        Array.isArray(
          (resourcesRes.body.result as { resources?: unknown[] })?.resources
        )
          ? (resourcesRes.body.result as { resources: unknown[] }).resources
          : [];

      return {
        ok: toolsList.length >= 9 && resourcesList.length >= 2,
        toolsCount: toolsList.length,
        protocolVersion,
      };
    }
  );
}

const StartCheckoutSchema = z.object({
  plan: PaidPlanTierSchema.default("pro"),
});

export async function startStripeUpgradeCheckoutAction(
  rawInput?: z.input<typeof StartCheckoutSchema>
): Promise<{ checkoutUrl: string }> {
  const input = StartCheckoutSchema.parse(rawInput ?? {});
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const res = await startStripeCheckoutWorkflow({
        workspaceId: user.workspaceId,
        ownerEmail: user.email,
        plan: input.plan,
        appBaseUrl: getEnv().NEXT_PUBLIC_APP_URL,
      });
      return { checkoutUrl: res.checkoutUrl };
    }
  );
}

export async function openStripeBillingPortalAction(): Promise<{
  portalUrl: string;
}> {
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () =>
      openStripeCustomerPortalWorkflow({
        workspaceId: user.workspaceId,
        appBaseUrl: getEnv().NEXT_PUBLIC_APP_URL,
      })
  );
}

const SwitchDevPlanSchema = z.object({
  plan: z.enum(["free", "pro", "team"]),
});

export async function switchWorkspacePlanInDemoAction(
  rawInput: z.input<typeof SwitchDevPlanSchema>
): Promise<AnalyticsWorkspaceSnapshot> {
  const input = SwitchDevPlanSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      applyWorkspacePlanTierWorkflow({
        workspaceId: user.workspaceId,
        plan: input.plan,
        actor: `user:${user.userId}`,
      });
      await flushPendingPostgresWrites();
      revalidatePath("/analytics");
      revalidatePath("/posts");
      return buildAnalyticsSnapshotForUser(user);
    }
  );
}
