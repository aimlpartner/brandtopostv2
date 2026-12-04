import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

export interface CorrelationContext {
  correlationId: string;
  workspaceId?: string;
  actor?: string;
}

const storage = new AsyncLocalStorage<CorrelationContext>();

type CorrelationExitHook = () => Promise<void>;

const globalHookRegistry = globalThis as unknown as {
  __btpCorrelationExitHooks?: Set<CorrelationExitHook>;
};

function getExitHooks(): Set<CorrelationExitHook> {
  if (!globalHookRegistry.__btpCorrelationExitHooks) {
    globalHookRegistry.__btpCorrelationExitHooks = new Set<CorrelationExitHook>();
  }
  return globalHookRegistry.__btpCorrelationExitHooks;
}

export function registerCorrelationExitHook(hook: CorrelationExitHook): void {
  getExitHooks().add(hook);
}

async function runCorrelationExitHooks(): Promise<void> {
  const hooks = Array.from(getExitHooks());
  for (const hook of hooks) {
    await hook();
  }
}

function isPromiseLike(val: unknown): val is PromiseLike<unknown> {
  return (
    typeof val === "object" &&
    val !== null &&
    "then" in val &&
    typeof (val as { then?: unknown }).then === "function"
  );
}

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
  return storage.run(merged, () => {
    const out = fn();
    if (isPromiseLike(out)) {
      return Promise.resolve(out).then(
        async (resolved) => {
          await runCorrelationExitHooks();
          return resolved;
        },
        async (err: unknown) => {
          await runCorrelationExitHooks();
          throw err;
        }
      ) as unknown as T;
    }
    return out;
  });
}
