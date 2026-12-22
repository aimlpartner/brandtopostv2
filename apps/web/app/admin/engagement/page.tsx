import { getAdminEngagementOverview, getFeatureFlag } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminDashboardSkeleton } from "../_components/admin-skeletons";
import { EngagementView } from "./_components/engagement-view";

async function EngagementLoader() {
  await connection();
  const session = await requireAdminPageSession();
  const [data, globalFlag] = await Promise.all([
    getAdminEngagementOverview(),
    getFeatureFlag("contextual_nudges_enabled"),
  ]);

  return (
    <EngagementView
      data={data}
      canMutate={session.access.canMutate}
      globalNudgesEnabled={globalFlag?.enabled ?? true}
    />
  );
}

export default function AdminEngagementPage() {
  return (
    <Suspense
      fallback={
        <AdminDashboardSkeleton
          eyebrow="Product & Growth"
          title="Nudges & Funnels"
          label="Loading contextual nudge playbooks and conversion funnel"
          withRangeToggle={false}
        />
      }
    >
      <EngagementLoader />
    </Suspense>
  );
}
