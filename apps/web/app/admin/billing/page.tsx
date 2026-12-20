import { getAdminBillingSnapshot } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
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
        <div className="p-6 text-xs font-mono text-muted">
          Loading billing &amp; margin analytics…
        </div>
      }
    >
      <AdminBillingLoader />
    </Suspense>
  );
}
