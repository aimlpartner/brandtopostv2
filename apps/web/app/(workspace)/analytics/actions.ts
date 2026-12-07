"use server";

import { getEnv } from "@brandtopost/config";
import { PaidPlanTierSchema } from "@brandtopost/contracts";
import {
  applyWorkspacePlanTierWorkflow,
  handleMcpJsonRpcRequest,
  mintPersonalWorkspaceMcpTokenWorkflow,
  openStripeCustomerPortalWorkflow,
  runSyncWorkspaceAnalyticsWorkflow,
  startStripeCheckoutWorkflow,
} from "@brandtopost/core";
import {
  getExistingOnboardingState,
  getOrCreateWorkspaceAnalyticsState,
  getOrCreateWorkspaceCoreState,
  getWorkspaceMonthlyUsageSummary,
  listWorkspaceMcpConnections,
  revokeMcpConnectionById,
  updateWorkspaceCoreState,
  verifyMcpAccessToken,
  type McpConnectionSummary,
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
  const mcpEndpointUrl = base.includes("mcp.brandtopost.com")
    ? `${base}/mcp`
    : `${base}/api/mcp`;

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
      const days = input.range === "7d" ? 7 : input.range === "90d" ? 90 : 30;
      await runSyncWorkspaceAnalyticsWorkflow({
        workspaceId: user.workspaceId,
        days,
      });
      revalidatePath("/analytics");
      return buildAnalyticsSnapshotForUser(user);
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
    draft.draftPrefill = {
      postType: "howto",
      topic: "Step-by-step operator breakdown from our recent customer lesson",
      proof: "Multi-slide vector PDFs drive 3.8x reach and 68% of profile visits",
      requestedVisualFormat: "pdf_deck",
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
      const ephemeral = mintPersonalWorkspaceMcpTokenWorkflow({
        workspaceId: user.workspaceId,
        userId: user.userId,
        clientName: "MCP Health Probe",
      });
      const verified = verifyMcpAccessToken(ephemeral.accessToken);
      revokeMcpConnectionById(user.workspaceId, ephemeral.record.id);

      if (!verified) {
        return { ok: false, toolsCount: 0, protocolVersion: "unknown" };
      }

      const initRes = await handleMcpJsonRpcRequest({
        token: verified,
        rawBody: { jsonrpc: "2.0", id: 1, method: "initialize" },
      });
      const listRes = await handleMcpJsonRpcRequest({
        token: verified,
        rawBody: { jsonrpc: "2.0", id: 2, method: "tools/list" },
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

      return {
        ok: toolsList.length >= 9,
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
      revalidatePath("/analytics");
      revalidatePath("/posts");
      return buildAnalyticsSnapshotForUser(user);
    }
  );
}
