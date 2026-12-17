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

const parsedPlanCap = Number.parseInt(
  process.env.INNGEST_MAX_CONCURRENCY ?? "",
  10
);
const INNGEST_PLAN_CONCURRENCY_CAP =
  Number.isFinite(parsedPlanCap) && parsedPlanCap >= 1 ? parsedPlanCap : 5;

function defineInngestQueue(config: {
  name: string;
  concurrencyLimit: number;
}): InngestQueueDescriptor {
  const effectiveLimit = Math.min(
    config.concurrencyLimit,
    INNGEST_PLAN_CONCURRENCY_CAP
  );
  return {
    name: config.name,
    concurrencyLimit: effectiveLimit,
    concurrency: {
      scope: "env",
      key: JSON.stringify(config.name),
      limit: effectiveLimit,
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
