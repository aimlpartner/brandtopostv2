import { listAdminAuditLogs, listFeatureFlags } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { SettingsAuditView } from "./_components/settings-audit-view";

async function AdminSettingsLoader() {
  await connection();
  const session = await requireAdminPageSession();
  const [flags, auditLogs] = await Promise.all([
    listFeatureFlags(),
    listAdminAuditLogs({ limit: 120 }),
  ]);

  return (
    <SettingsAuditView
      initialFlags={flags}
      auditLogs={auditLogs}
      canMutate={session.access.canMutate}
    />
  );
}

export default function AdminSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs font-mono text-muted">
          Loading feature flags &amp; audit log…
        </div>
      }
    >
      <AdminSettingsLoader />
    </Suspense>
  );
}
