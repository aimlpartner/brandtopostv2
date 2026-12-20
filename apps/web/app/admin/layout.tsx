import { getEnv } from "@brandtopost/config";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { requireAdminPageSession } from "@/lib/admin-auth";
import { AdminSidebar } from "./_components/admin-sidebar";

async function AuthenticatedAdminShell({ children }: { children: ReactNode }) {
  await connection();
  const session = await requireAdminPageSession();
  const mode = getEnv().PROVIDERS_MODE;

  return (
    <>
      <AdminSidebar
        adminEmail={session.user.email}
        adminName={session.user.fullName}
        role={session.access.role}
        mode={mode}
      />
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        {children}
      </div>
    </>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className="h-screen w-screen overflow-hidden flex bg-paper text-ink"
      style={{
        backgroundImage:
          "radial-gradient(circle at 12% 0%, rgba(5,98,239,0.05), transparent 36%), radial-gradient(circle at 90% 4%, rgba(5,98,239,0.03), transparent 32%)",
      }}
    >
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center text-xs font-mono text-muted">
            Loading admin control plane…
          </div>
        }
      >
        <AuthenticatedAdminShell>{children}</AuthenticatedAdminShell>
      </Suspense>
    </div>
  );
}
