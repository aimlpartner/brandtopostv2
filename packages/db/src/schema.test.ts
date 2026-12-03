import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_SCHEMA_TABLES, bootstrapFakeWorkspace } from "./index";

describe("@brandtopost/db schema & migrations", () => {
  it("exports all 31 Phase 1 + Phase 6 domain tables (incl. MCP OAuth 2.1)", () => {
    expect(Object.keys(ALL_SCHEMA_TABLES)).toHaveLength(31);
  });

  it("bootstraps deterministic fake workspace state cleanly", () => {
    const ws = bootstrapFakeWorkspace({
      workspaceId: "00000000-0000-4000-a000-000000000010",
      ownerUserId: "00000000-0000-4000-a000-000000000011",
      fullName: "Arjun Mehta",
    });
    expect(ws.onboardingStep).toBe(1);
    expect(ws.onboardingCompleted).toBe(false);
    expect(ws.timezone).toBe("America/New_York");
  });

  it("ships Supabase pgvector + RLS + Realtime bootstrap SQL", () => {
    const supabaseMigration = resolve(
      import.meta.dirname,
      "../../../supabase/migrations/20261201000000_phase0_extensions_rls_realtime.sql"
    );
    expect(existsSync(supabaseMigration)).toBe(true);
    const sqlText = readFileSync(supabaseMigration, "utf-8");
    expect(sqlText).toContain("CREATE EXTENSION IF NOT EXISTS vector");
    expect(sqlText).toContain("supabase_realtime");
    expect(sqlText).toContain("ENABLE ROW LEVEL SECURITY");
  });
});
