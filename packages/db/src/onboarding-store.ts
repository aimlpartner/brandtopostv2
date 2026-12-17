import type {
  ConnectedLinkedInAccount,
  IcpRole,
  PostStatus,
  VisualFormat,
  VisualSpec,
  VisualStatus,
  VoiceProfileV6,
} from "@brandtopost/contracts";
import { isLivePostgresMode, scheduleWorkspacePostgresSync } from "./postgres-sync";
import type { BrandMediaAssetItem } from "./workspace-store";

export type ScanRunStatus = "idle" | "running" | "ready" | "skipped" | "failed";

export interface CompiledClonedVoiceSnapshot {
  sourceMeta: string;
  voiceProfileV6: VoiceProfileV6;
  stats: {
    avgChars: string;
    oneLine: string;
    hookMax: string;
    clean: string;
  };
  hooks: string[];
  rhythm: string[];
  banned: string[];
  moves: Array<{ label: string; desc: string }>;
  samplePost: string;
}

export interface ClonedStyleRecord {
  id: string;
  workspaceId: string;
  name: string;
  initials: string;
  avatarBg: string;
  avatarUrl: string;
  shortTag: string;
  styleMode: "own" | "contrarian" | "tactical" | "storyteller";
  niche: string;
  status: "analyzing" | "ready" | "failed";
  sourceUrl: string;
  compiledVoice?: CompiledClonedVoiceSnapshot;
}

export interface StarterPostCardRecord {
  id: string;
  workspaceId: string;
  tag: string;
  status: PostStatus;
  visualFormat: VisualFormat;
  visualStatus: VisualStatus;
  lines: string[];
  bodyText: string;
  version: number;
  visualSpec?: VisualSpec | null;
  finalAssetR2Key?: string | null;
  cleanPlateR2Key?: string | null;
  qcScore?: number | null;
  visualCard:
    | {
        kind: "quote_card";
        quoteHeadline: string;
        badgeLetter: string;
        footerLabel: string;
      }
    | {
        kind: "comparison_card";
        compLeftTitle: string;
        compLeftStat: string;
        compRightTitle: string;
        compRightStat: string;
        badgeLetter: string;
        footerLabel: string;
      }
    | {
        kind: "pdf_carousel";
        slides: string[];
        badgeLetter: string;
        footerLabel: string;
      };
}

export interface OnboardingWorkspaceState {
  workspaceId: string;
  ownerUserId: string;
  fullName: string;
  onboardingStep: number;
  onboardingCompleted: boolean;
  icpRole: IcpRole;
  customRoleLabel: string;
  hasCompanyBrand: boolean;
  websiteUrl: string;
  brandName?: string;
  logoUrl?: string;
  mediaAssets?: BrandMediaAssetItem[];
  primaryHex: string;
  secondaryHex?: string;
  paperHex?: string;
  inkHex?: string;
  paletteHexes?: string[];
  displayFont?: string;
  bodyFont?: string;
  fontCssUrls?: string[];
  fontFaceCss?: string;
  extractedOfferSummary: string;
  crawledPagesCount: number;
  selectedGoals: string[];
  selectedVibes: string[];
  selectedPeeves: string[];
  spokenAnswer1: string;
  spokenAnswer2: string;
  roleVibeOverride: string;
  voiceTakeOverride: string;
  visualTheme: "Bold Brand Color" | "Light Editorial Paper" | "Dark Minimal Obsidian";
  selectedVoiceId: string;
  linkedinAccount: ConnectedLinkedInAccount | null;
  analyzedPostsCount: number;
  linkedinScanStatus: ScanRunStatus;
  siteCrawlStatus: ScanRunStatus;
  starterPostsStatus: ScanRunStatus;
  clonedStyles: ClonedStyleRecord[];
  starterPosts: StarterPostCardRecord[];
  version: number;
}

const globalRef = globalThis as unknown as {
  __btpOnboardingStore?: Map<string, OnboardingWorkspaceState>;
};

function getStore(): Map<string, OnboardingWorkspaceState> {
  if (!globalRef.__btpOnboardingStore) {
    globalRef.__btpOnboardingStore = new Map<string, OnboardingWorkspaceState>();
  }
  return globalRef.__btpOnboardingStore;
}

export function getOrCreateOnboardingState(input: {
  workspaceId: string;
  ownerUserId: string;
  fullName: string;
}): OnboardingWorkspaceState {
  const store = getStore();
  const existing = store.get(input.workspaceId);
  if (existing) {
    return structuredClone(existing);
  }

  const live = isLivePostgresMode();
  const initial: OnboardingWorkspaceState = {
    workspaceId: input.workspaceId,
    ownerUserId: input.ownerUserId,
    fullName: input.fullName,
    onboardingStep: 1,
    onboardingCompleted: false,
    icpRole: "founder",
    customRoleLabel: "",
    hasCompanyBrand: true,
    websiteUrl: live ? "" : "https://brandtopost.com",
    primaryHex: "#134E8E",
    extractedOfferSummary: "",
    crawledPagesCount: live ? 0 : 9,
    selectedGoals: [
      "Signups & users for my product",
      "Inbound customers in my DMs",
    ],
    selectedVibes: ["Blunt & No-BS", "Contrarian Challenger"],
    selectedPeeves: [
      "✕ AI words (“Delve”, “Thrilled”, “Tapestry”)",
      "✕ Emojis on every line",
      "✕ Fake humble-brags",
    ],
    spokenAnswer1: "",
    spokenAnswer2: "",
    roleVibeOverride: "",
    voiceTakeOverride: "",
    visualTheme: "Bold Brand Color",
    selectedVoiceId: "own",
    linkedinAccount: null,
    analyzedPostsCount: live ? 0 : 34,
    linkedinScanStatus: "idle",
    siteCrawlStatus: "idle",
    starterPostsStatus: "idle",
    clonedStyles: [],
    starterPosts: [],
    version: 1,
  };

  store.set(input.workspaceId, initial);
  return structuredClone(initial);
}

export function updateOnboardingState(
  workspaceId: string,
  mutator: (draft: OnboardingWorkspaceState) => void
): OnboardingWorkspaceState {
  const store = getStore();
  const current =
    store.get(workspaceId) ??
    getOrCreateOnboardingState({
      workspaceId,
      ownerUserId: workspaceId,
      fullName: "Arjun Mehta",
    });

  const next = structuredClone(current);
  mutator(next);
  next.version += 1;
  store.set(workspaceId, next);
  scheduleWorkspacePostgresSync(workspaceId);
  return structuredClone(next);
}

export function getExistingOnboardingState(
  workspaceId: string
): OnboardingWorkspaceState | undefined {
  const found = getStore().get(workspaceId);
  return found ? structuredClone(found) : undefined;
}
