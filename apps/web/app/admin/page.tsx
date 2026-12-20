import { getAdminOverviewSnapshot } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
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
        <div className="p-6 text-xs font-mono text-muted">
          Loading executive overview…
        </div>
      }
    >
      <AdminOverviewLoader searchParams={searchParams} />
    </Suspense>
  );
}
