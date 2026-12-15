import {
  getExistingOnboardingState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspaceInspirationState,
  getOrCreateWorkspacePosts,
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
  const ob = getExistingOnboardingState(user.workspaceId);
  const posts = getOrCreateWorkspacePosts(user.workspaceId);
  const inspiration = getOrCreateWorkspaceInspirationState(user.workspaceId);
  const usage = getWorkspaceMonthlyUsageSummary(user.workspaceId);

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
      />
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {children}
      </div>
    </>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className="h-screen w-screen overflow-hidden flex bg-paper text-ink"
      style={{
        backgroundImage:
          "radial-gradient(circle at 14% 0%, rgba(13,148,136,0.07), transparent 38%), radial-gradient(circle at 92% 4%, rgba(244,63,94,0.05), transparent 34%), radial-gradient(circle at 88% 96%, rgba(14,165,233,0.06), transparent 40%)",
      }}
    >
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
