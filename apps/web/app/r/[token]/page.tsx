import { getPublicTeamReviewByToken } from "@brandtopost/core";
import { hydrateByPublicTokenOrMcpFromPostgres } from "@brandtopost/db";
import { Suspense } from "react";
import { PublicPostPreviewSkeleton } from "@/app/_components/public-skeletons";
import { TeamReviewCardClient } from "./team-review-card";

async function PublicTeamReviewContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  await hydrateByPublicTokenOrMcpFromPostgres({ rawPublicToken: token });
  const view = getPublicTeamReviewByToken(token);

  if (!view.valid || !view.cards) {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-5">
        <div className="max-w-md w-full bg-white border border-rule rounded-2xl p-7 text-center space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
            BrandToPost Team Link
          </div>
          <h1 className="font-display font-semibold tracking-[-0.03em] text-2xl text-ink">
            {view.expired
              ? "This team draft link has expired"
              : "Team draft link not found"}
          </h1>
          <p className="text-xs text-ink-soft">
            Ask your workspace owner to resend your personal `/r/` draft link.
          </p>
        </div>
      </div>
    );
  }

  return (
    <TeamReviewCardClient
      token={token}
      senderName={view.senderName ?? "Your team"}
      masterUpdate={view.masterUpdate ?? ""}
      initialCards={view.cards}
    />
  );
}

export default function PublicTeamReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PublicPostPreviewSkeleton
          eyebrow="BrandToPost Team Draft"
          label="Loading team draft"
        />
      }
    >
      <PublicTeamReviewContent params={params} />
    </Suspense>
  );
}
