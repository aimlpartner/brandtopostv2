import { randomUUID } from "node:crypto";
import {
  DEFAULT_MCP_SCOPES,
  McpCreatePostDraftArgsSchema,
  McpDeletePostDraftArgsSchema,
  McpGetCompanyBrandArgsSchema,
  McpGetLinkedInAnalyticsArgsSchema,
  McpGetMyBrainArgsSchema,
  McpJsonRpcRequestSchema,
  McpListPostsAndCalendarArgsSchema,
  McpPlanCalendarSlotArgsSchema,
  McpScheduleOrPublishPostArgsSchema,
  McpScopeSchema,
  McpUpdatePostDraftArgsSchema,
  OAuthAuthorizeRequestSchema,
  OAuthClientRegistrationRequestSchema,
  OAuthTokenRequestSchema,
  TASK_IDS,
  type McpScope,
} from "@brandtopost/contracts";
import {
  appendAuditLogEntry,
  consumeMcpAuthorizationCode,
  createMcpAuthorizationCode,
  deleteWorkspacePostById,
  ensureMcpOAuthClientRecord,
  findMcpOAuthClient,
  getOrCreateWorkspaceAnalyticsState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  issueMcpTokenPair,
  PERSONAL_MCP_TOKEN_TTL_SEC,
  prependWorkspacePost,
  registerMcpOAuthClient,
  revokeMcpTokenByRawValue,
  rotateMcpRefreshToken,
  updateWorkspacePostById,
  type McpTokenRecord,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { inspectAndCleanCaption } from "@brandtopost/lint";
import { getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
} from "@brandtopost/providers";
import { runPostGenerateWorkflow, runVisualGenerateWorkflow } from "../posts/workflows";
import {
  buildScheduledUtcIso,
  format24hTo12hLabel,
  recomputeWorkspaceScheduledCount,
  runPublishScheduledPostWorkflow,
} from "../publishing/workflows";
import { transitionPostStatus } from "../state-machines";

export const MCP_PROTOCOL_VERSION = "2025-03-26";

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = [
  "2024-11-05",
  "2025-03-26",
  "2025-06-18",
  "2025-11-25",
] as const;

export function negotiateMcpProtocolVersion(requested?: unknown): string {
  if (
    typeof requested === "string" &&
    (SUPPORTED_MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
  ) {
    return requested;
  }
  return MCP_PROTOCOL_VERSION;
}

export function parseRequestedMcpScopes(rawScope?: string): McpScope[] {
  if (!rawScope || rawScope.trim().length === 0) {
    return [...DEFAULT_MCP_SCOPES];
  }
  const tokens = rawScope
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const valid: McpScope[] = [];
  for (const tok of tokens) {
    const parsed = McpScopeSchema.safeParse(tok);
    if (parsed.success && !valid.includes(parsed.data)) {
      valid.push(parsed.data);
    }
  }
  return valid.length > 0 ? valid : [...DEFAULT_MCP_SCOPES];
}

export function buildOAuthAuthorizationServerMetadata(baseUrl: string) {
  const cleanBase = baseUrl.replace(/\/$/, "");
  return {
    issuer: cleanBase,
    authorization_endpoint: `${cleanBase}/api/oauth/authorize`,
    token_endpoint: `${cleanBase}/api/oauth/token`,
    registration_endpoint: `${cleanBase}/api/oauth/register`,
    revocation_endpoint: `${cleanBase}/api/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
    scopes_supported: [...DEFAULT_MCP_SCOPES],
    service_documentation: `${cleanBase}/analytics`,
  };
}

export function buildOAuthProtectedResourceMetadata(
  baseUrl: string,
  resourcePath?: string
) {
  const cleanBase = baseUrl.replace(/\/$/, "");
  let defaultPath = "/api/mcp";
  try {
    if (new URL(cleanBase).hostname.toLowerCase().startsWith("mcp.")) {
      defaultPath = "/mcp";
    }
  } catch {
    // Fallback to /api/mcp
  }

  const cleanPath =
    resourcePath && resourcePath.trim().length > 0
      ? `/${resourcePath.trim().replace(/^\/+/, "")}`
      : defaultPath;

  return {
    resource: `${cleanBase}${cleanPath}`,
    authorization_servers: [cleanBase],
    bearer_methods_supported: ["header"],
    scopes_supported: [...DEFAULT_MCP_SCOPES],
  };
}

export function isAllowedMcpRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    // Custom native app schemes used by desktop AI clients (e.g. cursor://, claude://)
    if (/^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol) && parsed.protocol !== "javascript:" && parsed.protocol !== "data:") {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function registerMcpClientWorkflow(rawInput: unknown) {
  const parsed = OAuthClientRegistrationRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: "invalid_client_metadata",
      error_description: parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    };
  }

  for (const uri of parsed.data.redirect_uris) {
    if (!isAllowedMcpRedirectUri(uri)) {
      return {
        ok: false as const,
        error: "invalid_redirect_uri",
        error_description:
          "redirect_uris must use https://, localhost loopback, or a registered desktop app scheme.",
      };
    }
  }

  const record = registerMcpOAuthClient({
    clientName: parsed.data.client_name,
    redirectUris: parsed.data.redirect_uris,
    grantTypes: parsed.data.grant_types,
    tokenEndpointAuthMethod: parsed.data.token_endpoint_auth_method,
  });

  return {
    ok: true as const,
    client: {
      client_id: record.clientId,
      client_name: record.clientName,
      redirect_uris: record.redirectUris,
      grant_types: record.grantTypes,
      response_types: ["code"],
      token_endpoint_auth_method: record.tokenEndpointAuthMethod,
      client_id_issued_at: Math.floor(
        new Date(record.createdAtIso).getTime() / 1000
      ),
    },
  };
}

export function issueMcpAuthorizationCodeWorkflow(input: {
  rawParams: Record<string, unknown>;
  workspaceId: string;
  userId: string;
  nowUtc?: Date;
}):
  | {
      ok: true;
      redirectTo: string;
      code: string;
      clientName: string;
      scopes: McpScope[];
    }
  | { ok: false; error: string; error_description: string } {
  const parsed = OAuthAuthorizeRequestSchema.safeParse(input.rawParams);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid_request",
      error_description:
        "OAuth 2.1 PKCE requires response_type=code, valid redirect_uri, code_challenge (>=43 chars), and code_challenge_method=S256.",
    };
  }

  const req = parsed.data;
  const registered = findMcpOAuthClient(req.client_id);
  if (registered) {
    if (!registered.redirectUris.includes(req.redirect_uri)) {
      return {
        ok: false,
        error: "invalid_redirect_uri",
        error_description:
          "redirect_uri does not match registered redirect_uris for this client_id.",
      };
    }
  } else if (!isAllowedMcpRedirectUri(req.redirect_uri)) {
    return {
      ok: false,
      error: "invalid_redirect_uri",
      error_description:
        "Unregistered MCP client redirect_uri must use https:// or localhost loopback.",
    };
  }

  const clientName = registered?.clientName ?? `MCP Client (${req.client_id.slice(0, 18)})`;
  if (!registered) {
    ensureMcpOAuthClientRecord({
      clientId: req.client_id,
      clientName,
      redirectUri: req.redirect_uri,
    });
  }
  const scopes = parseRequestedMcpScopes(req.scope);
  const { rawCode, record } = createMcpAuthorizationCode({
    clientId: req.client_id,
    clientName,
    workspaceId: input.workspaceId,
    userId: input.userId,
    redirectUri: req.redirect_uri,
    codeChallenge: req.code_challenge,
    scopes,
    nowUtc: input.nowUtc,
  });

  appendAuditLogEntry({
    workspaceId: input.workspaceId,
    actor: `user:${input.userId}`,
    entityType: "mcp_authorization_code",
    entityId: record.id,
    fromState: null,
    toState: "issued",
    correlationId: getCorrelationId(),
  });

  const redirectUrl = new URL(req.redirect_uri);
  redirectUrl.searchParams.set("code", rawCode);
  if (req.state) {
    redirectUrl.searchParams.set("state", req.state);
  }

  return {
    ok: true,
    redirectTo: redirectUrl.toString(),
    code: rawCode,
    clientName,
    scopes,
  };
}

export function exchangeMcpOAuthTokenWorkflow(
  rawInput: unknown,
  nowUtc?: Date
):
  | {
      ok: true;
      tokenResponse: {
        access_token: string;
        refresh_token: string;
        token_type: "Bearer";
        expires_in: number;
        scope: string;
      };
    }
  | { ok: false; error: string; error_description: string } {
  const parsed = OAuthTokenRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid_request",
      error_description: parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    };
  }

  if (parsed.data.grant_type === "authorization_code") {
    const consumed = consumeMcpAuthorizationCode({
      rawCode: parsed.data.code,
      clientId: parsed.data.client_id,
      redirectUri: parsed.data.redirect_uri,
      codeVerifier: parsed.data.code_verifier,
      nowUtc,
    });

    if (!consumed.ok) {
      return {
        ok: false,
        error: consumed.errorCode,
        error_description: consumed.message,
      };
    }

    const issued = issueMcpTokenPair({
      workspaceId: consumed.record.workspaceId,
      userId: consumed.record.userId,
      clientId: consumed.record.clientId,
      clientName: consumed.record.clientName,
      scopes: consumed.record.scopes,
      nowUtc,
    });

    appendAuditLogEntry({
      workspaceId: consumed.record.workspaceId,
      actor: `mcp:${consumed.record.clientId}`,
      entityType: "mcp_token",
      entityId: issued.record.id,
      fromState: null,
      toState: "active",
      correlationId: getCorrelationId(),
    });

    broadcastWorkspaceRealtimeEvent({
      workspaceId: consumed.record.workspaceId,
      table: "posts",
      payload: { mcpConnected: true, clientName: consumed.record.clientName },
    });

    return {
      ok: true,
      tokenResponse: {
        access_token: issued.accessToken,
        refresh_token: issued.refreshToken,
        token_type: "Bearer",
        expires_in: issued.expiresInSec,
        scope: issued.record.scopes.join(" "),
      },
    };
  }

  const rotated = rotateMcpRefreshToken({
    rawRefreshToken: parsed.data.refresh_token,
    clientId: parsed.data.client_id,
    nowUtc,
  });

  if (!rotated.ok) {
    return {
      ok: false,
      error: rotated.errorCode,
      error_description: rotated.message,
    };
  }

  return {
    ok: true,
    tokenResponse: {
      access_token: rotated.accessToken,
      refresh_token: rotated.refreshToken,
      token_type: "Bearer",
      expires_in: rotated.expiresInSec,
      scope: rotated.record.scopes.join(" "),
    },
  };
}

export function revokeMcpOAuthTokenWorkflow(rawToken: string): {
  revoked: boolean;
} {
  return { revoked: revokeMcpTokenByRawValue(rawToken) };
}

export function mintPersonalWorkspaceMcpTokenWorkflow(input: {
  workspaceId: string;
  userId: string;
  clientName?: string;
}) {
  const clientLabel = input.clientName?.trim() || "Cursor / Direct MCP Token";
  const clientId = `personal_${input.workspaceId.slice(0, 8)}`;
  const issued = issueMcpTokenPair({
    workspaceId: input.workspaceId,
    userId: input.userId,
    clientId,
    clientName: clientLabel,
    scopes: [...DEFAULT_MCP_SCOPES],
    accessTtlSec: PERSONAL_MCP_TOKEN_TTL_SEC,
    refreshTtlSec: PERSONAL_MCP_TOKEN_TTL_SEC,
  });

  appendAuditLogEntry({
    workspaceId: input.workspaceId,
    actor: `user:${input.userId}`,
    entityType: "mcp_token",
    entityId: issued.record.id,
    fromState: null,
    toState: "active",
    correlationId: getCorrelationId(),
  });

  return issued;
}

// ============================================================================
// MCP TOOL DEFINITIONS (3 Permission Tiers Enforced in Code)
// ============================================================================

export interface McpToolDescriptor {
  name: string;
  description: string;
  annotations: {
    title: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS_CATALOG: ReadonlyArray<McpToolDescriptor> = [
  // --- TIER 1: readOnlyHint: true ---
  {
    name: "get_my_brain",
    description:
      "Read the founder's 8 My Brain chapters (Identity, Voice v6 rules, Contrarian Beliefs, Story Vault, Pillars, Hard Guardrails, Markdown notes, and Performance Learning Loop).",
    annotations: {
      title: "Read My Brain",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        chapter: {
          type: "string",
          enum: [
            "all",
            "identity",
            "voice_v6",
            "beliefs",
            "stories",
            "pillars",
            "guardrails",
            "notes",
            "performance",
          ],
          default: "all",
        },
      },
    },
  },
  {
    name: "get_company_brand",
    description:
      "Read the optional Company Brand DNA (positioning, color hexes, elevator pitch, verified stats, and crawled pages).",
    annotations: {
      title: "Read Company Brand DNA",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "list_posts_and_calendar",
    description:
      "List workspace LinkedIn drafts, inert Planned calendar slots, Scheduled posts, and Published posts.",
    annotations: {
      title: "List Posts & Calendar",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["all", "draft", "planned", "scheduled", "published"],
          default: "all",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 15,
        },
      },
    },
  },
  {
    name: "get_linkedin_analytics",
    description:
      "Read synced LinkedIn reach KPIs, format breakdown, and top-performing outlier posts across 7d, 30d, or 90d.",
    annotations: {
      title: "Read LinkedIn Analytics",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["7d", "30d", "90d"],
          default: "30d",
        },
      },
    },
  },

  // --- TIER 2: draftWrite (Safe non-destructive creation & planning) ---
  {
    name: "create_post_draft",
    description:
      "Create a grounded LinkedIn draft using the 6-layer Post Assembly Engine, deterministic anti-slop linter, and optional Native 4:5 visual or PDF carousel. Never publishes automatically.",
    annotations: {
      title: "Create Grounded Post Draft",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["topic"],
      properties: {
        postType: {
          type: "string",
          enum: ["story", "contrarian", "howto", "win", "bts"],
          default: "story",
        },
        topic: { type: "string", description: "Core thesis, call moment, or topic" },
        proof: {
          type: "string",
          description: "Concrete metric, anecdote, or proof point",
        },
        brandBlend: {
          type: "boolean",
          default: false,
          description: "Set true only if user wants to mention their Company Brand",
        },
        visualFormat: {
          type: "string",
          enum: ["auto", "single", "pdf_deck", "none"],
          default: "single",
        },
      },
    },
  },
  {
    name: "update_post_draft",
    description:
      "Update the caption or first comment of an existing Draft or Planned post with automatic anti-slop & 50ch mobile fold hygiene.",
    annotations: {
      title: "Update Post Draft",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["postId", "bodyText"],
      properties: {
        postId: { type: "string" },
        bodyText: { type: "string" },
        firstCommentText: { type: "string" },
      },
    },
  },
  {
    name: "plan_calendar_slot",
    description:
      "Add a safe, inert Planned idea slot onto the workspace calendar. Planned slots never publish to LinkedIn until explicitly confirmed.",
    annotations: {
      title: "Plan Inert Calendar Slot",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["dateIso", "titleOrBody"],
      properties: {
        dateIso: { type: "string", description: "YYYY-MM-DD local date" },
        titleOrBody: { type: "string" },
        visualFormat: {
          type: "string",
          enum: ["none", "single", "pdf_deck"],
          default: "single",
        },
      },
    },
  },

  // --- TIER 3: destructiveHint: true (Requires explicit confirmed: true) ---
  {
    name: "schedule_or_publish_post",
    description:
      "DESTRUCTIVE / LIVE EXTERNAL ACTION: Schedules a post for live LinkedIn publishing or publishes immediately via bundle.social. Requires explicit user confirmation (`confirmed: true`).",
    annotations: {
      title: "Schedule or Publish Post to LinkedIn",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      required: ["postId", "confirmed"],
      properties: {
        postId: { type: "string" },
        mode: {
          type: "string",
          enum: ["schedule", "publish_now"],
          default: "schedule",
        },
        dateIso: { type: "string", description: "YYYY-MM-DD when mode=schedule" },
        localTime24h: {
          type: "string",
          default: "09:30",
          description: "HH:MM in workspace timezone",
        },
        confirmed: {
          type: "boolean",
          description:
            "MUST be true only after the human user explicitly confirms publishing or scheduling.",
        },
      },
    },
  },
  {
    name: "delete_post_draft",
    description:
      "DESTRUCTIVE ACTION: Permanently removes a post draft or planned slot from the workspace. Requires explicit user confirmation (`confirmed: true`).",
    annotations: {
      title: "Delete Post Draft",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["postId", "confirmed"],
      properties: {
        postId: { type: "string" },
        confirmed: {
          type: "boolean",
          description:
            "MUST be true only after the human user explicitly confirms deletion.",
        },
      },
    },
  },
];

function jsonToolContent(payload: unknown, isError = false) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent:
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>)
        : { value: payload },
    isError,
  };
}

function hasScope(token: McpTokenRecord, required: McpScope): boolean {
  return token.scopes.includes(required);
}

async function executeMcpToolCall(input: {
  token: McpTokenRecord;
  toolName: string;
  rawArgs: unknown;
}) {
  const { token, toolName, rawArgs } = input;
  const workspaceId = token.workspaceId;
  const actor = `mcp:${token.clientId}`;
  const ws = getOrCreateWorkspaceCoreState({
    workspaceId,
    ownerUserId: token.userId || workspaceId,
    fullName: "Founder",
  });

  switch (toolName) {
    case "get_my_brain": {
      if (!hasScope(token, "mcp:read")) {
        return jsonToolContent({ error: "insufficient_scope", required: "mcp:read" }, true);
      }
      const args = McpGetMyBrainArgsSchema.parse(rawArgs ?? {});
      const b = ws.brain;
      if (args.chapter !== "all") {
        const subset: Record<string, unknown> = {
          identity: {
            displayName: b.displayName,
            headline: b.headline,
            archetype: b.archetype,
            bio: b.bio,
            credentials: b.credentials,
            activeGoals: b.activeGoals,
          },
          voice_v6: {
            cadence: b.cadence,
            exemplar1: b.exemplar1,
            exemplar2: b.exemplar2,
            naturalIdioms: b.naturalIdioms,
          },
          beliefs: {
            contrarianTakes: b.contrarianTakes,
            operatingPrinciples: b.operatingPrinciples,
          },
          stories: b.stories,
          pillars: b.pillars,
          guardrails: {
            hardRules: b.hardRules,
            bannedPhrases: b.bannedPhrases,
          },
          notes: b.memoryFiles,
          performance: b.performanceMemory ?? null,
        };
        return jsonToolContent({
          workspaceId,
          chapter: args.chapter,
          data: subset[args.chapter] ?? null,
        });
      }
      return jsonToolContent({
        workspaceId,
        displayName: b.displayName,
        headline: b.headline,
        archetype: b.archetype,
        bio: b.bio,
        activeGoals: b.activeGoals,
        stories: b.stories,
        contrarianTakes: b.contrarianTakes,
        pillars: b.pillars,
        bannedPhrases: b.bannedPhrases,
        performanceMemory: b.performanceMemory ?? null,
      });
    }

    case "get_company_brand": {
      if (!hasScope(token, "mcp:read")) {
        return jsonToolContent({ error: "insufficient_scope", required: "mcp:read" }, true);
      }
      McpGetCompanyBrandArgsSchema.parse(rawArgs ?? {});
      return jsonToolContent({
        workspaceId,
        companyBrandEnabled: ws.brand.companyBrandEnabled,
        brandName: ws.brand.brandName,
        websiteUrl: ws.brand.websiteUrl,
        primaryHex: ws.brand.primaryHex,
        categoryOneLiner: ws.brand.categoryOneLiner,
        elevatorPitch: ws.brand.elevatorPitch,
        verifiedStats: ws.brand.verifiedStats,
        crawledPages: ws.brand.crawledPages,
      });
    }

    case "list_posts_and_calendar": {
      if (!hasScope(token, "mcp:read")) {
        return jsonToolContent({ error: "insufficient_scope", required: "mcp:read" }, true);
      }
      const args = McpListPostsAndCalendarArgsSchema.parse(rawArgs ?? {});
      const allPosts = getOrCreateWorkspacePosts(workspaceId);
      const filtered = allPosts
        .filter((p) => (args.status === "all" ? true : p.status === args.status))
        .slice(0, args.limit)
        .map((p) => ({
          id: p.id,
          status: p.status,
          topic: p.topic,
          hook: (p.bodyText.split("\n")[0] ?? "").slice(0, 120),
          bodyText: p.bodyText,
          visualFormat: p.visualFormat,
          visualStatus: p.visualStatus,
          calendarDateIso: p.calendarDateIso ?? null,
          scheduledForIso: p.scheduledForIso,
          antiSlopClean: true,
          version: p.version,
        }));
      return jsonToolContent({
        workspaceId,
        timezone: ws.timezone,
        count: filtered.length,
        posts: filtered,
      });
    }

    case "get_linkedin_analytics": {
      if (!hasScope(token, "mcp:read")) {
        return jsonToolContent({ error: "insufficient_scope", required: "mcp:read" }, true);
      }
      const args = McpGetLinkedInAnalyticsArgsSchema.parse(rawArgs ?? {});
      const analytics = getOrCreateWorkspaceAnalyticsState(workspaceId);
      const rangeData = analytics.ranges[args.range];
      return jsonToolContent({
        workspaceId,
        range: args.range,
        kpis: rangeData.kpis,
        peakLabel: rangeData.peakLabel,
        formatBreakdown: analytics.formatBreakdown,
        topPatternInsight: analytics.topPatternInsight,
        topPosts: analytics.posts.slice(0, 8),
        performanceMemory: ws.brain.performanceMemory ?? null,
      });
    }

    case "create_post_draft": {
      if (!hasScope(token, "mcp:draft")) {
        return jsonToolContent({ error: "insufficient_scope", required: "mcp:draft" }, true);
      }
      const args = McpCreatePostDraftArgsSchema.parse(rawArgs ?? {});
      const created = await runPostGenerateWorkflow({
        workspaceId,
        postType: args.postType,
        topic: args.topic,
        proof: args.proof,
        voiceStyleId: ws.activeStyleId,
        brandBlend: args.brandBlend,
        requestedVisualFormat: args.visualFormat,
      });

      const tagged = updateWorkspacePostById(workspaceId, created.id, (draft) => {
        draft.sourceKind = "mcp";
      });
      const finalPost = tagged ?? created;

      appendAuditLogEntry({
        workspaceId,
        actor,
        entityType: "post",
        entityId: finalPost.id,
        fromState: null,
        toState: "draft",
        correlationId: getCorrelationId(),
      });

      return jsonToolContent({
        created: true,
        postId: finalPost.id,
        status: finalPost.status,
        bodyText: finalPost.bodyText,
        firstCommentText: finalPost.firstCommentText,
        visualFormat: finalPost.visualFormat,
        visualStatus: finalPost.visualStatus,
      });
    }

    case "update_post_draft": {
      if (!hasScope(token, "mcp:draft")) {
        return jsonToolContent({ error: "insufficient_scope", required: "mcp:draft" }, true);
      }
      const args = McpUpdatePostDraftArgsSchema.parse(rawArgs ?? {});
      const existing = getOrCreateWorkspacePosts(workspaceId).find(
        (p) => p.id === args.postId
      );
      if (!existing) {
        return jsonToolContent(
          { error: "POST_NOT_FOUND", message: `No post found with id ${args.postId}` },
          true
        );
      }
      if (existing.status === "published" || existing.status === "publishing") {
        return jsonToolContent(
          {
            error: "IMMUTABLE_PUBLISHED_POST",
            message: "Cannot overwrite an already published LinkedIn post.",
          },
          true
        );
      }

      const cleaned = inspectAndCleanCaption(args.bodyText, {
        extraBannedPhrases: ws.brain.bannedPhrases,
      });

      const updated = updateWorkspacePostById(workspaceId, existing.id, (draft) => {
        draft.bodyText = cleaned.cleanedBody;
        if (args.firstCommentText !== undefined) {
          draft.firstCommentText = args.firstCommentText;
          draft.autoFirstComment = args.firstCommentText.trim().length > 0;
        } else if (cleaned.suggestedFirstComment && !draft.firstCommentText) {
          draft.firstCommentText = cleaned.suggestedFirstComment;
          draft.autoFirstComment = true;
        }
        draft.version += 1;
      });

      appendAuditLogEntry({
        workspaceId,
        actor,
        entityType: "post",
        entityId: existing.id,
        fromState: existing.status,
        toState: existing.status,
        correlationId: getCorrelationId(),
      });

      return jsonToolContent({
        updated: true,
        postId: existing.id,
        status: updated?.status ?? existing.status,
        bodyText: updated?.bodyText ?? cleaned.cleanedBody,
        antiSlopClean: cleaned.antiSlopClean,
        version: updated?.version ?? existing.version + 1,
      });
    }

    case "plan_calendar_slot": {
      if (!hasScope(token, "mcp:draft")) {
        return jsonToolContent({ error: "insufficient_scope", required: "mcp:draft" }, true);
      }
      const args = McpPlanCalendarSlotArgsSchema.parse(rawArgs ?? {});
      const cleaned = inspectAndCleanCaption(args.titleOrBody, {
        extraBannedPhrases: ws.brain.bannedPhrases,
      });
      const postId = randomUUID();
      const nowIso = new Date().toISOString();
      const activeStyle =
        ws.styles.find((s) => s.id === ws.activeStyleId) ?? ws.styles[0];

      const plannedPost: WorkspacePostRecord = {
        id: postId,
        workspaceId,
        status: "planned",
        statusLabel: "Planned · Idea slot",
        sourceKind: "mcp",
        postType: "story",
        topic: (cleaned.cleanedBody.split("\n")[0] ?? args.titleOrBody).slice(0, 100),
        proof: "",
        voiceStyleId: activeStyle?.id ?? "own",
        voiceName: activeStyle?.name ?? "My own voice",
        brandBlendUsed: false,
        bodyText:
          cleaned.cleanedBody.length >= 40
            ? cleaned.cleanedBody
            : `${cleaned.cleanedBody}\n\n1. Anchor in one real conversation or metric.\n2. Keep mobile paragraphs under 2 lines.\n3. Close cleanly without engagement bait.`,
        firstCommentText: cleaned.suggestedFirstComment ?? "",
        autoFirstComment: Boolean(cleaned.suggestedFirstComment),
        scheduledForIso: null,
        calendarDateIso: args.dateIso,
        calendarTimeLabel: "Idea slot",
        calendarHour: 10,
        visualFormat: args.visualFormat,
        visualStatus: args.visualFormat === "none" ? "none" : "queued",
        visualSpec: null,
        visualConceptLabel:
          args.visualFormat === "none"
            ? "Text-only post"
            : "Planned visual slot",
        customArtDirection: "",
        uploadedMediaDataUrl: null,
        finalAssetR2Key: null,
        qcScore: null,
        version: 1,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      prependWorkspacePost(workspaceId, plannedPost);
      if (args.visualFormat !== "none") {
        await runVisualGenerateWorkflow({
          workspaceId,
          postId,
          requestedFormat: args.visualFormat,
        });
      }
      recomputeWorkspaceScheduledCount(workspaceId);

      appendAuditLogEntry({
        workspaceId,
        actor,
        entityType: "post",
        entityId: postId,
        fromState: "draft",
        toState: "planned",
        correlationId: getCorrelationId(),
      });

      return jsonToolContent({
        planned: true,
        postId,
        status: "planned",
        inertGuarantee:
          "Planned slots are strictly inert and will NEVER publish automatically.",
        calendarDateIso: args.dateIso,
      });
    }

    case "schedule_or_publish_post": {
      const args = McpScheduleOrPublishPostArgsSchema.parse(rawArgs ?? {});
      // Hard Destructive Safety Gate: require explicit confirmed === true
      if (args.confirmed !== true) {
        return jsonToolContent(
          {
            error: "CONFIRMATION_REQUIRED",
            destructiveHint: true,
            message:
              "Safety gate: Live LinkedIn scheduling or publishing requires explicit human confirmation. Show the user the exact post caption and schedule time first, then call schedule_or_publish_post again with confirmed: true only after they say yes.",
          },
          true
        );
      }
      if (!hasScope(token, "mcp:publish")) {
        return jsonToolContent(
          { error: "insufficient_scope", required: "mcp:publish" },
          true
        );
      }

      const existing = getOrCreateWorkspacePosts(workspaceId).find(
        (p) => p.id === args.postId
      );
      if (!existing) {
        return jsonToolContent(
          { error: "POST_NOT_FOUND", message: `No post found with id ${args.postId}` },
          true
        );
      }

      if (existing.status === "published") {
        return jsonToolContent({
          published: true,
          deduplicated: true,
          postId: existing.id,
          externalPostId: existing.externalPostId ?? null,
        });
      }

      let readyVersion = existing.version;
      if (existing.status !== "scheduled") {
        const toScheduled = transitionPostStatus({
          postId: existing.id,
          workspaceId,
          currentStatus: existing.status,
          nextStatus: "scheduled",
          currentVersion: existing.version,
          expectedVersion: existing.version,
          actor,
          correlationId: getCorrelationId(),
        });
        readyVersion = toScheduled.nextVersion;
      }

      if (args.mode === "publish_now") {
        const nowIso = new Date().toISOString();
        updateWorkspacePostById(workspaceId, existing.id, (draft) => {
          draft.status = "scheduled";
          draft.scheduledForIso = nowIso;
          draft.version = readyVersion;
        });

        const pubResult = await runPublishScheduledPostWorkflow({
          workspaceId,
          postId: existing.id,
          expectedVersion: readyVersion,
          idempotencyKey: `mcp_publish_now:${workspaceId}:${existing.id}:v${readyVersion}`,
          firstCommentDelayMs: 0,
          correlationId: getCorrelationId(),
        });

        appendAuditLogEntry({
          workspaceId,
          actor,
          entityType: "post",
          entityId: existing.id,
          fromState: existing.status,
          toState: "published",
          correlationId: getCorrelationId(),
        });

        return jsonToolContent({
          mode: "publish_now",
          ...pubResult,
        });
      }

      const targetDate =
        args.dateIso ??
        existing.calendarDateIso ??
        new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      const scheduledIso = buildScheduledUtcIso(
        targetDate,
        args.localTime24h,
        ws.timezone
      );
      const parsedHour = Number.parseInt(
        args.localTime24h.split(":")[0] ?? "9",
        10
      );

      updateWorkspacePostById(workspaceId, existing.id, (draft) => {
        draft.status = "scheduled";
        draft.statusLabel = `Scheduled · ${targetDate} ${args.localTime24h}`;
        draft.scheduledForIso = scheduledIso;
        draft.calendarDateIso = targetDate;
        draft.calendarTimeLabel = format24hTo12hLabel(args.localTime24h);
        draft.calendarHour = Number.isFinite(parsedHour) ? parsedHour : 9;
        draft.version = readyVersion;
      });
      recomputeWorkspaceScheduledCount(workspaceId);

      const idempotencyKey = `mcp_schedule:${workspaceId}:${existing.id}:${scheduledIso}`;
      await getProviders().jobQueue.enqueue(
        TASK_IDS.publishSchedulePost,
        {
          workspaceId,
          id: existing.id,
          expectedVersion: readyVersion,
          idempotencyKey,
          correlationId: getCorrelationId(),
        },
        {
          idempotencyKey,
          delayUntil: new Date(scheduledIso),
        }
      );

      appendAuditLogEntry({
        workspaceId,
        actor,
        entityType: "post",
        entityId: existing.id,
        fromState: existing.status,
        toState: "scheduled",
        correlationId: getCorrelationId(),
      });

      return jsonToolContent({
        mode: "schedule",
        scheduled: true,
        postId: existing.id,
        scheduledForIso: scheduledIso,
        timezone: ws.timezone,
      });
    }

    case "delete_post_draft": {
      const args = McpDeletePostDraftArgsSchema.parse(rawArgs ?? {});
      if (args.confirmed !== true) {
        return jsonToolContent(
          {
            error: "CONFIRMATION_REQUIRED",
            destructiveHint: true,
            message:
              "Safety gate: Deleting a post draft requires explicit human confirmation. Ask the user first, then call delete_post_draft again with confirmed: true.",
          },
          true
        );
      }
      if (!hasScope(token, "mcp:publish")) {
        return jsonToolContent(
          { error: "insufficient_scope", required: "mcp:publish" },
          true
        );
      }

      const existing = getOrCreateWorkspacePosts(workspaceId).find(
        (p) => p.id === args.postId
      );
      if (!existing) {
        return jsonToolContent(
          { error: "POST_NOT_FOUND", message: `No post found with id ${args.postId}` },
          true
        );
      }

      deleteWorkspacePostById(workspaceId, args.postId);
      recomputeWorkspaceScheduledCount(workspaceId);

      appendAuditLogEntry({
        workspaceId,
        actor,
        entityType: "post",
        entityId: args.postId,
        fromState: existing.status,
        toState: "deleted",
        correlationId: getCorrelationId(),
      });

      return jsonToolContent({
        deleted: true,
        postId: args.postId,
      });
    }

    default:
      return null;
  }
}

export interface McpJsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export async function handleMcpJsonRpcRequest(input: {
  token: McpTokenRecord;
  rawBody: unknown;
}): Promise<
  | { kind: "notification" }
  | { kind: "response"; body: McpJsonRpcResponse }
> {
  const parsed = McpJsonRpcRequestSchema.safeParse(input.rawBody);
  if (!parsed.success) {
    return {
      kind: "response",
      body: {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32600,
          message: "Invalid JSON-RPC 2.0 request payload",
        },
      },
    };
  }

  const req = parsed.data;
  const isNotification = req.id === undefined;
  const id = req.id ?? null;

  if (req.method === "notifications/initialized" || isNotification) {
    return { kind: "notification" };
  }

  switch (req.method) {
    case "initialize":
      return {
        kind: "response",
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: negotiateMcpProtocolVersion(
              req.params?.protocolVersion
            ),
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false },
            },
            serverInfo: {
              name: "brandtopost-mcp",
              version: "1.0.0",
            },
            instructions:
              "BrandToPost Remote MCP Server. Read My Brain & Brand DNA first, create grounded anti-slop drafts or Planned slots safely, and NEVER call schedule_or_publish_post or delete_post_draft with confirmed=true without explicit user approval.",
          },
        },
      };

    case "ping":
      return {
        kind: "response",
        body: {
          jsonrpc: "2.0",
          id,
          result: {},
        },
      };

    case "tools/list":
      return {
        kind: "response",
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            tools: MCP_TOOLS_CATALOG,
          },
        },
      };

    case "resources/list":
      return {
        kind: "response",
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            resources: [
              {
                uri: "brandtopost://brain/summary",
                name: "My Brain Voice & Story Summary",
                mimeType: "application/json",
              },
              {
                uri: "brandtopost://brand/dna",
                name: "Company Brand DNA",
                mimeType: "application/json",
              },
            ],
          },
        },
      };

    case "resources/read": {
      const uri =
        typeof req.params?.uri === "string"
          ? req.params.uri
          : "brandtopost://brain/summary";
      const ws = getOrCreateWorkspaceCoreState({
        workspaceId: input.token.workspaceId,
        ownerUserId: input.token.userId || input.token.workspaceId,
        fullName: "Founder",
      });
      const payload =
        uri === "brandtopost://brand/dna" ? ws.brand : ws.brain;
      return {
        kind: "response",
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: "application/json",
                text: JSON.stringify(payload, null, 2),
              },
            ],
          },
        },
      };
    }

    case "tools/call": {
      const toolName =
        typeof req.params?.name === "string" ? req.params.name : "";
      const rawArgs = req.params?.arguments ?? {};
      try {
        const toolResult = await executeMcpToolCall({
          token: input.token,
          toolName,
          rawArgs,
        });
        if (!toolResult) {
          return {
            kind: "response",
            body: {
              jsonrpc: "2.0",
              id,
              error: {
                code: -32601,
                message: `Unknown MCP tool: ${toolName}`,
              },
            },
          };
        }
        return {
          kind: "response",
          body: {
            jsonrpc: "2.0",
            id,
            result: toolResult,
          },
        };
      } catch (err) {
        return {
          kind: "response",
          body: {
            jsonrpc: "2.0",
            id,
            result: jsonToolContent(
              {
                error: "INVALID_TOOL_ARGUMENTS",
                message:
                  err instanceof Error ? err.message : "Tool execution error",
              },
              true
            ),
          },
        };
      }
    }

    default:
      return {
        kind: "response",
        body: {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32601,
            message: `Method not found: ${req.method}`,
          },
        },
      };
  }
}
