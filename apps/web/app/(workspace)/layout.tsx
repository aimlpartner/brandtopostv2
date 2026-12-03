import {
  getOrCreateWorkspaceCoreState,
  getWorkspaceMonthlyUsageSummary,
} from "@brandtopost/db";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { WorkspaceSidebar } from "./_components/workspace-sidebar";

async function AuthenticatedWorkspaceShell({
  children,
}: {
  children: ReactNode;
}) {
  await connection();
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const usage = getWorkspaceMonthlyUsageSummary(user.workspaceId);

  return (
    <>
      <WorkspaceSidebar
        displayName={ws.brain.displayName}
        linkedinSlug={ws.brain.linkedinSlug}
        avatarUrl={ws.brain.avatarUrl}
        companyBrandEnabled={ws.brand.companyBrandEnabled}
        swipesCount={ws.swipesCount}
        scheduledCount={ws.scheduledCount}
        plan={usage.plan}
        visualsUsed={usage.visualsUsed}
        visualsLimit={usage.visualsLimit}
        callMinutesUsed={usage.callMinutesUsed}
        callMinutesLimit={usage.callMinutesLimit}
      />
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {children}
      </div>
    </>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <div className="h-screen w-screen overflow-hidden flex bg-paper text-ink">
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center text-xs font-mono text-muted">
            Loading workspace…
          </div>
        }
      >
        <AuthenticatedWorkspaceShell>{children}</AuthenticatedWorkspaceShell>
      </Suspense>
    </div>
  );
}
