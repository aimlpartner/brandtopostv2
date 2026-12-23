import { randomUUID } from "node:crypto";
import type { BrainPerformanceMemory } from "@brandtopost/contracts";
import { getExistingOnboardingState } from "./onboarding-store";
import type { InspirationMediaCard } from "./phase6-store";
import {
  isLivePostgresMode,
  scheduleWorkspacePostgresSync,
} from "./postgres-sync";

export type { BrainPerformanceMemory };

export type BrainStoryCategory =
  | "Call Story"
  | "Real Win"
  | "Mistake"
  | "Build Log"
  | "Career Pivot";

export interface ContrarianTakeItem {
  id: string;
  myth: string;
  stance: string;
}

export interface BrainStoryItem {
  id: string;
  category: BrainStoryCategory;
  title: string;
  detail: string;
  lesson: string;
}

export interface HardGuardrailItem {
  id: string;
  label: string;
  desc: string;
  active: boolean;
}

export interface CareerChapterRow {
  period: string;
  role: string;
  lesson: string;
}

export interface BrainStateData {
  displayName: string;
  linkedinSlug: string;
  avatarUrl: string;
  headline: string;
  archetype: string;
  language: string;
  location: string;
  cadence: string;
  bio: string;
  currentChapter: string;
  credentials: string[];
  activeGoals: string[];
  careerChapters: CareerChapterRow[];
  analyzedPostsCount: number;
  exemplar1: string;
  exemplar2: string;
  contrarianTakes: ContrarianTakeItem[];
  operatingPrinciples: Array<{ title: string; detail: string }>;
  pillars: Array<{ code: string; title: string; weightPct: number; description: string }>;
  hardRules: HardGuardrailItem[];
  bannedPhrases: string[];
  naturalIdioms: string[];
  memoryFiles: Record<string, string>;
  stories: BrainStoryItem[];
  performanceMemory?: BrainPerformanceMemory | null;
}

export interface CrawledBrandPageItem {
  path: string;
  scope: string;
  tokens: string;
  status: string;
}

export interface VerifiedBrandStatItem {
  id: string;
  metric: string;
  context: string;
}

export interface BrandMediaAssetItem {
  id: string;
  source: "website" | "upload";
  label: string;
  altText?: string;
  sourceUrl?: string | null;
  r2Key?: string | null;
  dataUrl?: string | null;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  kind?: "photo" | "og_image" | "video_poster" | "background" | "upload";
  sourcePageUrl?: string;
  width?: number;
  height?: number;
  enabled: boolean;
  addedAtIso: string;
}

export interface BrandDnaStateData {
  companyBrandEnabled: boolean;
  brandName: string;
  websiteUrl: string;
  crawlStatus: "idle" | "crawling" | "ready" | "failed";
  lastSyncedAtIso?: string | null;
  extractedDisplayFont?: string;
  extractedBodyFont?: string;
  extractedFontCssUrls?: string[];
  extractedFontFaceCss?: string;
  primaryHex: string;
  secondaryHex?: string;
  paperHex?: string;
  inkHex?: string;
  paletteHexes?: string[];
  logoSvgR2Key: string | null;
  logoDataUrl: string | null;
  mediaAssets?: BrandMediaAssetItem[];
  categoryOneLiner: string;
  whyNow: string;
  elevatorPitch: string;
  foundingOrigin: string;
  crawledPages: CrawledBrandPageItem[];
  softCtas: string;
  firstCommentCtas: string;
  verifiedStats: VerifiedBrandStatItem[];
  brandDocs: Record<string, string>;
}

export interface WritingStyleEntry {
  id: string;
  name: string;
  initials: string;
  avatarBg: string;
  avatarUrl: string;
  tag: string;
  type: "Own" | "Vault" | "Custom";
  status: "analyzing" | "ready" | "failed";
  sourceMeta: string;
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

export interface SuggestedPostIdeaItem {
  label: string;
  type: "story" | "contrarian" | "howto" | "win" | "bts";
  topic: string;
  proof: string;
}

export interface WorkspaceSuggestedIdeasCache {
  contextKey: string;
  generatedAtIso: string;
  items: SuggestedPostIdeaItem[];
}

export interface InspirationDraftReference {
  postId: string;
  author: string;
  outlier: number;
  topicTag: string;
  previewText: string;
  fullText: string;
  media: InspirationMediaCard;
}

export interface WorkspaceCoreState {
  workspaceId: string;
  ownerUserId: string;
  plan: "free" | "pro" | "team";
  activeStyleId: string;
  timezone: string;
  linkedinConnected?: boolean;
  visualsUsed: number;
  visualsLimit: number;
  swipesCount: number;
  scheduledCount: number;
  draftPrefill: {
    source?: "inspiration" | "story_vault" | "analytics" | "voice";
    postType: "story" | "contrarian" | "howto" | "win" | "bts";
    topic: string;
    proof: string;
    requestedVisualFormat?: "auto" | "single" | "pdf_deck" | "none";
    inspiration?: InspirationDraftReference;
  } | null;
  suggestedIdeas?: WorkspaceSuggestedIdeasCache | null;
  brain: BrainStateData;
  brand: BrandDnaStateData;
  styles: WritingStyleEntry[];
  version: number;
}

export const DUMMY_ARCHETYPE_STYLE_IDS: ReadonlySet<string> = new Set([
  "blunt_operator",
  "contrarian_challenger",
  "tactical_playbook",
  "story_first_builder",
  "proof_teardown",
  "executive_memo",
  "anti_slop_essayist",
  "transparent_shipper",
]);

const DEFAULT_WRITING_STYLES: WritingStyleEntry[] = [
  {
    id: "own",
    name: "My own voice",
    initials: "AM",
    avatarBg: "#121210",
    avatarUrl: "https://i.pravatar.cc/120?img=68",
    tag: "34 posts synced",
    type: "Own",
    status: "ready",
    sourceMeta: "Synced from your LinkedIn history & voice calls · schema v6",
    stats: {
      avgChars: "780 chars",
      oneLine: "62% 1-line",
      hookMax: "< 55 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Lead with a real test or customer observation",
      "Keep opening line under 55 characters",
      "Drop straight into the moment with zero warm-up",
    ],
    rhythm: [
      "1 to 2 lines per paragraph block",
      "Use plain digits (6 demos, 20 accounts, 180ms)",
      "End on one quiet grounded takeaway",
    ],
    banned: [
      "Never use em dashes (—)",
      "Zero emojis & zero keyword #hashtags",
      'No "Delve", "Game-changer", or engagement bait',
    ],
    moves: [
      {
        label: "Myth → Metric Flip",
        desc: "Open on a mainstream habit, counter it with a real test number on line 2.",
      },
      {
        label: "Cold Room Scene",
        desc: "Start directly inside a customer call or product fix without preamble.",
      },
      {
        label: "Quiet Principle Close",
        desc: "Close on one crisp sentence — never beg for comments or reposts.",
      },
    ],
    samplePost:
      "Everyone tells founders to post daily AI templates.\n\nWe audited 20 B2B accounts doing exactly that. Reach dropped on 17 of them.\n\nLast month a founder recorded a 2-minute raw voice rant right after a call. Zero polish. It booked 6 inbound demos in 7 days.\n\nLinkedIn is rarely a writing problem. It is a capture problem.",
  },
  {
    id: "blunt_operator",
    name: "Blunt Operator",
    initials: "BO",
    avatarBg: "#134E8E",
    avatarUrl: "",
    tag: "Short lines · hard numbers",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "680 chars",
      oneLine: "74% 1-line",
      hookMax: "< 48 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Open with a concrete metric or blunt operational truth",
      "Drop real ARR, latency, or conversion numbers before line 3",
      'Cut every softening qualifier ("maybe", "in my opinion")',
    ],
    rhythm: [
      "Rapid-fire single-line drops",
      "Heavy contrast between old consensus and real results",
      "Direct, unfiltered operator-to-operator tone",
    ],
    banned: [
      "No buzzwords or motivational filler",
      "No engagement-pod sign-offs",
      "No hedging or corporate PR disclaimers",
    ],
    moves: [
      {
        label: "Unpopular Truth Opener",
        desc: "Call out an expensive B2B mistake bluntly in the first 6 words.",
      },
      {
        label: "Hard Revenue Proof",
        desc: "Anchor every claim in concrete pipeline, CAC, or retention math.",
      },
      {
        label: "Zero-Fluff Punchline",
        desc: "Stop immediately once the point lands — no summary paragraph.",
      },
    ],
    samplePost:
      "Unpopular truth:\n\nDaily AI templates are killing your LinkedIn pipeline.\n\nWe checked 20 B2B accounts running them. 17 watched their reach collapse.\n\nOne founder ditched templates, spoke for 2 minutes after a real call, and booked 6 demos in a week.\n\nBuyers ignore brochures. They reply to real proof.",
  },
  {
    id: "contrarian_challenger",
    name: "Contrarian Challenger",
    initials: "CC",
    avatarBg: "#18181B",
    avatarUrl: "",
    tag: "Challenges consensus",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "760 chars",
      oneLine: "68% 1-line",
      hookMax: "< 52 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Dismantle popular industry advice in the very first line",
      "Name why the default playbook fails in real buyer conversations",
      "Follow immediately with what actually worked in testing",
    ],
    rhythm: [
      "Sharp contrast pairs (what everyone preaches vs. what works)",
      "Crisp 1-2 line paragraphs wrapped cleanly at 50 chars",
      "Memorable 1-sentence reframe at the close",
    ],
    banned: [
      "No generic ChatGPT transitions",
      "No lukewarm fence-sitting",
      "No empty hook-bait without real evidence",
    ],
    moves: [
      {
        label: "Consensus Flip",
        desc: "Challenge a sacred cow in your category on line 1.",
      },
      {
        label: "Tested Reality Contrast",
        desc: "Show the exact side-by-side difference from real customer work.",
      },
      {
        label: "Quotable Reframe",
        desc: "Close with a sharp principle readers remember all week.",
      },
    ],
    samplePost:
      "Everyone tells B2B teams to post every single morning.\n\nWe tested that advice across 20 accounts. Quality beat daily frequency by 10x.\n\nTwo honest stories pulled from real work earned 4x more buyer DMs than 30 safe templates.\n\nStop feeding the algorithm noise. Publish when you have real signal.",
  },
  {
    id: "tactical_playbook",
    name: "Tactical Playbook",
    initials: "TP",
    avatarBg: "#1B4332",
    avatarUrl: "",
    tag: "Numbered frameworks",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "890 chars",
      oneLine: "58% list",
      hookMax: "< 62 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Promise a clear step-by-step outcome immediately",
      "Pair a 1-line opener with a crisp re-hook",
      "Name the exact timeframe or count (3 steps, 2 minutes)",
    ],
    rhythm: [
      "Symmetrical numbered or bulleted breakdowns",
      "Short parallel sentences with clean whitespace",
      "One memorable closing aphorism",
    ],
    banned: [
      "No walls of text over 2 lines",
      "No vague theories without actionable steps",
      "No cluttered punctuation or hype adjectives",
    ],
    moves: [
      {
        label: "Outcome + Colon Hook",
        desc: "State the exact system upfront so readers know what they will save.",
      },
      {
        label: "Symmetrical 3-Step List",
        desc: "Keep every step parallel in grammar and length for mobile scanning.",
      },
      {
        label: "Aphorism Close",
        desc: "Distill the system into a quotable 1-line closing truth.",
      },
    ],
    samplePost:
      "How to turn one real customer call into a week of LinkedIn authority:\n\n1. Record a 2-minute raw voice note right after hanging up.\n2. Pull out 1 specific objection and 1 concrete number.\n3. Cut warm-up intros, emojis, and generic template phrases.\n\nTwo honest operator stories outperform 30 recycled posts.",
  },
  {
    id: "story_first_builder",
    name: "Story-First Builder",
    initials: "SB",
    avatarBg: "#7C2D12",
    avatarUrl: "",
    tag: "Mid-moment stories",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "940 chars",
      oneLine: "65% 1-line",
      hookMax: "< 54 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Start right in the middle of a real human moment",
      "Create an honest curiosity gap on line 2",
      'Speak directly to "you" like talking to a sharp peer',
    ],
    rhythm: [
      "Story -> Turning Point -> Practical takeaway",
      "Tight visual stair-step pacing across mobile folds",
      "End with a direct, genuine peer question",
    ],
    banned: [
      'No robotic transitions ("Here is the kicker")',
      "No stiff corporate vocabulary",
      "No detached textbook lecturing",
    ],
    moves: [
      {
        label: "In-Media-Res Opening",
        desc: "Drop straight into a relatable confession or conversation.",
      },
      {
        label: "2-Line Curiosity Bridge",
        desc: "Pull the reader cleanly past LinkedIn's '...more' fold.",
      },
      {
        label: "Warm Peer Question",
        desc: "Invite thoughtful replies from practitioners, not empty one-word comments.",
      },
    ],
    samplePost:
      "A founder showed me 14 ChatGPT drafts sitting untouched in his folder.\n\nHe was too embarrassed to publish a single one.\n\nNot because he had nothing to say. Because every draft sounded like a corporate robot instead of him.\n\nWe switched him to 2-minute voice notes right after calls. 6 demos in 7 days.\n\nHow are you capturing real stories before the details fade?",
  },
];

const EXTRA_ARCHETYPE_STYLES: Record<string, WritingStyleEntry> = {
  proof_teardown: {
    id: "proof_teardown",
    name: "Proof & Teardown",
    initials: "PT",
    avatarBg: "#18181B",
    avatarUrl: "",
    tag: "Before/after audits",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "840 chars",
      oneLine: "61% short",
      hookMax: "< 56 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Name the exact expensive bottleneck before proposing a fix",
      "Show before-and-after metrics in the first 3 lines",
    ],
    rhythm: [
      "Diagnostic setup -> 3 concrete fixes -> plain-digit lift",
      "Calm specialist tone with zero sleazy pitches",
    ],
    banned: [
      'No sleazy "DM me READY" CTAs',
      "No fabricated screenshots or vague claims",
    ],
    moves: [
      {
        label: "Bottleneck Diagnosis",
        desc: "Pinpoint why the buyer's current approach stalls conversions.",
      },
      {
        label: "Before / After Delta",
        desc: "Anchor the teardown in concrete numbers and timeframe.",
      },
    ],
    samplePost:
      "Most B2B teams spend 3 months redesigning their homepage when their offer clarity is broken.\n\nWe rewrote just 4 sections around buyer pain instead:\n\n1. Replaced vague slogans with the #1 buyer bottleneck.\n2. Moved real customer proof above the fold.\n3. Cut demo form fields from 9 down to 3.\n\nDemo conversions jumped 38% in 14 days.",
  },
  executive_memo: {
    id: "executive_memo",
    name: "Executive Memo",
    initials: "EM",
    avatarBg: "#134E8E",
    avatarUrl: "",
    tag: "Calm board-level clarity",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "860 chars",
      oneLine: "52% 2-line",
      hookMax: "< 60 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Frame a real leadership or scaling trade-off calmly",
      "Lead with hard-won operational judgment",
    ],
    rhythm: [
      "Measured 2-line paragraphs with zero bro-etry",
      "Clear strategic context -> trade-off -> operating principle",
    ],
    banned: [
      "No hype superlatives or dramatic 1-word lines",
      "No corporate jargon or hashtags",
    ],
    moves: [
      {
        label: "Trade-Off Framing",
        desc: "Show both sides of a hard leadership decision honestly.",
      },
      {
        label: "Durable Principle Close",
        desc: "End with an operating rule leaders can bring to their next meeting.",
      },
    ],
    samplePost:
      "When an organization slows down, leaders almost always add another weekly alignment sync.\n\nAcross 3 scaling cycles, the opposite fix worked every time.\n\nCutting 2 layers of status meetings and assigning single-owner outcomes doubled shipping velocity within one quarter.\n\nClarity of ownership scales better than process.",
  },
  anti_slop_essayist: {
    id: "anti_slop_essayist",
    name: "Sharp Essayist",
    initials: "SE",
    avatarBg: "#7C2D12",
    avatarUrl: "",
    tag: "Tight hooks · zero clichés",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "740 chars",
      oneLine: "66% 1-line",
      hookMax: "< 48 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Every word in line 1 earns line 2 with zero throat-clearing",
      "Lead with a spiky observation backed by lived craft",
    ],
    rhythm: [
      "Crisp active verbs and concrete nouns",
      "Tight cadence with generous whitespace",
    ],
    banned: [
      'No AI clichés ("delve", "tapestry", "thrilled")',
      "No filler transitions or em dashes",
    ],
    moves: [
      {
        label: "Zero-Warmup Hook",
        desc: "Delete the first sentence if the post actually starts on sentence two.",
      },
      {
        label: "Quotable Close",
        desc: "Land cleanly on one sharp editorial line.",
      },
    ],
    samplePost:
      "Good LinkedIn writing sounds like a smart operator talking at dinner.\n\nBad LinkedIn writing sounds like a press release trying to go viral.\n\nStrip the buzzwords. Keep the 2-minute story you told right after the call.\n\nVoice is what remains when you stop performing.",
  },
  transparent_shipper: {
    id: "transparent_shipper",
    name: "Build-in-Public Log",
    initials: "BP",
    avatarBg: "#1B4332",
    avatarUrl: "",
    tag: "Shipped, broke & learned",
    type: "Vault",
    status: "ready",
    sourceMeta: "Built-in BrandToPost Editorial Archetype · schema v6",
    stats: {
      avgChars: "810 chars",
      oneLine: "60% short",
      hookMax: "< 56 chars",
      clean: "0 emojis · 0 —",
    },
    hooks: [
      "Open with the exact bottleneck or bug you tackled this week",
      "Share plain-digit before/after engineering or product metrics",
    ],
    rhythm: [
      "Problem -> What broke -> Exact fix -> Lesson",
      "Humble, technical, zero-hype builder notes",
    ],
    banned: [
      "No vague resume buzzwords",
      "No performative hustle bragging",
    ],
    moves: [
      {
        label: "Changelog Opener",
        desc: "State the concrete problem and result in plain digits.",
      },
      {
        label: "Reusable Fix",
        desc: "Explain the root cause clearly enough for peers to learn from it.",
      },
    ],
    samplePost:
      "We cut a 4-second search query down to 180ms in 30 lines of code this week.\n\n1. Stopped guessing it was an infrastructure scaling problem.\n2. Profiled the real query plan under load.\n3. Added 1 composite index and removed 2 redundant joins.\n\nAlways measure the bottleneck before rewriting the system.",
  },
};

const globalWsStore = globalThis as unknown as {
  __btpWorkspaceCoreStore?: Map<string, WorkspaceCoreState>;
};

function getWsMap(): Map<string, WorkspaceCoreState> {
  if (!globalWsStore.__btpWorkspaceCoreStore) {
    globalWsStore.__btpWorkspaceCoreStore = new Map<string, WorkspaceCoreState>();
  }
  return globalWsStore.__btpWorkspaceCoreStore;
}

export function getExistingWorkspaceCoreState(
  workspaceId: string
): WorkspaceCoreState | undefined {
  const existing = getWsMap().get(workspaceId);
  return existing ? structuredClone(existing) : undefined;
}

export function getOrCreateWorkspaceCoreState(input: {
  workspaceId: string;
  ownerUserId: string;
  fullName: string;
}): WorkspaceCoreState {
  const map = getWsMap();
  const existing = map.get(input.workspaceId);
  if (existing) {
    return structuredClone(existing);
  }

  const ob = getExistingOnboardingState(input.workspaceId);

  const importedCustomStyles: WritingStyleEntry[] = (ob?.clonedStyles ?? []).map(
    (s) => ({
      id: s.id,
      name: s.name,
      initials: s.initials,
      avatarBg: s.avatarBg,
      avatarUrl: s.avatarUrl,
      tag: s.shortTag || "Cloned via Apify",
      type: "Custom",
      status: s.status,
      sourceMeta:
        s.compiledVoice?.sourceMeta ??
        "Imported LinkedIn creator posts via Apify · schema v6",
      stats: s.compiledVoice?.stats ?? {
        avgChars: "810 chars",
        oneLine: "64% 1-line",
        hookMax: "< 56 chars",
        clean: "0 emojis · 0 —",
      },
      hooks: s.compiledVoice?.hooks ?? [
        "Pattern-interrupt opening line under 12 words",
        "Drop specific concrete proof before the fold",
      ],
      rhythm: s.compiledVoice?.rhythm ?? [
        "Short scannable mobile blocks",
        "Clean white-space pacing with plain digits",
      ],
      banned: s.compiledVoice?.banned ?? [
        "Zero em dashes",
        "Zero AI cliché phrases or hashtags",
      ],
      moves: s.compiledVoice?.moves ?? [
        {
          label: "Direct Opener",
          desc: "Open with a sharp observed insight instead of a warm-up.",
        },
        {
          label: "Evidence Block",
          desc: "Follow immediately with one concrete number or story.",
        },
      ],
      samplePost:
        s.compiledVoice?.samplePost ??
        `Here is the pattern across ${s.name}'s top LinkedIn posts:\n\n1. Cut the warm-up intro completely.\n2. Share one real test with concrete numbers.\n3. End cleanly on a single grounded takeaway.`,
    })
  );

  const selectedExtraArchetype =
    ob?.selectedVoiceId && EXTRA_ARCHETYPE_STYLES[ob.selectedVoiceId]
      ? [structuredClone(EXTRA_ARCHETYPE_STYLES[ob.selectedVoiceId]!)]
      : [];

  const liveMode = isLivePostgresMode();

  if (liveMode) {
    const rawDisplayName =
      ob?.linkedinAccount?.displayName ??
      (ob?.fullName && ob.fullName !== "Arjun Mehta" ? ob.fullName : input.fullName);
    const resolvedDisplayName =
      rawDisplayName && rawDisplayName !== "Arjun Mehta" ? rawDisplayName : "Founder";
    const ownerInitials = resolvedDisplayName
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "ME";
    const hasLinkedIn = Boolean(ob?.linkedinAccount?.externalAccountId);
    const realAvatarUrl =
      ob?.linkedinAccount?.avatarUrl &&
      !ob.linkedinAccount.avatarUrl.includes("pravatar.cc")
        ? ob.linkedinAccount.avatarUrl
        : "";
    const cleanDomainFromSite = (ob?.websiteUrl ?? "")
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\/.*$/, "");
    const derivedBrandRoot = cleanDomainFromSite.split(".")[0] ?? "";
    const derivedBrandName =
      derivedBrandRoot.length > 1
        ? derivedBrandRoot.charAt(0).toUpperCase() + derivedBrandRoot.slice(1)
        : derivedBrandRoot;

    const ownLiveStyle: WritingStyleEntry = {
      id: "own",
      name: "My own voice",
      initials: ownerInitials,
      avatarBg: "#121210",
      avatarUrl: realAvatarUrl,
      tag: hasLinkedIn
        ? `${ob?.analyzedPostsCount ?? 0} posts synced`
        : "Not synced yet",
      type: "Own",
      status: "ready",
      sourceMeta: hasLinkedIn
        ? "Synced from your LinkedIn history & voice notes · schema v6"
        : "Connect LinkedIn or record a voice note to calibrate · schema v6",
      stats: {
        avgChars:
          hasLinkedIn && (ob?.analyzedPostsCount ?? 0) > 0 ? "780 chars" : "—",
        oneLine:
          hasLinkedIn && (ob?.analyzedPostsCount ?? 0) > 0
            ? "Short blocks"
            : "—",
        hookMax: "< 55 chars",
        clean: "0 emojis · 0 —",
      },
      hooks: [
        "Open directly on a real moment, lesson, or observation",
        "Keep the opening line under 55 characters for mobile fold",
      ],
      rhythm: [
        "1 to 2 lines per paragraph block",
        "Use concrete numbers and plain specifics over generic claims",
        "End on one quiet grounded takeaway",
      ],
      banned: [
        "Never use em dashes (—)",
        "Zero emojis & zero keyword #hashtags",
        'No "Delve", "Game-changer", or engagement bait',
      ],
      moves: [
        {
          label: "Direct Scene Opener",
          desc: "Drop straight into a real customer call, build moment, or insight with zero warm-up.",
        },
        {
          label: "Grounded Principle Close",
          desc: "Close on one crisp sentence — never beg for comments or reposts.",
        },
      ],
      samplePost: "",
    };

    const liveStyles: WritingStyleEntry[] = [
      ownLiveStyle,
      ...importedCustomStyles,
    ];
    const resolvedActiveStyleId =
      ob?.selectedVoiceId &&
      liveStyles.some((s) => s.id === ob.selectedVoiceId)
        ? ob.selectedVoiceId
        : importedCustomStyles[0]?.id ?? "own";

    const initialStories: BrainStoryItem[] = [];
    if (ob?.spokenAnswer1 && ob.spokenAnswer1.trim().length > 0) {
      initialStories.push({
        id: randomUUID(),
        category: "Call Story",
        title: ob.spokenAnswer1.trim(),
        detail: ob.spokenAnswer2?.trim() || "Onboarding voice kickoff",
        lesson: ob.voiceTakeOverride?.trim() || ob.spokenAnswer2?.trim() || "Captured during onboarding",
      });
    }

    const mappedCrawlStatus: BrandDnaStateData["crawlStatus"] =
      ob?.siteCrawlStatus === "running"
        ? "crawling"
        : ob?.siteCrawlStatus === "ready"
          ? "ready"
          : ob?.siteCrawlStatus === "failed"
            ? "failed"
            : "idle";

    const liveCreated: WorkspaceCoreState = {
      workspaceId: input.workspaceId,
      ownerUserId: input.ownerUserId,
      plan: "free",
      activeStyleId: resolvedActiveStyleId,
      timezone: "Asia/Kolkata",
      linkedinConnected: hasLinkedIn,
      visualsUsed: 0,
      visualsLimit: 5,
      swipesCount: 0,
      scheduledCount: 0,
      draftPrefill: null,
      suggestedIdeas: null,
      brain: {
        displayName: resolvedDisplayName,
        linkedinSlug: ob?.linkedinAccount?.linkedinSlug ?? "",
        avatarUrl: realAvatarUrl,
        headline: ob?.linkedinAccount?.headline ?? "",
        archetype: ob?.selectedVibes?.[0] ?? "",
        language: "English",
        location: "",
        cadence: "",
        bio: "",
        currentChapter: ob?.spokenAnswer1?.trim() ?? "",
        credentials: [],
        activeGoals: ob?.selectedGoals ? [...ob.selectedGoals] : [],
        careerChapters: [],
        analyzedPostsCount: hasLinkedIn ? (ob?.analyzedPostsCount ?? 0) : 0,
        exemplar1: "",
        exemplar2: "",
        contrarianTakes: [],
        operatingPrinciples: [],
        pillars: [],
        hardRules: [
          {
            id: "no_emojis",
            label: "Forbid all emojis",
            desc: "Zero emojis anywhere in hooks, bullets, or closings",
            active: true,
          },
          {
            id: "no_em_dash",
            label: "Forbid em dashes (—)",
            desc: "Replace all AI-telltale em dashes with clean periods, commas, or colons",
            active: true,
          },
          {
            id: "no_hashtags",
            label: "Forbid keyword #hashtags",
            desc: "Strip #B2BSaaS #Leadership spam from post footers automatically",
            active: true,
          },
          {
            id: "always_numerals",
            label: "Always write numerals",
            desc: 'Write plain digits (e.g. 6, 31%, 24h) instead of spelling out numbers',
            active: true,
          },
          {
            id: "max_3_lines",
            label: "Max 3 lines per paragraph block",
            desc: "Enforce LinkedIn mobile scannability at 50 chars/line wrap",
            active: true,
          },
          {
            id: "no_engagement_bait",
            label: "Block engagement-bait closings",
            desc: 'Never end with "Agree? Drop a comment below!" or "P.S. Repost this"',
            active: true,
          },
          {
            id: "no_throat_clearing",
            label: "Strip warm-up throat-clearing intros",
            desc: 'Delete "In today\'s fast-paced world..." and open directly in the scene',
            active: true,
          },
          {
            id: "zero_invented_metrics",
            label: "Zero invented personal metrics",
            desc: "Only cite numbers present in Story Vault or current prompt input",
            active: true,
          },
        ],
        bannedPhrases: [
          "Delve",
          "Tapestry",
          "Game-changer",
          "Thrilled to announce",
          "In today's landscape",
          "Let's dive in",
          "Unleash",
          "Unlock your potential",
        ],
        naturalIdioms: [],
        memoryFiles: {},
        stories: initialStories,
        performanceMemory: null,
      },
      brand: {
        companyBrandEnabled: ob ? ob.hasCompanyBrand : false,
        brandName: derivedBrandName,
        websiteUrl: ob?.websiteUrl ?? "",
        crawlStatus: mappedCrawlStatus,
        lastSyncedAtIso: null,
        extractedDisplayFont: ob?.displayFont,
        extractedBodyFont: ob?.bodyFont,
        extractedFontCssUrls: ob?.fontCssUrls,
        extractedFontFaceCss: ob?.fontFaceCss,
        primaryHex: ob?.primaryHex ?? "#134E8E",
        secondaryHex: ob?.secondaryHex,
        paperHex: ob?.paperHex,
        inkHex: ob?.inkHex,
        paletteHexes: ob?.paletteHexes,
        logoSvgR2Key: null,
        logoDataUrl: ob?.logoUrl ?? null,
        mediaAssets: ob?.mediaAssets ? structuredClone(ob.mediaAssets) : [],
        categoryOneLiner: ob?.extractedOfferSummary ?? "",
        whyNow: "",
        elevatorPitch: "",
        foundingOrigin: "",
        crawledPages: [],
        softCtas: "",
        firstCommentCtas: "",
        verifiedStats: [],
        brandDocs: {},
      },
      styles: liveStyles,
      version: 1,
    };

    map.set(input.workspaceId, liveCreated);
    return structuredClone(liveCreated);
  }

  const created: WorkspaceCoreState = {
    workspaceId: input.workspaceId,
    ownerUserId: input.ownerUserId,
    plan: liveMode ? "free" : "pro",
    activeStyleId: ob?.selectedVoiceId ?? "own",
    timezone: "Asia/Kolkata",
    visualsUsed: liveMode ? 0 : 14,
    visualsLimit: liveMode ? 5 : 20,
    swipesCount: 24,
    scheduledCount: liveMode ? 0 : 4,
    draftPrefill: null,
    brain: {
      displayName: ob?.linkedinAccount?.displayName ?? input.fullName,
      linkedinSlug:
        ob?.linkedinAccount?.linkedinSlug ??
        (liveMode
          ? input.fullName.toLowerCase().replace(/[^a-z0-9]+/g, "") || "builder"
          : "arjunmehta"),
      avatarUrl:
        ob?.linkedinAccount?.avatarUrl ?? "https://i.pravatar.cc/120?img=68",
      headline:
        "Product Builder & B2B Operator · Writing honest lessons from shipping software, fixing conversion bottlenecks, and talking to users.",
      archetype: "Pragmatic Builder",
      language: "US English",
      location: "San Francisco · Remote",
      cadence: "3–4 posts / wk",
      bio: "Spent 8 years building B2B software as an engineer, product lead, and founder. Obsessed with plain-English clarity, unsexy operational fixes, and turning raw day-to-day lessons into useful writing instead of performative thought leadership.",
      currentChapter:
        "Auditing real founder & operator workflows, cutting bloat out of product onboarding, and proving that 2 grounded stories a week beat posting recycled templates every morning.",
      credentials: [
        "Audited 20+ B2B founder LinkedIn accounts & tracked reach vs. inbound DMs.",
        "Scaled product teams from 0→1 across 3 SaaS launches (including 1 painful flop).",
        "Cut a 4-second production bottleneck to 180ms and lifted pricing conversion +31%.",
        "Conducted 140+ raw buyer discovery calls in the last 18 months.",
      ],
      activeGoals:
        ob && ob.selectedGoals.length > 0
          ? ob.selectedGoals
          : [
              "Inbound buyer & client DMs",
              "High-trust peer & operator network",
              "Career & consulting optionality",
            ],
      careerChapters: [
        {
          period: "2018–2020",
          role: "Backend Engineer",
          lesson:
            "Learned to profile real bottlenecks before rewriting systems — saved a team 6 months of wasted migration work.",
        },
        {
          period: "2020–2022",
          role: "First Failed Startup",
          lesson:
            "Spent 9 months perfecting features in private with zero public distribution; launched to crickets. Never building in silence again.",
        },
        {
          period: "2022–2024",
          role: "Head of Product & GTM",
          lesson:
            "Cut 5 messy pricing tiers to 2 (+31% demo-to-paid) and rewrote 4 homepage sections (+38% demos in 14 days).",
        },
        {
          period: "2024–Now",
          role: "Independent Founder & Writer",
          lesson:
            "Audited 20 founder profiles, ditched generic AI templates, and built a voice-first workflow around raw spoken stories.",
        },
      ],
      analyzedPostsCount: ob?.analyzedPostsCount ?? 34,
      exemplar1:
        "Everyone tells founders to post daily AI templates.\n\nWe audited 20 B2B accounts doing exactly that. Reach dropped on 17 of them.\n\nThe problem was never frequency. Every post sounded like the same polite LinkedIn brochure.\n\nTwo messy stories pulled straight from real work outperform 30 safe templates every single time.",
      exemplar2:
        "How we cut a 4-second search query down to 180ms in 30 lines of code:\n\n1. Stopped guessing it was a database scaling issue.\n2. Profiled the exact query plan first.\n3. Added 1 composite index and killed 2 redundant joins.\n\nMeasure the actual bottleneck before rewriting the system.",
      contrarianTakes: [
        {
          id: randomUUID(),
          myth: "Post every single morning using viral AI templates to hack LinkedIn reach.",
          stance:
            "Two honest stories pulled from real work beat 30 recycled AI templates every time.",
        },
        {
          id: randomUUID(),
          myth: "You need a massive audience of 50,000 followers before LinkedIn drives real pipeline or offers.",
          stance:
            "300 peers and buyers who trust your judgment outperform 50,000 passive likes.",
        },
        {
          id: randomUUID(),
          myth: "Founders struggle on LinkedIn because they are bad writers who need better prompt libraries.",
          stance:
            "LinkedIn is rarely a writing problem. It is a capture problem — speak right after real work.",
        },
        {
          id: randomUUID(),
          myth: "More alignment meetings and longer status docs fix slow-moving teams.",
          stance:
            "Cutting 2 layers of weekly syncs and assigning single-owner outcomes doubles shipping speed.",
        },
      ],
      operatingPrinciples: [
        {
          title: "Specificity beats frequency.",
          detail:
            "One concrete story with real numbers earns more trust than 20 generic tips.",
        },
        {
          title: "Speak first, edit second.",
          detail:
            "People sound sharp on calls and stiff in Google Docs — capture voice before structuring.",
        },
        {
          title: "Measure before rewriting.",
          detail:
            "In code, pricing, and messaging, fix the 1 real bottleneck before blowing everything up.",
        },
        {
          title: "Write for peers, not the algorithm.",
          detail:
            "If a respected operator wouldn't save or forward it, delete it.",
        },
      ],
      pillars: [
        {
          code: "01",
          title: "Building & Shipping in Public",
          weightPct: 35,
          description:
            "Raw architecture decisions, unsexy fixes, pricing tests, and real trade-offs while shipping work week to week.",
        },
        {
          code: "02",
          title: "Customer & Peer Call Truths",
          weightPct: 30,
          description:
            "Exact objections, frustrations, and moments of clarity heard directly in real conversations — zero made-up personas.",
        },
        {
          code: "03",
          title: "Anti-Slop Writing & Distribution",
          weightPct: 20,
          description:
            "How to capture real human stories via voice, kill robotic phrasing, and earn warm inbound trust without posting daily fluff.",
        },
        {
          code: "04",
          title: "Team Ownership & Operator Systems",
          weightPct: 15,
          description:
            "Cutting status theatre, clear decision ownership, deep work blocks, and running small high-leverage teams cleanly.",
        },
      ],
      hardRules: [
        {
          id: "no_emojis",
          label: "Forbid all emojis",
          desc: "Zero emojis anywhere in hooks, bullets, or closings",
          active: true,
        },
        {
          id: "no_em_dash",
          label: "Forbid em dashes (—)",
          desc: "Replace all AI-telltale em dashes with clean periods, commas, or colons",
          active: true,
        },
        {
          id: "no_hashtags",
          label: "Forbid keyword #hashtags",
          desc: "Strip #B2BSaaS #Leadership spam from post footers automatically",
          active: true,
        },
        {
          id: "always_numerals",
          label: "Always write numerals",
          desc: 'Write 6, 31%, 180ms instead of spelling out "six" or "thirty-one percent"',
          active: true,
        },
        {
          id: "max_3_lines",
          label: "Max 3 lines per paragraph block",
          desc: "Enforce LinkedIn mobile scannability at 50 chars/line wrap",
          active: true,
        },
        {
          id: "no_engagement_bait",
          label: "Block engagement-bait closings",
          desc: 'Never end with "Agree? Drop a comment below!" or "P.S. Repost this"',
          active: true,
        },
        {
          id: "no_throat_clearing",
          label: "Strip warm-up throat-clearing intros",
          desc: 'Delete "In today\'s fast-paced world..." and open directly in the scene',
          active: true,
        },
        {
          id: "zero_invented_metrics",
          label: "Zero invented personal metrics",
          desc: "Only cite numbers present in Story Vault or current prompt input",
          active: true,
        },
      ],
      bannedPhrases: [
        "Delve",
        "Tapestry",
        "Game-changer",
        "Thrilled to announce",
        "In today's landscape",
        "Let's dive in",
        "Unleash",
        "Here's the kicker",
        "Fast forward to today",
        "Quietly revolutionizing",
        "Comment YES below",
        "Unlock your potential",
      ],
      naturalIdioms: [
        "unsexy fix",
        "capture problem",
        "scar tissue",
        "operator math",
        "zero warm-up",
        "shipped to real users",
        "plain English",
      ],
      memoryFiles: {
        "voice/style.md":
          "# Personal Voice & Cadence (v6)\n- Tone: Blunt, pragmatic builder, natural conversational contractions.\n- Layout: 62% single-line paragraphs; 29% 2-line; max 3 lines per block.\n- Post length: 540–1,040 chars (avg 780), 6–13 paragraph blocks.\n- Hard Rules: Zero emojis, zero em dashes, zero keyword #hashtags.\n- Numbers: Always write digits (6 demos, 31%, 180ms).",
        "identity/founder.md":
          "# Arjun Mehta\n- Role: Product Builder, Operator & Founder\n- Background: 8 years building B2B software — engineer -> failed startup -> Head of Product -> independent builder.\n- Core Belief: Two honest spoken stories from real work beat 30 daily AI templates.\n- LinkedIn Goals: Inbound buyer/peer DMs, high-trust operator network, career optionality.",
        "stories/lived-wins.md":
          "# Real Lived Stories & Turning Points\n1. Audited 20 founder accounts using daily AI templates -> reach dropped on 17.\n2. Founder recorded one 2-minute raw voice rant after a lost deal -> booked 6 inbound demos in 7 days.\n3. Cut a 4-second search query down to 180ms in 30 lines of code by profiling before rewriting.\n4. Cut 5 complicated pricing tiers down to 2 -> demo-to-paid lifted +31% in 10 days.",
        "audiences/my-readers.md":
          "# My Core LinkedIn Readers\n1. Early-Stage Founders & Solo Builders who hate generic fluff.\n2. Product, Engineering & GTM Leads solving real operational bottlenecks.\n3. Independent Consultants & Fractional Execs building warm inbound trust.",
        "guardrails/not-for-me.md":
          "# Hard Personal Exclusions\n- Never use em dashes (—), emojis, or keyword #hashtags.\n- Never open with warm-up intros.\n- Never end with engagement bait.\n- Banned words: Delve, Tapestry, Game-changer, Thrilled to announce, Unleash.",
        "notes/raw-ideas.md":
          "# Captured Raw Ideas\n- Break down why relative outlier score beats raw likes.\n- Share what happened when I replaced 2 layers of weekly status syncs with a 5-line async update.\n- Why speaking for 2 minutes right after solving a problem beats sitting in front of a blank doc.",
      },
      stories: [
        {
          id: randomUUID(),
          category: "Call Story",
          title:
            "Founder with 14 untouched ChatGPT drafts switched to 2-min raw call notes",
          detail: "6 inbound demos in 7 days",
          lesson:
            "Real frustration spoken out loud connects faster than polished copy.",
        },
        {
          id: randomUUID(),
          category: "Real Win",
          title:
            "Audited 20 B2B founder profiles posting daily AI templates",
          detail: "Reach dropped on 17 of 20 accounts",
          lesson:
            "Consistency amplifies mediocrity if every post sounds identical.",
        },
        {
          id: randomUUID(),
          category: "Build Log",
          title:
            "Cut a 4-second production search query down to 180ms in 30 lines of code",
          detail: "4,000ms → 180ms in 1 afternoon",
          lesson:
            "Profile the exact query bottleneck before rewriting the whole system.",
        },
        {
          id: randomUUID(),
          category: "Real Win",
          title: "Replaced 5 confusing pricing tiers with 2 clean plans",
          detail: "+31% demo-to-paid in 10 days",
          lesson:
            "Confused buyers stall quietly instead of asking clarifying questions.",
        },
        {
          id: randomUUID(),
          category: "Mistake",
          title:
            "Spent 9 months perfecting my first startup privately with zero public distribution",
          detail: "Launched to 0 inbound signups",
          lesson:
            "Build distribution and talk to buyers from week 1 — never in silence.",
        },
      ],
      performanceMemory: null,
    },
    brand: {
      companyBrandEnabled: ob ? ob.hasCompanyBrand : true,
      brandName: "BrandToPost",
      websiteUrl: ob?.websiteUrl ?? "https://brandtopost.com",
      crawlStatus: "ready",
      primaryHex: ob?.primaryHex ?? "#134E8E",
      logoSvgR2Key: null,
      logoDataUrl: null,
      categoryOneLiner:
        "Voice-first LinkedIn Personal & Brand Content OS — turn 2-minute spoken thoughts into authentic posts and brand-locked vector PDF carousels without staring at a blank prompt box.",
      whyNow:
        "LinkedIn feeds are flooded with generic ChatGPT templates. Decision-makers ignore polished corporate fluff in 2 seconds and only engage with concrete, lived operator proof.",
      elevatorPitch:
        "BrandToPost separates your personal Founder Voice from your Company Brand DNA. Talk for 2 minutes after a call (or send a no-login link to your CEO), and ship human LinkedIn posts paired with typo-free branded PDF carousels via bundle.social and free ChatGPT/Claude MCP.",
      foundingOrigin:
        "After auditing 20 B2B founder accounts, we saw 17 lose reach using daily AI templates while a single messy 2-minute spoken rant booked 6 inbound demos in 7 days. LinkedIn is never a writing problem — it is a capture problem.",
      crawledPages: [
        {
          path: "/",
          scope: "Homepage positioning, hero & core value prop",
          tokens: "1,840",
          status: "Indexed ✓",
        },
        {
          path: "/pricing",
          scope: "Free Starter ($0), Pro Solo ($39), Team ($99)",
          tokens: "920",
          status: "Indexed ✓",
        },
        {
          path: "/voice-capture",
          scope: "Browser interviews, Daily US Call & CEO links",
          tokens: "1,310",
          status: "Indexed ✓",
        },
        {
          path: "/mcp",
          scope: "Remote OAuth 2.1 PKCE MCP server docs",
          tokens: "1,120",
          status: "Indexed ✓",
        },
      ],
      softCtas:
        '• "Curious how other founders capture raw stories without living in LinkedIn?"\n• "Want to test the 2-minute voice workflow on your own profile? Drop a DM."',
      firstCommentCtas:
        '• "Try unlimited voice interviews + free Claude MCP here: https://brandtopost.com"\n• "Connect BrandToPost inside ChatGPT for free: https://brandtopost.com/mcp"',
      verifiedStats: [
        {
          id: randomUUID(),
          metric: "6 inbound demos / 7d",
          context:
            "Booked by B2B seed founder from one 2-minute post-call voice rant",
        },
        {
          id: randomUUID(),
          metric: "17 of 20 accounts",
          context:
            "Watched LinkedIn reach drop after switching to daily generic AI templates",
        },
        {
          id: randomUUID(),
          metric: "+38% demo bookings",
          context:
            "Lifted in 14 days by rewriting 4 offer clarity sections vs. full redesign",
        },
        {
          id: randomUUID(),
          metric: "4,000ms → 180ms",
          context:
            "Search latency reduction achieved in 30 lines after profiling query plan",
        },
        {
          id: randomUUID(),
          metric: "6 hrs saved / client",
          context:
            "Weekly agency time saved replacing Slack chasing with 2-min no-login voice links",
        },
      ],
      brandDocs: {
        "brand/overview.md":
          "# BrandToPost Positioning\n- Category: Voice-first LinkedIn Personal & Brand Content OS\n- Core Wedge: 2-minute voice interviews + Native-grade 4:5 vector visuals + Free MCP\n- Publishing Partner: Official LinkedIn API via bundle.social",
        "brand/offers-pricing.md":
          "# Approved Plans & Allowances\n- Free Starter ($0/mo): Unlimited web voice interviews, Free MCP server\n- Pro Solo ($39/mo): Unlimited LinkedIn posts, 20 brand visuals/mo, 30 followed creators, Style Cloner\n- Team ($99/mo): 5 workspaces, 1-to-N Team Posts, No-Login Exec Voice Links",
        "brand/proof-bank.md":
          "# Verified Fact Bank (Zero Fabrication)\n- 6 inbound demos in 7 days from a 2-minute voice rant\n- 17 of 20 founder accounts lost reach using daily AI templates\n- +31% demo-to-paid conversion after simplifying 5 pricing tiers to 2",
      },
      mediaAssets: ob?.mediaAssets ? structuredClone(ob.mediaAssets) : [],
    },
    styles: [
      ...DEFAULT_WRITING_STYLES,
      ...selectedExtraArchetype,
      ...importedCustomStyles,
    ],
    version: 1,
  };

  map.set(input.workspaceId, created);
  return structuredClone(created);
}

export function updateWorkspaceCoreState(
  workspaceId: string,
  mutator: (draft: WorkspaceCoreState) => void
): WorkspaceCoreState {
  const map = getWsMap();
  const fallbackName =
    getExistingOnboardingState(workspaceId)?.fullName ??
    (isLivePostgresMode() ? "Founder" : "Arjun Mehta");
  const current =
    map.get(workspaceId) ??
    getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: workspaceId,
      fullName: fallbackName,
    });

  const next = structuredClone(current);
  mutator(next);
  next.version += 1;
  map.set(workspaceId, next);
  scheduleWorkspacePostgresSync(workspaceId);
  return structuredClone(next);
}
