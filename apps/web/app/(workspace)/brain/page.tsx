import {
  getExistingOnboardingState,
  getOrCreateWorkspaceCoreState,
} from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { BrainStudio } from "./_components/brain-studio";

async function BrainPageServer() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const state = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const ob = getExistingOnboardingState(user.workspaceId);
  const linkedinConnected = Boolean(
    ob?.linkedinAccount?.externalAccountId || state.linkedinConnected
  );

  return (
    <BrainStudio
      initialState={state}
      linkedinConnected={linkedinConnected}
    />
  );
}

export default function BrainPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading My Brain…
        </div>
      }
    >
      <BrainPageServer />
    </Suspense>
  );
}
