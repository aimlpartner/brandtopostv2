import {
  isFeatureEnabledForWorkspace,
  resolvePlatformAdminAccess,
} from "@brandtopost/core";
import {
  getExistingOnboardingState,
  getFeatureFlag,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspaceInspirationState,
  getOrCreateWorkspacePosts,
  getWorkspaceGovernance,
  getWorkspaceMonthlyUsageSummary,
  listWorkspaceMcpConnections,
  touchUserLastSeen,
} from "@brandtopost/db";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { BehaviorTracker } from "@/app/_components/behavior-tracker";
import { ContextualNudgeCard } from "./_components/contextual-nudge-card";
import { SubscriptionBanner } from "./_components/subscription-banner";
import { WorkspaceShellSkeleton } from "./_components/workspace-shell-skeleton";
import { WorkspaceSidebar } from "./_components/workspace-sidebar";
import { WorkspaceStatusNotice } from "./_components/workspace-status-notice";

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

  void touchUserLastSeen(user.userId);

  const [governance, adminAccess, maintenanceEnabled] = await Promise.all([
    getWorkspaceGovernance(user.workspaceId),
    resolvePlatformAdminAccess({ userId: user.userId, email: user.email }),
    isFeatureEnabledForWorkspace("maintenance_mode", {
      workspaceId: user.workspaceId,
    }),
  ]);

  if (maintenanceEnabled && !adminAccess.isAdmin) {
    const flag = await getFeatureFlag("maintenance_mode");
    const msg =
      typeof flag?.configJson?.message === "string"
        ? flag.configJson.message
        : null;
    return <WorkspaceStatusNotice kind="maintenance" reason={msg} />;
  }

  if (governance.status === "suspended" && !adminAccess.isAdmin) {
    return (
      <WorkspaceStatusNotice
        kind="suspended"
        reason={governance.suspendedReason}
      />
    );
  }

  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const ob = getExistingOnboardingState(user.workspaceId);
  const posts = getOrCreateWorkspacePosts(user.workspaceId);
  const inspiration = getOrCreateWorkspaceInspirationState(user.workspaceId);
  const usage = getWorkspaceMonthlyUsageSummary(user.workspaceId);
  const mcpConnectionsCount = listWorkspaceMcpConnections(
    user.workspaceId
  ).length;

  const linkedinConnected = Boolean(
    ob?.linkedinAccount?.externalAccountId || ws.linkedinConnected
  );
  const scheduledCount = posts.filter(
    (p) => p.status === "scheduled" || p.status === "planned"
  ).length;
  const swipesCount = inspiration.posts.filter((p) => p.saved).length;
  const safeAvatarUrl =
    ws.brain.avatarUrl && !ws.brain.avatarUrl.includes("pravatar.cc")
      ? ws.brain.avatarUrl
      : "";

  return (
    <>
      <WorkspaceSidebar
        displayName={ws.brain.displayName}
        email={user.email}
        linkedinSlug={ws.brain.linkedinSlug}
        linkedinConnected={linkedinConnected}
        avatarUrl={safeAvatarUrl}
        companyBrandEnabled={ws.brand.companyBrandEnabled}
        swipesCount={swipesCount}
        scheduledCount={scheduledCount}
        plan={usage.plan}
        visualsUsed={usage.visualsUsed}
        visualsLimit={usage.visualsLimit}
        callMinutesUsed={usage.callMinutesUsed}
        callMinutesLimit={usage.callMinutesLimit}
        mcpConnectionsCount={mcpConnectionsCount}
        isPlatformAdmin={adminAccess.isAdmin}
      />
      <div className="relative flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <SubscriptionBanner
          plan={usage.plan}
          subscriptionStatus={usage.subscriptionStatus}
          visualsUsed={usage.visualsUsed}
          visualsLimit={usage.visualsLimit}
          callMinutesUsed={usage.callMinutesUsed}
          callMinutesLimit={usage.callMinutesLimit}
        />
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {children}
        </div>
      </div>
      <BehaviorTracker
        userId={user.userId}
        workspaceId={user.workspaceId}
        email={user.email}
        fullName={ws.brain.displayName}
        plan={usage.plan}
      />
      <ContextualNudgeCard />
    </>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative h-screen w-screen overflow-hidden flex bg-[#F4F8FF] text-ink">
      {/* Full-bleed serene light-blue nature backdrop spanning the entire dashboard */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        <img
          src="/workspace-bg-nature.jpg"
          alt=""
          className="w-full h-full object-cover object-center scale-[1.01]"
        />
        {/* Soft brand-toned atmospheric wash so UI remains crisp, calm, and legible */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(248, 251, 255, 0.34) 0%, rgba(244, 249, 255, 0.24) 52%, rgba(238, 244, 255, 0.22) 100%)",
          }}
        />
      </div>

      <Suspense fallback={<WorkspaceShellSkeleton />}>
        <AuthenticatedWorkspaceShell>{children}</AuthenticatedWorkspaceShell>
      </Suspense>
    </div>
  );
}
