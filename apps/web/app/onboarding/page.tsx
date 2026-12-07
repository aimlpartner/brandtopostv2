import { getEnv } from "@brandtopost/config";
import { getOrCreateOnboardingState } from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { OnboardingFlow } from "./_components/onboarding-flow";

async function OnboardingLoader() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const initialState = getOrCreateOnboardingState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const isLiveMode = getEnv().PROVIDERS_MODE === "live";

  return <OnboardingFlow initialState={initialState} isLiveMode={isLiveMode} />;
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-paper text-muted text-xs font-mono">
          Loading your workspace…
        </div>
      }
    >
      <OnboardingLoader />
    </Suspense>
  );
}
