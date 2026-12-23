import { getEnv } from "@brandtopost/config";
import type { IcpRole, PlanTier } from "@brandtopost/contracts";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type BrandToPostDb = PostgresJsDatabase<typeof schema>;

interface GlobalPgPoolState {
  __btpPgSqlClient?: postgres.Sql;
  __btpDrizzleDb?: BrandToPostDb;
  __btpPgDatabaseUrl?: string;
}

const pgGlobal = globalThis as unknown as GlobalPgPoolState;

export function getRawPostgresClient(): postgres.Sql {
  const env = getEnv();
  if (!env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Use in-memory workspace repository when PROVIDERS_MODE=fake without Postgres."
    );
  }
  if (
    pgGlobal.__btpPgSqlClient &&
    pgGlobal.__btpPgDatabaseUrl === env.DATABASE_URL
  ) {
    return pgGlobal.__btpPgSqlClient;
  }

  const pgOptions: postgres.Options<Record<string, never>> & {
    max_pipeline?: number;
  } = {
    prepare: false,
    // Supavisor transaction pooler (:6543) deadlocks when postgres.js pipelines
    // multiple unnamed statements onto the same connection (ClientRead hang).
    max_pipeline: 0,
    fetch_types: false,
    ssl: "require",
    // Serverless-lean pool size shared across Drizzle + raw SQL callers
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 300,
  };
  const client = postgres(env.DATABASE_URL, pgOptions);
  pgGlobal.__btpPgSqlClient = client;
  pgGlobal.__btpPgDatabaseUrl = env.DATABASE_URL;
  pgGlobal.__btpDrizzleDb = drizzle(client, { schema });
  return client;
}

export function getDb(): BrandToPostDb {
  const env = getEnv();
  if (
    pgGlobal.__btpDrizzleDb &&
    pgGlobal.__btpPgDatabaseUrl === env.DATABASE_URL
  ) {
    return pgGlobal.__btpDrizzleDb;
  }
  getRawPostgresClient();
  return pgGlobal.__btpDrizzleDb!;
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

export function deleteFakeWorkspace(workspaceId: string): void {
  fakeWorkspacesById.delete(workspaceId);
}
