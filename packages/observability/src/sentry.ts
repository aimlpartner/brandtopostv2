import { randomUUID } from "node:crypto";
import type { ErrorCategory } from "@brandtopost/contracts";
import { getCorrelationContext, getCorrelationId } from "./correlation";
import { rootLogger } from "./logger";

export interface CapturedIncident {
  id: string;
  correlationId: string;
  workspaceId?: string;
  category: ErrorCategory;
  code?: string;
  source?: string;
  message: string;
  metadata?: Record<string, unknown>;
  timestampIso: string;
}

export type IncidentSink = (
  incident: CapturedIncident
) => void | Promise<void>;

const MAX_INCIDENTS = 200;

const globalIncidentState = globalThis as unknown as {
  __btpRecentIncidents?: CapturedIncident[];
  __btpIncidentSinks?: Set<IncidentSink>;
};

function getIncidentBuffer(): CapturedIncident[] {
  if (!globalIncidentState.__btpRecentIncidents) {
    globalIncidentState.__btpRecentIncidents = [];
  }
  return globalIncidentState.__btpRecentIncidents;
}

function getIncidentSinks(): Set<IncidentSink> {
  if (!globalIncidentState.__btpIncidentSinks) {
    globalIncidentState.__btpIncidentSinks = new Set<IncidentSink>();
  }
  return globalIncidentState.__btpIncidentSinks;
}

export function registerIncidentSink(sink: IncidentSink): () => void {
  const sinks = getIncidentSinks();
  sinks.add(sink);
  return () => {
    sinks.delete(sink);
  };
}

export function captureClassifiedError(input: {
  error: unknown;
  category: ErrorCategory;
  code?: string;
  source?: string;
  workspaceId?: string;
  metadata?: Record<string, unknown>;
}): CapturedIncident {
  const ctx = getCorrelationContext();
  const correlationId = ctx?.correlationId ?? getCorrelationId();
  const workspaceId = input.workspaceId ?? ctx?.workspaceId;
  const message =
    input.error instanceof Error ? input.error.message : String(input.error);

  const errorCode =
    input.code ??
    (typeof input.error === "object" &&
    input.error !== null &&
    "code" in input.error &&
    typeof (input.error as { code?: unknown }).code === "string"
      ? (input.error as { code: string }).code
      : undefined);

  const incident: CapturedIncident = {
    id: randomUUID(),
    correlationId,
    workspaceId,
    category: input.category,
    code: errorCode,
    source:
      input.source ??
      (typeof input.metadata?.operationName === "string"
        ? input.metadata.operationName
        : undefined),
    message,
    metadata: input.metadata,
    timestampIso: new Date().toISOString(),
  };

  const recentIncidents = getIncidentBuffer();
  recentIncidents.push(incident);
  if (recentIncidents.length > MAX_INCIDENTS) {
    recentIncidents.shift();
  }

  for (const sink of getIncidentSinks()) {
    try {
      const maybePromise = sink(incident);
      if (
        maybePromise &&
        typeof (maybePromise as PromiseLike<void>).then === "function"
      ) {
        void Promise.resolve(maybePromise).catch(() => {
          // Non-blocking incident sink
        });
      }
    } catch {
      // Non-blocking incident sink
    }
  }

  rootLogger.error(
    {
      ...incident,
      metadata: input.metadata,
    },
    "Captured classified error"
  );

  return incident;
}

export function getCapturedIncidents(): ReadonlyArray<CapturedIncident> {
  return getIncidentBuffer();
}

export function clearCapturedIncidents(): void {
  getIncidentBuffer().length = 0;
}
