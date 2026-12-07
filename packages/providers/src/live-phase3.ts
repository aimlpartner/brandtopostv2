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
import { z } from "zod";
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

const TASK_JSON_CONTRACT_SPECS: Record<LlmTaskKind, string> = {
  writer: `Return JSON matching: {"hook": string (5..210 chars), "bodyBlocks": string[] (2..12 short paragraphs, no URLs, no em-dashes), "fullBodyText": string (paragraphs joined by "\\n\\n", 40..2800 chars), "extractedUrls": string[], "suggestedFirstComment": string | null, "suggestedVisualFormat": "none" | "single" | "pdf_deck", "antiSlopClean": true}.`,
  team_rewriter: `Return JSON matching: {"hook": string (5..210 chars), "bodyBlocks": string[] (2..10 short paragraphs adapted to the teammate's roleTitle and voiceNotes), "fullBodyText": string (paragraphs joined by "\\n\\n"), "extractedUrls": string[], "suggestedFirstComment": string | null, "suggestedVisualFormat": "single", "antiSlopClean": true}.`,
  style_cloner: `Return JSON matching: {"version": 6, "vibeLabel": string, "mobileFormatting": {"targetCharsPerLine": number (30..70), "maxLinesPerParagraph": number (1..4), "hookMaxChars": number (60..210), "usesNumberedLists": boolean}, "signatureMoves": string[] (2..6 items), "hardRules": string[] (2..8 items), "antiSlopClean": true}.`,
  art_director: `Return JSON matching: {"version": 1, "aspectRatio": "4:5", "visualFamily": "editorial_still_life" | "ink_sketch" | "matte_text_plate" | "vector_svg_data", "brandBlendUsed": boolean, "palette": {"paperHex": "#F7F6F2", "inkHex": "#121210", "accentHex": "#RRGGBB"}, "fonts": {"displayFont": "Instrument Serif", "bodyFont": "Inter"}, "authorSignature": string, "slides": Array<{"slideIndex": number (0-based), "kind": "single" | "cover" | "body" | "closer", "eyebrow"?: string (<=40 chars), "headline": string (2..85 chars), "supportingText"?: string (<=380 chars), "layoutMode": "continuous_overlay" | "bottom_paper_band" | "matte_editorial" | "svg_data", "cleanPlatePrompt"?: string, "solvedBox": {"origin_x": number (0..0.3), "origin_y": number (0.1..0.7), "width": number (0.5..0.88), "height": number (0.2..0.65)}, "measuredLuminance": number (0..255), "textInkHex": "#121210" | "#FAF7F2", "logoCorner": "top_left" | "top_right" | "bottom_left" | "bottom_right", "logoVariant": "none" | "monogram" | "dark_svg" | "light_svg"}>}. Use 1 slide ("single") when visualFormat="single", or 5 slides ("cover", 3x "body", "closer") when visualFormat="pdf_deck".`,
  brain_synthesizer: `Return JSON matching: {"overview": string, "visualKitNotes": string, "offers": string, "icp": string, "proofStats": string, "battlecards": string, "lexicon": string}.`,
  starter_posts: `Write 3 original LinkedIn starter posts strictly grounded in the user's real brand, website positioning, product/service, role, voice vibe, goals, and optional personal story. NEVER mention "BrandToPost", "2-Minute Voice Rant", or generic "daily AI templates" filler unless the user's company literally builds that. Obey blockedPeeves strictly (no banned words, no excessive emojis, no em-dashes). Return strictly valid JSON matching: {"quotePost": {"lines": string[] (2..8 concise scannable LinkedIn lines/paragraphs), "quoteHeadline": string (punchy 6..22 word visual quote grounded in their real domain/product)}, "comparisonPost": {"lines": string[] (2..8 concise LinkedIn lines/paragraphs), "compLeftTitle": string (2..4 word old way label), "compLeftStat": string (short contrast metric/reality), "compRightTitle": string (2..4 word new way label), "compRightStat": string (short brand outcome)}, "carouselPost": {"lines": string[] (1..5 intro LinkedIn caption lines), "slides": string[] (4..5 punchy slide headlines for a 5-slide LinkedIn carousel)}}.`,
};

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
          systemInstruction: `Task: ${req.task} (${req.promptId}@v1). ${TASK_JSON_CONTRACT_SPECS[req.task]} Output raw JSON only without markdown fences.`,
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
        'Inspect this clean editorial visual plate and return strictly valid JSON: {"subject_box": {"x_min": number, "y_min": number, "x_max": number, "y_max": number} | null, "free_space_box": {"origin_x": number (0..0.5), "origin_y": number (0..0.7), "width": number (0.3..0.9), "height": number (0.2..0.8)}, "leading_line_y": number | null, "best_logo_corner": "top_left" | "top_right" | "bottom_left" | "bottom_right", "plate_crowded": boolean}.',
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
        'Audit this rendered 4:5 LinkedIn visual and return strictly valid JSON: {"face_or_subject_overlap": boolean, "logo_collision": boolean, "text_clipped_or_overflowing": boolean, "mobile_readability_pass": boolean, "whitespace_cleanliness_score": integer 1..10, "fix_action": "none" | "move_to_bottom_band" | "tighten_copy" | "flip_contrast" | "regenerate_plate"}.',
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
    websiteUrl?: string;
    pageTitle?: string;
    pageDescription?: string;
    pageTextSnippet?: string;
    detectedFonts?: string[];
    detectedHexColors?: string[];
  }): Promise<ExtractedBrandVisualsDto> {
    const env = getEnv();
    const RawBrandKitSchema = z.object({
      primaryHex: z.string().optional(),
      paperHex: z.string().optional(),
      inkHex: z.string().optional(),
      accentHex: z.string().optional(),
      displayFont: z.string().optional(),
      bodyFont: z.string().optional(),
      selectedLogoUrl: z.string().nullable().optional(),
      coreOfferSummary: z.string().optional(),
    });

    const normalizeHex = (raw: string | undefined, fallback: string): string => {
      if (!raw) return fallback;
      const trimmed = raw.trim();
      const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
      if (/^#[0-9A-Fa-f]{6}$/.test(withHash)) return withHash.toUpperCase();
      if (/^#[0-9A-Fa-f]{3}$/.test(withHash)) {
        const [, r, g, b] = withHash;
        return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
      }
      return fallback;
    };

    const normalizeLogoUrl = (raw: string | null | undefined): string | null => {
      if (!raw) return null;
      const trimmed = raw.trim();
      if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
      try {
        return new URL(trimmed).toString();
      } catch {
        return null;
      }
    };

    const parts: Array<
      { text: string } | { inline_data: { mime_type: string; data: string } }
    > = [
      {
        text: JSON.stringify({
          websiteUrl: input.websiteUrl,
          pageTitle: input.pageTitle,
          pageDescription: input.pageDescription,
          pageTextSnippet: input.pageTextSnippet?.slice(0, 3500),
          candidateLogos: input.candidateLogos,
          detectedFonts: input.detectedFonts ?? [],
          detectedHexColors: input.detectedHexColors ?? [],
        }),
      },
    ];

    // Only attach screenshot bytes when we have a real screenshot (larger than 1x1 placeholder PNG)
    if (input.screenshotPng.length > 256) {
      parts.push({
        inline_data: {
          mime_type: "image/png",
          data: input.screenshotPng.toString("base64"),
        },
      });
    }

    const res = await callGeminiGenerateJson({
      apiKey: env.GEMINI_API_KEY ?? "",
      model: GEMINI_MODELS.visionQc,
      systemInstruction:
        'Extract the full Brand Kit and company positioning from this website screenshot, CSS/DOM fonts, colors, logo candidates, and copy. Return strictly valid JSON: {"primaryHex": "#RRGGBB" (primary brand accent or action color, avoid pure #FFFFFF/#000000), "accentHex": "#RRGGBB" (secondary highlight hex), "paperHex": "#RRGGBB" (dominant background/surface hex), "inkHex": "#RRGGBB" (dominant body/heading ink hex), "displayFont": string (exact heading/display font name from detectedFonts or visible typography), "bodyFont": string (exact body font name from detectedFonts or visible typography), "selectedLogoUrl": "https://..." | null (pick the brand own logo/icon from candidateLogos; strongly prefer SVG icon/favicon or header brand mark; NEVER pick third-party client/customer logos), "coreOfferSummary": string (1-2 sharp sentences explaining what this product/company actually builds and for whom based strictly on the site copy)}.',
      parts,
      schema: RawBrandKitSchema,
      timeoutMs: 20000,
      operationName: "gemini_vision_brand_kit",
    });

    const primaryHex = normalizeHex(
      res.data.primaryHex,
      input.detectedHexColors?.[0] ?? "#134E8E"
    );
    const preferredFallbackLogo =
      input.candidateLogos.find((c) => c.format === "svg")?.url ??
      input.candidateLogos.find((c) => c.format === "png" || c.format === "webp")?.url ??
      input.candidateLogos[0]?.url ??
      null;
    const selectedLogoUrl =
      normalizeLogoUrl(res.data.selectedLogoUrl) ?? preferredFallbackLogo;

    const detectedDisplay = input.detectedFonts?.[0];
    const detectedBody = input.detectedFonts?.[1] ?? input.detectedFonts?.[0];

    const fallbackSummary =
      input.pageDescription?.trim() ||
      (input.pageTitle
        ? `${input.pageTitle} — extracted from ${input.websiteUrl ?? "company website"}.`
        : "Company positioning extracted from website.");

    return ExtractedBrandVisualsDtoSchema.parse({
      primaryHex,
      paperHex: normalizeHex(res.data.paperHex, "#F7F6F2"),
      inkHex: normalizeHex(res.data.inkHex, "#121210"),
      accentHex: normalizeHex(
        res.data.accentHex,
        input.detectedHexColors?.[1] ?? primaryHex
      ),
      displayFont:
        res.data.displayFont?.trim() || detectedDisplay || "Instrument Serif",
      bodyFont: res.data.bodyFont?.trim() || detectedBody || "Inter",
      selectedLogoUrl,
      coreOfferSummary:
        res.data.coreOfferSummary?.trim().slice(0, 380) || fallbackSummary,
    });
  }
}
