import { connection } from "next/server";
import { Suspense } from "react";
import { AnalyticsPageSkeleton } from "../_components/workspace-skeletons";
import { AnalyticsStudio } from "./_components/analytics-studio";
import { getAnalyticsWorkspaceSnapshotAction } from "./actions";

async function AnalyticsWorkspaceContent(props: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const [snapshot, params] = await Promise.all([
    getAnalyticsWorkspaceSnapshotAction(),
    props.searchParams,
  ]);
  return (
    <AnalyticsStudio
      initialSnapshot={snapshot}
      initialTab={params.tab === "mcp" ? "mcp" : "analytics"}
    />
  );
}

export default function AnalyticsPage(props: {
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense fallback={<AnalyticsPageSkeleton />}>
      <AnalyticsWorkspaceContent searchParams={props.searchParams} />
    </Suspense>
  );
}
