import { CALENDAR_TIMEZONE_OPTIONS } from "@brandtopost/config";
import {
  getExistingOnboardingState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  getWorkspaceMonthlyUsageSummary,
} from "@brandtopost/db";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentSessionUser } from "@/lib/session";
import { ProfileStudio } from "./_components/profile-studio";

async function ProfileWorkspaceContent() {
  await connection();
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }

  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const ob = getExistingOnboardingState(user.workspaceId);
  const posts = getOrCreateWorkspacePosts(user.workspaceId);
  const usage = getWorkspaceMonthlyUsageSummary(user.workspaceId);

  const rawAvatar = ws.brain.avatarUrl || ob?.linkedinAccount?.avatarUrl || "";
  const safeAvatarUrl =
    rawAvatar && !rawAvatar.includes("pravatar.cc") ? rawAvatar : "";

  const linkedinConnected = Boolean(
    ob?.linkedinAccount?.externalAccountId || ws.linkedinConnected
  );
  const linkedinSlug =
    ws.brain.linkedinSlug || ob?.linkedinAccount?.linkedinSlug || "";
  const analyzedPostsCount = Math.max(
    ws.brain.analyzedPostsCount || 0,
    ob?.analyzedPostsCount || 0
  );

  const activeVoice =
    ws.styles.find((s) => s.id === ws.activeStyleId) ?? ws.styles[0];

  const scheduledCount = posts.filter(
    (p) => p.status === "scheduled" || p.status === "planned"
  ).length;
  const publishedCount = posts.filter((p) => p.status === "published").length;

  return (
    <ProfileStudio
      workspaceId={user.workspaceId}
      email={user.email}
      avatarUrl={safeAvatarUrl}
      initialProfile={{
        displayName: ws.brain.displayName || user.fullName || "Founder",
        headline: ws.brain.headline || "",
        location: ws.brain.location || "",
        cadence: ws.brain.cadence || "",
        bio: ws.brain.bio || "",
        timezone: ws.timezone || CALENDAR_TIMEZONE_OPTIONS[0]!.iana,
      }}
      linkedin={{
        connected: linkedinConnected,
        slug: linkedinSlug,
        analyzedPostsCount,
      }}
      workspaceSummary={{
        companyBrandEnabled: ws.brand.companyBrandEnabled,
        brandName: ws.brand.brandName || "",
        primaryHex: ws.brand.primaryHex || "#134E8E",
        activeVoiceName: activeVoice?.name ?? "My own voice",
        activeVoiceTag: activeVoice?.tag ?? "",
        postsCount: posts.length,
        scheduledCount,
        publishedCount,
      }}
      usage={{
        plan: usage.plan,
        visualsUsed: usage.visualsUsed,
        visualsLimit: usage.visualsLimit,
        callMinutesUsed: usage.callMinutesUsed,
        callMinutesLimit: usage.callMinutesLimit,
      }}
      timezoneOptions={[...CALENDAR_TIMEZONE_OPTIONS]}
    />
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs font-mono text-muted">
          Loading profile…
        </div>
      }
    >
      <ProfileWorkspaceContent />
    </Suspense>
  );
}
