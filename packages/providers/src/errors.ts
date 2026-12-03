import type { ClassifiedError, ErrorCategory } from "@brandtopost/contracts";
import { captureClassifiedError } from "@brandtopost/observability";

export class ProviderError extends Error {
  public readonly category: ErrorCategory;
  public readonly code: string;
  public readonly retryable: boolean;
  public readonly retryAfterMs?: number;

  constructor(info: ClassifiedError) {
    super(info.message);
    this.name = "ProviderError";
    this.category = info.category;
    this.code = info.code;
    this.retryable = info.retryable;
    this.retryAfterMs = info.retryAfterMs;
  }
}

export function classifyHttpStatus(status: number, provider: string): ProviderError {
  if (status === 429) {
    return new ProviderError({
      category: "QUOTA",
      code: `${provider.toUpperCase()}_RATE_LIMITED`,
      message: `${provider} rate limit exceeded (HTTP 429)`,
      retryable: true,
      retryAfterMs: 2000,
    });
  }
  if (status === 401 || status === 403) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: `${provider.toUpperCase()}_AUTH_REQUIRED`,
      message: `${provider} authentication failed or expired (HTTP ${status})`,
      retryable: false,
    });
  }
  if (status >= 500 || status === 408) {
    return new ProviderError({
      category: "TRANSIENT",
      code: `${provider.toUpperCase()}_UPSTREAM_${status}`,
      message: `${provider} upstream transient error (HTTP ${status})`,
      retryable: true,
    });
  }
  return new ProviderError({
    category: "PERMANENT",
    code: `${provider.toUpperCase()}_BAD_REQUEST_${status}`,
    message: `${provider} rejected request permanently (HTTP ${status})`,
    retryable: false,
  });
}

export interface ExecuteResilientOptions<T> {
  operationName: string;
  timeoutMs: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  workspaceId?: string;
  fallback?: (error: ProviderError) => Promise<T>;
}

export async function withTimeoutAndRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  options: ExecuteResilientOptions<T>
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const baseBackoffMs = options.baseBackoffMs ?? 150;
  let attempt = 0;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const result = await fn(controller.signal);
      clearTimeout(timer);
      return result;
    } catch (rawErr) {
      clearTimeout(timer);

      const classified =
        rawErr instanceof ProviderError
          ? rawErr
          : controller.signal.aborted
            ? new ProviderError({
                category: "TRANSIENT",
                code: `${options.operationName.toUpperCase()}_TIMEOUT`,
                message: `${options.operationName} timed out after ${options.timeoutMs}ms`,
                retryable: true,
              })
            : new ProviderError({
                category: "TRANSIENT",
                code: `${options.operationName.toUpperCase()}_FAILED`,
                message:
                  rawErr instanceof Error ? rawErr.message : String(rawErr),
                retryable: true,
              });

      const canRetry =
        classified.retryable &&
        classified.category === "TRANSIENT" &&
        attempt < maxRetries;

      if (canRetry) {
        attempt += 1;
        const waitMs = baseBackoffMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }

      captureClassifiedError({
        error: classified,
        category: classified.category,
        workspaceId: options.workspaceId,
        metadata: {
          operationName: options.operationName,
          attempts: attempt + 1,
          code: classified.code,
        },
      });

      if (options.fallback) {
        return options.fallback(classified);
      }

      throw classified;
    }
  }
}
