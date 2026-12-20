import {
  getAdminWorkspaceDetail,
  getWorkspaceBehaviorSummary,
  listWorkspaceNudgeDeliveries,
  listWorkspaceProductEvents,
} from "@brandtopost/db";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { UserDetailView } from "./_components/user-detail-view";

async function AdminWorkspaceDetailLoader({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  await connection();
  const session = await requireAdminPageSession();
  const { workspaceId } = await params;
  const [detail, journeyEvents, behaviorSummary, nudgeDeliveries] =
    await Promise.all([
      getAdminWorkspaceDetail(workspaceId),
      listWorkspaceProductEvents(workspaceId, 40),
      getWorkspaceBehaviorSummary(workspaceId),
      listWorkspaceNudgeDeliveries(workspaceId, 20),
    ]);

  if (!detail) {
    return (
      <div className="p-8 space-y-3">
        <div className="text-sm font-semibold text-ink">
          Workspace not found
        </div>
        <p className="text-xs text-muted font-mono">{workspaceId}</p>
        <Link
          href="/admin/users"
          className="inline-block text-xs font-medium text-cobalt hover:underline"
        >
          ← Return to Users Directory
        </Link>
      </div>
    );
  }

  return (
    <UserDetailView
      detail={detail}
      journeyEvents={journeyEvents}
      behaviorSummary={behaviorSummary}
      nudgeDeliveries={nudgeDeliveries}
      canMutate={session.access.canMutate}
      isSuperadmin={session.access.isSuperadmin}
      currentAdminUserId={session.user.userId}
    />
  );
}

export default function AdminWorkspaceDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs font-mono text-muted">
          Loading workspace 360° profile…
        </div>
      }
    >
      <AdminWorkspaceDetailLoader params={params} />
    </Suspense>
  );
}
