import { randomUUID } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import type { TaskId } from "@brandtopost/contracts";
import { createLogger } from "@brandtopost/observability";
import { classifyHttpStatus, withTimeoutAndRetry } from "./errors";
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

class TriggerDevLiveJobQueueAdapter implements JobQueuePort {
  private localRunner: FakeTaskRunner | null = null;
  private readonly executedIdempotencyKeys = new Map<string, string>();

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

    const env = getEnv();
    const triggerKey = env.TRIGGER_SECRET_KEY ?? "";

    // Use Trigger.dev Cloud when a Production key (tr_prod_*) is configured
    if (triggerKey.startsWith("tr_prod_")) {
      try {
        const cloudRes = await withTimeoutAndRetry(
          async (signal) => {
            const res = await fetch(
              `https://api.trigger.dev/api/v1/tasks/${encodeURIComponent(
                taskId
              )}/trigger`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${triggerKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  payload,
                  options: {
                    idempotencyKey: options?.idempotencyKey,
                    delay: options?.delayUntil?.toISOString(),
                  },
                }),
                signal,
              }
            );

            if (!res.ok) {
              throw classifyHttpStatus(res.status, "trigger_dev");
            }

            const json = (await res.json()) as { id: string };
            return { runId: json.id, deduplicated: false };
          },
          {
            operationName: `trigger_enqueue_${taskId}`,
            timeoutMs: 5000,
          }
        );

        if (options?.idempotencyKey) {
          this.executedIdempotencyKeys.set(
            options.idempotencyKey,
            cloudRes.runId
          );
        }
        return cloudRes;
      } catch (err) {
        logger.warn(
          { taskId, err },
          "Trigger.dev Cloud enqueue failed; executing live workflow runner inline"
        );
      }
    }

    // Inline live execution fallback (uses all live Gemini, Cloudflare, R2, Apify & bundle.social adapters)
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
    jobQueue: new TriggerDevLiveJobQueueAdapter(),
  };
}
