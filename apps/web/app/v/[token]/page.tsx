import { getPublicExecVoicePromptView } from "@brandtopost/core";
import { hydrateByPublicTokenOrMcpFromPostgres } from "@brandtopost/db";
import { Suspense } from "react";
import { ExecVoiceRecorder } from "./exec-voice-recorder";

async function PublicExecVoiceContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  await hydrateByPublicTokenOrMcpFromPostgres({ rawPublicToken: token });
  const view = getPublicExecVoicePromptView(token);

  if (!view.valid) {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-5">
        <div className="max-w-md w-full bg-white border border-rule rounded-2xl p-7 text-center space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
            BrandToPost Magic Link
          </div>
          <h1 className="font-display font-semibold tracking-[-0.03em] text-2xl text-ink">
            {view.expired
              ? "This recording link has expired"
              : "Recording link not found"}
          </h1>
          <p className="text-xs text-ink-soft">
            Ask your teammate to generate a fresh 2-minute phone recording link
            from their BrandToPost workspace.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ExecVoiceRecorder
      token={token}
      recipientName={view.recipientName ?? "Guest"}
      senderName={view.senderName ?? "Your teammate"}
      prompts={
        view.prompts ?? ["1. Share one real lesson or result from this week."]
      }
      initiallyUsed={Boolean(view.alreadyUsed)}
    />
  );
}

export default function PublicExecVoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-paper flex items-center justify-center text-xs font-mono text-muted">
          Loading voice prompt…
        </div>
      }
    >
      <PublicExecVoiceContent params={params} />
    </Suspense>
  );
}
