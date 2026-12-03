import { connection } from "next/server";
import { Suspense } from "react";
import { AnalyticsStudio } from "./_components/analytics-studio";
import { getAnalyticsWorkspaceSnapshotAction } from "./actions";

async function AnalyticsWorkspaceContent() {
  await connection();
  const snapshot = await getAnalyticsWorkspaceSnapshotAction();
  return <AnalyticsStudio initialSnapshot={snapshot} />;
}

export default function AnalyticsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading LinkedIn analytics…
        </div>
      }
    >
      <AnalyticsWorkspaceContent />
    </Suspense>
  );
}
