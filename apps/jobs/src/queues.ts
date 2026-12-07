import { QUEUE_CONFIGS } from "@brandtopost/contracts";

export interface InngestQueueConcurrency {
  readonly scope: "env";
  readonly key: string;
  readonly limit: number;
}

export interface InngestQueueDescriptor {
  readonly name: string;
  readonly concurrencyLimit: number;
  readonly concurrency: InngestQueueConcurrency;
}

function defineInngestQueue(config: {
  name: string;
  concurrencyLimit: number;
}): InngestQueueDescriptor {
  return {
    name: config.name,
    concurrencyLimit: config.concurrencyLimit,
    concurrency: {
      scope: "env",
      key: JSON.stringify(config.name),
      limit: config.concurrencyLimit,
    },
  };
}

export const apifyQueue = defineInngestQueue(QUEUE_CONFIGS.apify);
export const cfBrowserQueue = defineInngestQueue(QUEUE_CONFIGS.cfBrowser);
export const llmGeminiQueue = defineInngestQueue(QUEUE_CONFIGS.llmGemini);
export const geminiImageQueue = defineInngestQueue(QUEUE_CONFIGS.geminiImage);
export const voiceDispatchQueue = defineInngestQueue(
  QUEUE_CONFIGS.voiceDispatch
);
export const transcribeQueue = defineInngestQueue(QUEUE_CONFIGS.transcribe);
export const publisherBundleQueue = defineInngestQueue(
  QUEUE_CONFIGS.publisherBundle
);

export const ALL_JOB_QUEUES = {
  apifyQueue,
  cfBrowserQueue,
  llmGeminiQueue,
  geminiImageQueue,
  voiceDispatchQueue,
  transcribeQueue,
  publisherBundleQueue,
} as const;
