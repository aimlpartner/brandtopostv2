import { QUEUE_CONFIGS } from "@brandtopost/contracts";
import { queue } from "@trigger.dev/sdk/v3";

export const apifyQueue = queue(QUEUE_CONFIGS.apify);
export const cfBrowserQueue = queue(QUEUE_CONFIGS.cfBrowser);
export const llmGeminiQueue = queue(QUEUE_CONFIGS.llmGemini);
export const geminiImageQueue = queue(QUEUE_CONFIGS.geminiImage);
export const voiceDispatchQueue = queue(QUEUE_CONFIGS.voiceDispatch);
export const transcribeQueue = queue(QUEUE_CONFIGS.transcribe);
export const publisherBundleQueue = queue(QUEUE_CONFIGS.publisherBundle);

export const ALL_JOB_QUEUES = {
  apifyQueue,
  cfBrowserQueue,
  llmGeminiQueue,
  geminiImageQueue,
  voiceDispatchQueue,
  transcribeQueue,
  publisherBundleQueue,
} as const;
