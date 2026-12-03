import type { ErrorCategory } from "@brandtopost/contracts";
import { getCorrelationContext, getCorrelationId } from "./correlation";
import { rootLogger } from "./logger";

export interface CapturedIncident {
  correlationId: string;
  workspaceId?: string;
  category: ErrorCategory;
  message: string;
  timestampIso: string;
}

const recentIncidents: CapturedIncident[] = [];
const MAX_INCIDENTS = 100;

export function captureClassifiedError(input: {
  error: unknown;
  category: ErrorCategory;
  workspaceId?: string;
  metadata?: Record<string, unknown>;
}): CapturedIncident {
  const ctx = getCorrelationContext();
  const correlationId = ctx?.correlationId ?? getCorrelationId();
  const workspaceId = input.workspaceId ?? ctx?.workspaceId;
  const message =
    input.error instanceof Error ? input.error.message : String(input.error);

  const incident: CapturedIncident = {
    correlationId,
    workspaceId,
    category: input.category,
    message,
    timestampIso: new Date().toISOString(),
  };

  recentIncidents.push(incident);
  if (recentIncidents.length > MAX_INCIDENTS) {
    recentIncidents.shift();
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
  return recentIncidents;
}

export function clearCapturedIncidents(): void {
  recentIncidents.length = 0;
}
