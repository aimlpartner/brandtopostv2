import { randomUUID } from "node:crypto";
import { getCorrelationContext, getCorrelationId } from "./correlation";

export interface AiCallTelemetryEvent {
  id: string;
  workspaceId: string | null;
  correlationId: string;
  task: string;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  latencyMs: number;
  succeeded: boolean;
  errorCode: string | null;
  createdAtIso: string;
}

export type AiCallTelemetryInput = Omit<
  AiCallTelemetryEvent,
  "id" | "correlationId" | "createdAtIso" | "workspaceId"
> & {
  id?: string;
  workspaceId?: string | null;
  correlationId?: string;
  createdAtIso?: string;
};

export type AiCallSink = (
  event: AiCallTelemetryEvent
) => void | Promise<void>;

const MAX_RECENT_AI_CALLS = 500;

const globalAiTelemetry = globalThis as unknown as {
  __btpRecentAiCalls?: AiCallTelemetryEvent[];
  __btpAiCallSinks?: Set<AiCallSink>;
};

function getRecentBuffer(): AiCallTelemetryEvent[] {
  if (!globalAiTelemetry.__btpRecentAiCalls) {
    globalAiTelemetry.__btpRecentAiCalls = [];
  }
  return globalAiTelemetry.__btpRecentAiCalls;
}

function getSinkSet(): Set<AiCallSink> {
  if (!globalAiTelemetry.__btpAiCallSinks) {
    globalAiTelemetry.__btpAiCallSinks = new Set<AiCallSink>();
  }
  return globalAiTelemetry.__btpAiCallSinks;
}

export function registerAiCallSink(sink: AiCallSink): () => void {
  const sinks = getSinkSet();
  sinks.add(sink);
  return () => {
    sinks.delete(sink);
  };
}

export function recordAiCallMetric(
  input: AiCallTelemetryInput
): AiCallTelemetryEvent {
  const ctx = getCorrelationContext();
  const event: AiCallTelemetryEvent = {
    id: input.id ?? randomUUID(),
    workspaceId:
      input.workspaceId !== undefined
        ? input.workspaceId
        : (ctx?.workspaceId ?? null),
    correlationId:
      input.correlationId && input.correlationId.trim().length > 0
        ? input.correlationId
        : (ctx?.correlationId ?? getCorrelationId()),
    task: input.task,
    model: input.model,
    promptVersion: input.promptVersion,
    inputTokens: Math.max(0, Math.round(input.inputTokens)),
    outputTokens: Math.max(0, Math.round(input.outputTokens)),
    costMicros: Math.max(0, Math.round(input.costMicros)),
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
    succeeded: input.succeeded,
    errorCode: input.errorCode ?? null,
    createdAtIso: input.createdAtIso ?? new Date().toISOString(),
  };

  const buffer = getRecentBuffer();
  buffer.unshift(event);
  if (buffer.length > MAX_RECENT_AI_CALLS) {
    buffer.length = MAX_RECENT_AI_CALLS;
  }

  for (const sink of getSinkSet()) {
    try {
      const maybePromise = sink(event);
      if (
        maybePromise &&
        typeof (maybePromise as PromiseLike<void>).then === "function"
      ) {
        void Promise.resolve(maybePromise).catch(() => {
          // Non-blocking telemetry sink: never fail caller workflows
        });
      }
    } catch {
      // Non-blocking telemetry sink: never fail caller workflows
    }
  }

  return event;
}

export function getRecentAiCallMetrics(): ReadonlyArray<AiCallTelemetryEvent> {
  return getRecentBuffer();
}

export function clearRecentAiCallMetrics(): void {
  getRecentBuffer().length = 0;
}
