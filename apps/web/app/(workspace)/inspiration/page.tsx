import { LINKEDIN_LIMITS } from "@brandtopost/config";
import { getOrCreateWorkspaceInspirationState } from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { InspirationStudio } from "./_components/inspiration-studio";

async function InspirationContent() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const initialState = getOrCreateWorkspaceInspirationState(user.workspaceId);
  return (
    <InspirationStudio
      initialState={initialState}
      maxFollowedCreators={LINKEDIN_LIMITS.maxFollowedCreatorsPerWorkspace}
    />
  );
}

export default function InspirationPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading outlier feed…
        </div>
      }
    >
      <InspirationContent />
    </Suspense>
  );
}
