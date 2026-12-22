import { listAdminWorkspaces } from "@brandtopost/db";
import { connection } from "next/server";
import { Suspense } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminDirectorySkeleton } from "../_components/admin-skeletons";
import { UsersDirectory } from "./_components/users-directory";

async function AdminUsersLoader() {
  await connection();
  await requireAdminPageSession();
  const workspaces = await listAdminWorkspaces({ limit: 250 });
  return <UsersDirectory initialWorkspaces={workspaces} />;
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <AdminDirectorySkeleton
          eyebrow="Command"
          title="Users & Controls"
          label="Loading workspaces directory"
        />
      }
    >
      <AdminUsersLoader />
    </Suspense>
  );
}
