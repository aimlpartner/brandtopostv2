import { randomUUID } from "node:crypto";
import { R2_KEYS } from "@brandtopost/config";
import {
  flushPendingPostgresWrites,
  getExistingOnboardingState,
  getOrCreateWorkspaceCoreState,
  updateOnboardingState,
  updateWorkspaceCoreState,
  type BrandMediaAssetItem,
} from "@brandtopost/db";
import { withCorrelationContext } from "@brandtopost/observability";
import { detectRasterImageMime, getProviders } from "@brandtopost/providers";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

export const maxDuration = 60;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_UPLOAD_COUNT_PER_WORKSPACE = 30;
const MAX_FILES_PER_REQUEST = 10;

function deriveUploadedLabel(
  fileName: string,
  explicitLabel: string | null,
  singleFile: boolean
): string {
  const custom = explicitLabel?.trim();
  if (singleFile && custom && custom.length > 0) {
    return custom.slice(0, 80);
  }
  const base = fileName
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (base.length >= 2) {
    return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 80);
  }
  return "Uploaded brand image";
}

export async function GET() {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });

  return NextResponse.json({
    assets: ws.brand.mediaAssets ?? [],
    websiteUrl: ws.brand.websiteUrl,
    crawlStatus: ws.brand.crawlStatus,
  });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data with image files." },
      { status: 400 }
    );
  }

  const rawEntries = [
    ...formData.getAll("files"),
    ...formData.getAll("file"),
  ].filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (rawEntries.length === 0) {
    return NextResponse.json(
      { error: "Select at least one PNG, JPEG, or WebP image (up to 5MB)." },
      { status: 400 }
    );
  }

  if (rawEntries.length > MAX_FILES_PER_REQUEST) {
    return NextResponse.json(
      { error: `Upload at most ${MAX_FILES_PER_REQUEST} images at once.` },
      { status: 400 }
    );
  }

  const rawLabel = formData.get("label");
  const explicitLabel = typeof rawLabel === "string" ? rawLabel : null;

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const current = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });

      const existingUploads = (current.brand.mediaAssets ?? []).filter(
        (a) => a.source === "upload"
      ).length;
      if (
        existingUploads + rawEntries.length >
        MAX_UPLOAD_COUNT_PER_WORKSPACE
      ) {
        return NextResponse.json(
          {
            error: `You can keep up to ${MAX_UPLOAD_COUNT_PER_WORKSPACE} uploaded brand images (${existingUploads} already stored). Delete one first to add more.`,
          },
          { status: 400 }
        );
      }

      const added: BrandMediaAssetItem[] = [];
      const nowIso = new Date().toISOString();

      for (const file of rawEntries) {
        if (file.size < 16 || file.size > MAX_FILE_BYTES) {
          return NextResponse.json(
            {
              error: `${file.name} must be between 16 bytes and 5MB.`,
            },
            { status: 400 }
          );
        }

        const buf = Buffer.from(await file.arrayBuffer());
        const mime = detectRasterImageMime(buf);
        if (!mime) {
          return NextResponse.json(
            {
              error: `${file.name} is not a valid PNG, JPEG, or WebP image (SVG uploads belong in Logo Marks).`,
            },
            { status: 400 }
          );
        }

        const assetId = randomUUID();
        const ext =
          mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
        const r2Key = R2_KEYS.brandMediaAsset(user.workspaceId, assetId, ext);

        await providers.storage.putObject({
          key: r2Key,
          body: buf,
          contentType: mime,
        });

        added.push({
          id: assetId,
          source: "upload",
          label: deriveUploadedLabel(
            file.name,
            explicitLabel,
            rawEntries.length === 1
          ),
          sourceUrl: null,
          r2Key,
          dataUrl:
            providers.mode === "live"
              ? null
              : `data:${mime};base64,${buf.toString("base64")}`,
          mimeType: mime,
          kind: "upload",
          enabled: true,
          addedAtIso: nowIso,
        });
      }

      const next = updateWorkspaceCoreState(user.workspaceId, (draft) => {
        draft.brand.mediaAssets = [...added, ...(draft.brand.mediaAssets ?? [])];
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

      return NextResponse.json({ ok: true, added, ws: next }, { status: 201 });
    }
  );
}
