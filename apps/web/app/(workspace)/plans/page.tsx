import { getWorkspaceMonthlyUsageSummary } from "@brandtopost/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { PlansPricingContent } from "../_components/plans-pricing-view";

async function PlansWorkspaceContent() {
  await connection();
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const usage = getWorkspaceMonthlyUsageSummary(user.workspaceId);

  return (
    <section className="flex flex-col h-full overflow-hidden bg-transparent">
      <header className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-[15px] font-semibold text-ink tracking-tight">
            Plans &amp; Billing
          </h1>
          <span className="hidden sm:inline text-xs text-muted">
            Transparent monthly plans · Instant Stripe activation
          </span>
        </div>

        <Link
          href="/posts"
          prefetch={false}
          className="text-xs font-medium text-ink-soft hover:text-ink transition-colors"
        >
          ← Back to workspace
        </Link>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 sm:py-8">
        <div className="max-w-[1100px] mx-auto rounded-[22px] bg-white/78 backdrop-blur-xl border border-white/90 shadow-[0_24px_64px_-28px_rgba(5,98,239,0.18),0_0_0_1px_rgba(5,98,239,0.08)] overflow-hidden">
          <PlansPricingContent
            currentPlan={usage.plan}
            subscriptionStatus={usage.subscriptionStatus}
            visualsUsed={usage.visualsUsed}
            visualsLimit={usage.visualsLimit}
            callMinutesUsed={usage.callMinutesUsed}
            callMinutesLimit={usage.callMinutesLimit}
            mode="page"
          />
        </div>
      </div>
    </section>
  );
}

export default function PlansPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading plans…
        </div>
      }
    >
      <PlansWorkspaceContent />
    </Suspense>
  );
}
