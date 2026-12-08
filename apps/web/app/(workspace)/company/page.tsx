import { getOrCreateWorkspaceCoreState } from "@brandtopost/db";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { CompanyBrandStudio } from "./_components/company-brand-studio";

async function CompanyPageServer() {
  await connection();
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const state = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });

  return <CompanyBrandStudio initialState={state} />;
}

export default function CompanyPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading Company Brand DNA…
        </div>
      }
    >
      <CompanyPageServer />
    </Suspense>
  );
}
