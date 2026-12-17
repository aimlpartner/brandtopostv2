import { randomUUID } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import { toInngestEventName, type TaskId } from "@brandtopost/contracts";
import { createLogger } from "@brandtopost/observability";
import { Inngest } from "inngest";
import { ProviderError, withTimeoutAndRetry } from "./errors";
import type {
  FakeTaskRunner,
  JobQueueEnqueueOptions,
  JobQueuePort,
} from "./job-queue";
import { LiveSupabaseAuthSessionAdapter } from "./live-auth";
import {
  ApifyLinkedInScraperAdapter,
  BundleSocialPublisherAdapter,
  CloudflareBrowserRunAdapter,
} from "./live-phase1";
import {
  GeminiImagePlateAdapter,
  GeminiLlmGatewayAdapter,
  GeminiVisionAdapter,
} from "./live-phase3";
import {
  CloudflareR2ObjectStorageAdapter,
  DeepgramNova3TranscriberAdapter,
  LiveKitVoiceAgentAdapter,
  ResendEmailSenderAdapter,
} from "./live-phase5";
import { StripeBillingAdapter } from "./live-phase6";
import type { ProviderRegistry } from "./ports";

const logger = createLogger("packages/providers:live-queue");

export interface InngestLiveJobQueueOptions {
  appId?: string;
  eventKey?: string;
  baseUrl?: string;
  isDevMode?: boolean;
  fetchImpl?: typeof fetch;
}

export class InngestLiveJobQueueAdapter implements JobQueuePort {
  private localRunner: FakeTaskRunner | null = null;
  private readonly executedIdempotencyKeys = new Map<string, string>();
  private readonly overrides?: InngestLiveJobQueueOptions;

  constructor(overrides?: InngestLiveJobQueueOptions) {
    this.overrides = overrides;
  }

  registerFakeRunner(runner: FakeTaskRunner): void {
    this.localRunner = runner;
  }

  async enqueue(
    taskId: TaskId,
    payload: Record<string, unknown>,
    options?: JobQueueEnqueueOptions
  ): Promise<{ runId: string; deduplicated: boolean }> {
    if (options?.idempotencyKey) {
      const prev = this.executedIdempotencyKeys.get(options.idempotencyKey);
      if (prev) {
        return { runId: prev, deduplicated: true };
      }
    }

    const env = this.overrides ? null : getEnv();
    const appId = this.overrides?.appId ?? env?.INNGEST_APP_ID ?? "brandtopost";
    const eventKey = this.overrides?.eventKey ?? env?.INNGEST_EVENT_KEY ?? "";
    const baseUrl = this.overrides?.baseUrl ?? env?.INNGEST_BASE_URL;
    const isDevMode =
      this.overrides?.isDevMode ??
      Boolean(
        env?.INNGEST_DEV &&
          env.INNGEST_DEV !== "0" &&
          env.INNGEST_DEV.toLowerCase() !== "false"
      );

    // Dispatch via Inngest Cloud (when INNGEST_EVENT_KEY is set) or local Inngest Dev Server (when INNGEST_DEV is active)
    if (eventKey.length > 0 || isDevMode) {
      try {
        const baseFetch = this.overrides?.fetchImpl ?? globalThis.fetch;
        const eventData: Record<string, unknown> =
          options?.delayUntil && options.delayUntil.getTime() > Date.now() + 500
            ? {
                ...payload,
                __delayUntilIso: options.delayUntil.toISOString(),
              }
            : { ...payload };

        const inngestRes = await withTimeoutAndRetry(
          async (signal) => {
            const client = new Inngest({
              id: appId,
              ...(eventKey.length > 0 ? { eventKey } : {}),
              ...(baseUrl ? { baseUrl } : {}),
              fetch: (input, init) =>
                baseFetch(input, {
                  ...init,
                  signal,
                }),
            });

            try {
              const sent = await client.send({
                ...(options?.idempotencyKey
                  ? { id: options.idempotencyKey }
                  : {}),
                name: toInngestEventName(taskId),
                data: eventData,
              });

              const runId = sent.ids[0] ?? `inngest_${randomUUID()}`;
              return { runId, deduplicated: false };
            } catch (sendErr) {
              const msg =
                sendErr instanceof Error ? sendErr.message : String(sendErr);
              const isAuthErr = /401|403|unauthorized|invalid.*key/i.test(msg);
              throw new ProviderError({
                category: isAuthErr ? "USER_ACTION_REQUIRED" : "TRANSIENT",
                code: isAuthErr ? "INNGEST_AUTH_FAILED" : "INNGEST_SEND_FAILED",
                message: `Inngest event send failed for ${taskId}: ${msg}`,
                retryable: !isAuthErr,
              });
            }
          },
          {
            operationName: `inngest_enqueue_${taskId}`,
            timeoutMs: 5000,
          }
        );

        if (options?.idempotencyKey) {
          this.executedIdempotencyKeys.set(
            options.idempotencyKey,
            inngestRes.runId
          );
        }
        return inngestRes;
      } catch (err) {
        logger.warn(
          { taskId, err },
          "Inngest enqueue failed; executing live workflow runner inline"
        );
      }
    }

    // Inline live execution fallback when Inngest keys are not yet provisioned or unreachable
    const runId = `live_inline_${randomUUID()}`;
    if (options?.idempotencyKey) {
      this.executedIdempotencyKeys.set(options.idempotencyKey, runId);
    }

    const isFutureScheduled =
      options?.delayUntil && options.delayUntil.getTime() > Date.now() + 30_000;

    if (this.localRunner && !isFutureScheduled) {
      await this.localRunner(taskId, payload);
    }

    return { runId, deduplicated: false };
  }
}

export function createLiveProviderRegistry(): ProviderRegistry {
  getEnv();

  return {
    mode: "live",
    socialPublisher: new BundleSocialPublisherAdapter(),
    llmGateway: new GeminiLlmGatewayAdapter(),
    imagePlate: new GeminiImagePlateAdapter(),
    vision: new GeminiVisionAdapter(),
    browserRun: new CloudflareBrowserRunAdapter(),
    linkedInScraper: new ApifyLinkedInScraperAdapter(),
    voiceAgent: new LiveKitVoiceAgentAdapter(),
    transcriber: new DeepgramNova3TranscriberAdapter(),
    auth: new LiveSupabaseAuthSessionAdapter(),
    storage: new CloudflareR2ObjectStorageAdapter(),
    email: new ResendEmailSenderAdapter(),
    billing: new StripeBillingAdapter(),
    jobQueue: new InngestLiveJobQueueAdapter(),
  };
}
