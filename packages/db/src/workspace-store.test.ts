import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  getOrCreateOnboardingState,
  updateOnboardingState,
} from "./onboarding-store";
import {
  isPopulatedBrandDna,
  mergeLiveWorkspaceSnapshots,
  mergeWorkspacePosts,
  sanitizeLegacyDummySnapshot,
  type LivePersistedWorkspaceSnapshot,
} from "./postgres-sync";
import type { WorkspacePostRecord } from "./posts-store";
import {
  getExistingWorkspaceCoreState,
  getOrCreateWorkspaceCoreState,
  updateWorkspaceCoreState,
} from "./workspace-store";

describe("Phase 2 WorkspaceCoreState store", () => {
  it("creates rich default Brain, Brand DNA, and Writing Styles state", () => {
    const workspaceId = `ws_phase2_${randomUUID()}`;
    expect(getExistingWorkspaceCoreState(workspaceId)).toBeUndefined();

    const state = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_1",
      fullName: "Arjun Mehta",
    });

    expect(state.workspaceId).toBe(workspaceId);
    expect(state.version).toBe(1);
    expect(state.brain.displayName).toBe("Arjun Mehta");
    expect(state.brain.stories.length).toBeGreaterThanOrEqual(5);
    expect(state.brain.hardRules.length).toBe(8);
    expect(Object.keys(state.brain.memoryFiles).length).toBeGreaterThanOrEqual(
      6
    );
    expect(state.brand.companyBrandEnabled).toBe(true);
    expect(state.brand.primaryHex).toBe("#134E8E");
    expect(state.styles.some((s) => s.id === "own")).toBe(true);
    expect(state.styles.filter((s) => s.type === "Vault").length).toBe(4);
  });

  it("inherits Onboarding preferences, Personal-Only mode, and cloned creator styles", () => {
    const workspaceId = `ws_phase2_inherit_${randomUUID()}`;
    getOrCreateOnboardingState({
      workspaceId,
      ownerUserId: "user_2",
      fullName: "Maya Lin",
    });

    updateOnboardingState(workspaceId, (draft) => {
      draft.hasCompanyBrand = false;
      draft.primaryHex = "#1B4332";
      draft.selectedGoals = ["Inbound consulting retainers"];
      draft.selectedVoiceId = "custom_sahil_bloom";
      draft.clonedStyles.push({
        id: "custom_sahil_bloom",
        workspaceId,
        name: "Sahil Bloom",
        initials: "SB",
        avatarBg: "#134E8E",
        avatarUrl: "https://i.pravatar.cc/120?img=52",
        shortTag: "Added via link ✓",
        niche: "Founder Systems",
        status: "ready",
        styleMode: "storyteller",
        sourceUrl: "https://www.linkedin.com/in/sahil-bloom",
      });
    });

    const ws = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_2",
      fullName: "Maya Lin",
    });

    expect(ws.brand.companyBrandEnabled).toBe(false);
    expect(ws.brand.primaryHex).toBe("#1B4332");
    expect(ws.brain.activeGoals).toEqual(["Inbound consulting retainers"]);
    expect(ws.activeStyleId).toBe("custom_sahil_bloom");
    expect(
      ws.styles.some(
        (s) => s.id === "custom_sahil_bloom" && s.type === "Custom"
      )
    ).toBe(true);
  });

  it("increments version cleanly on mutations and isolates clones", () => {
    const workspaceId = `ws_phase2_mutate_${randomUUID()}`;
    const initial = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_3",
      fullName: "Arjun Mehta",
    });

    const updated = updateWorkspaceCoreState(workspaceId, (draft) => {
      draft.brand.logoSvgR2Key = `workspaces/${workspaceId}/brand/logo.svg`;
      draft.draftPrefill = {
        postType: "story",
        topic: "Cut onboarding fields from 12 to 3",
        proof: "+44% activation",
      };
    });

    expect(updated.version).toBe(initial.version + 1);
    expect(updated.brand.logoSvgR2Key).toBe(
      `workspaces/${workspaceId}/brand/logo.svg`
    );
    expect(updated.draftPrefill?.proof).toBe("+44% activation");
  });

  it("scrubs built-in dummy Vault voice archetypes on liveCleanV3 snapshot migration while keeping cloned creators", () => {
    const workspaceId = `ws_phase2_liveclean_${randomUUID()}`;
    const ws = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_4",
      fullName: "Garvit Bansal",
    });
    ws.styles.push({
      id: "creator_sahilbloom",
      name: "Sahil Bloom",
      initials: "SB",
      avatarBg: "#134E8E",
      avatarUrl: "",
      tag: "Cloned · Founder Systems",
      type: "Custom",
      status: "ready",
      sourceMeta: "linkedin.com/in/sahilbloom · 24 posts analysed",
      stats: {
        avgChars: "940",
        oneLine: "42%",
        hookMax: "12w",
        clean: "Yes",
      },
      hooks: ["The quiet compounding rule nobody teaches."],
      rhythm: ["Short punchy openings"],
      banned: ["synergy"],
      moves: [{ label: "Hook", desc: "Counter-intuitive one-liner" }],
      samplePost: "Real sample",
    });
    ws.activeStyleId = "blunt";

    const cleaned = sanitizeLegacyDummySnapshot(workspaceId, {
      savedAtMs: 1000,
      liveCleanV2: true,
      core: ws,
    });

    expect(cleaned.liveCleanV3).toBe(true);
    const cleanedStyles = cleaned.core?.styles ?? [];
    expect(cleanedStyles.some((s) => s.type === "Vault")).toBe(false);
    expect(cleanedStyles.some((s) => s.id === "blunt")).toBe(false);
    expect(cleanedStyles.some((s) => s.id === "contrarian")).toBe(false);
    expect(cleanedStyles.some((s) => s.id === "playbook")).toBe(false);
    expect(cleanedStyles.some((s) => s.id === "story")).toBe(false);
    expect(cleanedStyles.map((s) => s.id)).toEqual([
      "own",
      "creator_sahilbloom",
    ]);
    expect(cleaned.core?.activeStyleId).toBe("creator_sahilbloom");
  });

  it("mergeWorkspacePosts preserves local newly generated posts, resolves higher version, and respects deletedIds", () => {
    const basePost = (
      id: string,
      version: number,
      createdAtIso: string,
      topic: string
    ): WorkspacePostRecord => ({
      id,
      workspaceId: "ws_1",
      status: "draft",
      statusLabel: "Draft",
      sourceKind: "guided",
      postType: "story",
      topic,
      proof: "",
      voiceStyleId: "own",
      voiceName: "My own voice",
      brandBlendUsed: true,
      bodyText: "Post body text here.",
      firstCommentText: "",
      autoFirstComment: false,
      scheduledForIso: null,
      visualFormat: "single",
      visualStatus: "ready",
      visualSpec: null,
      visualConceptLabel: "AI Visual",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: version > 1 ? `workspaces/ws_1/posts/${id}/v${version}/final.png` : null,
      qcScore: 9,
      version,
      createdAtIso,
      updatedAtIso: createdAtIso,
    });

    const localNew = basePost("post_new_local", 2, "2026-12-08T09:10:00.000Z", "New local post");
    const localOlder = basePost("post_shared", 3, "2026-12-08T08:00:00.000Z", "Local updated");
    const remoteSharedOlder = basePost("post_shared", 1, "2026-12-08T08:00:00.000Z", "Remote stale");
    const remoteOther = basePost("post_remote_only", 1, "2026-12-08T09:05:00.000Z", "Remote concurrent post");
    const remoteDeleted = basePost("post_deleted", 1, "2026-12-08T07:00:00.000Z", "Should stay deleted");

    const merged = mergeWorkspacePosts(
      [localNew, localOlder],
      [remoteSharedOlder, remoteOther, remoteDeleted],
      new Set(["post_deleted"])
    );

    expect(merged.map((p) => p.id)).toEqual([
      "post_new_local",
      "post_remote_only",
      "post_shared",
    ]);
    expect(merged.find((p) => p.id === "post_shared")?.version).toBe(3);
  });

  it("mergeLiveWorkspaceSnapshots preserves remote brand, onboarding, voice/team, and ledgers on cold partial billing updates", () => {
    const workspaceId = `ws_merge_${randomUUID()}`;
    const ob = getOrCreateOnboardingState({
      workspaceId,
      ownerUserId: "user_real_1",
      fullName: "Design Business",
    });
    ob.onboardingCompleted = true;
    ob.onboardingStep = 8;
    ob.hasCompanyBrand = true;
    ob.websiteUrl = "https://weareminim.com";
    ob.brandName = "MINIM";
    ob.siteCrawlStatus = "ready";

    const core = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_real_1",
      fullName: "Design Business",
    });
    core.brand.companyBrandEnabled = true;
    core.brand.brandName = "MINIM";
    core.brand.websiteUrl = "https://weareminim.com";
    core.brand.crawlStatus = "ready";
    core.brand.primaryHex = "#000000";

    const remoteSnap: LivePersistedWorkspaceSnapshot = {
      savedAtMs: 1000,
      liveCleanV2: true,
      liveCleanV3: true,
      userEmail: "designbusiness27@gmail.com",
      userFullName: "Design Business",
      onboarding: ob,
      core,
      posts: [],
      usageLedger: [
        {
          id: "ul_1",
          workspaceId,
          periodMonth: "2026-12",
          metric: "visual_generated",
          quantity: 5,
          idempotencyKey: "vis_5",
          createdAtIso: "2026-12-08T10:00:00.000Z",
        },
      ],
      auditLogs: [
        {
          id: "audit_remote_1",
          workspaceId,
          actor: "user:1",
          entityType: "brand",
          entityId: workspaceId,
          fromState: "idle",
          toState: "ready",
          correlationId: "corr_1",
          createdAtIso: "2026-12-08T10:05:00.000Z",
        },
      ],
      publicLinks: [
        {
          id: "link_1",
          workspaceId,
          tokenHash: "hash_1",
          rawTokenPreview: "tok",
          kind: "exec_voice",
          targetId: workspaceId,
          recipientName: "CEO",
          senderName: "Founder",
          prompts: ["Story?"],
          expiresAtIso: "2026-12-10T00:00:00.000Z",
          usedAtIso: null,
          createdAtIso: "2026-12-08T09:00:00.000Z",
        },
      ],
      mcpTokens: [
        {
          id: "tok_1",
          workspaceId,
          userId: "user_real_1",
          clientId: "cli_1",
          clientName: "Claude",
          accessTokenHash: "acc_1",
          refreshTokenHash: "ref_1",
          scopes: ["mcp:read"],
          accessExpiresAtIso: "2027-01-01T00:00:00.000Z",
          refreshExpiresAtIso: "2027-02-01T00:00:00.000Z",
          lastUsedAtIso: null,
          revokedAtIso: null,
          createdAtIso: "2026-12-08T09:00:00.000Z",
        },
      ],
      voiceTeam: {
        workspaceId,
        recordings: [
          {
            id: "rec_1",
            workspaceId,
            mode: "browser_self",
            title: "Customer win",
            speaker: "Design Business",
            source: "mic",
            prompts: ["What happened?"],
            durationSec: 95,
            durationLabel: "1m 35s",
            status: "completed",
            callAttemptNum: 1,
            audioR2Key: null,
            transcript: "Real customer win transcript",
            angles: [],
            linkedPostId: null,
            previewCancelUrl: null,
            createdAtIso: "2026-12-08T09:30:00.000Z",
          },
        ],
        callSchedule: {
          workspaceId,
          enabled: false,
          phoneE164: "",
          phoneVerified: false,
          tcpaConsented: false,
          localCallTime: "09:00",
          activeDays: [1, 2, 3, 4, 5],
          retryDelayMins: 15,
          localPublishTime: "10:00",
          publishMode: "email_preview_15m",
          autoVisual: true,
          nextCallAtIso: null,
          callAttemptsToday: 0,
          callMinutesUsedThisMonth: 0,
          callMinutesLimit: 10,
          lastCallBanner: null,
          consents: [],
          verifications: [],
          version: 1,
          updatedAtIso: "2026-12-08T09:00:00.000Z",
        },
        teamMembers: [],
        activeCampaign: {
          id: "camp_1",
          workspaceId,
          masterUpdate: "",
          campaignShareToken: "tok",
          drafts: [],
          createdAtIso: "2026-12-08T09:00:00.000Z",
        },
      },
    };

    const coldPartialLocal: LivePersistedWorkspaceSnapshot = {
      savedAtMs: 2000,
      liveCleanV2: true,
      liveCleanV3: true,
      billing: {
        workspaceId,
        plan: "pro",
        stripeCustomerId: "cus_test_1",
        stripeSubscriptionId: "sub_test_1",
        monthlyVisualsLimit: 20,
        monthlyCallMinutesLimit: 60,
        baselineVisualsUsed: 0,
        baselineCallSecondsUsed: 0,
        updatedAtIso: "2026-12-08T15:20:40.481Z",
      },
      voiceTeam: {
        ...structuredClone(remoteSnap.voiceTeam!),
        recordings: [],
        callSchedule: {
          ...structuredClone(remoteSnap.voiceTeam!.callSchedule),
          callMinutesLimit: 60,
        },
      },
      usageLedger: [],
      auditLogs: [
        {
          id: "audit_local_stripe",
          workspaceId,
          actor: "webhook:stripe",
          entityType: "workspace_plan",
          entityId: workspaceId,
          fromState: "free",
          toState: "pro",
          correlationId: "corr_2",
          createdAtIso: "2026-12-08T15:20:40.481Z",
        },
      ],
      publicLinks: [],
      mcpClients: [],
      mcpAuthCodes: [],
      mcpTokens: [],
    };

    const merged = mergeLiveWorkspaceSnapshots(coldPartialLocal, remoteSnap, undefined, {
      wasLocalHydrated: false,
    });

    expect(merged.billing?.plan).toBe("pro");
    expect(merged.userEmail).toBe("designbusiness27@gmail.com");
    expect(merged.userFullName).toBe("Design Business");
    expect(merged.onboarding?.brandName).toBe("MINIM");
    expect(merged.core?.brand.brandName).toBe("MINIM");
    expect(merged.core?.brand.websiteUrl).toBe("https://weareminim.com");
    expect(merged.core?.brain.displayName).toBe("Design Business");
    expect(merged.voiceTeam?.recordings).toHaveLength(1);
    expect(merged.voiceTeam?.callSchedule.callMinutesLimit).toBe(60);
    expect(merged.usageLedger).toHaveLength(1);
    expect(merged.auditLogs?.map((a) => a.id)).toEqual([
      "audit_local_stripe",
      "audit_remote_1",
    ]);
    expect(merged.publicLinks).toHaveLength(1);
    expect(merged.mcpTokens).toHaveLength(1);

    // Also verifies blank cold core does not wipe populated remote brand or real name,
    // whereas intentional companyBrandEnabled=false toggle on populated brand is kept.
    const blankCore = getOrCreateWorkspaceCoreState({
      workspaceId: `ws_blank_${randomUUID()}`,
      ownerUserId: "user_real_1",
      fullName: "Founder",
    });
    blankCore.brain.headline = "";
    blankCore.brain.bio = "";
    blankCore.brand = {
      companyBrandEnabled: true,
      brandName: "",
      websiteUrl: "",
      crawlStatus: "idle",
      lastSyncedAtIso: null,
      primaryHex: "#134E8E",
      logoSvgR2Key: null,
      logoDataUrl: null,
      categoryOneLiner: "",
      whyNow: "",
      elevatorPitch: "",
      foundingOrigin: "",
      crawledPages: [],
      softCtas: "",
      firstCommentCtas: "",
      verifiedStats: [],
      brandDocs: {},
    };
    expect(isPopulatedBrandDna(blankCore.brand)).toBe(false);
    expect(isPopulatedBrandDna(core.brand)).toBe(true);

    const rescued = mergeLiveWorkspaceSnapshots(
      { savedAtMs: 3000, core: blankCore, userFullName: "Founder" },
      remoteSnap
    );
    expect(rescued.core?.brand.brandName).toBe("MINIM");
    expect(rescued.core?.brain.displayName).toBe("Design Business");
    expect(rescued.userFullName).toBe("Design Business");

    const intentionallyDisabled = structuredClone(core);
    intentionallyDisabled.brand.companyBrandEnabled = false;
    const toggled = mergeLiveWorkspaceSnapshots(
      { savedAtMs: 4000, core: intentionallyDisabled },
      remoteSnap
    );
    expect(toggled.core?.brand.companyBrandEnabled).toBe(false);
    expect(toggled.core?.brand.brandName).toBe("MINIM");
  });

  it("mergeLiveWorkspaceSnapshots merges concurrent MCP tokens and preserves monotonic revocation & auth-code consumption", () => {
    const workspaceId = `ws_mcp_merge_${randomUUID()}`;
    const remote: LivePersistedWorkspaceSnapshot = {
      savedAtMs: 1000,
      mcpClients: [
        {
          id: "c1",
          clientId: "btp_mcp_1",
          clientName: "Claude",
          redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
          grantTypes: ["authorization_code", "refresh_token"],
          tokenEndpointAuthMethod: "none",
          createdAtIso: "2026-12-10T00:00:00.000Z",
        },
      ],
      mcpAuthCodes: [
        {
          id: "ac1",
          codeHash: "hash_ac1",
          clientId: "btp_mcp_1",
          clientName: "Claude",
          workspaceId,
          userId: "u1",
          redirectUri: "https://claude.ai/api/mcp/auth_callback",
          codeChallenge: "chal",
          codeChallengeMethod: "S256",
          scopes: ["mcp:read"],
          expiresAtIso: "2026-12-10T00:10:00.000Z",
          consumedAtIso: "2026-12-10T00:01:00.000Z",
          createdAtIso: "2026-12-10T00:00:00.000Z",
        },
      ],
      mcpTokens: [
        {
          id: "tok_claude",
          workspaceId,
          userId: "u1",
          clientId: "btp_mcp_1",
          clientName: "Claude",
          accessTokenHash: "at_1",
          refreshTokenHash: "rt_1",
          scopes: ["mcp:read", "mcp:draft"],
          accessExpiresAtIso: "2026-12-10T01:00:00.000Z",
          refreshExpiresAtIso: "2027-01-10T00:00:00.000Z",
          lastUsedAtIso: "2026-12-10T00:05:00.000Z",
          revokedAtIso: "2026-12-10T00:09:00.000Z",
          createdAtIso: "2026-12-10T00:01:00.000Z",
        },
      ],
    };

    const local: LivePersistedWorkspaceSnapshot = {
      savedAtMs: 2000,
      mcpClients: [
        {
          id: "c2",
          clientId: "btp_mcp_2",
          clientName: "ChatGPT",
          redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
          grantTypes: ["authorization_code", "refresh_token"],
          tokenEndpointAuthMethod: "none",
          createdAtIso: "2026-12-10T00:02:00.000Z",
        },
      ],
      mcpAuthCodes: [
        {
          ...remote.mcpAuthCodes![0]!,
          consumedAtIso: null, // stale unconsumed local copy must not un-consume remote!
        },
      ],
      mcpTokens: [
        {
          ...remote.mcpTokens![0]!,
          revokedAtIso: null, // stale unrevoked local copy must not un-revoke remote!
          lastUsedAtIso: "2026-12-10T00:02:00.000Z",
        },
        {
          id: "tok_cursor",
          workspaceId,
          userId: "u1",
          clientId: "personal_ws",
          clientName: "Cursor IDE",
          accessTokenHash: "at_2",
          refreshTokenHash: "rt_2",
          scopes: ["mcp:read", "mcp:draft", "mcp:publish"],
          accessExpiresAtIso: "2027-12-10T00:00:00.000Z",
          refreshExpiresAtIso: "2027-12-10T00:00:00.000Z",
          lastUsedAtIso: null,
          revokedAtIso: null,
          createdAtIso: "2026-12-10T00:03:00.000Z",
        },
      ],
    };

    const merged = mergeLiveWorkspaceSnapshots(local, remote);
    expect(merged.mcpClients?.map((c) => c.clientId).sort()).toEqual([
      "btp_mcp_1",
      "btp_mcp_2",
    ]);
    expect(merged.mcpAuthCodes?.[0]?.consumedAtIso).toBe(
      "2026-12-10T00:01:00.000Z"
    );
    expect(merged.mcpTokens).toHaveLength(2);
    const claudeTok = merged.mcpTokens?.find((t) => t.id === "tok_claude");
    expect(claudeTok?.revokedAtIso).toBe("2026-12-10T00:09:00.000Z");
    expect(claudeTok?.lastUsedAtIso).toBe("2026-12-10T00:05:00.000Z");
  });
});
