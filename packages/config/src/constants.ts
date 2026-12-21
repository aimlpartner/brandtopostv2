export const GEMINI_MODELS = {
  writerPrimary: "gemini-4-carbon",
  writerFallback: "gemini-4-neon",
  visionQc: "gemini-3.8-flash",
  visionSaliency: "gemini-3.5-flash-lite",
  imagePlate: "gemini-nano-banana-2.1",
  liveVoice: "gemini-4-live",
  transcribeBatch: "gemini-transcribe-1",
  transcribeLive: "gemini-transcribe-live-1",
} as const;

export const PLAN_QUOTAS = {
  free: {
    monthlyVisualsLimit: 5,
    monthlyCallMinutesLimit: 10,
  },
  pro: {
    monthlyVisualsLimit: 20,
    monthlyCallMinutesLimit: 60,
  },
  team: {
    monthlyVisualsLimit: 100,
    monthlyCallMinutesLimit: 240,
  },
} as const;

export const PLAN_PRICING_USD_MONTHLY = {
  free: 0,
  pro: 39,
  team: 99,
} as const;

/**
 * Transparent micro-USD (1 USD = 1_000_000 micros) cost rates per 1M tokens
 * for Gemini models and per-unit estimates for metered external vendors.
 */
export const GEMINI_TOKEN_RATES_MICROS_PER_MTOK: Readonly<
  Record<string, { input: number; output: number }>
> = {
  "gemini-4-carbon": { input: 2_500_000, output: 15_000_000 },
  "gemini-4-neon": { input: 1_250_000, output: 10_000_000 },
  "gemini-3-flash-preview": { input: 500_000, output: 3_000_000 },
  "gemini-3.8-flash": { input: 300_000, output: 2_500_000 },
  "gemini-3.5-flash-lite": { input: 100_000, output: 400_000 },
  "gemini-4-live": { input: 500_000, output: 3_000_000 },
  "gemini-transcribe-1": { input: 200_000, output: 600_000 },
};

export function estimateGeminiTokenCostMicros(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rate = GEMINI_TOKEN_RATES_MICROS_PER_MTOK[model] ?? {
    input: 500_000,
    output: 3_000_000,
  };
  const inputCost = (Math.max(0, inputTokens) / 1_000_000) * rate.input;
  const outputCost = (Math.max(0, outputTokens) / 1_000_000) * rate.output;
  return Math.max(0, Math.round(inputCost + outputCost));
}

export const VENDOR_UNIT_COST_MICROS = {
  geminiImagePlate: 33_600,
  apifyScrapeRun: 12_000,
  cfBrowserCrawl: 4_500,
  cfBrowserRender: 1_200,
  deepgramPerMinute: 4_300,
  livekitOutboundPerMinute: 18_000,
  resendEmail: 400,
} as const;

export interface DefaultFeatureFlagSeed {
  key: string;
  description: string;
  enabled: boolean;
  allowedPlans: Array<"free" | "pro" | "team">;
  allowedWorkspaceIds: string[];
  configJson: Record<string, unknown>;
}

export const DEFAULT_FEATURE_FLAGS: ReadonlyArray<DefaultFeatureFlagSeed> = [
  {
    key: "maintenance_mode",
    description:
      "Displays a calm maintenance notice to non-admin workspaces while keeping /admin accessible.",
    enabled: false,
    allowedPlans: [],
    allowedWorkspaceIds: [],
    configJson: {
      message:
        "BrandToPost is undergoing brief scheduled maintenance. Your scheduled posts remain safe.",
    },
  },
  {
    key: "new_signups_enabled",
    description: "Controls whether new users can start workspace onboarding.",
    enabled: true,
    allowedPlans: ["free", "pro", "team"],
    allowedWorkspaceIds: [],
    configJson: {},
  },
  {
    key: "ai_visuals_enabled",
    description:
      "Global kill switch for autonomous AI visual plate and Chromium PDF generation.",
    enabled: true,
    allowedPlans: ["free", "pro", "team"],
    allowedWorkspaceIds: [],
    configJson: {},
  },
  {
    key: "daily_phone_calls_enabled",
    description:
      "Global kill switch for LiveKit US (+1) outbound AI phone calls.",
    enabled: true,
    allowedPlans: ["free", "pro", "team"],
    allowedWorkspaceIds: [],
    configJson: {},
  },
  {
    key: "mcp_remote_enabled",
    description: "Controls remote MCP OAuth 2.1 access for ChatGPT, Claude, and Cursor.",
    enabled: true,
    allowedPlans: ["free", "pro", "team"],
    allowedWorkspaceIds: [],
    configJson: {},
  },
  {
    key: "contextual_nudges_enabled",
    description:
      "Controls behavioral in-app suggestions and personalized lifecycle nudges.",
    enabled: true,
    allowedPlans: ["free", "pro", "team"],
    allowedWorkspaceIds: [],
    configJson: {},
  },
  {
    key: "ai_spend_circuit_breaker",
    description:
      "Alerts and optionally throttles AI calls when daily platform or workspace spend exceeds configured USD thresholds.",
    enabled: false,
    allowedPlans: ["free", "pro", "team"],
    allowedWorkspaceIds: [],
    configJson: { dailyBudgetUsd: 50, workspaceDailyBudgetUsd: 10 },
  },
];

export const WORKSPACE_FEATURE_AREAS = [
  { key: "posts", label: "Posts Studio", path: "/posts" },
  { key: "voice", label: "Voice Capture", path: "/voice" },
  { key: "inspiration", label: "Inspiration", path: "/inspiration" },
  { key: "styles", label: "Writing Styles", path: "/styles" },
  { key: "calendar", label: "Calendar", path: "/calendar" },
  { key: "team", label: "Team Broadcast", path: "/team" },
  { key: "brain", label: "Personal Brain", path: "/brain" },
  { key: "company", label: "Company Brand", path: "/company" },
  { key: "analytics", label: "Analytics & MCP", path: "/analytics" },
] as const;

export type WorkspaceFeatureAreaKey =
  (typeof WORKSPACE_FEATURE_AREAS)[number]["key"];

export interface DefaultNudgeRuleSeed {
  key: string;
  name: string;
  description: string;
  channel: "in_app" | "email";
  triggerType: string;
  enabled: boolean;
  priority: number;
  cooldownHours: number;
  targetPaths: string[];
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  tone: "cobalt" | "emerald" | "amber" | "neutral";
  goalEvent: string;
}

export const DEFAULT_NUDGE_RULES: ReadonlyArray<DefaultNudgeRuleSeed> = [
  {
    key: "linkedin_publish_rescue",
    name: "LinkedIn Publish Rescue",
    description:
      "Immediate rescue card when a scheduled LinkedIn post fails to publish or LinkedIn is disconnected with queued posts.",
    channel: "in_app",
    triggerType: "publish_failed_or_disconnected",
    enabled: true,
    priority: 100,
    cooldownHours: 24,
    targetPaths: ["/posts", "/calendar", "/analytics"],
    headline: "A scheduled post needs your attention",
    body: "Reconnect LinkedIn or review your queue so upcoming posts publish smoothly without interruption.",
    ctaLabel: "Review Calendar",
    ctaHref: "/calendar",
    tone: "amber",
    goalEvent: "post.scheduled",
  },
  {
    key: "onboarding_linkedin_skip",
    name: "Onboarding Step 3 Reassurance",
    description:
      "Reassuring tip when a founder lingers on Onboarding Step 3 (LinkedIn connection).",
    channel: "in_app",
    triggerType: "onboarding_step3_hesitation",
    enabled: true,
    priority: 95,
    cooldownHours: 24,
    targetPaths: ["/onboarding"],
    headline: "No rush on connecting LinkedIn",
    body: "You can skip LinkedIn for now and preview 3 custom posts in your voice in under 60 seconds — then connect anytime.",
    ctaLabel: "Got it",
    ctaHref: "#skip-linkedin",
    tone: "cobalt",
    goalEvent: "onboarding.completed",
  },
  {
    key: "visual_retry_art_direction",
    name: "Visual Retry Art Direction Tip",
    description:
      "Helpful tip when a user regenerates visuals 3+ times in 24h or triggers a retry loop.",
    channel: "in_app",
    triggerType: "visual_retry_loop",
    enabled: true,
    priority: 90,
    cooldownHours: 48,
    targetPaths: ["/posts"],
    headline: "Dial in your visual in one shot",
    body: "Try adding a 1-line Custom Art Direction note (e.g. 'clean editorial diagram, high contrast') or toggle Mention Brand to lock in your palette.",
    ctaLabel: "Tune Brand Kit",
    ctaHref: "/company",
    tone: "cobalt",
    goalEvent: "post.scheduled",
  },
  {
    key: "blank_page_voice_capture",
    name: "Blank-Page Voice Capture",
    description:
      "Suggests Voice Capture when a user visits /posts multiple times without creating a new draft.",
    channel: "in_app",
    triggerType: "blank_page_hesitation",
    enabled: true,
    priority: 80,
    cooldownHours: 72,
    targetPaths: ["/posts"],
    headline: "Rather talk than type?",
    body: "Speak for 60 seconds about one customer question or recent lesson — BrandToPost will turn it into 3 ready LinkedIn drafts in your voice.",
    ctaLabel: "Open Voice Capture",
    ctaHref: "/voice",
    tone: "cobalt",
    goalEvent: "voice.capture_started",
  },
  {
    key: "draft_hoarder_schedule",
    name: "Schedule Ready Drafts",
    description:
      "Encourages users with 3+ unscheduled drafts and 0 scheduled posts to slot their strongest piece onto the calendar.",
    channel: "in_app",
    triggerType: "draft_hoarder",
    enabled: true,
    priority: 75,
    cooldownHours: 72,
    targetPaths: ["/posts", "/calendar"],
    headline: "Your drafts are ready to ship",
    body: "You already have multiple polished drafts waiting. Slot your strongest post into the calendar in 1 click to build momentum this week.",
    ctaLabel: "Open Calendar",
    ctaHref: "/calendar",
    tone: "emerald",
    goalEvent: "post.scheduled",
  },
  {
    key: "quota_approaching_upgrade",
    name: "Value-Framed Quota Upgrade",
    description:
      "Shown to Free workspaces at >= 80% monthly visuals or call minutes after smooth usage (never during active friction).",
    channel: "in_app",
    triggerType: "quota_approaching",
    enabled: true,
    priority: 70,
    cooldownHours: 72,
    targetPaths: ["/posts", "/voice", "/analytics"],
    headline: "You're getting real momentum",
    body: "You've used over 80% of this month's Free allowance. Upgrade to Pro for 4x monthly visuals, 60 voice minutes, and priority generation.",
    ctaLabel: "Compare Plans",
    ctaHref: "/analytics",
    tone: "emerald",
    goalEvent: "billing.upgraded",
  },
  {
    key: "discover_voice_capture",
    name: "Discover Voice & Daily Calls",
    description:
      "Introduces Voice Capture to activated users who haven't explored /voice yet.",
    channel: "in_app",
    triggerType: "untapped_studio_voice",
    enabled: true,
    priority: 55,
    cooldownHours: 96,
    targetPaths: ["/posts", "/calendar", "/brain"],
    headline: "Turn a 2-minute rant into a week of posts",
    body: "Founders who use Voice Capture or Daily AI Phone Calls publish 3x more consistently without staring at a blank editor.",
    ctaLabel: "Try Voice Studio",
    ctaHref: "/voice",
    tone: "neutral",
    goalEvent: "voice.capture_started",
  },
  {
    key: "discover_styles_studio",
    name: "Discover Style Cloner",
    description:
      "Introduces Writing Styles to active users who haven't visited /styles yet.",
    channel: "in_app",
    triggerType: "untapped_studio_styles",
    enabled: true,
    priority: 50,
    cooldownHours: 96,
    targetPaths: ["/posts", "/inspiration"],
    headline: "Lock in your signature LinkedIn cadence",
    body: "Clone any creator's structural rhythm — or tune your own hook, pacing, and anti-slop rules — inside Writing Styles.",
    ctaLabel: "Explore Styles",
    ctaHref: "/styles",
    tone: "neutral",
    goalEvent: "feature.used",
  },
  {
    key: "churn_risk_email",
    name: "5-Day Churn Rescue Email",
    description:
      "Automated Resend lifecycle email sent to activated workspaces inactive for 5+ days with 1 personalized post angle from their Brain.",
    channel: "email",
    triggerType: "inactive_5_days",
    enabled: true,
    priority: 60,
    cooldownHours: 168,
    targetPaths: [],
    headline: "A fresh LinkedIn angle waiting in your BrandToPost workspace",
    body: "We pulled a ready-to-edit post angle grounded in your personal Brain so you can publish in under 2 minutes this week.",
    ctaLabel: "Open Draft Idea",
    ctaHref: "/posts",
    tone: "cobalt",
    goalEvent: "post.created",
  },
];

export const LINKEDIN_LIMITS = {
  maxBodyChars: 3000,
  mobileCharsPerLine: 50,
  mobileFoldMinChars: 140,
  mobileFoldMaxChars: 210,
  firstCommentDelaySeconds: 60,
  maxFollowedCreatorsPerWorkspace: 30,
} as const;

export const TCPA_CALL_LIMITS = {
  requiredCountryPrefix: "+1",
  earliestLocalHour: 8,
  latestLocalHour: 21,
  maxAttemptsPerDay: 3,
  maxRetriesPerDay: 2,
  maxCallDurationSeconds: 180,
} as const;

export const R2_KEYS = {
  brandLogoSvg: (wsId: string) => `workspaces/${wsId}/brand/logo.svg`,
  brandLogoPng: (wsId: string) => `workspaces/${wsId}/brand/logo.png`,
  brandMediaAsset: (wsId: string, assetId: string, ext: "png" | "jpg" | "webp") =>
    `workspaces/${wsId}/brand/media/${assetId}.${ext}`,
  postPlatePng: (wsId: string, postId: string, specVer: number) =>
    `workspaces/${wsId}/posts/${postId}/v${specVer}/plate.png`,
  postFinalPng: (wsId: string, postId: string, specVer: number) =>
    `workspaces/${wsId}/posts/${postId}/v${specVer}/final.png`,
  postDeckPdf: (wsId: string, postId: string, specVer: number) =>
    `workspaces/${wsId}/posts/${postId}/v${specVer}/deck.pdf`,
  voiceRawAudio: (
    wsId: string,
    sessionId: string,
    ext: "webm" | "m4a" | "ogg" | "wav" | "mp3"
  ) => `workspaces/${wsId}/voice/${sessionId}/raw.${ext}`,
} as const;

export interface CalendarTimezoneOption {
  iana: string;
  shortLabel: string;
  menuLabel: string;
}

export const CALENDAR_TIMEZONE_OPTIONS: ReadonlyArray<CalendarTimezoneOption> = [
  {
    iana: "Asia/Kolkata",
    shortLabel: "Kolkata (IST)",
    menuLabel: "Kolkata (IST · UTC+5:30)",
  },
  {
    iana: "America/New_York",
    shortLabel: "New York (EST)",
    menuLabel: "New York (EST · UTC-5)",
  },
  {
    iana: "America/Los_Angeles",
    shortLabel: "San Francisco (PST)",
    menuLabel: "San Francisco (PST · UTC-8)",
  },
  {
    iana: "Europe/London",
    shortLabel: "London (GMT)",
    menuLabel: "London (GMT · UTC+0)",
  },
  {
    iana: "Africa/Accra",
    shortLabel: "Accra (GMT)",
    menuLabel: "Accra (GMT · UTC+0)",
  },
  {
    iana: "America/Chicago",
    shortLabel: "Chicago (CST)",
    menuLabel: "Chicago (CST · UTC-6)",
  },
  {
    iana: "UTC",
    shortLabel: "UTC",
    menuLabel: "UTC (UTC+0)",
  },
] as const;

export function getTimezoneOption(ianaOrLabel: string): CalendarTimezoneOption {
  const byIana = CALENDAR_TIMEZONE_OPTIONS.find(
    (opt) =>
      opt.iana === ianaOrLabel ||
      opt.shortLabel === ianaOrLabel ||
      opt.menuLabel === ianaOrLabel
  );
  return byIana ?? CALENDAR_TIMEZONE_OPTIONS[0]!;
}

export function mapVisualFormatToAnalyticsLabel(
  fmt: "none" | "single" | "pdf_deck" | "custom_upload"
): "Multi-Slide PDF" | "Single Visual" | "Text only" {
  if (fmt === "pdf_deck") return "Multi-Slide PDF";
  if (fmt === "none") return "Text only";
  return "Single Visual";
}

export interface VoiceInterviewPrompt {
  id: string;
  title: string;
  desc: string;
  questions: [string, string, string];
  sampleReplies: [string, string, string];
}

export const VOICE_INTERVIEW_PROMPTS: ReadonlyArray<VoiceInterviewPrompt> = [
  {
    id: "call",
    title: "Something that happened on a customer or team call",
    desc: "Best for authentic stories and high-intent buyer posts.",
    questions: [
      "What came up on a customer or team call recently that stuck with you?",
      "Was there a specific moment, quote, or number from that chat — totally optional if you just want to share the gist?",
      "What would you tell someone else on your team or in your space if they ran into the same thing?",
    ],
    sampleReplies: [
      "A founder showed me 14 ChatGPT drafts sitting untouched in his folder because every single one opened with generic corporate fluff.",
      "We switched him to recording a 2-minute raw voice rant right after sales calls. He posted 2 honest stories and booked 6 demos in 7 days.",
      "Most people think LinkedIn is a writing problem. It is really a capture problem.",
    ],
  },
  {
    id: "opinion",
    title: "A strong opinion most people in my industry get wrong",
    desc: "Best for Contrarian Takes that spark peer debate.",
    questions: [
      "What popular advice in your space makes you roll your eyes a bit right now?",
      "What did you see in real life that made you realize it doesn't hold up?",
      "If someone asked what to do instead, how would you put it in plain words?",
    ],
    sampleReplies: [
      "Everyone tells early founders to post daily using viral AI templates so the LinkedIn algorithm rewards them.",
      "We audited 20 B2B accounts doing exactly that and reach actually dropped on 17 of them because every post sounded like a brochure.",
      "Post 2 honest lessons from real work per week instead of 7 safe templates.",
    ],
  },
  {
    id: "win",
    title: "A real win, mistake, or fix from recent work",
    desc: "Best for How-To breakdowns and swipeable carousels.",
    questions: [
      "What small win, mistake, or fix from this week feels worth sharing?",
      "What actually changed once you spotted or fixed it?",
      "If another builder hit that same issue tomorrow, what's the first thing you'd suggest?",
    ],
    sampleReplies: [
      "We almost spent 3 months rebuilding our entire homepage because signups felt flat.",
      "Instead we rewrote 4 specific sections around exact customer objections and demo bookings jumped 38% in 14 days.",
      "Measure where buyers actually drop off before tearing down the whole system.",
    ],
  },
  {
    id: "free",
    title: "Freestyle · let me just talk for 2 minutes",
    desc: "Zero script. Hit record and ramble · we organize it for you.",
    questions: [
      "Whenever you're ready — what's been on your mind today that might make a good post?",
      "Is there a quick example or detail from your day that helps bring it to life?",
      "And if someone only remembers one thing from this, what should it be?",
    ],
    sampleReplies: [
      "I noticed my best posts always start as half-formed rants right after closing a Zoom tab, never when I sit down to create content.",
      "Last week one 90-second voice note beat four polished posts I spent three hours editing.",
      "Capture the raw thought while it is still warm, then polish it in 2 minutes.",
    ],
  },
];
