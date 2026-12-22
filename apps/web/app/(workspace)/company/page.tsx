import { getOrCreateWorkspaceCoreState } from "@brandtopost/db";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { CompanyPageSkeleton } from "../_components/workspace-skeletons";
import { CompanyBrandStudio } from "./_components/company-brand-studio";

export const maxDuration = 60;

async function CompanyPageServer({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string }>;
}) {
  await connection();
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const sp = searchParams ? await searchParams : undefined;
  const state = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });

  return (
    <CompanyBrandStudio
      initialState={state}
      initialPage={sp?.page === "visual" ? "visual" : undefined}
    />
  );
}

export default function CompanyPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string }>;
}) {
  return (
    <Suspense fallback={<CompanyPageSkeleton />}>
      <CompanyPageServer searchParams={searchParams} />
    </Suspense>
  );
}
