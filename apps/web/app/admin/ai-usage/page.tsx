import { getAdminAiUsageSnapshot } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminDashboardSkeleton } from "../_components/admin-skeletons";
import { AiUsageView } from "./_components/ai-usage-view";

async function AdminAiUsageLoader({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await connection();
  await requireAdminPageSession();
  const params = await searchParams;
  const range: 7 | 30 | 90 =
    params.range === "7" ? 7 : params.range === "90" ? 90 : 30;
  const snapshot = await getAdminAiUsageSnapshot(range);
  return <AiUsageView snapshot={snapshot} />;
}

export default function AdminAiUsagePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <AdminDashboardSkeleton
          eyebrow="Economics"
          title="AI Usage & COGS"
          label="Loading AI token and COGS ledger"
        />
      }
    >
      <AdminAiUsageLoader searchParams={searchParams} />
    </Suspense>
  );
}
