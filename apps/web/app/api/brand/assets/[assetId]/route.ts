import {
  flushPendingPostgresWrites,
  getExistingOnboardingState,
  getOrCreateWorkspaceCoreState,
  updateOnboardingState,
  updateWorkspaceCoreState,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import {
  detectRasterImageMime,
  fetchSafePublicImageBuffer,
  getProviders,
  isSafePublicHttpUrl,
} from "@brandtopost/providers";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ assetId: string }> }
) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { assetId } = await context.params;
  if (!assetId || assetId.length > 120) {
    return new Response("Not found", { status: 404 });
  }

  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });

  const asset = (ws.brand.mediaAssets ?? []).find((a) => a.id === assetId);
  if (!asset) {
    return new Response("Not found", { status: 404 });
  }

  const providers = getProviders();

  if (
    asset.r2Key &&
    providers.mode === "live" &&
    asset.r2Key.startsWith(`workspaces/${user.workspaceId}/`) &&
    !asset.r2Key.includes("..") &&
    /^[a-zA-Z0-9/_.-]+$/.test(asset.r2Key)
  ) {
    try {
      const signed = await providers.storage.createPresignedDownloadUrl({
        key: asset.r2Key,
        expiresInSec: 900,
      });
      const upstream = await fetch(signed.downloadUrl, {
        signal: AbortSignal.timeout(12_000),
      });
      if (upstream.ok) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        const mime = detectRasterImageMime(buf);
        if (mime && buf.byteLength >= 16 && buf.byteLength <= 8 * 1024 * 1024) {
          return new Response(new Uint8Array(buf), {
            status: 200,
            headers: {
              "Content-Type": mime,
              "Cache-Control": "private, max-age=3600",
              "Content-Disposition": "inline",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
      }
    } catch {
      // fall through
    }
  }

  if (asset.dataUrl) {
    const match = asset.dataUrl.match(
      /^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i
    );
    if (match?.[1]) {
      const buf = Buffer.from(match[1], "base64");
      const mime = detectRasterImageMime(buf);
      if (mime && buf.byteLength >= 16) {
        return new Response(new Uint8Array(buf), {
          status: 200,
          headers: {
            "Content-Type": mime,
            "Cache-Control": "private, max-age=3600",
            "Content-Disposition": "inline",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }
  }

  if (asset.sourceUrl && isSafePublicHttpUrl(asset.sourceUrl)) {
    const fetched = await fetchSafePublicImageBuffer(asset.sourceUrl, {
      timeoutMs: 8000,
      maxBytes: 8 * 1024 * 1024,
      minBytes: 128,
    });
    if (fetched) {
      return new Response(new Uint8Array(fetched.buffer), {
        status: 200,
        headers: {
          "Content-Type": fetched.mimeType,
          "Cache-Control": "private, max-age=3600",
          "Content-Disposition": "inline",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  }

  return new Response("Asset unavailable", { status: 404 });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ assetId: string }> }
) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assetId } = await context.params;
  if (!assetId || assetId.length > 120) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const current = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
      const existing = (current.brand.mediaAssets ?? []).find(
        (a) => a.id === assetId
      );

      if (!existing) {
        return NextResponse.json({ error: "Asset not found" }, { status: 404 });
      }

      if (
        existing.r2Key &&
        existing.r2Key.startsWith(`workspaces/${user.workspaceId}/`)
      ) {
        await providers.storage.deleteObject(existing.r2Key).catch(() => undefined);
      }

      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.mediaAssets = (draft.brand.mediaAssets ?? []).filter(
          (a) => a.id !== assetId
        );
      });

      if (getExistingOnboardingState(user.workspaceId)) {
        updateOnboardingState(user.workspaceId, (ob) => {
          ob.mediaAssets = structuredClone(next.brand.mediaAssets ?? []);
        });
      }

      await flushPendingPostgresWrites();
      try {
        revalidatePath("/company");
        revalidatePath("/posts");
      } catch {
        // ignore revalidatePath outside request render scope
      }

      return NextResponse.json({ ok: true, ws: next });
    }
  );
}
