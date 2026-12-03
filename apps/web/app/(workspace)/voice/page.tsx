import {
  getOrCreateVoiceAndTeamState,
  getOrCreateWorkspaceCoreState,
} from "@brandtopost/db";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { VoiceStudio } from "./_components/voice-studio";

async function VoiceWorkspaceContent() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const voiceTeam = getOrCreateVoiceAndTeamState(user.workspaceId);

  return <VoiceStudio initialWs={ws} initialVoiceTeam={voiceTeam} />;
}

export default function VoicePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading voice capture…
        </div>
      }
    >
      <VoiceWorkspaceContent />
    </Suspense>
  );
}
