import { getOrCreateWorkspaceCoreState } from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { StylesStudio } from "./_components/styles-studio";

async function StylesPageServer() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const state = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });

  return <StylesStudio initialState={state} />;
}

export default function StylesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading Writing Styles…
        </div>
      }
    >
      <StylesPageServer />
    </Suspense>
  );
}
