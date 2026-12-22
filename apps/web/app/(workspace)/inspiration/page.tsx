import { LINKEDIN_LIMITS } from "@brandtopost/config";
import { getOrCreateWorkspaceInspirationState } from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { InspirationPageSkeleton } from "../_components/workspace-skeletons";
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
    <Suspense fallback={<InspirationPageSkeleton />}>
      <InspirationContent />
    </Suspense>
  );
}
