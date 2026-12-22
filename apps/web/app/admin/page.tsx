import { getAdminOverviewSnapshot } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminDashboardSkeleton } from "./_components/admin-skeletons";
import { OverviewView } from "./_components/overview-view";

async function AdminOverviewLoader({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await connection();
  await requireAdminPageSession();
  const params = await searchParams;
  const range: 7 | 30 | 90 =
    params.range === "7" ? 7 : params.range === "90" ? 90 : 30;
  const snapshot = await getAdminOverviewSnapshot(range);
  return <OverviewView snapshot={snapshot} />;
}

export default function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <AdminDashboardSkeleton
          eyebrow="Executive Command Center"
          title="Platform Overview"
          label="Loading executive overview"
        />
      }
    >
      <AdminOverviewLoader searchParams={searchParams} />
    </Suspense>
  );
}
