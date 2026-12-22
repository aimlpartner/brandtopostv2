"use server";

import { randomUUID } from "node:crypto";
import { TASK_IDS, type VisualFormat } from "@brandtopost/contracts";
import {
  buildScheduledUtcIso,
  CALENDAR_TIMEZONE_OPTIONS,
  ensureFakeOnboardingJobRunnerRegistered,
  parseTimePillTo24h,
  recomputeWorkspaceScheduledCount,
  runPostGenerateWorkflow,
  runVisualGenerateWorkflow,
  transitionPostStatus,
} from "@brandtopost/core";
import {
  deleteWorkspacePostById,
  flushPendingPostgresWrites,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  prependWorkspacePost,
  updateWorkspaceCoreState,
  updateWorkspacePostById,
  type WorkspaceCoreState,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import {
  getCorrelationId,
  withCorrelationContext,
} from "@brandtopost/observability";
import {
  getProviders,
  type AuthenticatedSessionUser,
} from "@brandtopost/providers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

async function requireAuthenticatedUser(): Promise<AuthenticatedSessionUser> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export interface CalendarWorkspaceSnapshot {
  ws: WorkspaceCoreState;
  posts: WorkspacePostRecord[];
}

function buildCalendarSnapshot(
  user: AuthenticatedSessionUser
): CalendarWorkspaceSnapshot {
  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const posts = getOrCreateWorkspacePosts(user.workspaceId);
  return { ws, posts };
}

export async function getCalendarWorkspaceSnapshotAction(): Promise<CalendarWorkspaceSnapshot> {
  const user = await requireAuthenticatedUser();
  return buildCalendarSnapshot(user);
}

const VisualPillChoiceSchema = z.enum([
  "Auto (AI Visual)",
  "Single Visual",
  "Multi-Slide PDF",
  "Text only",
]);

function mapVisualPillToRequestedFormat(
  pill: z.infer<typeof VisualPillChoiceSchema>
): "auto" | Exclude<VisualFormat, "custom_upload"> {
  switch (pill) {
    case "Single Visual":
      return "single";
    case "Multi-Slide PDF":
      return "pdf_deck";
    case "Text only":
      return "none";
    default:
      return "auto";
  }
}

const UpsertCalendarSlotSchema = z.object({
  postId: z.string().min(1).max(100).optional(),
  sourceDraftPostId: z.string().min(1).max(100).optional(),
  title: z.string().trim().min(3).max(280),
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timePill: z.string().trim().min(2).max(32),
  slotMode: z.enum(["planned", "scheduled"]),
  visualMedium: VisualPillChoiceSchema,
  autoFirstComment: z.boolean(),
});

export async function upsertCalendarSlotAction(
  rawInput: z.input<typeof UpsertCalendarSlotSchema>
): Promise<CalendarWorkspaceSnapshot> {
  const input = UpsertCalendarSlotSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const providers = getProviders();
      const ws = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });

      const parsedTime = parseTimePillTo24h(
        input.slotMode === "scheduled" &&
          input.timePill.toLowerCase() === "idea slot"
          ? "09:30 AM"
          : input.timePill
      );
      const effectiveTimeLabel =
        input.slotMode === "planned" ? "Idea slot" : parsedTime.displayLabel;
      const requestedFormat = mapVisualPillToRequestedFormat(
        input.visualMedium
      );

      const targetId = input.postId ?? input.sourceDraftPostId;
      const existing = targetId
        ? getOrCreateWorkspacePosts(user.workspaceId).find(
            (p) => p.id === targetId
          )
        : undefined;

      if (existing) {
        let nextVersion = existing.version + 1;
        if (
          existing.status !== input.slotMode &&
          existing.status !== "published"
        ) {
          const transitioned = transitionPostStatus({
            postId: existing.id,
            workspaceId: user.workspaceId,
            currentStatus: existing.status,
            nextStatus: input.slotMode,
            currentVersion: existing.version,
            expectedVersion: existing.version,
            actor: `user:${user.userId}`,
            correlationId: getCorrelationId(),
          });
          nextVersion = transitioned.nextVersion;
        }

        const scheduledIso =
          input.slotMode === "scheduled"
            ? buildScheduledUtcIso(
                input.dateIso,
                parsedTime.time24h,
                ws.timezone
              )
            : null;

        updateWorkspacePostById(user.workspaceId, existing.id, (draft) => {
          draft.topic = input.title;
          const lines = draft.bodyText.split("\n");
          if (lines.length <= 1 || draft.bodyText.trim().length < 40) {
            draft.bodyText = `${input.title}\n\n1. Capture the real operator lesson right after it happens.\n2. Share one concrete proof point.\n3. End on one quiet takeaway.`;
          } else {
            lines[0] = input.title;
            draft.bodyText = lines.join("\n");
          }

          if (draft.status !== "published") {
            draft.status = input.slotMode;
            draft.statusLabel =
              input.slotMode === "scheduled"
                ? `Scheduled · ${input.dateIso} ${parsedTime.time24h}`
                : "Planned · Idea slot";
            draft.scheduledForIso = scheduledIso;
          }
          draft.calendarDateIso = input.dateIso;
          draft.calendarTimeLabel = effectiveTimeLabel;
          draft.calendarHour = parsedTime.hour24;
          draft.autoFirstComment = input.autoFirstComment;
          draft.version = nextVersion;
        });

        const currentFmt = existing.visualFormat;
        const desiredConcreteFmt =
          requestedFormat === "auto" ? currentFmt : requestedFormat;
        if (desiredConcreteFmt !== currentFmt) {
          await runVisualGenerateWorkflow({
            workspaceId: user.workspaceId,
            postId: existing.id,
            requestedFormat,
          });
        }

        if (input.slotMode === "scheduled" && scheduledIso) {
          const refreshed = getOrCreateWorkspacePosts(user.workspaceId).find(
            (p) => p.id === existing.id
          );
          const versionForQueue = refreshed?.version ?? nextVersion;
          const idempotencyKey = `schedule:${user.workspaceId}:${existing.id}:${scheduledIso}`;
          await providers.jobQueue.enqueue(
            TASK_IDS.publishSchedulePost,
            {
              workspaceId: user.workspaceId,
              id: existing.id,
              postId: existing.id,
              expectedVersion: versionForQueue,
              idempotencyKey,
              scheduledForIso: scheduledIso,
              autoFirstComment: input.autoFirstComment,
              correlationId: getCorrelationId(),
            },
            {
              idempotencyKey,
              delayUntil: new Date(scheduledIso),
            }
          );
        }
      } else {
        // Create a brand new grounded post slot via 6-layer Post Assembly Engine
        let created: WorkspacePostRecord;
        try {
          created = await runPostGenerateWorkflow({
            workspaceId: user.workspaceId,
            postType: "story",
            topic: input.title,
            voiceStyleId: ws.activeStyleId,
            brandBlend: ws.brand.companyBrandEnabled,
            requestedVisualFormat: requestedFormat,
          });
        } catch {
          const fallbackId = randomUUID();
          const activeStyle =
            ws.styles.find((s) => s.id === ws.activeStyleId) ?? ws.styles[0];
          const nowIso = new Date().toISOString();
          created = {
            id: fallbackId,
            workspaceId: user.workspaceId,
            status: "draft",
            statusLabel: "Draft",
            sourceKind: "guided",
            postType: "story",
            topic: input.title,
            proof: "",
            voiceStyleId: activeStyle?.id ?? "own",
            voiceName: activeStyle?.name ?? "My own voice",
            brandBlendUsed: ws.brand.companyBrandEnabled,
            bodyText: `${input.title}\n\n1. Start with the exact moment or test.\n2. Share the concrete outcome.\n3. Close cleanly without filler.`,
            firstCommentText:
              input.autoFirstComment && ws.brand.companyBrandEnabled
                ? `Learn more: ${ws.brand.websiteUrl}`
                : "",
            autoFirstComment: input.autoFirstComment,
            scheduledForIso: null,
            visualFormat: "none",
            visualStatus: "none",
            visualSpec: null,
            visualConceptLabel: "Text-only post",
            customArtDirection: "",
            uploadedMediaDataUrl: null,
            finalAssetR2Key: null,
            qcScore: null,
            version: 1,
            createdAtIso: nowIso,
            updatedAtIso: nowIso,
          };
          prependWorkspacePost(user.workspaceId, created);
        }

        const transitioned = transitionPostStatus({
          postId: created.id,
          workspaceId: user.workspaceId,
          currentStatus: created.status,
          nextStatus: input.slotMode,
          currentVersion: created.version,
          expectedVersion: created.version,
          actor: `user:${user.userId}`,
          correlationId: getCorrelationId(),
        });

        const scheduledIso =
          input.slotMode === "scheduled"
            ? buildScheduledUtcIso(
                input.dateIso,
                parsedTime.time24h,
                ws.timezone
              )
            : null;

        updateWorkspacePostById(user.workspaceId, created.id, (draft) => {
          draft.status = transitioned.nextStatus;
          draft.statusLabel =
            input.slotMode === "scheduled"
              ? `Scheduled · ${input.dateIso} ${parsedTime.time24h}`
              : "Planned · Idea slot";
          draft.scheduledForIso = scheduledIso;
          draft.calendarDateIso = input.dateIso;
          draft.calendarTimeLabel = effectiveTimeLabel;
          draft.calendarHour = parsedTime.hour24;
          draft.autoFirstComment = input.autoFirstComment;
          draft.version = transitioned.nextVersion;
        });

        if (input.slotMode === "scheduled" && scheduledIso) {
          const idempotencyKey = `schedule:${user.workspaceId}:${created.id}:${scheduledIso}`;
          await providers.jobQueue.enqueue(
            TASK_IDS.publishSchedulePost,
            {
              workspaceId: user.workspaceId,
              id: created.id,
              postId: created.id,
              expectedVersion: transitioned.nextVersion,
              idempotencyKey,
              scheduledForIso: scheduledIso,
              autoFirstComment: input.autoFirstComment,
              correlationId: getCorrelationId(),
            },
            {
              idempotencyKey,
              delayUntil: new Date(scheduledIso),
            }
          );
        }
      }

      recomputeWorkspaceScheduledCount(user.workspaceId);
      revalidatePath("/calendar");
      revalidatePath("/posts");
      return buildCalendarSnapshot(user);
    }
  );
}

const ToggleSlotStatusSchema = z.object({
  postId: z.string().min(1).max(100),
  expectedVersion: z.number().int().positive(),
});

export async function toggleSlotStatusAction(
  rawInput: z.input<typeof ToggleSlotStatusSchema>
): Promise<CalendarWorkspaceSnapshot> {
  const input = ToggleSlotStatusSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const providers = getProviders();
      const ws = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
      const existing = getOrCreateWorkspacePosts(user.workspaceId).find(
        (p) => p.id === input.postId
      );
      if (!existing || existing.status === "published") {
        return buildCalendarSnapshot(user);
      }

      const targetStatus =
        existing.status === "scheduled" ? "planned" : "scheduled";

      const transitioned = transitionPostStatus({
        postId: existing.id,
        workspaceId: user.workspaceId,
        currentStatus: existing.status,
        nextStatus: targetStatus,
        currentVersion: existing.version,
        expectedVersion: input.expectedVersion,
        actor: `user:${user.userId}`,
        correlationId: getCorrelationId(),
      });

      const fallbackDate =
        existing.calendarDateIso ??
        (existing.scheduledForIso
          ? existing.scheduledForIso.slice(0, 10)
          : new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));

      const rawTimeLabel =
        existing.calendarTimeLabel &&
        existing.calendarTimeLabel.toLowerCase() !== "idea slot"
          ? existing.calendarTimeLabel
          : "09:30 AM";
      const parsedTime = parseTimePillTo24h(rawTimeLabel);

      if (targetStatus === "planned") {
        updateWorkspacePostById(user.workspaceId, existing.id, (draft) => {
          draft.status = "planned";
          draft.statusLabel = "Planned · Idea slot";
          draft.scheduledForIso = null;
          draft.calendarDateIso = fallbackDate;
          draft.calendarTimeLabel = "Idea slot";
          draft.version = transitioned.nextVersion;
        });
      } else {
        const scheduledIso = buildScheduledUtcIso(
          fallbackDate,
          parsedTime.time24h,
          ws.timezone
        );
        updateWorkspacePostById(user.workspaceId, existing.id, (draft) => {
          draft.status = "scheduled";
          draft.statusLabel = `Scheduled · ${fallbackDate} ${parsedTime.time24h}`;
          draft.scheduledForIso = scheduledIso;
          draft.calendarDateIso = fallbackDate;
          draft.calendarTimeLabel = parsedTime.displayLabel;
          draft.calendarHour = parsedTime.hour24;
          draft.version = transitioned.nextVersion;
        });

        const idempotencyKey = `schedule:${user.workspaceId}:${existing.id}:${scheduledIso}`;
        await providers.jobQueue.enqueue(
          TASK_IDS.publishSchedulePost,
          {
            workspaceId: user.workspaceId,
            id: existing.id,
            postId: existing.id,
            expectedVersion: transitioned.nextVersion,
            idempotencyKey,
            scheduledForIso: scheduledIso,
            autoFirstComment: existing.autoFirstComment,
            correlationId: getCorrelationId(),
          },
          {
            idempotencyKey,
            delayUntil: new Date(scheduledIso),
          }
        );
      }

      recomputeWorkspaceScheduledCount(user.workspaceId);
      revalidatePath("/calendar");
      revalidatePath("/posts");
      return buildCalendarSnapshot(user);
    }
  );
}

const DeleteCalendarSlotSchema = z.object({
  postId: z.string().min(1).max(100),
});

export async function deleteCalendarSlotAction(
  rawInput: z.input<typeof DeleteCalendarSlotSchema>
): Promise<CalendarWorkspaceSnapshot> {
  const input = DeleteCalendarSlotSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      deleteWorkspacePostById(user.workspaceId, input.postId);
      recomputeWorkspaceScheduledCount(user.workspaceId);
      revalidatePath("/calendar");
      revalidatePath("/posts");
      return buildCalendarSnapshot(user);
    }
  );
}

const UpdateTimezoneSchema = z.object({
  timezone: z
    .string()
    .trim()
    .refine(
      (tz) => CALENDAR_TIMEZONE_OPTIONS.some((opt) => opt.iana === tz),
      "Unsupported IANA timezone"
    ),
});

export async function updateTimezoneAction(
  rawInput: z.input<typeof UpdateTimezoneSchema>
): Promise<CalendarWorkspaceSnapshot> {
  const input = UpdateTimezoneSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  updateWorkspaceCoreState(user.workspaceId, (draft) => {
    draft.timezone = input.timezone;
  });

  await flushPendingPostgresWrites();
  revalidatePath("/calendar");
  revalidatePath("/posts");
  return buildCalendarSnapshot(user);
}
