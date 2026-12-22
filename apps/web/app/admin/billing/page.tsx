import { getAdminBillingSnapshot } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminDashboardSkeleton } from "../_components/admin-skeletons";
import { BillingView } from "./_components/billing-view";

async function AdminBillingLoader() {
  await connection();
  await requireAdminPageSession();
  const snapshot = await getAdminBillingSnapshot();
  return <BillingView snapshot={snapshot} />;
}

export default function AdminBillingPage() {
  return (
    <Suspense
      fallback={
        <AdminDashboardSkeleton
          eyebrow="Economics"
          title="Billing & Margins"
          label="Loading billing and margin analytics"
          withRangeToggle={false}
        />
      }
    >
      <AdminBillingLoader />
    </Suspense>
  );
}
