import { getEnv } from "@brandtopost/config";
import { createFakeProviderRegistry } from "./fakes";
import { createLiveProviderRegistry } from "./live";
import type { ProviderRegistry } from "./ports";

const globalProviders = globalThis as unknown as {
  __btpProviderRegistrySingleton?: ProviderRegistry | null;
};

export function createProviderRegistry(
  mode?: "fake" | "live"
): ProviderRegistry {
  const resolvedMode = mode ?? getEnv().PROVIDERS_MODE;
  return resolvedMode === "fake"
    ? createFakeProviderRegistry()
    : createLiveProviderRegistry();
}

export function getProviders(): ProviderRegistry {
  if (!globalProviders.__btpProviderRegistrySingleton) {
    globalProviders.__btpProviderRegistrySingleton = createProviderRegistry();
  }
  return globalProviders.__btpProviderRegistrySingleton;
}

export function resetProvidersSingleton(): void {
  globalProviders.__btpProviderRegistrySingleton = null;
}
