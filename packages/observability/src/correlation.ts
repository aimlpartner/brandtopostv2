import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

export interface CorrelationContext {
  correlationId: string;
  workspaceId?: string;
  actor?: string;
}

const storage = new AsyncLocalStorage<CorrelationContext>();

export function createCorrelationId(prefix = "corr"): string {
  return `${prefix}_${randomUUID()}`;
}

export function getCorrelationContext(): CorrelationContext | undefined {
  return storage.getStore();
}

export function getCorrelationId(): string {
  return storage.getStore()?.correlationId ?? createCorrelationId("unscoped");
}

export function withCorrelationContext<T>(
  context: Partial<CorrelationContext> & { correlationId?: string },
  fn: () => T
): T {
  const parent = storage.getStore();
  const merged: CorrelationContext = {
    correlationId:
      context.correlationId ??
      parent?.correlationId ??
      createCorrelationId(),
    workspaceId: context.workspaceId ?? parent?.workspaceId,
    actor: context.actor ?? parent?.actor,
  };
  return storage.run(merged, fn);
}
