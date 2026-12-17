export const GEMINI_MODELS = {
  writerPrimary: "gemini-4-carbon",
  writerFallback: "gemini-4-neon",
  visionQc: "gemini-3.8-flash",
  visionSaliency: "gemini-3.5-flash-lite",
  imagePlate: "gemini-nano-banana-2.1",
  liveVoice: "gemini-4-live",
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
  voiceRawAudio: (wsId: string, sessionId: string, ext: "webm" | "m4a") =>
    `workspaces/${wsId}/voice/${sessionId}/raw.${ext}`,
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
