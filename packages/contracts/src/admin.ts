import { z } from "zod";
import { PlanTierSchema } from "./posts";

export const PlatformRoleSchema = z.enum([
  "user",
  "support",
  "admin",
  "superadmin",
]);
export type PlatformRole = z.infer<typeof PlatformRoleSchema>;

export const WorkspaceStatusSchema = z.enum(["active", "suspended"]);
export type WorkspaceStatus = z.infer<typeof WorkspaceStatusSchema>;

export const LifecycleStageSchema = z.enum([
  "onboarding",
  "stuck",
  "activated",
  "power_user",
  "at_risk",
  "dormant",
]);
export type LifecycleStage = z.infer<typeof LifecycleStageSchema>;

export const SubscriptionStatusSchema = z.enum([
  "none",
  "active",
  "trialing",
  "past_due",
  "canceled",
  "comped",
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;

export const AdminUpdateWorkspacePlanInputSchema = z.object({
  workspaceId: z.string().min(1),
  plan: PlanTierSchema,
  subscriptionStatus: SubscriptionStatusSchema.optional(),
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminUpdateWorkspacePlanInput = z.infer<
  typeof AdminUpdateWorkspacePlanInputSchema
>;

export const AdminGrantBonusQuotaInputSchema = z.object({
  workspaceId: z.string().min(1),
  bonusVisuals: z.coerce.number().int().min(0).max(5000),
  bonusCallMinutes: z.coerce.number().int().min(0).max(5000),
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminGrantBonusQuotaInput = z.infer<
  typeof AdminGrantBonusQuotaInputSchema
>;

export const AdminSetWorkspaceStatusInputSchema = z.object({
  workspaceId: z.string().min(1),
  status: WorkspaceStatusSchema,
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminSetWorkspaceStatusInput = z.infer<
  typeof AdminSetWorkspaceStatusInputSchema
>;

export const AdminUpdateWorkspaceNotesInputSchema = z.object({
  workspaceId: z.string().min(1),
  notes: z.string().max(4000),
});
export type AdminUpdateWorkspaceNotesInput = z.infer<
  typeof AdminUpdateWorkspaceNotesInputSchema
>;

export const AdminResetOnboardingInputSchema = z.object({
  workspaceId: z.string().min(1),
  targetStep: z.coerce.number().int().min(1).max(8).default(1),
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminResetOnboardingInput = z.infer<
  typeof AdminResetOnboardingInputSchema
>;

export const AdminSetUserRoleInputSchema = z.object({
  userId: z.string().min(1),
  email: z.string().email().optional(),
  platformRole: PlatformRoleSchema,
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminSetUserRoleInput = z.infer<typeof AdminSetUserRoleInputSchema>;

export const AdminUpsertFeatureFlagInputSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9_]+$/, "Flag key must be lowercase snake_case"),
  description: z.string().max(400).default(""),
  enabled: z.boolean(),
  allowedPlans: z.array(PlanTierSchema).default([]),
  allowedWorkspaceIds: z.array(z.string().uuid()).default([]),
  configJson: z.record(z.unknown()).default({}),
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminUpsertFeatureFlagInput = z.infer<
  typeof AdminUpsertFeatureFlagInputSchema
>;

export const AdminResolveIncidentInputSchema = z.object({
  incidentId: z.string().min(1),
  resolved: z.boolean(),
});
export type AdminResolveIncidentInput = z.infer<
  typeof AdminResolveIncidentInputSchema
>;

export const AdminInviteWaitlistInputSchema = z.object({
  email: z.string().trim().email(),
  reason: z.string().trim().max(300).optional(),
});
export type AdminInviteWaitlistInput = z.infer<
  typeof AdminInviteWaitlistInputSchema
>;

// ============================================================================
// PHASE 3 & 4: BEHAVIORAL TELEMETRY, HEALTH SCORING & CONTEXTUAL NUDGE ENGINE
// ============================================================================

export const ProductEventCategorySchema = z.enum([
  "navigation",
  "onboarding",
  "activation",
  "engagement",
  "friction",
  "nudge",
  "billing",
]);
export type ProductEventCategory = z.infer<typeof ProductEventCategorySchema>;

export const ProductEventInputSchema = z.object({
  eventName: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9._-]+$/i, "Event name must be structured dot/snake case"),
  category: ProductEventCategorySchema.default("navigation"),
  path: z.string().trim().min(1).max(160),
  featureArea: z.string().trim().max(40).optional(),
  sessionId: z.string().trim().min(4).max(80),
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
  properties: z.record(z.unknown()).default({}),
  clientTimestampIso: z.string().datetime().optional(),
});
export type ProductEventInput = z.infer<typeof ProductEventInputSchema>;

export const TelemetryBatchInputSchema = z.object({
  events: z.array(ProductEventInputSchema).min(1).max(50),
});
export type TelemetryBatchInput = z.infer<typeof TelemetryBatchInputSchema>;

export const NudgeChannelSchema = z.enum(["in_app", "email"]);
export type NudgeChannel = z.infer<typeof NudgeChannelSchema>;

export const NudgeToneSchema = z.enum(["cobalt", "emerald", "amber", "neutral"]);
export type NudgeTone = z.infer<typeof NudgeToneSchema>;

export const NudgeDeliveryStatusSchema = z.enum([
  "shown",
  "clicked",
  "dismissed",
  "converted",
  "emailed",
]);
export type NudgeDeliveryStatus = z.infer<typeof NudgeDeliveryStatusSchema>;

export const NudgeInteractionInputSchema = z.object({
  deliveryId: z.string().min(1),
  action: z.enum(["clicked", "dismissed"]),
});
export type NudgeInteractionInput = z.infer<typeof NudgeInteractionInputSchema>;

export const AdminUpsertNudgeRuleInputSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9_]+$/, "Rule key must be lowercase snake_case"),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).default(""),
  channel: NudgeChannelSchema.default("in_app"),
  triggerType: z.string().trim().min(2).max(80),
  enabled: z.boolean(),
  priority: z.coerce.number().int().min(0).max(1000).default(50),
  cooldownHours: z.coerce.number().int().min(1).max(720).default(48),
  targetPaths: z.array(z.string().trim().min(1).max(120)).default([]),
  headline: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(500),
  ctaLabel: z.string().trim().min(2).max(60),
  ctaHref: z.string().trim().min(1).max(200),
  tone: NudgeToneSchema.default("cobalt"),
  goalEvent: z.string().trim().min(2).max(80),
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminUpsertNudgeRuleInput = z.infer<
  typeof AdminUpsertNudgeRuleInputSchema
>;

export const AdminSendTargetedNudgeInputSchema = z.object({
  workspaceId: z.string().min(1),
  channel: NudgeChannelSchema,
  headline: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(1000),
  ctaLabel: z.string().trim().min(2).max(60).default("Open Workspace"),
  ctaHref: z.string().trim().min(1).max(200).default("/posts"),
  reason: z.string().trim().min(3, "Provide a brief audit reason").max(300),
});
export type AdminSendTargetedNudgeInput = z.infer<
  typeof AdminSendTargetedNudgeInputSchema
>;
