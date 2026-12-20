import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_SCHEMA_TABLES, bootstrapFakeWorkspace } from "./index";

describe("@brandtopost/db schema & migrations", () => {
  it("exports all 37 domain tables (incl. MCP OAuth 2.1, Admin Control Plane, Telemetry & Nudges)", () => {
    expect(Object.keys(ALL_SCHEMA_TABLES)).toHaveLength(37);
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

  it("ships Supabase pgvector + RLS + Realtime bootstrap SQL, Admin RLS SQL, and Telemetry/Nudges RLS SQL", () => {
    const supabaseMigration = resolve(
      import.meta.dirname,
      "../../../supabase/migrations/20261201000000_phase0_extensions_rls_realtime.sql"
    );
    expect(existsSync(supabaseMigration)).toBe(true);
    const sqlText = readFileSync(supabaseMigration, "utf-8");
    expect(sqlText).toContain("CREATE EXTENSION IF NOT EXISTS vector");
    expect(sqlText).toContain("supabase_realtime");
    expect(sqlText).toContain("ENABLE ROW LEVEL SECURITY");

    const adminRlsMigration = resolve(
      import.meta.dirname,
      "../../../supabase/migrations/20261219000000_admin_control_plane_rls.sql"
    );
    expect(existsSync(adminRlsMigration)).toBe(true);
    const adminSqlText = readFileSync(adminRlsMigration, "utf-8");
    expect(adminSqlText).toContain("feature_flags");
    expect(adminSqlText).toContain("system_incidents");
    expect(adminSqlText).toContain("admin_audit_log");
    expect(adminSqlText).toContain("ENABLE ROW LEVEL SECURITY");

    const telemetryRlsMigration = resolve(
      import.meta.dirname,
      "../../../supabase/migrations/20261220000000_telemetry_nudges_rls.sql"
    );
    expect(existsSync(telemetryRlsMigration)).toBe(true);
    const telemetrySqlText = readFileSync(telemetryRlsMigration, "utf-8");
    expect(telemetrySqlText).toContain("product_events");
    expect(telemetrySqlText).toContain("nudge_rules");
    expect(telemetrySqlText).toContain("nudge_deliveries");
    expect(telemetrySqlText).toContain("ENABLE ROW LEVEL SECURITY");
  });
});
