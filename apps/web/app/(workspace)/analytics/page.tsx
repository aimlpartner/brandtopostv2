import { connection } from "next/server";
import { Suspense } from "react";
import { AnalyticsPageSkeleton } from "../_components/workspace-skeletons";
import { AnalyticsStudio } from "./_components/analytics-studio";
import { getAnalyticsWorkspaceSnapshotAction } from "./actions";

async function AnalyticsWorkspaceContent() {
  await connection();
  const snapshot = await getAnalyticsWorkspaceSnapshotAction();
  return <AnalyticsStudio initialSnapshot={snapshot} />;
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<AnalyticsPageSkeleton />}>
      <AnalyticsWorkspaceContent />
    </Suspense>
  );
}
