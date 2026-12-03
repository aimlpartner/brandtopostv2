import { randomUUID } from "node:crypto";
import type { PostStatus, VisualStatus } from "@brandtopost/contracts";
import { getCorrelationId } from "@brandtopost/observability";

export interface AuditLogDraft {
  id: string;
  workspaceId: string;
  actor: string;
  entityType: "post" | "visual" | "daily_call";
  entityId: string;
  fromState: string;
  toState: string;
  correlationId: string;
  createdAt: Date;
}

export class StateTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StateTransitionError";
  }
}

export class OptimisticLockError extends Error {
  constructor(entityType: string, entityId: string, expected: number, actual: number) {
    super(
      `Optimistic lock conflict on ${entityType}(${entityId}): expected version ${expected}, found ${actual}`
    );
    this.name = "OptimisticLockError";
  }
}

const POST_TRANSITIONS: Record<PostStatus, ReadonlyArray<PostStatus>> = {
  draft: ["planned", "scheduled"],
  planned: ["draft", "scheduled"],
  scheduled: ["publishing", "draft", "planned"],
  publishing: ["published", "retrying", "failed"],
  retrying: ["publishing", "published", "failed"],
  published: [],
  failed: ["scheduled", "draft"],
};

export function transitionPostStatus(input: {
  postId: string;
  workspaceId: string;
  currentStatus: PostStatus;
  nextStatus: PostStatus;
  currentVersion: number;
  expectedVersion: number;
  actor: string;
  correlationId?: string;
}): {
  nextStatus: PostStatus;
  nextVersion: number;
  auditEntry: AuditLogDraft;
} {
  if (input.currentVersion !== input.expectedVersion) {
    throw new OptimisticLockError(
      "post",
      input.postId,
      input.expectedVersion,
      input.currentVersion
    );
  }

  const allowed = POST_TRANSITIONS[input.currentStatus];
  if (!allowed.includes(input.nextStatus)) {
    throw new StateTransitionError(
      `Illegal post status transition: ${input.currentStatus} -> ${input.nextStatus}`
    );
  }

  return {
    nextStatus: input.nextStatus,
    nextVersion: input.currentVersion + 1,
    auditEntry: {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      actor: input.actor,
      entityType: "post",
      entityId: input.postId,
      fromState: input.currentStatus,
      toState: input.nextStatus,
      correlationId: input.correlationId ?? getCorrelationId(),
      createdAt: new Date(),
    },
  };
}

const VISUAL_TRANSITIONS: Record<VisualStatus, ReadonlyArray<VisualStatus>> = {
  none: ["queued"],
  queued: ["generating", "degraded_text_only", "none"],
  generating: ["ready", "degraded_text_only"],
  ready: ["queued", "none"],
  degraded_text_only: ["queued", "none"],
};

export function transitionVisualStatus(input: {
  postId: string;
  workspaceId: string;
  currentStatus: VisualStatus;
  nextStatus: VisualStatus;
  currentVersion: number;
  expectedVersion: number;
  actor: string;
  correlationId?: string;
}): {
  nextStatus: VisualStatus;
  nextVersion: number;
  auditEntry: AuditLogDraft;
} {
  if (input.currentVersion !== input.expectedVersion) {
    throw new OptimisticLockError(
      "visual",
      input.postId,
      input.expectedVersion,
      input.currentVersion
    );
  }

  const allowed = VISUAL_TRANSITIONS[input.currentStatus];
  if (!allowed.includes(input.nextStatus)) {
    throw new StateTransitionError(
      `Illegal visual status transition: ${input.currentStatus} -> ${input.nextStatus}`
    );
  }

  return {
    nextStatus: input.nextStatus,
    nextVersion: input.currentVersion + 1,
    auditEntry: {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      actor: input.actor,
      entityType: "visual",
      entityId: input.postId,
      fromState: input.currentStatus,
      toState: input.nextStatus,
      correlationId: input.correlationId ?? getCorrelationId(),
      createdAt: new Date(),
    },
  };
}

export type DailyCallStatus =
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

const DAILY_CALL_TRANSITIONS: Record<
  DailyCallStatus,
  ReadonlyArray<DailyCallStatus>
> = {
  scheduled: ["dialing"],
  dialing: ["in_progress", "no_answer", "failed"],
  no_answer: ["scheduled", "missed_today"],
  in_progress: ["completed", "failed"],
  completed: ["drafting"],
  drafting: ["awaiting_preview", "scheduled_publish", "failed"],
  awaiting_preview: ["scheduled_publish", "cancelled_by_user"],
  scheduled_publish: [],
  missed_today: [],
  cancelled_by_user: [],
  failed: ["scheduled"],
};

export function transitionDailyCallStatus(input: {
  sessionId: string;
  workspaceId: string;
  currentStatus: DailyCallStatus;
  nextStatus: DailyCallStatus;
  attemptNum: number;
  maxRetries?: number;
  actor: string;
  correlationId?: string;
}): {
  nextStatus: DailyCallStatus;
  auditEntry: AuditLogDraft;
} {
  const maxRetries = input.maxRetries ?? 2;
  const allowed = DAILY_CALL_TRANSITIONS[input.currentStatus];
  if (!allowed.includes(input.nextStatus)) {
    throw new StateTransitionError(
      `Illegal daily call transition: ${input.currentStatus} -> ${input.nextStatus}`
    );
  }

  if (
    input.currentStatus === "no_answer" &&
    input.nextStatus === "scheduled" &&
    input.attemptNum > maxRetries
  ) {
    throw new StateTransitionError(
      `Cannot schedule retry when attemptNum (${input.attemptNum}) exceeds maxRetries (${maxRetries}); transition to missed_today instead`
    );
  }

  return {
    nextStatus: input.nextStatus,
    auditEntry: {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      actor: input.actor,
      entityType: "daily_call",
      entityId: input.sessionId,
      fromState: input.currentStatus,
      toState: input.nextStatus,
      correlationId: input.correlationId ?? getCorrelationId(),
      createdAt: new Date(),
    },
  };
}
