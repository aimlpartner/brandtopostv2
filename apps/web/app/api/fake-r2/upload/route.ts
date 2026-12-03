import { getProviders } from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";

export async function PUT(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key");
  if (!key || key.length < 3) {
    return NextResponse.json({ error: "Missing R2 key" }, { status: 400 });
  }

  const contentType =
    request.headers.get("content-type") ?? "application/octet-stream";
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.byteLength > 25 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Payload exceeds 25 MB limit" },
      { status: 413 }
    );
  }

  const stored = await getProviders().storage.putObject({
    key,
    body: bytes,
    contentType,
  });

  return NextResponse.json({ uploaded: true, ...stored });
}
