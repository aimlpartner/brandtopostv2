import { getPublicCallPreviewByToken } from "@brandtopost/core";
import { hydrateByPublicTokenOrMcpFromPostgres } from "@brandtopost/db";
import { Suspense } from "react";
import { CallPreviewCardClient } from "./call-preview-card";

async function PublicCallPreviewContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  await hydrateByPublicTokenOrMcpFromPostgres({ rawPublicToken: token });
  const view = getPublicCallPreviewByToken(token);

  if (!view.valid || !view.post) {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-5">
        <div className="max-w-md w-full bg-white border border-rule rounded-2xl p-7 text-center space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
            BrandToPost Call Preview
          </div>
          <h1 className="font-display font-semibold tracking-[-0.03em] text-2xl text-ink">
            {view.expired
              ? "This 15-minute preview link has expired"
              : "Preview link not found"}
          </h1>
          <p className="text-xs text-ink-soft">
            Sign in to your BrandToPost workspace to manage or edit your posts
            anytime.
          </p>
        </div>
      </div>
    );
  }

  return (
    <CallPreviewCardClient
      token={token}
      recipientName={view.recipientName ?? "Founder"}
      initialPost={view.post}
    />
  );
}

export default function PublicCallPreviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-paper flex items-center justify-center text-xs font-mono text-muted">
          Loading post preview…
        </div>
      }
    >
      <PublicCallPreviewContent params={params} />
    </Suspense>
  );
}
