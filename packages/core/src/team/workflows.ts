import { randomUUID } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import {
  PostDraftJsonSchema,
  type PublicTeamReviewAction,
} from "@brandtopost/contracts";
import {
  findPublicMagicLinkByRawToken,
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspaceCoreState,
  prependWorkspacePost,
  registerPublicMagicLink,
  updateVoiceAndTeamState,
  type TeamCampaignRecord,
  type TeamDraftRecord,
  type TeamMemberRecord,
  type VoiceAndTeamWorkspaceState,
} from "@brandtopost/db";
import { autoCleanCaptionText, inspectAndCleanCaption } from "@brandtopost/lint";
import { getCorrelationId } from "@brandtopost/observability";
import { getProviders, renderTeammateDraftEmail } from "@brandtopost/providers";
import { recomputeWorkspaceScheduledCount } from "../publishing/workflows";

const AVATAR_PALETTE = [
  "#7C2D12",
  "#134E8E",
  "#1B4332",
  "#3B0764",
  "#18181B",
] as const;

export function upsertTeammateProfileWorkflow(input: {
  workspaceId: string;
  fullName: string;
  roleTitle: string;
  email?: string;
  linkedinUrl?: string;
  voiceNotes?: string;
}): { member: TeamMemberRecord; state: VoiceAndTeamWorkspaceState } {
  const cleanName = input.fullName.trim();
  const cleanRole = input.roleTitle.trim();
  const firstName = cleanName.split(/\s+/)[0] ?? cleanName;
  const initials = cleanName
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const current = getOrCreateVoiceAndTeamState(input.workspaceId);
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });

  const memberId = randomUUID();
  const bg =
    AVATAR_PALETTE[current.teamMembers.length % AVATAR_PALETTE.length] ??
    "#7C2D12";

  const member: TeamMemberRecord = {
    id: memberId,
    workspaceId: input.workspaceId,
    fullName: cleanName,
    firstName,
    roleTitle: cleanRole,
    angleLabel: `${cleanRole} perspective`,
    email: input.email?.trim() ?? "",
    avatarUrl: "",
    initials: initials || "TM",
    avatarBg: bg,
    linkedinUrl: input.linkedinUrl?.trim() ?? "",
    voiceNotes: input.voiceNotes?.trim() ?? `${cleanRole} operator voice`,
    selected: true,
  };

  const draftId = randomUUID();
  const link = registerPublicMagicLink({
    workspaceId: input.workspaceId,
    kind: "team_draft",
    targetId: draftId,
    recipientName: cleanName,
    senderName: core.brain.displayName,
  });

  const masterNews = current.activeCampaign.masterUpdate.trim().replace(/\.$/, "");
  const initialDraftBody = `Sharing an update from our ${cleanRole.toLowerCase()} seat:\n\n${masterNews}.\n\nFocused on making every workflow calmer and faster for real operators.`;

  const state = updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.teamMembers.push(member);
    draft.activeCampaign.drafts.push({
      id: draftId,
      campaignId: draft.activeCampaign.id,
      teamMemberId: memberId,
      bodyText: initialDraftBody,
      status: "ready",
      staggerMinutes: (draft.teamMembers.length - 1) * 25,
      shareToken: link.rawToken,
      rewriteCount: 0,
      updatedAtIso: new Date().toISOString(),
    });
  });

  return { member, state };
}

export function toggleTeammateSelectionWorkflow(input: {
  workspaceId: string;
  memberId: string;
}): VoiceAndTeamWorkspaceState {
  return updateVoiceAndTeamState(input.workspaceId, (draft) => {
    const member = draft.teamMembers.find((m) => m.id === input.memberId);
    if (member) {
      member.selected = !member.selected;
    }
  });
}

async function generateAdaptedDraftForMember(input: {
  workspaceId: string;
  member: TeamMemberRecord;
  masterUpdate: string;
  rewriteVariant: number;
}): Promise<string> {
  const providers = getProviders();
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });

  const res = await providers.llmGateway.generateStructured({
    task: "team_rewriter",
    promptId: "team-rewriter",
    schema: PostDraftJsonSchema,
    variables: {
      topic: input.masterUpdate.trim().replace(/\.$/, ""),
      memberName: input.member.fullName,
      roleTitle: input.member.roleTitle,
      voiceNotes: input.member.voiceNotes,
      rewriteVariant: input.rewriteVariant,
      brandWebsiteUrl: core.brand.companyBrandEnabled
        ? core.brand.websiteUrl
        : undefined,
    },
    workspaceId: input.workspaceId,
    correlationId: getCorrelationId(),
  });

  const autoCleaned = autoCleanCaptionText(
    res.data.fullBodyText,
    core.brain.bannedPhrases
  );
  const inspected = inspectAndCleanCaption(autoCleaned.cleanedText, {
    extraBannedPhrases: core.brain.bannedPhrases,
  });
  return inspected.cleanedBody;
}

export async function runTeamFanOutDraftsWorkflow(input: {
  workspaceId: string;
  masterUpdate: string;
  memberIds?: string[];
}): Promise<TeamCampaignRecord> {
  const current = getOrCreateVoiceAndTeamState(input.workspaceId);
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Arjun Mehta",
  });

  const activeMembers =
    input.memberIds && input.memberIds.length > 0
      ? current.teamMembers.filter((m) => input.memberIds!.includes(m.id))
      : current.teamMembers.filter((m) => m.selected);

  const campaignId = randomUUID();
  const nowIso = new Date().toISOString();
  const campaignLink = registerPublicMagicLink({
    workspaceId: input.workspaceId,
    kind: "team_campaign",
    targetId: campaignId,
    recipientName: "All Teammates",
    senderName: core.brain.displayName,
  });

  const drafts: TeamDraftRecord[] = await Promise.all(
    activeMembers.map(async (member, idx) => {
      const bodyText = await generateAdaptedDraftForMember({
        workspaceId: input.workspaceId,
        member,
        masterUpdate: input.masterUpdate,
        rewriteVariant: 0,
      });

      const draftId = randomUUID();
      const link = registerPublicMagicLink({
        workspaceId: input.workspaceId,
        kind: "team_draft",
        targetId: draftId,
        recipientName: member.fullName,
        senderName: core.brain.displayName,
      });

      return {
        id: draftId,
        campaignId,
        teamMemberId: member.id,
        bodyText,
        status: "ready" as const,
        staggerMinutes: idx * 25,
        shareToken: link.rawToken,
        rewriteCount: 0,
        updatedAtIso: nowIso,
      };
    })
  );

  const campaign: TeamCampaignRecord = {
    id: campaignId,
    workspaceId: input.workspaceId,
    masterUpdate: input.masterUpdate.trim(),
    campaignShareToken: campaignLink.rawToken,
    drafts,
    createdAtIso: nowIso,
  };

  updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.activeCampaign = campaign;
  });

  return campaign;
}

export async function rewriteSingleTeamDraftWorkflow(input: {
  workspaceId: string;
  teamMemberId: string;
  masterUpdate?: string;
}): Promise<VoiceAndTeamWorkspaceState> {
  const current = getOrCreateVoiceAndTeamState(input.workspaceId);
  const member = current.teamMembers.find((m) => m.id === input.teamMemberId);
  if (!member) return current;

  const existingDraft = current.activeCampaign.drafts.find(
    (d) => d.teamMemberId === input.teamMemberId
  );
  const nextVariant = (existingDraft?.rewriteCount ?? 0) + 1;
  const news = input.masterUpdate?.trim() || current.activeCampaign.masterUpdate;

  const rewrittenBody = await generateAdaptedDraftForMember({
    workspaceId: input.workspaceId,
    member,
    masterUpdate: news,
    rewriteVariant: nextVariant,
  });

  return updateVoiceAndTeamState(input.workspaceId, (draft) => {
    draft.activeCampaign.masterUpdate = news;
    const target = draft.activeCampaign.drafts.find(
      (d) => d.teamMemberId === input.teamMemberId
    );
    if (target) {
      target.bodyText = rewrittenBody;
      target.status = "ready";
      target.rewriteCount = nextVariant;
      target.updatedAtIso = new Date().toISOString();
    }
  });
}

export function updateTeamDraftBodyWorkflow(input: {
  workspaceId: string;
  draftId: string;
  bodyText: string;
}): VoiceAndTeamWorkspaceState {
  return updateVoiceAndTeamState(input.workspaceId, (draft) => {
    const target = draft.activeCampaign.drafts.find(
      (d) => d.id === input.draftId
    );
    if (target) {
      target.bodyText = input.bodyText;
      target.updatedAtIso = new Date().toISOString();
    }
  });
}

export async function sendTeammateDraftLinkWorkflow(input: {
  workspaceId: string;
  teamMemberId: string;
}): Promise<{
  shareUrl: string;
  state: VoiceAndTeamWorkspaceState;
}> {
  const env = getEnv();
  const providers = getProviders();
  const current = getOrCreateVoiceAndTeamState(input.workspaceId);
  const member = current.teamMembers.find((m) => m.id === input.teamMemberId);
  const targetDraft = current.activeCampaign.drafts.find(
    (d) => d.teamMemberId === input.teamMemberId
  );

  const rawToken = targetDraft?.shareToken ?? "";
  const baseAppUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const shareUrl = `${baseAppUrl}/r/${rawToken}`;

  if (member?.email && targetDraft) {
    const core = getOrCreateWorkspaceCoreState({
      workspaceId: input.workspaceId,
      ownerUserId: input.workspaceId,
      fullName: "Your teammate",
    });
    const renderedEmail = renderTeammateDraftEmail({
      recipientFirstName: member.firstName,
      recipientFullName: member.fullName,
      roleTitle: member.roleTitle,
      senderName: core.brain.displayName,
      postBody: targetDraft.bodyText,
      shareUrl,
      appUrl: baseAppUrl,
    });

    await providers.email.sendTransactionalEmail(
      {
        to: member.email,
        subject: renderedEmail.subject,
        htmlBody: renderedEmail.htmlBody,
        textBody: renderedEmail.textBody,
        tags: [{ name: "category", value: "team_draft" }],
      },
      `email:team_draft:${targetDraft.id}`
    );
  }

  const state = updateVoiceAndTeamState(input.workspaceId, (draft) => {
    const d = draft.activeCampaign.drafts.find(
      (x) => x.teamMemberId === input.teamMemberId
    );
    if (d) {
      d.status = "sent";
      d.updatedAtIso = new Date().toISOString();
    }
  });

  return { shareUrl, state };
}

export interface PublicTeamDraftCardView {
  draftId: string;
  memberName: string;
  firstName: string;
  roleTitle: string;
  avatarUrl: string;
  initials: string;
  avatarBg: string;
  bodyText: string;
  status: TeamDraftRecord["status"];
  staggerMinutes: number;
}

export function getPublicTeamReviewByToken(rawToken: string): {
  valid: boolean;
  expired?: boolean;
  mode?: "single" | "campaign";
  senderName?: string;
  masterUpdate?: string;
  cards?: PublicTeamDraftCardView[];
} {
  const link = findPublicMagicLinkByRawToken(rawToken);
  if (
    !link ||
    (link.kind !== "team_draft" && link.kind !== "team_campaign")
  ) {
    return { valid: false };
  }
  if (new Date(link.expiresAtIso).getTime() < Date.now()) {
    return { valid: false, expired: true };
  }

  const state = getOrCreateVoiceAndTeamState(link.workspaceId);
  const campaign = state.activeCampaign;

  const relevantDrafts =
    link.kind === "team_campaign"
      ? campaign.drafts
      : campaign.drafts.filter((d) => d.id === link.targetId);

  if (relevantDrafts.length === 0) {
    return { valid: false };
  }

  const cards: PublicTeamDraftCardView[] = relevantDrafts.map((d) => {
    const member = state.teamMembers.find((m) => m.id === d.teamMemberId);
    return {
      draftId: d.id,
      memberName: member?.fullName ?? link.recipientName,
      firstName: member?.firstName ?? link.recipientName,
      roleTitle: member?.roleTitle ?? "Team Member",
      avatarUrl: member?.avatarUrl ?? "",
      initials: member?.initials ?? "TM",
      avatarBg: member?.avatarBg ?? "#121210",
      bodyText: d.bodyText,
      status: d.status,
      staggerMinutes: d.staggerMinutes,
    };
  });

  return {
    valid: true,
    mode: link.kind === "team_campaign" ? "campaign" : "single",
    senderName: link.senderName,
    masterUpdate: campaign.masterUpdate,
    cards,
  };
}

export function actOnPublicTeamReviewByToken(
  rawToken: string,
  actionInput: PublicTeamReviewAction
): {
  ok: boolean;
  error?: string;
  cards?: PublicTeamDraftCardView[];
} {
  const link = findPublicMagicLinkByRawToken(rawToken);
  if (
    !link ||
    (link.kind !== "team_draft" && link.kind !== "team_campaign")
  ) {
    return { ok: false, error: "Invalid team review link." };
  }
  if (new Date(link.expiresAtIso).getTime() < Date.now()) {
    return { ok: false, error: "This review link has expired." };
  }

  const core = getOrCreateWorkspaceCoreState({
    workspaceId: link.workspaceId,
    ownerUserId: link.workspaceId,
    fullName: "Arjun Mehta",
  });
  const cleaned = autoCleanCaptionText(
    actionInput.bodyText,
    core.brain.bannedPhrases
  );

  let matchedMember: TeamMemberRecord | undefined;
  let staggerMins = 0;

  updateVoiceAndTeamState(link.workspaceId, (draft) => {
    const target = draft.activeCampaign.drafts.find(
      (d) => d.id === actionInput.draftId
    );
    if (target) {
      target.bodyText = cleaned.cleanedText;
      staggerMins = target.staggerMinutes;
      matchedMember = draft.teamMembers.find(
        (m) => m.id === target.teamMemberId
      );
      if (actionInput.action === "copied") {
        target.status = "copied";
      } else if (actionInput.action === "approve_schedule") {
        target.status = "scheduled";
      }
      target.updatedAtIso = new Date().toISOString();
    }
  });

  if (actionInput.action === "approve_schedule") {
    const now = new Date();
    const staggeredUtc = new Date(
      now.getTime() + (15 + staggerMins) * 60_000
    ).toISOString();
    const postId = randomUUID();
    prependWorkspacePost(link.workspaceId, {
      id: postId,
      workspaceId: link.workspaceId,
      status: "planned",
      statusLabel: `Planned · ${matchedMember?.firstName ?? "Team"} (+${staggerMins}m stagger)`,
      sourceKind: "team",
      postType: "win",
      topic: `Team launch · ${matchedMember?.fullName ?? "Teammate"}`,
      proof: `Anti-pod stagger +${staggerMins}m`,
      voiceStyleId: "own",
      voiceName: matchedMember?.fullName ?? "Team voice",
      brandBlendUsed: true,
      bodyText: cleaned.cleanedText,
      firstCommentText: "",
      autoFirstComment: false,
      scheduledForIso: staggeredUtc,
      calendarDateIso: now.toISOString().slice(0, 10),
      calendarTimeLabel: "Idea slot",
      calendarHour: 10,
      visualFormat: "none",
      visualStatus: "none",
      visualSpec: null,
      visualConceptLabel: "Text-only post",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: null,
      qcScore: null,
      version: 1,
      createdAtIso: now.toISOString(),
      updatedAtIso: now.toISOString(),
    });
    recomputeWorkspaceScheduledCount(link.workspaceId);
  }

  const refreshed = getPublicTeamReviewByToken(rawToken);
  return {
    ok: true,
    cards: refreshed.cards,
  };
}
