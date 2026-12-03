import { EventEmitter } from "node:events";
import type { TaskId } from "@brandtopost/contracts";

export interface JobQueueEnqueueOptions {
  idempotencyKey?: string;
  delayUntil?: Date;
}

export type FakeTaskRunner = (
  taskId: TaskId,
  payload: Record<string, unknown>
) => Promise<void>;

export interface JobQueuePort {
  enqueue(
    taskId: TaskId,
    payload: Record<string, unknown>,
    options?: JobQueueEnqueueOptions
  ): Promise<{ runId: string; deduplicated: boolean }>;
  registerFakeRunner(runner: FakeTaskRunner): void;
}

export interface WorkspaceRealtimeEvent {
  workspaceId: string;
  table:
    | "onboarding_runs"
    | "posts"
    | "visual_specs"
    | "writing_styles"
    | "voice_sessions";
  payload: Record<string, unknown>;
  emittedAtIso: string;
}

const realtimeEmitter = new EventEmitter();
realtimeEmitter.setMaxListeners(100);

export function broadcastWorkspaceRealtimeEvent(
  event: Omit<WorkspaceRealtimeEvent, "emittedAtIso">
): void {
  const fullEvent: WorkspaceRealtimeEvent = {
    ...event,
    emittedAtIso: new Date().toISOString(),
  };
  realtimeEmitter.emit(`workspace:${event.workspaceId}`, fullEvent);
}

export function subscribeWorkspaceRealtimeEvents(
  workspaceId: string,
  listener: (event: WorkspaceRealtimeEvent) => void
): () => void {
  const channel = `workspace:${workspaceId}`;
  realtimeEmitter.on(channel, listener);
  return () => {
    realtimeEmitter.off(channel, listener);
  };
}

export class FakeJobQueueAdapter implements JobQueuePort {
  private readonly enqueuedByIdempotency = new Map<string, string>();
  public readonly delayedRuns: Array<{
    runId: string;
    taskId: TaskId;
    payload: Record<string, unknown>;
    delayUntilIso: string;
  }> = [];
  private runner: FakeTaskRunner | null = null;
  private seq = 0;

  registerFakeRunner(runner: FakeTaskRunner): void {
    this.runner = runner;
  }

  async enqueue(
    taskId: TaskId,
    payload: Record<string, unknown>,
    options?: JobQueueEnqueueOptions
  ): Promise<{ runId: string; deduplicated: boolean }> {
    if (options?.idempotencyKey) {
      const existing = this.enqueuedByIdempotency.get(options.idempotencyKey);
      if (existing) {
        return { runId: existing, deduplicated: true };
      }
    }

    this.seq += 1;
    const runId = `fake_run_${taskId.replace(/\./g, "_")}_${this.seq}`;
    if (options?.idempotencyKey) {
      this.enqueuedByIdempotency.set(options.idempotencyKey, runId);
    }

    const delayUntilMs = options?.delayUntil?.getTime();
    if (typeof delayUntilMs === "number" && delayUntilMs > Date.now() + 500) {
      this.delayedRuns.push({
        runId,
        taskId,
        payload,
        delayUntilIso: options!.delayUntil!.toISOString(),
      });
      return { runId, deduplicated: false };
    }

    const activeRunner = this.runner;
    if (activeRunner) {
      queueMicrotask(() => {
        void activeRunner(taskId, payload);
      });
    }

    return { runId, deduplicated: false };
  }
}
