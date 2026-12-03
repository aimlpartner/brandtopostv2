import {
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
} from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { CalendarStudio } from "./_components/calendar-studio";

async function CalendarWorkspaceContent() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const posts = getOrCreateWorkspacePosts(user.workspaceId);

  return <CalendarStudio initialWs={ws} initialPosts={posts} />;
}

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading calendar…
        </div>
      }
    >
      <CalendarWorkspaceContent />
    </Suspense>
  );
}
