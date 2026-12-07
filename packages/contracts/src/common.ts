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

export const UsPhoneE164Schema = z
  .string()
  .regex(
    /^\+1[2-9]\d{9}$/,
    "Phase 1 strictly supports US +1 E.164 phone numbers (+1XXXXXXXXXX)"
  );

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
