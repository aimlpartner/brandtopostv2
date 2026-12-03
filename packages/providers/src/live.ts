import { getEnv } from "@brandtopost/config";
import type { TaskId } from "@brandtopost/contracts";
import { classifyHttpStatus, withTimeoutAndRetry } from "./errors";
import { createFakeProviderRegistry } from "./fakes";
import type { JobQueueEnqueueOptions, JobQueuePort } from "./job-queue";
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

class TriggerDevLiveJobQueueAdapter implements JobQueuePort {
  registerFakeRunner(): void {
    // No-op in live Trigger.dev Cloud mode
  }

  async enqueue(
    taskId: TaskId,
    payload: Record<string, unknown>,
    options?: JobQueueEnqueueOptions
  ): Promise<{ runId: string; deduplicated: boolean }> {
    const env = getEnv();
    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(
          `https://api.trigger.dev/api/v1/tasks/${encodeURIComponent(taskId)}/trigger`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.TRIGGER_SECRET_KEY ?? ""}`,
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
  }
}

export function createLiveProviderRegistry(): ProviderRegistry {
  getEnv();

  const fallbackShape = createFakeProviderRegistry();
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
    auth: fallbackShape.auth,
    storage: new CloudflareR2ObjectStorageAdapter(),
    email: new ResendEmailSenderAdapter(),
    billing: new StripeBillingAdapter(),
    jobQueue: new TriggerDevLiveJobQueueAdapter(),
  };
}
