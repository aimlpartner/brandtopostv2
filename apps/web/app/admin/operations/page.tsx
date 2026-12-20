import { getAdminOperationsSnapshot } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { OperationsView } from "./_components/operations-view";

async function AdminOperationsLoader() {
  await connection();
  const session = await requireAdminPageSession();
  const snapshot = await getAdminOperationsSnapshot();
  return (
    <OperationsView snapshot={snapshot} canMutate={session.access.canMutate} />
  );
}

export default function AdminOperationsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs font-mono text-muted">
          Loading operations &amp; incidents console…
        </div>
      }
    >
      <AdminOperationsLoader />
    </Suspense>
  );
}
