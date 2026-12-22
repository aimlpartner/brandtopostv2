import { getEnv } from "@brandtopost/config";
import { getOrCreateVoiceAndTeamState } from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { TeamPageSkeleton } from "../_components/workspace-skeletons";
import { TeamStudio } from "./_components/team-studio";

async function TeamWorkspaceContent() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const env = getEnv();
  const voiceTeam = getOrCreateVoiceAndTeamState(user.workspaceId);

  return (
    <TeamStudio
      initialAppUrl={env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}
      initialVoiceTeam={voiceTeam}
    />
  );
}

export default function TeamPage() {
  return (
    <Suspense fallback={<TeamPageSkeleton />}>
      <TeamWorkspaceContent />
    </Suspense>
  );
}
