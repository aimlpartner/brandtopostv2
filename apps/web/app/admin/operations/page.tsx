import { getAdminOperationsSnapshot } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminDashboardSkeleton } from "../_components/admin-skeletons";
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
        <AdminDashboardSkeleton
          eyebrow="Operations"
          title="Operations & Health"
          label="Loading operations and incidents console"
          withRangeToggle={false}
        />
      }
    >
      <AdminOperationsLoader />
    </Suspense>
  );
}
