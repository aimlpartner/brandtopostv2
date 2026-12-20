import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  VOICE_INTERVIEW_PROMPTS,
  type VoiceInterviewPrompt,
} from "@brandtopost/config";
import type {
  DailyCallPublishMode,
  PublicLinkKind,
  VisualFormat,
  VoiceSessionMode,
} from "@brandtopost/contracts";
import { queueSqlWebhookEventInsert } from "./admin-store";
import { getExistingOnboardingState } from "./onboarding-store";
import type { PostComposerType } from "./posts-store";
import { getOrCreateWorkspaceCoreState } from "./workspace-store";
import {
  isLivePostgresMode,
  scheduleWorkspacePostgresSync,
} from "./postgres-sync";

export { VOICE_INTERVIEW_PROMPTS, type VoiceInterviewPrompt };

export interface VoiceAngleDraft {
  id: string;
  label: string;
  postType: PostComposerType;
  hook: string;
  body: string;
  suggestedVisualFormat: Exclude<VisualFormat, "custom_upload">;
}

export type StoredDailyCallStatus =
  | "scheduled"
  | "dialing"
  | "in_progress"
  | "completed"
  | "drafting"
  | "awaiting_preview"
  | "scheduled_publish"
  | "no_answer"
  | "missed_today"
  | "cancelled_by_user"
  | "failed";

export interface VoiceRecordingSessionRecord {
  id: string;
  workspaceId: string;
  mode: VoiceSessionMode;
  title: string;
  speaker: string;
  source: string;
  prompts: string[];
  durationSec: number;
  durationLabel: string;
  status:
    | "pending"
    | "in_progress"
    | "completed"
    | "no_answer"
    | "too_short"
    | "failed";
  dailyCallStatus?: StoredDailyCallStatus;
  callAttemptNum: number;
  audioR2Key: string | null;
  transcript: string;
  angles: VoiceAngleDraft[];
  linkedPostId: string | null;
  previewCancelUrl: string | null;
  createdAtIso: string;
}

export interface CallConsentRecord {
  id: string;
  phoneE164: string;
  consentTextVersion: string;
  ipAddress: string;
  userAgent: string;
  consentedAtIso: string;
  revokedAtIso: string | null;
}

export interface PhoneVerificationRecord {
  id: string;
  phoneE164: string;
  codeHash: string;
  devPreviewCode?: string;
  expiresAtIso: string;
  verifiedAtIso: string | null;
}

export interface DailyCallScheduleState {
  workspaceId: string;
  enabled: boolean;
  phoneE164: string;
  phoneVerified: boolean;
  tcpaConsented: boolean;
  localCallTime: string;
  activeDays: number[]; // 1 = Mon .. 7 = Sun
  retryDelayMins: 0 | 15 | 30 | 60;
  localPublishTime: string;
  publishMode: DailyCallPublishMode;
  autoVisual: boolean;
  nextCallAtIso: string | null;
  callAttemptsToday: number;
  callMinutesUsedThisMonth: number;
  callMinutesLimit: number;
  lastCallBanner: string | null;
  consents: CallConsentRecord[];
  verifications: PhoneVerificationRecord[];
  version: number;
  updatedAtIso: string;
}

export interface PublicMagicLinkRecord {
  id: string;
  workspaceId: string;
  tokenHash: string;
  rawTokenPreview: string;
  kind: PublicLinkKind;
  targetId: string;
  recipientName: string;
  senderName: string;
  prompts: string[];
  expiresAtIso: string;
  usedAtIso: string | null;
  createdAtIso: string;
}

export interface TeamMemberRecord {
  id: string;
  workspaceId: string;
  fullName: string;
  firstName: string;
  roleTitle: string;
  angleLabel: string;
  email: string;
  avatarUrl: string;
  initials: string;
  avatarBg: string;
  linkedinUrl: string;
  voiceNotes: string;
  selected: boolean;
}

export interface TeamDraftRecord {
  id: string;
  campaignId: string;
  teamMemberId: string;
  bodyText: string;
  status: "generating" | "ready" | "sent" | "copied" | "scheduled";
  staggerMinutes: number;
  shareToken: string;
  rewriteCount: number;
  updatedAtIso: string;
}

export interface TeamCampaignRecord {
  id: string;
  workspaceId: string;
  masterUpdate: string;
  campaignShareToken: string;
  drafts: TeamDraftRecord[];
  createdAtIso: string;
}

export interface VoiceAndTeamWorkspaceState {
  workspaceId: string;
  recordings: VoiceRecordingSessionRecord[];
  callSchedule: DailyCallScheduleState;
  teamMembers: TeamMemberRecord[];
  activeCampaign: TeamCampaignRecord;
}

const globalVoiceTeamStore = globalThis as unknown as {
  __btpVoiceTeamStore?: Map<string, VoiceAndTeamWorkspaceState>;
  __btpPublicLinksByHash?: Map<string, PublicMagicLinkRecord>;
  __btpProcessedWebhooks?: Set<string>;
};

function getVoiceTeamMap(): Map<string, VoiceAndTeamWorkspaceState> {
  if (!globalVoiceTeamStore.__btpVoiceTeamStore) {
    globalVoiceTeamStore.__btpVoiceTeamStore = new Map<
      string,
      VoiceAndTeamWorkspaceState
    >();
  }
  return globalVoiceTeamStore.__btpVoiceTeamStore;
}

function getPublicLinksMap(): Map<string, PublicMagicLinkRecord> {
  if (!globalVoiceTeamStore.__btpPublicLinksByHash) {
    globalVoiceTeamStore.__btpPublicLinksByHash = new Map<
      string,
      PublicMagicLinkRecord
    >();
  }
  return globalVoiceTeamStore.__btpPublicLinksByHash;
}

function getProcessedWebhooksSet(): Set<string> {
  if (!globalVoiceTeamStore.__btpProcessedWebhooks) {
    globalVoiceTeamStore.__btpProcessedWebhooks = new Set<string>();
  }
  return globalVoiceTeamStore.__btpProcessedWebhooks;
}

export function hashSecretToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function generateHighEntropyUrlToken(prefix = "btp"): string {
  return `${prefix}_${randomBytes(12).toString("base64url")}`;
}

export function registerPublicMagicLink(input: {
  workspaceId: string;
  rawToken?: string;
  kind: PublicLinkKind;
  targetId: string;
  recipientName: string;
  senderName: string;
  prompts?: string[];
  ttlHours?: number;
}): { rawToken: string; record: PublicMagicLinkRecord } {
  const rawToken =
    input.rawToken ??
    generateHighEntropyUrlToken(
      input.kind === "exec_voice"
        ? "v"
        : input.kind === "call_preview_cancel"
          ? "p"
          : "r"
    );
  const tokenHash = hashSecretToken(rawToken);
  const now = new Date();
  const ttlHours = input.ttlHours ?? 168; // 7 days default
  const record: PublicMagicLinkRecord = {
    id: randomUUID(),
    workspaceId: input.workspaceId,
    tokenHash,
    rawTokenPreview: rawToken,
    kind: input.kind,
    targetId: input.targetId,
    recipientName: input.recipientName,
    senderName: input.senderName,
    prompts: input.prompts ?? [],
    expiresAtIso: new Date(now.getTime() + ttlHours * 3_600_000).toISOString(),
    usedAtIso: null,
    createdAtIso: now.toISOString(),
  };

  getPublicLinksMap().set(tokenHash, record);
  scheduleWorkspacePostgresSync(input.workspaceId);
  return { rawToken, record };
}

export function findPublicMagicLinkByRawToken(
  rawToken: string
): PublicMagicLinkRecord | null {
  if (!rawToken || rawToken.trim().length < 4) return null;
  const hash = hashSecretToken(rawToken);
  return getPublicLinksMap().get(hash) ?? null;
}

export function markPublicMagicLinkUsed(rawToken: string): void {
  const hash = hashSecretToken(rawToken);
  const existing = getPublicLinksMap().get(hash);
  if (existing && !existing.usedAtIso) {
    existing.usedAtIso = new Date().toISOString();
    scheduleWorkspacePostgresSync(existing.workspaceId);
  }
}

export function listPublicMagicLinksForWorkspace(
  workspaceId: string,
  kind?: PublicLinkKind
): PublicMagicLinkRecord[] {
  const out: PublicMagicLinkRecord[] = [];
  for (const link of getPublicLinksMap().values()) {
    if (link.workspaceId === workspaceId && (!kind || link.kind === kind)) {
      out.push(link);
    }
  }
  return out.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}

export function hasProcessedWebhookEvent(
  provider: string,
  externalEventId: string
): boolean {
  return getProcessedWebhooksSet().has(`${provider}:${externalEventId}`);
}

export function markWebhookEventProcessed(
  provider: string,
  externalEventId: string,
  payload?: Record<string, unknown>
): void {
  getProcessedWebhooksSet().add(`${provider}:${externalEventId}`);
  queueSqlWebhookEventInsert({
    provider,
    externalEventId,
    payload,
  });
}

function buildInitialVoiceAndTeamSeed(
  workspaceId: string
): VoiceAndTeamWorkspaceState {
  const liveMode = isLivePostgresMode();
  const ob = getExistingOnboardingState(workspaceId);
  const core = getOrCreateWorkspaceCoreState({
    workspaceId,
    ownerUserId: workspaceId,
    fullName: ob?.fullName ?? (liveMode ? "Founder" : "Arjun Mehta"),
  });
  const founderName = core.brain.displayName || (liveMode ? "Founder" : "Arjun Mehta");
  const founderFirst = founderName.split(" ")[0] ?? "Founder";
  const founderInitials =
    founderName
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "ME";
  const nowIso = new Date().toISOString();

  if (liveMode) {
    const ownerAvatar =
      core.brain.avatarUrl && !core.brain.avatarUrl.includes("pravatar.cc")
        ? core.brain.avatarUrl
        : "";
    const ownerLinkedin = core.brain.linkedinSlug
      ? `https://linkedin.com/in/${core.brain.linkedinSlug}`
      : "";

    return {
      workspaceId,
      recordings: [],
      callSchedule: {
        workspaceId,
        enabled: false,
        phoneE164: "",
        phoneVerified: false,
        tcpaConsented: false,
        localCallTime: "08:15",
        activeDays: [1, 2, 3, 4, 5],
        retryDelayMins: 30,
        localPublishTime: "09:30",
        publishMode: "auto",
        autoVisual: true,
        nextCallAtIso: null,
        callAttemptsToday: 0,
        callMinutesUsedThisMonth: 0,
        callMinutesLimit: 10,
        lastCallBanner: null,
        consents: [],
        verifications: [],
        version: 1,
        updatedAtIso: nowIso,
      },
      teamMembers: [
        {
          id: randomUUID(),
          workspaceId,
          fullName: founderName,
          firstName: founderFirst,
          roleTitle: "Owner",
          angleLabel: "Personal angle",
          email: "",
          avatarUrl: ownerAvatar,
          initials: founderInitials,
          avatarBg: "#121210",
          linkedinUrl: ownerLinkedin,
          voiceNotes: "",
          selected: true,
        },
      ],
      activeCampaign: {
        id: randomUUID(),
        workspaceId,
        masterUpdate: "",
        campaignShareToken: "",
        drafts: [],
        createdAtIso: nowIso,
      },
    };
  }

  const rec1Id = randomUUID();
  const rec2Id = randomUUID();

  const recordings: VoiceRecordingSessionRecord[] = [
    {
      id: rec1Id,
      workspaceId,
      mode: "browser_self",
      title: "Q4 pricing shift rant",
      speaker: founderFirst,
      source: "Live interview",
      prompts: [...(VOICE_INTERVIEW_PROMPTS[0]?.questions ?? [])],
      durationSec: 134,
      durationLabel: "2m 14s",
      status: "completed",
      callAttemptNum: 1,
      audioR2Key: null,
      linkedPostId: null,
      previewCancelUrl: null,
      createdAtIso: nowIso,
      transcript:
        "Last week we killed our complicated 5-tier pricing page and replaced it with two clean plans.\n\nDemo-to-paid conversion jumped 31% in 10 days.\n\nConfused buyers do not ask clarifying questions. They just close the tab and buy from whoever explained it clearly.",
      angles: [
        {
          id: randomUUID(),
          label: "ANGLE 01 · REAL WIN",
          postType: "win",
          hook: "Last week we killed our 5-tier pricing page and replaced it with 2 clean plans.",
          body: "Last week we killed our complicated 5-tier pricing page and replaced it with 2 clean plans.\n\nDemo-to-paid conversion jumped 31% in 10 days.\n\nConfused buyers do not ask clarifying questions. They just close the tab.",
          suggestedVisualFormat: "single",
        },
        {
          id: randomUUID(),
          label: "ANGLE 02 · CONTRARIAN TAKE",
          postType: "contrarian",
          hook: "More pricing tiers rarely capture more revenue. They stall warm buyers.",
          body: "Unpopular truth:\n\nMore pricing tiers rarely capture more revenue.\n\nWe cut 5 tiers down to 2 and demo-to-paid lifted 31% in 10 days.\n\nClarity closes deals faster than clever packaging.",
          suggestedVisualFormat: "single",
        },
        {
          id: randomUUID(),
          label: "ANGLE 03 · 5-SLIDE CAROUSEL",
          postType: "howto",
          hook: "How cutting 5 pricing tiers to 2 lifted conversion +31% in 10 days:",
          body: "How cutting 5 pricing tiers to 2 lifted conversion +31% in 10 days:\n\n1. Audited every question prospects asked on pricing calls.\n2. Removed 3 overlapping add-on tiers.\n3. Named each plan after the exact buyer stage.\n\nConfused buyers never ask. They quietly leave.",
          suggestedVisualFormat: "pdf_deck",
        },
      ],
    },
    {
      id: rec2Id,
      workspaceId,
      mode: "exec_magic_link",
      title: "Rohan (CTO) · Latency fix",
      speaker: "Rohan (CTO)",
      source: "No-login phone link",
      prompts: [
        "What was the trickiest scaling bottleneck we fixed this sprint?",
        "What advice would you give another CTO hitting the same wall?",
      ],
      durationSec: 108,
      durationLabel: "1m 48s",
      status: "completed",
      callAttemptNum: 1,
      audioR2Key: null,
      linkedPostId: null,
      previewCancelUrl: null,
      createdAtIso: nowIso,
      transcript:
        "Everyone assumed our slow search was a database scaling issue and wanted to triple server spend.\n\nWe profiled the actual query shape before touching infrastructure and fixed it in 30 lines of code with 1 composite index.\n\nLatency dropped from 4 seconds to 180ms in one afternoon.",
      angles: [
        {
          id: randomUUID(),
          label: "ANGLE 01 · HOW-TO BREAKDOWN",
          postType: "howto",
          hook: "How we cut a 4-second search query down to 180ms in 30 lines of code:",
          body: "How we cut a 4-second search query down to 180ms in 30 lines of code:\n\n1. Stopped guessing it was a database scaling issue.\n2. Profiled the exact query plan first.\n3. Added 1 composite index and killed 2 redundant joins.\n\nMeasure the bottleneck before rewriting the system.",
          suggestedVisualFormat: "pdf_deck",
        },
        {
          id: randomUUID(),
          label: "ANGLE 02 · ENGINEERING LESSON",
          postType: "story",
          hook: "We almost tripled our server bill to fix a 30-line query bug.",
          body: "We almost tripled our server bill to fix a 30-line query bug.\n\nOne afternoon of profiling dropped search latency from 4,000ms to 180ms without buying bigger machines.\n\nHardware rarely fixes an unmeasured query.",
          suggestedVisualFormat: "single",
        },
        {
          id: randomUUID(),
          label: "ANGLE 03 · QUOTE CARD",
          postType: "contrarian",
          hook: "Measure the actual bottleneck before rewriting the system.",
          body: "Everyone loves proposing a 3-month rewrite.\n\nLast sprint we profiled first and took search from 4 seconds down to 180ms in 30 lines of code.\n\nMeasure the actual bottleneck before rewriting the system.",
          suggestedVisualFormat: "single",
        },
      ],
    },
  ];

  const seedPhone = "+14158904321";
  const nextCallGuess = new Date(Date.now() + 14 * 3_600_000).toISOString();

  const callSchedule: DailyCallScheduleState = {
    workspaceId,
    enabled: true,
    phoneE164: seedPhone,
    phoneVerified: true,
    tcpaConsented: true,
    localCallTime: "08:15",
    activeDays: [1, 2, 3, 4, 5],
    retryDelayMins: 30,
    localPublishTime: "09:30",
    publishMode: "auto",
    autoVisual: true,
    nextCallAtIso: nextCallGuess,
    callAttemptsToday: 0,
    callMinutesUsedThisMonth: 6,
    callMinutesLimit: 60,
    lastCallBanner: null,
    consents: [
      {
        id: randomUUID(),
        phoneE164: seedPhone,
        consentTextVersion: "tcpa-us-v1",
        ipAddress: "127.0.0.1",
        userAgent: "BrandToPost Seed",
        consentedAtIso: nowIso,
        revokedAtIso: null,
      },
    ],
    verifications: [
      {
        id: randomUUID(),
        phoneE164: seedPhone,
        codeHash: hashSecretToken("4829"),
        expiresAtIso: nowIso,
        verifiedAtIso: nowIso,
      },
    ],
    version: 1,
    updatedAtIso: nowIso,
  };

  const tm1Id = randomUUID();
  const tm2Id = randomUUID();
  const tm3Id = randomUUID();

  const teamMembers: TeamMemberRecord[] = [
    {
      id: tm1Id,
      workspaceId,
      fullName: founderName,
      firstName: founderFirst,
      roleTitle: "Founder",
      angleLabel: "Founder story angle",
      email: "arjun@brandtopost.com",
      avatarUrl: core.brain.avatarUrl || "https://i.pravatar.cc/120?img=68",
      initials: "AM",
      avatarBg: "#121210",
      linkedinUrl: `https://linkedin.com/in/${core.brain.linkedinSlug || "arjunmehta"}`,
      voiceNotes: "Blunt operator stories, plain digits, zero corporate fluff.",
      selected: true,
    },
    {
      id: tm2Id,
      workspaceId,
      fullName: "Rohan Iyer",
      firstName: "Rohan",
      roleTitle: "CTO",
      angleLabel: "Engineering angle",
      email: "rohan@brandtopost.com",
      avatarUrl: "https://i.pravatar.cc/120?img=11",
      initials: "RI",
      avatarBg: "#134E8E",
      linkedinUrl: "https://linkedin.com/in/rohaniyer",
      voiceNotes: "Systems precision, architecture trade-offs, crisp benchmarks.",
      selected: true,
    },
    {
      id: tm3Id,
      workspaceId,
      fullName: "Meera Nair",
      firstName: "Meera",
      roleTitle: "Head of Growth",
      angleLabel: "Marketing & team angle",
      email: "meera@brandtopost.com",
      avatarUrl: "https://i.pravatar.cc/120?img=32",
      initials: "MN",
      avatarBg: "#1B4332",
      linkedinUrl: "https://linkedin.com/in/meeranair",
      voiceNotes: "Customer friction removal, operator adoption, clear workflows.",
      selected: true,
    },
  ];

  const campaignId = randomUUID();
  const draft1Id = randomUUID();
  const draft2Id = randomUUID();
  const draft3Id = randomUUID();

  const link1 = registerPublicMagicLink({
    workspaceId,
    kind: "team_draft",
    targetId: draft1Id,
    recipientName: founderName,
    senderName: founderName,
  });
  const link2 = registerPublicMagicLink({
    workspaceId,
    kind: "team_draft",
    targetId: draft2Id,
    recipientName: "Rohan Iyer",
    senderName: founderName,
  });
  const link3 = registerPublicMagicLink({
    workspaceId,
    kind: "team_draft",
    targetId: draft3Id,
    recipientName: "Meera Nair",
    senderName: founderName,
  });
  const campaignLink = registerPublicMagicLink({
    workspaceId,
    kind: "team_campaign",
    targetId: campaignId,
    recipientName: "All Teammates",
    senderName: founderName,
  });

  const activeCampaign: TeamCampaignRecord = {
    id: campaignId,
    workspaceId,
    masterUpdate:
      "BrandToPost 1.0 launches with unlimited free voice interviews, bespoke 4:5 LinkedIn visuals, and a free ChatGPT/Claude MCP server at brandtopost.com.",
    campaignShareToken: campaignLink.rawToken,
    createdAtIso: nowIso,
    drafts: [
      {
        id: draft1Id,
        campaignId,
        teamMemberId: tm1Id,
        bodyText:
          "We built BrandToPost because founders drop gold on sales calls and freeze on blank docs.\n\nToday we open 1.0: unlimited 2-minute voice interviews, bespoke 4:5 LinkedIn visuals, and a free ChatGPT/Claude MCP server.\n\nFull walkthrough in the first comment.",
        status: "ready",
        staggerMinutes: 0,
        shareToken: link1.rawToken,
        rewriteCount: 0,
        updatedAtIso: nowIso,
      },
      {
        id: draft2Id,
        campaignId,
        teamMemberId: tm2Id,
        bodyText:
          "Most AI visual tools bake soft raster text into images and slap the same 3 templates on every post.\n\nFor BrandToPost 1.0, we built a continuous coordinate visual engine rendered in headless Chromium plus a free OAuth 2.1 PKCE MCP server.\n\nHappy to share architecture notes.",
        status: "ready",
        staggerMinutes: 25,
        shareToken: link2.rawToken,
        rewriteCount: 0,
        updatedAtIso: nowIso,
      },
      {
        id: draft3Id,
        campaignId,
        teamMemberId: tm3Id,
        bodyText:
          "Every B2B team hits the same wall: chasing busy executives for LinkedIn posts every Friday.\n\nToday we launch BrandToPost 1.0 with daily 2-minute AI phone calls, no-login executive voice links, and 1-to-N team drafts.\n\nZero extra logins for busy leaders.",
        status: "ready",
        staggerMinutes: 50,
        shareToken: link3.rawToken,
        rewriteCount: 0,
        updatedAtIso: nowIso,
      },
    ],
  };

  return {
    workspaceId,
    recordings,
    callSchedule,
    teamMembers,
    activeCampaign,
  };
}

export function getExistingVoiceAndTeamState(
  workspaceId: string
): VoiceAndTeamWorkspaceState | undefined {
  return getVoiceTeamMap().get(workspaceId);
}

export function getOrCreateVoiceAndTeamState(
  workspaceId: string
): VoiceAndTeamWorkspaceState {
  const map = getVoiceTeamMap();
  let state = map.get(workspaceId);
  if (!state) {
    state = buildInitialVoiceAndTeamSeed(workspaceId);
    map.set(workspaceId, state);
  }
  return state;
}

export function updateVoiceAndTeamState(
  workspaceId: string,
  mutator: (draft: VoiceAndTeamWorkspaceState) => void
): VoiceAndTeamWorkspaceState {
  const state = getOrCreateVoiceAndTeamState(workspaceId);
  mutator(state);
  scheduleWorkspacePostgresSync(workspaceId);
  return state;
}

export function listAllVoiceAndTeamStatesAcrossStore(): VoiceAndTeamWorkspaceState[] {
  return Array.from(getVoiceTeamMap().values());
}
