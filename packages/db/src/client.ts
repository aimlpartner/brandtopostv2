import { getEnv } from "@brandtopost/config";
import type { IcpRole, PlanTier } from "@brandtopost/contracts";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type BrandToPostDb = PostgresJsDatabase<typeof schema>;

let cachedDb: BrandToPostDb | null = null;

export function getDb(): BrandToPostDb {
  if (cachedDb) return cachedDb;
  const env = getEnv();
  if (!env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Use in-memory workspace repository when PROVIDERS_MODE=fake without Postgres."
    );
  }
  const client = postgres(env.DATABASE_URL, {
    prepare: false,
    ssl: "require",
    max: 5,
  });
  cachedDb = drizzle(client, { schema });
  return cachedDb;
}

export interface WorkspaceBootstrapRecord {
  id: string;
  ownerUserId: string;
  name: string;
  icpRole: IcpRole;
  timezone: string;
  plan: PlanTier;
  onboardingStep: number;
  onboardingCompleted: boolean;
  version: number;
}

const fakeWorkspacesById = new Map<string, WorkspaceBootstrapRecord>();

export function bootstrapFakeWorkspace(input: {
  workspaceId: string;
  ownerUserId: string;
  fullName: string;
}): WorkspaceBootstrapRecord {
  const existing = fakeWorkspacesById.get(input.workspaceId);
  if (existing) return existing;

  const created: WorkspaceBootstrapRecord = {
    id: input.workspaceId,
    ownerUserId: input.ownerUserId,
    name: `${input.fullName} · Personal`,
    icpRole: "founder",
    timezone: "America/New_York",
    plan: "free",
    onboardingStep: 1,
    onboardingCompleted: false,
    version: 1,
  };
  fakeWorkspacesById.set(input.workspaceId, created);
  return created;
}

export function getFakeWorkspace(
  workspaceId: string
): WorkspaceBootstrapRecord | undefined {
  return fakeWorkspacesById.get(workspaceId);
}
