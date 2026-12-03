import { z } from "zod";

export const IcpRoleSchema = z.enum([
  "founder",
  "freelancer",
  "ghostwriter",
  "job_aspirant",
  "influencer",
  "executive",
  "custom",
]);
export type IcpRole = z.infer<typeof IcpRoleSchema>;

export const BrainChapterKeySchema = z
  .string()
  .regex(
    /^(01_identity|02_voice_v6|03_beliefs|04_stories|05_pillars|06_guardrails|07_note:[a-z0-9-]+)$/,
    "Invalid Brain chapter key"
  );
export type BrainChapterKey = z.infer<typeof BrainChapterKeySchema>;

export const VoiceProfileV6Schema = z.object({
  version: z.literal(6).default(6),
  vibeLabel: z.string().min(1),
  mobileFormatting: z.object({
    targetCharsPerLine: z.number().int().min(30).max(70).default(50),
    maxLinesPerParagraph: z.number().int().min(1).max(4).default(2),
    hookMaxChars: z.number().int().min(60).max(210).default(180),
    usesNumberedLists: z.boolean().default(true),
  }),
  signatureMoves: z.array(z.string().min(1)).min(1).max(8),
  hardRules: z.array(z.string().min(1)).max(20),
  antiSlopClean: z.boolean().default(true),
});
export type VoiceProfileV6 = z.infer<typeof VoiceProfileV6Schema>;

export const GuardrailsConfigSchema = z.object({
  vibeTitle: z.string().min(1),
  notForRules: z.array(z.string().min(1)).max(30),
  forbidEmDashes: z.boolean().default(true),
  forbidHashtagSpam: z.boolean().default(true),
});
export type GuardrailsConfig = z.infer<typeof GuardrailsConfigSchema>;

export const StoryVaultItemSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1),
  rawStory: z.string().min(1),
  proofMetric: z.string().optional(),
  takeaway: z.string().optional(),
  capturedFrom: z.enum([
    "onboarding_orb",
    "voice_self",
    "daily_call",
    "manual",
  ]),
  createdAtIso: z.string().datetime(),
});
export type StoryVaultItem = z.infer<typeof StoryVaultItemSchema>;

export const BrandDnaChaptersSchema = z.object({
  overview: z.string().default(""),
  visualKitNotes: z.string().default(""),
  offers: z.string().default(""),
  icp: z.string().default(""),
  proofStats: z.string().default(""),
  battlecards: z.string().default(""),
  lexicon: z.string().default(""),
});
export type BrandDnaChapters = z.infer<typeof BrandDnaChaptersSchema>;
