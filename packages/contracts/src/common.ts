import { z } from "zod";

export const ErrorCategorySchema = z.enum([
  "TRANSIENT",
  "PERMANENT",
  "QUOTA",
  "USER_ACTION_REQUIRED",
]);
export type ErrorCategory = z.infer<typeof ErrorCategorySchema>;

export const ClassifiedErrorSchema = z.object({
  category: ErrorCategorySchema,
  code: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean(),
  retryAfterMs: z.number().int().nonnegative().optional(),
});
export type ClassifiedError = z.infer<typeof ClassifiedErrorSchema>;

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Must be a 6-digit hex color (e.g. #134E8E)");

export const RESERVED_US_AREA_CODES: ReadonlySet<string> = new Set([
  "211",
  "311",
  "411",
  "511",
  "611",
  "711",
  "811",
  "911",
  "555",
  "950",
  "988",
]);

export function getUsPhoneValidationError(phoneE164: string): string | null {
  if (!/^\+1\d{10}$/.test(phoneE164)) {
    return "Strictly US (+1) E.164 phone numbers are supported (e.g. +14158904321).";
  }

  const areaCode = phoneE164.slice(2, 5);
  const exchange = phoneE164.slice(5, 8);

  if (areaCode[0] === "0" || areaCode[0] === "1") {
    return "US area codes cannot start with 0 or 1.";
  }

  if (RESERVED_US_AREA_CODES.has(areaCode)) {
    return `Area code ${areaCode} is reserved and not a dialable US phone number. Enter a valid 10-digit US (+1) number (e.g. (415) 890-4321).`;
  }

  if (exchange[0] === "0" || exchange[0] === "1") {
    return "US phone exchange codes (digits 4–6) cannot start with 0 or 1.";
  }

  return null;
}

export const UsPhoneE164Schema = z.string().superRefine((val, ctx) => {
  const err = getUsPhoneValidationError(val);
  if (err) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: err,
    });
  }
});

export const IdempotencyKeySchema = z.string().min(8).max(255);

export const EntityVersionPointerSchema = z.object({
  id: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
});
export type EntityVersionPointer = z.infer<typeof EntityVersionPointerSchema>;

export const BrandSynthesisSchema = z.object({
  overview: z.string().optional(),
  visualKitNotes: z.string().optional(),
  offers: z.string().optional(),
  icp: z.string().optional(),
  proofStats: z.string().optional(),
  battlecards: z.string().optional(),
  lexicon: z.string().optional(),
});
export type BrandSynthesis = z.infer<typeof BrandSynthesisSchema>;

export const StarterPostsBatchSchema = z.object({
  quotePost: z.object({
    lines: z.array(z.string().min(1)).min(2).max(10),
    quoteHeadline: z.string().min(5).max(180),
    eyebrow: z.string().max(40).optional(),
    supportingText: z.string().max(120).optional(),
    cleanPlatePrompt: z.string().max(400).optional(),
  }),
  comparisonPost: z.object({
    lines: z.array(z.string().min(1)).min(2).max(10),
    compLeftTitle: z.string().min(2).max(60),
    compLeftStat: z.string().min(2).max(90),
    compRightTitle: z.string().min(2).max(60),
    compRightStat: z.string().min(2).max(90),
    eyebrow: z.string().max(40).optional(),
    visualHeadline: z.string().max(120).optional(),
    supportingText: z.string().max(120).optional(),
    cleanPlatePrompt: z.string().max(400).optional(),
  }),
  carouselPost: z.object({
    lines: z.array(z.string().min(1)).min(1).max(6),
    slides: z.array(z.string().min(3).max(160)).min(3).max(6),
    eyebrow: z.string().max(40).optional(),
    coverPlatePrompt: z.string().max(400).optional(),
  }),
});
export type StarterPostsBatch = z.infer<typeof StarterPostsBatchSchema>;
