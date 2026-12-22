import { getAdminProductAnalyticsOverview } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminDashboardSkeleton } from "../_components/admin-skeletons";
import { ProductAnalyticsView } from "./_components/product-analytics-view";

async function ProductAnalyticsLoader({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await connection();
  const session = await requireAdminPageSession();
  const sp = await searchParams;
  const range: 7 | 30 | 90 =
    sp.range === "7" ? 7 : sp.range === "90" ? 90 : 30;
  const data = await getAdminProductAnalyticsOverview(range);
  const posthogEnabled = Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim());

  return (
    <ProductAnalyticsView
      data={data}
      canMutate={session.access.canMutate}
      posthogEnabled={posthogEnabled}
    />
  );
}

export default function AdminProductAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <AdminDashboardSkeleton
          eyebrow="Product & Growth"
          title="Product Analytics"
          label="Loading behavioral funnels, friction signals, and health scores"
        />
      }
    >
      <ProductAnalyticsLoader searchParams={searchParams} />
    </Suspense>
  );
}
