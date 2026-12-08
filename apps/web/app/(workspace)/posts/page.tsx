import {
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
} from "@brandtopost/db";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { PostsStudio } from "./_components/posts-studio";

async function PostsWorkspaceContent() {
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
  const posts = getOrCreateWorkspacePosts(user.workspaceId);

  return <PostsStudio initialWs={ws} initialPosts={posts} />;
}

export default function PostsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">Loading posts…</div>
      }
    >
      <PostsWorkspaceContent />
    </Suspense>
  );
}
