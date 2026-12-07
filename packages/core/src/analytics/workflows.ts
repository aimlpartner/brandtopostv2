import { randomUUID } from "node:crypto";
import {
  getExistingOnboardingState,
  getOrCreateWorkspaceAnalyticsState,
  getOrCreateWorkspacePosts,
  listAllWorkspacePostsAcrossStore,
  listTrackedAnalyticsWorkspaceIds,
  updateWorkspaceAnalyticsState,
  type WorkspaceAnalyticsState,
} from "@brandtopost/db";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
} from "@brandtopost/providers";
import { mapVisualFormatToAnalyticsLabel } from "../publishing/workflows";

export async function runSyncWorkspaceAnalyticsWorkflow(input: {
  workspaceId: string;
  days?: 7 | 30 | 90;
}): Promise<WorkspaceAnalyticsState> {
  const providers = getProviders();
  const current = getOrCreateWorkspaceAnalyticsState(input.workspaceId);
  const days = input.days ?? 30;
  const linkedInExternalId =
    getExistingOnboardingState(input.workspaceId)?.linkedinAccount?.externalAccountId ??
    current.externalAccountId;

  if (providers.mode === "live" && (!linkedInExternalId || linkedInExternalId.startsWith("bs_acc_"))) {
    return current;
  }

  const remote = await providers.socialPublisher.fetchAccountAnalytics({
    externalAccountId: linkedInExternalId,
    days,
  });

  const workspacePosts = getOrCreateWorkspacePosts(input.workspaceId).filter(
    (p) => p.status === "published"
  );

  const synced = updateWorkspaceAnalyticsState(input.workspaceId, (draft) => {
    draft.externalAccountId = linkedInExternalId;
    draft.lastSyncedAtIso = new Date().toISOString();
    draft.syncCount += 1;

    // Merge remote post snapshots into existing rows when matching externalPostId
    for (const snap of remote.posts) {
      const existingRow = draft.posts.find(
        (r) => r.externalPostId === snap.externalPostId
      );
      if (existingRow) {
        existingRow.impressions = Math.max(
          existingRow.impressions,
          snap.impressions
        );
        existingRow.likes = Math.max(existingRow.likes, snap.likes);
        existingRow.comments = Math.max(existingRow.comments, snap.comments);
        existingRow.reposts = Math.max(existingRow.reposts, snap.reposts);
        existingRow.profileVisits = Math.max(
          existingRow.profileVisits,
          snap.profileVisits
        );
      }
    }

    // Ensure every published workspace post appears in the analytics table
    for (const pub of workspacePosts) {
      const extId = pub.externalPostId ?? `li_post_${pub.id.slice(0, 8)}`;
      const exists = draft.posts.some(
        (r) => r.postId === pub.id || r.externalPostId === extId
      );
      if (!exists) {
        const hook =
          (pub.bodyText.split("\n")[0] ?? pub.topic).trim().slice(0, 88) ||
          pub.topic;
        draft.posts.unshift({
          id: randomUUID(),
          postId: pub.id,
          externalPostId: extId,
          hook,
          dateLabel: (pub.publishedAtIso ?? pub.updatedAtIso).slice(5, 10),
          snapshotDateIso: (pub.publishedAtIso ?? pub.updatedAtIso).slice(0, 10),
          format: mapVisualFormatToAnalyticsLabel(pub.visualFormat),
          voice: pub.voiceName,
          impressions: providers.mode === "live" ? 0 : pub.visualFormat === "pdf_deck" ? 1680 : 940,
          likes: providers.mode === "live" ? 0 : 34,
          comments: providers.mode === "live" ? 0 : 9,
          reposts: providers.mode === "live" ? 0 : 3,
          profileVisits: providers.mode === "live" ? 0 : 18,
          outlier: providers.mode === "live" ? 0 : 1.5,
        });
      }
    }
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "posts",
    payload: {
      analyticsSyncedAtIso: synced.lastSyncedAtIso,
      syncCount: synced.syncCount,
    },
  });

  return synced;
}

export async function runDailyAnalyticsSyncCronWorkflow(): Promise<{
  syncedAtIso: string;
  workspacesSynced: number;
}> {
  const trackedIds = new Set<string>(listTrackedAnalyticsWorkspaceIds());
  for (const post of listAllWorkspacePostsAcrossStore()) {
    trackedIds.add(post.workspaceId);
  }

  let count = 0;
  for (const workspaceId of trackedIds) {
    await runSyncWorkspaceAnalyticsWorkflow({ workspaceId, days: 30 });
    count += 1;
  }

  return {
    syncedAtIso: new Date().toISOString(),
    workspacesSynced: count,
  };
}
