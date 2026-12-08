import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  getOrCreateOnboardingState,
  updateOnboardingState,
} from "./onboarding-store";
import {
  mergeWorkspacePosts,
  sanitizeLegacyDummySnapshot,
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
});
