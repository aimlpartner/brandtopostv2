import { getWaitlistStats, listWaitlistSignups } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { GrowthView } from "./_components/growth-view";

async function AdminGrowthLoader() {
  await connection();
  const session = await requireAdminPageSession();
  const [stats, listing] = await Promise.all([
    getWaitlistStats(),
    listWaitlistSignups({ limit: 300 }),
  ]);

  return (
    <GrowthView
      stats={stats}
      initialItems={listing.items}
      roleBreakdown={listing.roleBreakdown}
      canMutate={session.access.canMutate}
    />
  );
}

export default function AdminGrowthPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs font-mono text-muted">
          Loading waitlist &amp; growth queue…
        </div>
      }
    >
      <AdminGrowthLoader />
    </Suspense>
  );
}
