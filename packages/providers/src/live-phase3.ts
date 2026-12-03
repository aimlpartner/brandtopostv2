import { GEMINI_MODELS, getEnv } from "@brandtopost/config";
import {
  ExtractedBrandVisualsDtoSchema,
  PlateSaliencyDtoSchema,
  VisualQcDtoSchema,
  type ExtractedBrandVisualsDto,
  type LogoCandidate,
  type PlateSaliencyDto,
  type VisualQcDto,
} from "@brandtopost/contracts";
import type { z } from "zod";
import {
  classifyHttpStatus,
  ProviderError,
  withTimeoutAndRetry,
} from "./errors";
import type {
  ImagePlatePort,
  LlmGatewayPort,
  LlmTaskKind,
  VisionPort,
} from "./ports";

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

async function callGeminiGenerateJson<T>(input: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  parts: Array<
    | { text: string }
    | { inline_data: { mime_type: string; data: string } }
  >;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  timeoutMs: number;
  operationName: string;
}): Promise<{ data: T; costMicros: number }> {
  return withTimeoutAndRetry(
    async (signal) => {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          input.model
        )}:generateContent?key=${encodeURIComponent(input.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: input.systemInstruction }],
            },
            contents: [{ role: "user", parts: input.parts }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.4,
            },
          }),
          signal,
        }
      );

      if (!res.ok) {
        throw classifyHttpStatus(res.status, `gemini_${input.model}`);
      }

      const body = (await res.json()) as GeminiGenerateContentResponse;
      const rawText =
        body.candidates?.[0]?.content?.parts?.find((p) => Boolean(p.text))
          ?.text ?? "";

      if (!rawText) {
        throw new ProviderError({
          category: "TRANSIENT",
          code: "GEMINI_EMPTY_RESPONSE",
          message: `Gemini model ${input.model} returned empty content`,
          retryable: true,
        });
      }

      const parsedJson: unknown = JSON.parse(rawText);
      const validated = input.schema.parse(parsedJson);

      const promptTok = body.usageMetadata?.promptTokenCount ?? 0;
      const outTok = body.usageMetadata?.candidatesTokenCount ?? 0;
      const costMicros = Math.round(promptTok * 4 + outTok * 20);
      return { data: validated, costMicros };
    },
    {
      operationName: input.operationName,
      timeoutMs: input.timeoutMs,
      maxRetries: 1,
    }
  );
}

export class GeminiLlmGatewayAdapter implements LlmGatewayPort {
  async generateStructured<T>(req: {
    task: LlmTaskKind;
    promptId: string;
    schema: z.ZodType<T, z.ZodTypeDef, unknown>;
    variables: Record<string, unknown>;
    workspaceId: string;
    correlationId: string;
  }): Promise<{
    data: T;
    modelUsed: string;
    promptVersion: string;
    costMicros: number;
  }> {
    const env = getEnv();
    const apiKey = env.GEMINI_API_KEY ?? "";
    const failoverChain = [
      GEMINI_MODELS.writerPrimary,
      GEMINI_MODELS.writerFallback,
      GEMINI_MODELS.visionQc,
    ];

    let lastErr: unknown;
    for (const model of failoverChain) {
      try {
        const result = await callGeminiGenerateJson({
          apiKey,
          model,
          systemInstruction: `Task: ${req.task} (${req.promptId}@v1). Return strictly valid JSON matching the requested contract.`,
          parts: [{ text: JSON.stringify(req.variables) }],
          schema: req.schema,
          timeoutMs: 28000,
          operationName: `gemini_${req.task}_${model}`,
        });
        return {
          data: result.data,
          modelUsed: model,
          promptVersion: `${req.promptId}@v1`,
          costMicros: result.costMicros,
        };
      } catch (err) {
        lastErr = err;
        if (err instanceof ProviderError && !err.retryable && err.category === "PERMANENT") {
          throw err;
        }
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new ProviderError({
          category: "TRANSIENT",
          code: "GEMINI_FAILOVER_EXHAUSTED",
          message: "All Gemini writer failover models failed",
          retryable: true,
        });
  }
}

export class GeminiImagePlateAdapter implements ImagePlatePort {
  async generateCleanPlate(input: {
    prompt: string;
    aspectRatio: "4:5" | "1:1";
    correlationId: string;
  }): Promise<{ pngBuffer: Buffer; costMicros: number }> {
    const env = getEnv();
    const apiKey = env.GEMINI_API_KEY ?? "";
    const safePrompt = `${input.prompt}. Aspect ratio ${input.aspectRatio}. Strictly no text, no letters, no words, no numbers, no logos, no human faces, no people.`;

    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            GEMINI_MODELS.imagePlate
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: safePrompt }] }],
              generationConfig: {
                responseModalities: ["IMAGE"],
              },
            }),
            signal,
          }
        );

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "gemini_image_plate");
        }

        const body = (await res.json()) as GeminiGenerateContentResponse;
        const b64 =
          body.candidates?.[0]?.content?.parts?.find(
            (p) => Boolean(p.inlineData?.data)
          )?.inlineData?.data ?? "";

        if (!b64) {
          throw new ProviderError({
            category: "TRANSIENT",
            code: "GEMINI_PLATE_EMPTY",
            message: "Gemini image plate model returned no image bytes",
            retryable: true,
          });
        }

        return {
          pngBuffer: Buffer.from(b64, "base64"),
          costMicros: 33600,
        };
      },
      {
        operationName: "gemini_generate_clean_plate",
        timeoutMs: 25000,
        maxRetries: 1,
      }
    );
  }
}

export class GeminiVisionAdapter implements VisionPort {
  async analyzePlateSaliency(pngBuffer: Buffer): Promise<PlateSaliencyDto> {
    const env = getEnv();
    const res = await callGeminiGenerateJson({
      apiKey: env.GEMINI_API_KEY ?? "",
      model: GEMINI_MODELS.visionSaliency,
      systemInstruction:
        "Inspect this clean editorial visual plate and return normalized 0..1 subject_box, free_space_box, leading_line_y, best_logo_corner, and plate_crowded JSON.",
      parts: [
        {
          inline_data: {
            mime_type: "image/png",
            data: pngBuffer.toString("base64"),
          },
        },
      ],
      schema: PlateSaliencyDtoSchema,
      timeoutMs: 12000,
      operationName: "gemini_vision_saliency",
    });
    return res.data;
  }

  async auditRenderedVisual(
    pngBuffer: Buffer,
    intendedHeadline: string
  ): Promise<VisualQcDto> {
    const env = getEnv();
    const res = await callGeminiGenerateJson({
      apiKey: env.GEMINI_API_KEY ?? "",
      model: GEMINI_MODELS.visionQc,
      systemInstruction:
        "Audit this rendered 4:5 LinkedIn visual for subject overlap, logo collision, clipped text, mobile readability, whitespace cleanliness score (1..10), and fix_action.",
      parts: [
        { text: `Intended headline: ${intendedHeadline}` },
        {
          inline_data: {
            mime_type: "image/png",
            data: pngBuffer.toString("base64"),
          },
        },
      ],
      schema: VisualQcDtoSchema,
      timeoutMs: 14000,
      operationName: "gemini_vision_qc_gate",
    });
    return res.data;
  }

  async extractBrandKitFromSite(input: {
    screenshotPng: Buffer;
    candidateLogos: LogoCandidate[];
  }): Promise<ExtractedBrandVisualsDto> {
    const env = getEnv();
    const res = await callGeminiGenerateJson({
      apiKey: env.GEMINI_API_KEY ?? "",
      model: GEMINI_MODELS.visionQc,
      systemInstruction:
        "Extract primaryHex, paperHex, inkHex, accentHex, displayFont, bodyFont, selectedLogoUrl, and coreOfferSummary from this website screenshot and candidate logos.",
      parts: [
        { text: JSON.stringify({ candidateLogos: input.candidateLogos }) },
        {
          inline_data: {
            mime_type: "image/png",
            data: input.screenshotPng.toString("base64"),
          },
        },
      ],
      schema: ExtractedBrandVisualsDtoSchema,
      timeoutMs: 16000,
      operationName: "gemini_vision_brand_kit",
    });
    return res.data;
  }
}
