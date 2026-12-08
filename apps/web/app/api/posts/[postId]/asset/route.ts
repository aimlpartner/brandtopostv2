import {
  getExistingOnboardingState,
  getOrCreateWorkspacePosts,
} from "@brandtopost/db";
import { getProviders } from "@brandtopost/providers";
import type { NextRequest } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

function detectImageMimeType(
  buf: Buffer
): "image/png" | "image/jpeg" | "image/webp" | null {
  if (
    buf.length >= 4 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ postId: string }> }
) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { postId } = await context.params;
  if (!postId || postId.length > 100) {
    return new Response("Not found", { status: 404 });
  }

  const kind =
    request.nextUrl.searchParams.get("kind") === "plate" ? "plate" : "final";
  const download = request.nextUrl.searchParams.get("download") === "1";

  const post = getOrCreateWorkspacePosts(user.workspaceId).find(
    (p) => p.id === postId
  );
  const starterCard = post
    ? undefined
    : getExistingOnboardingState(user.workspaceId)?.starterPosts.find(
        (p) => p.id === postId
      );

  if (!post && !starterCard) {
    return new Response("Not found", { status: 404 });
  }

  const key = post
    ? kind === "plate"
      ? post.visualSpec?.slides?.[0]?.cleanPlateR2Key
      : post.finalAssetR2Key
    : kind === "plate"
      ? (starterCard?.cleanPlateR2Key ??
        starterCard?.visualSpec?.slides?.[0]?.cleanPlateR2Key)
      : starterCard?.finalAssetR2Key;

  const expectedPrefix = `workspaces/${user.workspaceId}/`;
  if (
    !key ||
    !key.startsWith(expectedPrefix) ||
    key.includes("..") ||
    !/^[a-zA-Z0-9/_.-]+$/.test(key)
  ) {
    return new Response("Not found", { status: 404 });
  }

  const providers = getProviders();
  if (providers.mode !== "live") {
    return new Response("Not available in fake mode", { status: 404 });
  }

  try {
    const signed = await providers.storage.createPresignedDownloadUrl({
      key,
      expiresInSec: 900,
    });
    const upstream = await fetch(signed.downloadUrl, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!upstream.ok) {
      return new Response("Asset unavailable", { status: 404 });
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.byteLength < 512) {
      return new Response("Asset incomplete", { status: 404 });
    }

    const isPdf = key.endsWith(".pdf");
    const detectedImg = isPdf ? null : detectImageMimeType(buf);
    const contentType = isPdf
      ? "application/pdf"
      : detectedImg ?? upstream.headers.get("content-type") ?? "image/png";

    const rawSlugSource =
      post?.topic ??
      starterCard?.lines[0] ??
      starterCard?.tag ??
      "brandtopost-visual";
    const safeSlug =
      rawSlugSource
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 36) || "brandtopost-visual";
    const ext = isPdf
      ? "pdf"
      : contentType === "image/jpeg"
        ? "jpg"
        : contentType === "image/webp"
          ? "webp"
          : "png";

    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        ...(download
          ? { "Content-Disposition": `attachment; filename="${safeSlug}.${ext}"` }
          : {}),
      },
    });
  } catch {
    return new Response("Failed to load asset", { status: 404 });
  }
}
