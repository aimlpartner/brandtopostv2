import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  getOrCreateOnboardingState,
  updateOnboardingState,
} from "./onboarding-store";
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
});
