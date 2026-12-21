import { GEMINI_MODELS } from "@brandtopost/config";
import { withCorrelationContext } from "@brandtopost/observability";
import {
  getProviders,
  ProviderError,
  transcribeAudioBufferWithGemini,
} from "@brandtopost/providers";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSessionUser } from "@/lib/session";

export const maxDuration = 60;

const MAX_AUDIO_BYTES = 18 * 1024 * 1024;

export async function POST(request: NextRequest) {
  return withCorrelationContext({ actor: "api:voice:transcribe" }, async () => {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Expected multipart/form-data with an audio file." },
        { status: 400 }
      );
    }

    const audioEntry = formData.get("audio");
    const contextHintRaw = formData.get("contextHint");
    const contextHint =
      typeof contextHintRaw === "string" && contextHintRaw.trim().length > 0
        ? contextHintRaw.trim().slice(0, 300)
        : undefined;

    if (!(audioEntry instanceof File) || audioEntry.size === 0) {
      return NextResponse.json(
        { error: "Missing or empty audio recording." },
        { status: 400 }
      );
    }

    if (audioEntry.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Audio recording exceeds the 18 MB limit." },
        { status: 413 }
      );
    }

    const providers = getProviders();
    if (providers.mode === "fake") {
      return NextResponse.json({
        text: "Last Thursday we simplified onboarding and saw completion jump from 41% to 68% in three days.",
        durationSec: 12,
        wordsCount: 16,
        model: GEMINI_MODELS.transcribeBatch,
        empty: false,
      });
    }

    try {
      const audioBuffer = Buffer.from(await audioEntry.arrayBuffer());
      const result = await transcribeAudioBufferWithGemini({
        audioBuffer,
        mimeType: audioEntry.type || "audio/webm",
        contextHint,
      });

      return NextResponse.json({
        text: result.text,
        durationSec: result.durationSec,
        wordsCount: result.wordsCount,
        model: result.model,
        empty: false,
      });
    } catch (err) {
      if (err instanceof ProviderError && err.code === "GEMINI_EMPTY_TRANSCRIPT") {
        return NextResponse.json({
          text: "",
          durationSec: 0,
          wordsCount: 0,
          model: GEMINI_MODELS.transcribeBatch,
          empty: true,
        });
      }

      const message =
        err instanceof Error ? err.message : "Could not transcribe audio right now.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
  });
}
