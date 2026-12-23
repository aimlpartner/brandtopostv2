import {
  estimateGeminiTokenCostMicros,
  GEMINI_MODELS,
  getEnv,
  VENDOR_UNIT_COST_MICROS,
} from "@brandtopost/config";
import {
  BespokeCompositionDtoSchema,
  ExtractedBrandVisualsDtoSchema,
  PlateSaliencyDtoSchema,
  VisualQcDtoSchema,
  type BespokeCompositionDto,
  type ExtractedBrandVisualsDto,
  type LogoCandidate,
  type PlateSaliencyDto,
  type VisualQcDto,
} from "@brandtopost/contracts";
import {
  getCorrelationContext,
  recordAiCallMetric,
} from "@brandtopost/observability";
import { z } from "zod";
import { demangleFontFamilyName } from "./brand-extract";
import {
  classifyHttpStatus,
  ProviderError,
  withTimeoutAndRetry,
} from "./errors";
import type {
  ComposeBespokeVisualInput,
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

function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match?.[1]?.trim() ?? trimmed;
}

export function detectImageMimeType(
  buf: Buffer
): "image/png" | "image/jpeg" | "image/webp" {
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
  return "image/png";
}

const FORBIDDEN_INTERNAL_EYEBROW_RE =
  /\b(ai\s*art[- ]?directed|editorial.*plate|4\s*:\s*5|vector.*plate|qc\s*\d)\b/i;

function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9A-Fa-f]{6}$/.test(withHash)) return withHash.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function normalizeUnitCoord(raw: unknown, fallback: number, min = 0, max = 1): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const scaled = num > 1 ? (num <= 100 ? num / 100 : num / 1000) : num;
  return Math.min(max, Math.max(min, Number(scaled.toFixed(4))));
}

function sanitizeUrlList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const candidate = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(trimmed)
        ? `https://${trimmed}`
        : "";
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        out.push(parsed.toString());
      }
    } catch {
      // skip invalid URL strings
    }
  }
  return Array.from(new Set(out));
}

function sanitizeTaskPayload(task: LlmTaskKind, raw: unknown): unknown {
  if (task === "performance_learner") {
    if (!raw || typeof raw !== "object") return raw;
    const obj = raw as Record<string, unknown>;
    const cleanStrArray = (val: unknown, maxItems: number, maxLen: number): string[] =>
      Array.isArray(val)
        ? val
            .filter((x): x is string => typeof x === "string" && x.trim().length >= 3)
            .map((x) => x.trim().slice(0, maxLen))
            .slice(0, maxItems)
        : [];
    const winningHookPatterns = cleanStrArray(obj.winningHookPatterns, 4, 160);
    const underperformingPatterns = cleanStrArray(obj.underperformingPatterns, 3, 160);
    const resonantTopics = cleanStrArray(obj.resonantTopics, 4, 120);
    const summaryRaw =
      typeof obj.summaryTakeaway === "string" && obj.summaryTakeaway.trim().length >= 8
        ? obj.summaryTakeaway.trim().slice(0, 240)
        : winningHookPatterns[0] ?? "Specific lived stories with concrete numbers outperform generic updates.";
    return {
      winningHookPatterns:
        winningHookPatterns.length > 0
          ? winningHookPatterns
          : ["Open with a specific result or concrete observation under 55 characters"],
      underperformingPatterns,
      resonantTopics:
        resonantTopics.length > 0
          ? resonantTopics
          : ["Grounded operator lessons"],
      summaryTakeaway: summaryRaw,
    };
  }

  if (task === "idea_suggestions") {
    const rawItems = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Array.isArray((raw as { ideas?: unknown }).ideas)
        ? (raw as { ideas: unknown[] }).ideas
        : [];
    const validTypes = new Set(["story", "contrarian", "howto", "win", "bts"]);
    const ideas = rawItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item) => {
        const rawType = typeof item.type === "string" ? item.type.trim().toLowerCase() : "story";
        const type = validTypes.has(rawType) ? rawType : "story";
        const topic = typeof item.topic === "string" ? item.topic.trim().slice(0, 260) : "";
        const label =
          typeof item.label === "string" && item.label.trim().length >= 2
            ? item.label.trim().slice(0, 48)
            : topic.split(/\s+/).slice(0, 4).join(" ").slice(0, 48);
        const proof = typeof item.proof === "string" ? item.proof.trim().slice(0, 220) : "";
        return { label, type, topic, proof };
      })
      .filter((item) => item.label.length >= 2 && item.topic.length >= 6)
      .slice(0, 4);
    return { ideas };
  }

  if (task === "writer" || task === "team_rewriter") {
    if (!raw || typeof raw !== "object") return raw;
    const obj = raw as Record<string, unknown>;
    const rawBlocks = Array.isArray(obj.bodyBlocks)
      ? obj.bodyBlocks
          .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
          .map((b) => b.trim())
          .slice(0, 25)
      : [];
    const rawFull =
      typeof obj.fullBodyText === "string" && obj.fullBodyText.trim().length >= 10
        ? obj.fullBodyText.trim()
        : rawBlocks.join("\n\n");
    const fullBodyText = rawFull.slice(0, 3000);
    const bodyBlocks =
      rawBlocks.length > 0
        ? rawBlocks
        : fullBodyText
            .split(/\n\s*\n/)
            .map((p) => p.trim())
            .filter(Boolean)
            .slice(0, 25);
    const rawHook =
      typeof obj.hook === "string" && obj.hook.trim().length >= 5
        ? obj.hook.trim()
        : (bodyBlocks[0] ?? fullBodyText.slice(0, 140));
    const hook = rawHook.slice(0, 210);
    const validFormats = new Set(["none", "single", "pdf_deck", "custom_upload"]);
    const rawFmt =
      typeof obj.suggestedVisualFormat === "string"
        ? obj.suggestedVisualFormat.trim().toLowerCase()
        : "single";
    const suggestedVisualFormat = validFormats.has(rawFmt) ? rawFmt : "single";
    const suggestedFirstComment =
      typeof obj.suggestedFirstComment === "string" &&
      obj.suggestedFirstComment.trim().length > 0
        ? obj.suggestedFirstComment.trim().slice(0, 1250)
        : null;

    return {
      hook,
      bodyBlocks: bodyBlocks.length > 0 ? bodyBlocks : [hook],
      fullBodyText,
      extractedUrls: sanitizeUrlList(obj.extractedUrls),
      suggestedFirstComment,
      suggestedVisualFormat,
      antiSlopClean: typeof obj.antiSlopClean === "boolean" ? obj.antiSlopClean : true,
    };
  }

  if (task === "art_director") {
    if (!raw || typeof raw !== "object") return raw;
    const obj = raw as Record<string, unknown>;
    const validFamilies = new Set([
      "editorial_still_life",
      "ink_sketch",
      "matte_text_plate",
      "vector_svg_data",
    ]);
    const validKinds = new Set(["single", "cover", "body", "closer"]);
    const validModes = new Set([
      "continuous_overlay",
      "bottom_paper_band",
      "matte_editorial",
      "svg_data",
    ]);
    const validCorners = new Set([
      "top_left",
      "top_right",
      "bottom_left",
      "bottom_right",
    ]);
    const validLogoVariants = new Set([
      "none",
      "monogram",
      "dark_svg",
      "light_svg",
    ]);
    const pal = (obj.palette && typeof obj.palette === "object"
      ? obj.palette
      : {}) as Record<string, unknown>;
    const fonts = (obj.fonts && typeof obj.fonts === "object"
      ? obj.fonts
      : {}) as Record<string, unknown>;
    const brandBlendUsed = Boolean(obj.brandBlendUsed);
    const rawSlides = Array.isArray(obj.slides) ? obj.slides : [];
    const slides = rawSlides
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
      .slice(0, 10)
      .map((s, idx) => {
        const box = (s.solvedBox && typeof s.solvedBox === "object"
          ? s.solvedBox
          : {}) as Record<string, unknown>;
        const rawLum = typeof s.measuredLuminance === "number" ? s.measuredLuminance : 245;
        const kind =
          typeof s.kind === "string" && validKinds.has(s.kind)
            ? s.kind
            : rawSlides.length === 1
              ? "single"
              : idx === 0
                ? "cover"
                : idx === rawSlides.length - 1
                  ? "closer"
                  : "body";
        const layoutMode =
          typeof s.layoutMode === "string" && validModes.has(s.layoutMode)
            ? s.layoutMode
            : "matte_editorial";
        const logoCorner =
          typeof s.logoCorner === "string" && validCorners.has(s.logoCorner)
            ? s.logoCorner
            : "top_left";
        const logoVariant = !brandBlendUsed
          ? "none"
          : typeof s.logoVariant === "string" &&
              validLogoVariants.has(s.logoVariant) &&
              s.logoVariant !== "monogram"
            ? s.logoVariant
            : "none";
        const headline =
          typeof s.headline === "string" && s.headline.trim().length >= 2
            ? s.headline.trim().slice(0, 90)
            : "Key takeaway";
        const cleanedEyebrow =
          typeof s.eyebrow === "string"
            ? s.eyebrow.trim().slice(0, 40)
            : "";
        return {
          slideIndex: idx,
          kind,
          ...(cleanedEyebrow && !FORBIDDEN_INTERNAL_EYEBROW_RE.test(cleanedEyebrow)
            ? { eyebrow: cleanedEyebrow }
            : {}),
          headline,
          ...(typeof s.supportingText === "string" && s.supportingText.trim()
            ? { supportingText: s.supportingText.trim().slice(0, 420) }
            : {}),
          layoutMode,
          ...(typeof s.cleanPlatePrompt === "string" && s.cleanPlatePrompt.trim()
            ? { cleanPlatePrompt: s.cleanPlatePrompt.trim().slice(0, 600) }
            : {}),
          solvedBox: {
            origin_x: normalizeUnitCoord(box.origin_x, 0.08, 0, 0.9),
            origin_y: normalizeUnitCoord(box.origin_y, 0.28, 0, 0.9),
            width: normalizeUnitCoord(box.width, 0.82, 0.05, 1),
            height: normalizeUnitCoord(box.height, 0.44, 0.05, 1),
          },
          measuredLuminance: Math.min(255, Math.max(0, Number.isFinite(rawLum) ? rawLum : 245)),
          textInkHex: normalizeHexColor(s.textInkHex, "#121210"),
          logoCorner,
          logoVariant,
        };
      });

    return {
      version: 1 as const,
      aspectRatio: obj.aspectRatio === "1:1" ? "1:1" : "4:5",
      visualFamily:
        typeof obj.visualFamily === "string" && validFamilies.has(obj.visualFamily)
          ? obj.visualFamily
          : "matte_text_plate",
      brandBlendUsed,
      palette: {
        paperHex: normalizeHexColor(pal.paperHex, "#F7F6F2"),
        inkHex: normalizeHexColor(pal.inkHex, "#121210"),
        accentHex: normalizeHexColor(pal.accentHex, "#134E8E"),
        ...(typeof pal.secondaryHex === "string"
          ? { secondaryHex: normalizeHexColor(pal.secondaryHex, "#134E8E") }
          : {}),
      },
      fonts: {
        displayFont:
          typeof fonts.displayFont === "string" && fonts.displayFont.trim()
            ? fonts.displayFont.trim()
            : "Instrument Serif",
        bodyFont:
          typeof fonts.bodyFont === "string" && fonts.bodyFont.trim()
            ? fonts.bodyFont.trim()
            : "Inter",
      },
      authorSignature: "",
      ...(typeof obj.artMedium === "string" && obj.artMedium.trim()
        ? { artMedium: obj.artMedium.trim().slice(0, 120) }
        : {}),
      ...(typeof obj.compositionSummary === "string" &&
      obj.compositionSummary.trim()
        ? { compositionSummary: obj.compositionSummary.trim().slice(0, 280) }
        : {}),
      ...(typeof obj.needsAiPlate === "boolean"
        ? { needsAiPlate: obj.needsAiPlate }
        : {}),
      slides,
    };
  }

  if (task === "starter_posts") {
    if (!raw || typeof raw !== "object") return raw;
    const obj = raw as Record<string, unknown>;
    const cleanOptStr = (val: unknown, max: number): string | undefined => {
      if (typeof val !== "string") return undefined;
      const t = val.trim().slice(0, max);
      return t.length > 0 ? t : undefined;
    };
    const cleanLinesArr = (val: unknown, maxItems: number): string[] =>
      Array.isArray(val)
        ? val
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .map((x) => x.trim())
            .slice(0, maxItems)
        : [];
    const qRaw = (obj.quotePost && typeof obj.quotePost === "object"
      ? obj.quotePost
      : {}) as Record<string, unknown>;
    const cRaw = (obj.comparisonPost && typeof obj.comparisonPost === "object"
      ? obj.comparisonPost
      : {}) as Record<string, unknown>;
    const carRaw = (obj.carouselPost && typeof obj.carouselPost === "object"
      ? obj.carouselPost
      : {}) as Record<string, unknown>;

    const qLines = cleanLinesArr(qRaw.lines, 10);
    const cLines = cleanLinesArr(cRaw.lines, 10);
    const carLines = cleanLinesArr(carRaw.lines, 6);
    const carSlides = cleanLinesArr(carRaw.slides, 6).map((s) => s.slice(0, 160));

    return {
      quotePost: {
        lines: qLines,
        quoteHeadline:
          cleanOptStr(qRaw.quoteHeadline, 180) ??
          qLines[0]?.slice(0, 180) ??
          "Real operator perspective",
        ...(cleanOptStr(qRaw.eyebrow, 40)
          ? { eyebrow: cleanOptStr(qRaw.eyebrow, 40) }
          : {}),
        ...(cleanOptStr(qRaw.supportingText, 120)
          ? { supportingText: cleanOptStr(qRaw.supportingText, 120) }
          : {}),
        ...(cleanOptStr(qRaw.cleanPlatePrompt, 400)
          ? { cleanPlatePrompt: cleanOptStr(qRaw.cleanPlatePrompt, 400) }
          : {}),
      },
      comparisonPost: {
        lines: cLines,
        compLeftTitle: cleanOptStr(cRaw.compLeftTitle, 60) ?? "Old Habit",
        compLeftStat: cleanOptStr(cRaw.compLeftStat, 90) ?? "Guesswork",
        compRightTitle: cleanOptStr(cRaw.compRightTitle, 60) ?? "New Standard",
        compRightStat: cleanOptStr(cRaw.compRightStat, 90) ?? "Clear Signal",
        ...(cleanOptStr(cRaw.eyebrow, 40)
          ? { eyebrow: cleanOptStr(cRaw.eyebrow, 40) }
          : {}),
        ...(cleanOptStr(cRaw.visualHeadline, 120)
          ? { visualHeadline: cleanOptStr(cRaw.visualHeadline, 120) }
          : {}),
        ...(cleanOptStr(cRaw.supportingText, 120)
          ? { supportingText: cleanOptStr(cRaw.supportingText, 120) }
          : {}),
        ...(cleanOptStr(cRaw.cleanPlatePrompt, 400)
          ? { cleanPlatePrompt: cleanOptStr(cRaw.cleanPlatePrompt, 400) }
          : {}),
      },
      carouselPost: {
        lines: carLines,
        slides: carSlides,
        ...(cleanOptStr(carRaw.eyebrow, 40)
          ? { eyebrow: cleanOptStr(carRaw.eyebrow, 40) }
          : {}),
        ...(cleanOptStr(carRaw.coverPlatePrompt, 400)
          ? { coverPlatePrompt: cleanOptStr(carRaw.coverPlatePrompt, 400) }
          : {}),
      },
    };
  }

  return raw;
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
  maxRetries?: number;
  temperature?: number;
  maxOutputTokens?: number;
  normalize?: (parsed: unknown) => unknown;
  telemetry?: {
    workspaceId?: string | null;
    correlationId?: string;
    task: string;
    promptVersion?: string;
  };
}): Promise<{
  data: T;
  costMicros: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  try {
    const out = await withTimeoutAndRetry(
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
                temperature: input.temperature ?? 0.4,
                ...(input.maxOutputTokens
                  ? { maxOutputTokens: input.maxOutputTokens }
                  : {}),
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

        const parsedJson: unknown = JSON.parse(stripMarkdownCodeFences(rawText));
        const candidate = input.normalize
          ? input.normalize(parsedJson)
          : parsedJson;
        const validated = input.schema.parse(candidate);

        const promptTok = body.usageMetadata?.promptTokenCount ?? 0;
        const outTok = body.usageMetadata?.candidatesTokenCount ?? 0;
        const costMicros = estimateGeminiTokenCostMicros(
          input.model,
          promptTok,
          outTok
        );
        return {
          data: validated,
          costMicros,
          inputTokens: promptTok,
          outputTokens: outTok,
          latencyMs: Date.now() - startedAt,
        };
      },
      {
        operationName: input.operationName,
        timeoutMs: input.timeoutMs,
        maxRetries: input.maxRetries ?? 1,
        workspaceId: input.telemetry?.workspaceId ?? undefined,
      }
    );

    if (input.telemetry) {
      recordAiCallMetric({
        workspaceId: input.telemetry.workspaceId,
        correlationId: input.telemetry.correlationId,
        task: input.telemetry.task,
        model: input.model,
        promptVersion: input.telemetry.promptVersion ?? "v1",
        inputTokens: out.inputTokens,
        outputTokens: out.outputTokens,
        costMicros: out.costMicros,
        latencyMs: out.latencyMs,
        succeeded: true,
        errorCode: null,
      });
    }

    return out;
  } catch (err) {
    if (input.telemetry) {
      recordAiCallMetric({
        workspaceId: input.telemetry.workspaceId,
        correlationId: input.telemetry.correlationId,
        task: input.telemetry.task,
        model: input.model,
        promptVersion: input.telemetry.promptVersion ?? "v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "GEMINI_ERROR",
      });
    }
    throw err;
  }
}

const TASK_JSON_CONTRACT_SPECS: Record<LlmTaskKind, string> = {
  writer: `Return JSON matching: {"hook": string (5..210 chars), "bodyBlocks": string[] (2..12 short paragraphs, no URLs, no em-dashes), "fullBodyText": string (paragraphs joined by "\\n\\n", 40..2800 chars), "extractedUrls": string[], "suggestedFirstComment": string | null, "suggestedVisualFormat": "none" | "single" | "pdf_deck", "antiSlopClean": true}. Write naturally in first person ("I", "we") — NEVER sign off, stamp, or include the author's personal name (authorDisplayName), personal initials (e.g. "- GB"), or self-attribution like "Founder [Name]" or "by Founder" in the post body because it publishes directly from their own LinkedIn account. ALWAYS write the actual prose, tone, sentence rhythm, and vocabulary strictly in the selected layer3Voice (voiceStyleName, voiceHooks, voiceRhythm, and voiceExemplars if provided). When layer4Inspiration is an object: (a) if layer4Inspiration.usePostFormat is true, mirror layer4Inspiration.referenceFullPost's complete structural outline and beat-by-beat pacing (opening hook pattern, paragraph progression, list/bullet/numbered beats if present, and closing takeaway turn), applying it to layer4Inspiration.userCustomTopic when provided, or otherwise adapting referenceFullPost's core thesis/insight directly to the user's own domain (brandName/brandOneLiner/brandElevatorPitch when brandBlend=true, or layer2Brain identity, activeGoals, and recentStories when brandBlend=false); (b) if layer4Inspiration.usePostFormat is false, use a fresh natural post structure in layer3Voice instead of mirroring referenceFullPost's outline; (c) NEVER copy verbatim sentences, phrases, third-party company/creator names (such as referenceAuthor), or unverified stats from referenceFullPost. If performanceInsights is present in input JSON, apply performanceInsights.winningHookPatterns, avoid performanceInsights.underperformingPatterns, and weight suggestedVisualFormat toward performanceInsights.bestVisualFormat when natural — NEVER copy unrelated facts from past posts into the new topic.`,
  team_rewriter: `Return JSON matching: {"hook": string (5..210 chars), "bodyBlocks": string[] (2..10 short paragraphs adapted to the teammate's roleTitle and voiceNotes), "fullBodyText": string (paragraphs joined by "\\n\\n"), "extractedUrls": string[], "suggestedFirstComment": string | null, "suggestedVisualFormat": "single", "antiSlopClean": true}. Write naturally in first person — NEVER sign off or include the author's personal name, initials, or "Founder [Name]" / "by Founder" in the post body.`,
  style_cloner: `Return JSON matching: {"version": 6, "vibeLabel": string, "mobileFormatting": {"targetCharsPerLine": number (30..70), "maxLinesPerParagraph": number (1..4), "hookMaxChars": number (60..210), "usesNumberedLists": boolean}, "signatureMoves": string[] (2..6 items), "hardRules": string[] (2..8 items), "antiSlopClean": true}.`,
  art_director: `You are the BrandToPost Autonomous Art Director. There are ZERO templates and ZERO fixed presets — invent an original visual direction from scratch for this post.
Return strictly valid JSON: {"version": 1, "aspectRatio": "4:5", "visualFamily": "editorial_still_life" | "ink_sketch" | "matte_text_plate" | "vector_svg_data", "brandBlendUsed": boolean, "palette": {"paperHex": "#RRGGBB", "inkHex": "#RRGGBB", "accentHex": "#RRGGBB", "secondaryHex": "#RRGGBB"}, "fonts": {"displayFont": string, "bodyFont": string}, "authorSignature": "", "artMedium": string (concise 2..6 word description of the invented medium), "compositionSummary": string (1-sentence summary of the bespoke spatial layout you are inventing), "needsAiPlate": boolean, "slides": Array<{"slideIndex": number (0-based), "kind": "single" | "cover" | "body" | "closer", "eyebrow"?: string (1..3 crisp words, <=22 chars), "headline": string (punchy self-contained 4..8 word complete headline, <=56 chars), "supportingText"?: string (optional 1 short complete sentence <=10 words, <=72 chars -- never copy raw opening lines of captionBody), "layoutMode": "continuous_overlay" | "bottom_paper_band" | "matte_editorial" | "svg_data", "cleanPlatePrompt"?: string, "solvedBox": {"origin_x": number, "origin_y": number, "width": number, "height": number}, "measuredLuminance": number (0..255), "textInkHex": "#121210" | "#FAF7F2", "logoCorner": "top_left" | "top_right" | "bottom_left" | "bottom_right", "logoVariant": "none" | "dark_svg" | "light_svg"}>}.
Use 1 slide ("single") when visualFormat="single", or 5 slides ("cover", 3x "body", "closer") when visualFormat="pdf_deck".
ZERO-TEMPLATE ART DIRECTION RULES:
1. Invent a genuinely fresh visual medium every time (any discipline fits: architectural photography, 35mm monochrome cinema frame, macro studio still life, risograph ink print, woodblock/linocut, cyanotype, tactile 3D industrial materials, collage, pure bespoke vector data diagram/chart/timeline, or monumental Swiss typography). Set needsAiPlate=true when bespoke generated artwork drives the visual; set needsAiPlate=false when a pure bespoke vector SVG system diagram/comparison graphic or bold typographic composition works best (respect preferAiPlate or explicit customArtDirection!).
2. BRAND IDENTITY & ZERO PERSONAL ATTRIBUTION RULE: Always return "authorSignature": "". NEVER put the author's personal name, personal initials/monogram, or self-attribution like "Founder", "by Founder", or "Founder [Name]" in any slide's eyebrow, headline, supportingText, or cleanPlatePrompt (LinkedIn already displays the poster's account above the post). If brandBlend=true, you MUST strictly use the exact hex values in brandPalette (paperHex, inkHex, accentHex, secondaryHex) and the exact fonts in brandFonts (displayFont, bodyFont), harmonize cleanPlatePrompt colors/materials with brandPalette, and set logoVariant to "dark_svg" or "light_svg". If brandBlend=false, set logoVariant="none" on every slide and invent a fresh, cohesive, topic-matched palette (paperHex, inkHex, accentHex, secondaryHex) and distinct Google Fonts pairing (e.g. "Fraunces" + "DM Sans", "Syne" + "Inter", "Newsreader" + "Plus Jakarta Sans", "Space Grotesk" + "IBM Plex Sans", "Cormorant Garamond" + "Work Sans", "Bricolage Grotesque" + "Manrope", "Playfair Display" + "Source Sans 3")!
3. ANTI-REPETITION & ANTI-CLICHE: Inspect avoidRecentVisuals and diverge radically in artMedium, compositionSummary, subject matter, and color mood. NEVER use coffee cups, espresso mugs, open blank notebooks, journals, fountain pens, rotary telephones, wooden desks beside windows, laptops on cafe tables, or potted olive trees unless explicitly requested. NEVER put baked words, letters, UI screens, or internal labels ("AI ART-DIRECTED", "EDITORIAL PLATE", "4:5 PLATE", "QC") in cleanPlatePrompt.
4. REFERENCE VISUAL STYLE MATCHING: When referenceVisualStyle is provided in input JSON, use referenceVisualStyle.layoutDirective as your primary structural & spatial blueprint (matching that visual archetype — e.g. numbered blueprint step card, 2-column before/after comparison card, multi-slide swipeable carousel deck, high-contrast dark statement poster, editorial publication feature card, or authentic 35mm domain photograph) while rendering 100% in the user's palette, fonts, and new post headlines.`,
  brain_synthesizer: `Return JSON matching: {"overview": string, "visualKitNotes": string, "offers": string, "icp": string, "proofStats": string, "battlecards": string, "lexicon": string}.`,
  starter_posts: `Write 3 original LinkedIn starter posts strictly grounded in the user's inputs.
CRITICAL GROUNDING & VARIETY RULES:
- Cover 3 genuinely different angles & topics across the user's industry, audience, and goals -- never write 3 variations of the exact same anecdote.
- Give the 3 visuals 3 COMPLETELY DIFFERENT free-form art mediums & visual worlds (invent 3 distinct disciplines, lighting, materials, and conceptual metaphors grounded in the domain -- e.g. editorial ink cross-hatch illustration, dramatic architectural/studio study, tactile industrial 3D form, cyanotype, collage, etc.). BANNED CLICHES: NEVER use coffee cups, espresso mugs, open notebooks, fountain pens, rotary telephones, wooden desks by windows, or potted olive trees.
- If hasCompanyBrand is false (Personal-Only mode): write 100% authentic personal operator/founder posts grounded strictly in authorDisplayName, authorHeadline, role, selectedGoals, selectedVibes, roleVibeOverride, personalStory, and sampleLinkedInPosts. NEVER invent a software product or SaaS company, NEVER say "We built ...", and NEVER mention "BrandToPost", "Brandtopost", "Brandtopost System", "2-Minute Voice Rant", "ChatGPT talking to itself", or "stop sounding like a robot on LinkedIn".
- If hasCompanyBrand is true: ground all 3 posts in the user's real brandName, websiteUrl, offerSummary, and brandDocsSnippet -- never mention "BrandToPost" unless their own domain/company is literally BrandToPost.
- ZERO PERSONAL NAME / INITIALS / FOUNDER ATTRIBUTION: Write naturally in first person ("I", "we"). NEVER include the author's personal name (authorDisplayName), personal initials, signature/sign-off (e.g. "- GB", "— [Name]"), or attribution like "Founder [Name]" or "by Founder" in any post lines, quoteHeadline, visualHeadline, eyebrow, supportingText, carousel slides, or cleanPlatePrompt — the post publishes directly from their own LinkedIn account.
- Obey blockedPeeves strictly (zero banned AI buzzwords, zero em-dashes, no excessive emojis).
Return strictly valid JSON matching:
{
  "quotePost": {
    "lines": string[] (2..8 concise scannable LinkedIn paragraphs),
    "quoteHeadline": string (punchy self-contained 4..8 word editorial visual headline, <= 54 chars),
    "eyebrow": string (1..3 crisp topic words, <= 22 chars),
    "supportingText": string (1 complete punchy subline, <= 72 chars),
    "cleanPlatePrompt": string (vivid domain-grounded scene or artwork, calm negative space, NO banned coffee/notebook/desk cliches, STRICTLY NO text/words/letters/logos/screens)
  },
  "comparisonPost": {
    "lines": string[] (2..8 concise LinkedIn paragraphs),
    "visualHeadline": string (punchy 4..8 word headline summarizing the shift, <= 54 chars),
    "eyebrow": string (1..3 crisp topic words, <= 22 chars),
    "supportingText": string (1 complete punchy subline contrasting before vs after, <= 76 chars),
    "cleanPlatePrompt": string (completely different art medium & conceptual subject from quotePost -- zero coffee/notebook/desk cliches, STRICTLY NO text/words/letters/logos/screens),
    "compLeftTitle": string (2..4 word old way label),
    "compLeftStat": string (short contrast reality),
    "compRightTitle": string (2..4 word new way label),
    "compRightStat": string (short real outcome)
  },
  "carouselPost": {
    "lines": string[] (1..5 intro LinkedIn caption paragraphs),
    "eyebrow": string (1..3 crisp topic words, <= 22 chars),
    "slides": string[] (5 punchy sequential slide headlines for a 5-slide LinkedIn carousel),
    "coverPlatePrompt": string (completely distinct 3rd art medium & physical metaphor for slide 1 cover -- zero coffee/notebook/desk cliches, STRICTLY NO text/words/letters/logos/screens)
  }
}.`,
  idea_suggestions: `Generate 4 original, highly specific LinkedIn post ideas strictly grounded in the user's real brand (brandName, brandOneLiner, brandWhyNow, brandElevatorPitch, brandDocsExcerpt, verifiedStats), personal context (authorDisplayName, authorHeadline, authorBio, activeGoals, stories, contrarianTakes, pillars), and currently selected voice style (voiceStyleName, voiceTag, voiceHooks, voiceRhythm). If performanceInsights is provided, bias your ideas toward performanceInsights.resonantTopics, performanceInsights.bestPostTypes, and performanceInsights.winningHookPatterns while avoiding performanceInsights.underperformingPatterns. NEVER output generic BrandToPost or unrelated SaaS filler ("Customer call lesson", "Pricing simplification win", "3-step writing system", "2-minute voice rant", "daily AI templates", "blank AI prompt boxes") unless the user's brand literally builds that. Avoid repeating any label in excludeLabels. Mix post types across "story", "contrarian", "howto", "win", "bts". For "proof", ONLY include a verified stat/detail present in the input or leave "" (empty string) — NEVER fabricate fake numbers. Return strictly valid JSON matching: {"ideas": Array<{"label": string (crisp 2..5 word chip label, <=40 chars), "type": "story" | "contrarian" | "howto" | "win" | "bts", "topic": string (1 sharp sentence tailored to their brand/domain & voice, 12..220 chars), "proof": string (real detail from input or "")}>} with 4 items.`,
  performance_learner: `Analyze this specific user's topPosts vs lowPosts and format metrics (bestFormatLabel, bestFormatMultiplier) to distill concrete personal LinkedIn writing rules. Never invent numbers or generic advice; ground every rule in the supplied hooks, excerpts, formats, and metrics. Return strictly valid JSON matching: {"winningHookPatterns": string[] (1..4 concise actionable hook/structure patterns <=140 chars), "underperformingPatterns": string[] (0..3 patterns to avoid based on lowPosts <=140 chars), "resonantTopics": string[] (1..4 specific themes/angles that earned highest reach/comments <=110 chars), "summaryTakeaway": string (1 crisp sentence <=220 chars summarizing what works best for this person)}.`,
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
    const isFastStructuredTask =
      req.task === "idea_suggestions" ||
      req.task === "art_director" ||
      req.task === "style_cloner" ||
      req.task === "brain_synthesizer" ||
      req.task === "performance_learner";

    const failoverChain =
      req.task === "starter_posts"
        ? [
            "gemini-3-flash-preview",
            GEMINI_MODELS.visionSaliency,
            GEMINI_MODELS.visionQc,
          ]
        : req.task === "art_director"
          ? [
              "gemini-3-flash-preview",
              GEMINI_MODELS.visionSaliency,
              GEMINI_MODELS.visionQc,
            ]
          : isFastStructuredTask
            ? [
                GEMINI_MODELS.visionSaliency, // gemini-3.5-flash-lite (~1.6s)
                "gemini-3-flash-preview",
                GEMINI_MODELS.visionQc,
              ]
            : [
                GEMINI_MODELS.writerPrimary, // gemini-4-carbon (~8-10s)
                "gemini-3-flash-preview",
                GEMINI_MODELS.visionSaliency,
              ];

    const perModelTimeoutMs =
      req.task === "art_director"
        ? 12000
        : isFastStructuredTask || req.task === "starter_posts"
          ? 9000
          : 10000;
    const taskTemperature =
      req.task === "art_director"
        ? 0.95
        : req.task === "starter_posts"
          ? 0.85
          : 0.4;

    let lastErr: unknown;
    for (const model of failoverChain) {
      try {
        const result = await callGeminiGenerateJson({
          apiKey,
          model,
          systemInstruction: `Task: ${req.task} (${req.promptId}@v1). ${TASK_JSON_CONTRACT_SPECS[req.task]} Output raw JSON only without markdown fences.`,
          parts: [{ text: JSON.stringify(req.variables) }],
          schema: req.schema,
          timeoutMs: perModelTimeoutMs,
          maxRetries: 0,
          temperature: taskTemperature,
          normalize: (parsed) => sanitizeTaskPayload(req.task, parsed),
          operationName: `gemini_${req.task}_${model}`,
          telemetry: {
            workspaceId: req.workspaceId,
            correlationId: req.correlationId,
            task: req.task,
            promptVersion: `${req.promptId}@v1`,
          },
        });
        return {
          data: result.data,
          modelUsed: model,
          promptVersion: `${req.promptId}@v1`,
          costMicros: result.costMicros,
        };
      } catch (err) {
        lastErr = err;
        if (err instanceof ProviderError && err.category === "USER_ACTION_REQUIRED") {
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
    const safePrompt = `${input.prompt}. Single seamless full-bleed artwork, zero collage, zero split border or frame, uncluttered composition with calm negative space, avoid recognizable close-up human faces (hands, silhouettes, environments, architecture, objects, and abstract/illustrated forms welcome). Strictly NO text, NO letters, NO words, NO numbers, NO readable phone screens, NO engraved logos, NO watermarks, NO stock cliches, NO neon tech gradients. Unless explicitly requested in the prompt, DO NOT include coffee cups, espresso mugs, open notebooks, fountain pens, rotary phones, laptops on wooden desks beside windows, or potted olive trees.`;

    const plateChain = [
      { model: "gemini-3.1-flash-image", timeoutMs: 15000 },
      { model: "gemini-3.1-flash-lite-image", timeoutMs: 10000 },
      { model: GEMINI_MODELS.imagePlate, timeoutMs: 16000 },
    ] as const;

    let lastErr: unknown;
    for (const candidate of plateChain) {
      const startedAt = Date.now();
      try {
        const res = await withTimeoutAndRetry(
          async (signal) => {
            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                candidate.model
              )}:generateContent?key=${encodeURIComponent(apiKey)}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contents: [{ role: "user", parts: [{ text: safePrompt }] }],
                  generationConfig: {
                    responseModalities: ["IMAGE"],
                    imageConfig: { aspectRatio: input.aspectRatio },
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
              costMicros: VENDOR_UNIT_COST_MICROS.geminiImagePlate,
            };
          },
          {
            operationName: `gemini_generate_clean_plate_${candidate.model}`,
            timeoutMs: candidate.timeoutMs,
            maxRetries: 0,
          }
        );
        recordAiCallMetric({
          workspaceId: getCorrelationContext()?.workspaceId ?? null,
          correlationId: input.correlationId,
          task: "image_plate",
          model: candidate.model,
          promptVersion: "image-plate@v1",
          inputTokens: Math.ceil(safePrompt.length / 4),
          outputTokens: 0,
          costMicros: res.costMicros,
          latencyMs: Date.now() - startedAt,
          succeeded: true,
          errorCode: null,
        });
        return res;
      } catch (err) {
        recordAiCallMetric({
          workspaceId: getCorrelationContext()?.workspaceId ?? null,
          correlationId: input.correlationId,
          task: "image_plate",
          model: candidate.model,
          promptVersion: "image-plate@v1",
          inputTokens: 0,
          outputTokens: 0,
          costMicros: 0,
          latencyMs: Date.now() - startedAt,
          succeeded: false,
          errorCode: err instanceof ProviderError ? err.code : "GEMINI_PLATE_ERROR",
        });
        lastErr = err;
        if (
          err instanceof ProviderError &&
          err.category === "USER_ACTION_REQUIRED"
        ) {
          throw err;
        }
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new ProviderError({
          category: "TRANSIENT",
          code: "GEMINI_PLATE_FAILOVER_EXHAUSTED",
          message: "All Gemini image plate models failed",
          retryable: true,
        });
  }
}

export class GeminiVisionAdapter implements VisionPort {
  async analyzePlateSaliency(pngBuffer: Buffer): Promise<PlateSaliencyDto> {
    const env = getEnv();
    const mimeType = detectImageMimeType(pngBuffer);
    const validCorners = new Set([
      "top_left",
      "top_right",
      "bottom_left",
      "bottom_right",
    ]);
    const res = await callGeminiGenerateJson({
      apiKey: env.GEMINI_API_KEY ?? "",
      model: GEMINI_MODELS.visionSaliency,
      systemInstruction:
        'Inspect this clean editorial visual plate and return strictly valid JSON with normalized 0.0 to 1.0 coordinates (NOT 0..1000 pixels): {"subject_box": {"x_min": number (0..1), "y_min": number (0..1), "x_max": number (0..1), "y_max": number (0..1)} | null, "free_space_box": {"origin_x": number (0..0.5), "origin_y": number (0..0.7), "width": number (0.3..0.9), "height": number (0.2..0.8)}, "free_space_luminance": number (0..255 average perceived brightness inside free_space_box where 0 is pitch black and 255 is bright white), "leading_line_y": number (0..1) | null, "best_logo_corner": "top_left" | "top_right" | "bottom_left" | "bottom_right", "plate_crowded": boolean}.',
      parts: [
        {
          inline_data: {
            mime_type: mimeType,
            data: pngBuffer.toString("base64"),
          },
        },
      ],
      schema: PlateSaliencyDtoSchema,
      timeoutMs: 10000,
      maxRetries: 0,
      normalize: (parsed) => {
        if (!parsed || typeof parsed !== "object") return parsed;
        const obj = parsed as Record<string, unknown>;
        const rawSub =
          obj.subject_box && typeof obj.subject_box === "object"
            ? (obj.subject_box as Record<string, unknown>)
            : null;
        let subjectBox: {
          x_min: number;
          y_min: number;
          x_max: number;
          y_max: number;
        } | null = null;
        if (rawSub) {
          const x1 = normalizeUnitCoord(rawSub.x_min, 0.25);
          const y1 = normalizeUnitCoord(rawSub.y_min, 0.15);
          const x2 = normalizeUnitCoord(rawSub.x_max, 0.75);
          const y2 = normalizeUnitCoord(rawSub.y_max, 0.65);
          subjectBox = {
            x_min: Math.min(x1, x2),
            y_min: Math.min(y1, y2),
            x_max: Math.max(x1, x2),
            y_max: Math.max(y1, y2),
          };
        }
        const rawFree = (obj.free_space_box && typeof obj.free_space_box === "object"
          ? obj.free_space_box
          : {}) as Record<string, unknown>;
        const rawLine = obj.leading_line_y;
        const leadingLineY =
          rawLine === null || rawLine === undefined
            ? null
            : normalizeUnitCoord(rawLine, 0.5);
        const corner =
          typeof obj.best_logo_corner === "string" &&
          validCorners.has(obj.best_logo_corner)
            ? obj.best_logo_corner
            : "top_left";
        const rawFreeLum = Number(obj.free_space_luminance);
        const freeSpaceLuminance = Number.isFinite(rawFreeLum)
          ? Math.min(255, Math.max(0, Math.round(rawFreeLum)))
          : undefined;
        return {
          subject_box: subjectBox,
          free_space_box: {
            origin_x: normalizeUnitCoord(rawFree.origin_x, 0.08, 0, 0.9),
            origin_y: normalizeUnitCoord(rawFree.origin_y, 0.62, 0, 0.9),
            width: normalizeUnitCoord(rawFree.width, 0.78, 0.05, 1),
            height: normalizeUnitCoord(rawFree.height, 0.28, 0.05, 1),
          },
          leading_line_y: leadingLineY,
          best_logo_corner: corner,
          plate_crowded: Boolean(obj.plate_crowded),
          ...(freeSpaceLuminance !== undefined
            ? { free_space_luminance: freeSpaceLuminance }
            : {}),
        };
      },
      operationName: "gemini_vision_saliency",
      telemetry: {
        task: "vision_saliency",
        promptVersion: "vision-saliency@v1",
      },
    });
    return res.data;
  }

  async composeBespokeVisual(input: ComposeBespokeVisualInput): Promise<{
    styleCss: string;
    slidesHtml: string;
    compositionSummary: string;
    costMicros: number;
  }> {
    const env = getEnv();
    const apiKey = env.GEMINI_API_KEY ?? "";
    const isRepair = Boolean(input.repairContext);

    const briefPayload = {
      format: input.format,
      canvasSizePx: { width: 1080, height: 1350 },
      topic: input.topic,
      captionExcerpt: input.captionExcerpt.slice(0, 600),
      brandBlendUsed: input.brandBlendUsed,
      brandName: input.brandBlendUsed ? input.brandName ?? "" : "",
      hasBrandLogo: input.brandBlendUsed && input.hasBrandLogo,
      palette: input.palette,
      fonts: input.fonts,
      artMedium: input.artMedium ?? "",
      artDirectionBrief: input.artDirectionBrief ?? "",
      customArtDirection: input.customArtDirection ?? "",
      hasCleanPlate0: Boolean(input.platePngBuffer && input.platePngBuffer.byteLength > 256),
      plateSource:
        input.plateSource ??
        (input.platePngBuffer && input.platePngBuffer.byteLength > 256
          ? "ai_generated"
          : "none"),
      plateAssetLabel: input.plateAssetLabel ?? "",
      slides: input.slides,
      avoidRecentCompositions: (input.avoidRecentCompositions ?? []).slice(0, 8),
      entropyNonce: input.entropyNonce ?? "",
      ...(input.repairContext
        ? {
            repairMode: true,
            qcCritiqueToFix: input.repairContext.qcCritique,
            previousStyleCss: input.repairContext.previousStyleCss.slice(0, 12000),
            previousSlidesHtml: input.repairContext.previousSlidesHtml.slice(0, 20000),
          }
        : {}),
    };

    const parts: Array<
      { text: string } | { inline_data: { mime_type: string; data: string } }
    > = [{ text: JSON.stringify(briefPayload) }];

    if (input.platePngBuffer && input.platePngBuffer.byteLength > 256) {
      const isBrandAsset = input.plateSource === "brand_asset";
      parts.push({
        text: isBrandAsset
          ? `ATTACHED USER WEBSITE / BRAND PHOTO ({{PLATE_0}}${input.plateAssetLabel ? ` · "${input.plateAssetLabel}"` : ""}): This is a REAL brand photo provided by the user. Preserve its visual integrity—never stretch, distort, or cover faces, key products, or readable UI text inside the photo. Inspect whether this photo is landscape, square, or portrait: for wide/horizontal scenes or UI shots, use a crisp inset/framed card or asymmetric split with clean typography rather than aggressively cropping off subjects. Invent a unique zero-template editorial layout tailored to THIS exact real image.`
          : "ATTACHED CLEAN ARTWORK PLATE ({{PLATE_0}}): Examine where its focal subject, light/dark zones, colors, and negative space actually sit, then compose bespoke typography and geometry around THIS image.",
      });
      parts.push({
        inline_data: {
          mime_type: detectImageMimeType(input.platePngBuffer),
          data: input.platePngBuffer.toString("base64"),
        },
      });
    }

    if (input.repairContext?.renderedPngBuffer && input.repairContext.renderedPngBuffer.byteLength > 256) {
      parts.push({
        text: `RENDERED OUTPUT THAT FAILED QC ("${input.repairContext.qcCritique}"): Inspect this exact 1080x1350 image visually and return repaired styleCss and slidesHtml fixing every readability, contrast, clipping, logo, or brand fidelity issue while keeping the bespoke design fresh.`,
      });
      parts.push({
        inline_data: {
          mime_type: detectImageMimeType(input.repairContext.renderedPngBuffer),
          data: input.repairContext.renderedPngBuffer.toString("base64"),
        },
      });
    }

    const systemInstruction = `You are a Principal Editorial Art Director & Front-End Typographer. Design a 100% BESPOKE, ZERO-TEMPLATE visual for LinkedIn (1080px x 1350px per slide).
Return strictly valid JSON: {"styleCss": string, "slidesHtml": string, "compositionSummary": string (1 concise sentence <=180 chars describing THIS bespoke spatial composition)}.

HTML & CSS OUTPUT RULES:
1. "slidesHtml" MUST contain ONLY the ${input.slides.length} <section class="slide">...</section> elements in order (one per item in "slides"). Do NOT include <!DOCTYPE>, <html>, <head>, <body>, <script>, <link>, <iframe>, <foreignObject>, external URLs, or CSS @import.
2. Each <section class="slide"> is 1080px wide by 1350px tall (position: relative; overflow: hidden; keep all text/marks >= 48px inside all four edges). Root CSS variables --brand-primary, --brand-secondary, --brand-paper, --brand-ink, --font-display, and --font-body are injected automatically on :root.
3. ANTI-TEMPLATE & UNIQUENESS MANDATE: Do NOT repeat a standard "top image + plain white bottom box" pattern across posts, and NEVER reuse any composition listed in avoidRecentCompositions. Invent fresh spatial structures suited to THIS plate and THIS post: asymmetric split grids, inset/clipped geometric masks, oversized display numerals/typography with editorial margin notes, layered translucent frosted/solid architectural panels anchored to actual calm areas of {{PLATE_0}}, full-bleed darkroom posters with smooth directional scrims, custom inline <svg> system/comparison/timeline diagrams, diagonal/modular editorial grids, etc.
4. PLATE IMAGE TOKEN: Whenever hasCleanPlate0 is true, slide 1 (or the single slide) MUST include <img src="{{PLATE_0}}" ... /> prominently without distorting aspect ratio (object-fit: cover). Position typography over the calmest area or build an asymmetric frame so the main subject breathes cleanly.
5. STRICT BRAND ENFORCEMENT & ZERO PERSONAL ATTRIBUTION:
   - NEVER render any personal author name, 2-letter personal initials/monogram badge (e.g. a circle with initials like "GB"), personal byline/signature, or "Founder" / "by Founder" / "Founder [Name]" attribution anywhere on any slide — LinkedIn already shows the author's name and profile directly above the post.
   - When brandBlendUsed=true: STRICTLY use ONLY var(--brand-primary), var(--brand-secondary), var(--brand-paper), var(--brand-ink) (plus palette.extraHexes / rgba scrims derived from paperHex or inkHex) for all fills, text, borders, and SVG accents — NEVER invent unrelated colors! STRICTLY use var(--font-display) for headings/display numerals and var(--font-body) for body/metadata — NEVER name any other font family! When hasBrandLogo=true, place <img src="{{BRAND_LOGO}}" ... /> cleanly inside a corner/header/footer (max ~44-56px height, object-fit: contain, placed on a crisp contrasting badge/pill if behind photography so it stays crystal clear with zero overlap). Using the company logo and brandName cleanly is great, but NEVER add "Founder", "by Founder", or any personal name/initials next to the brand or logo.
   - When brandBlendUsed=false: use the fresh palette & font variables in "palette" / "fonts", keep the composition completely clean with NO personal name, NO initials/monogram circle, NO "Founder" label, NO byline/signature, and NEVER include {{BRAND_LOGO}} or a company logo.
6. MOBILE READABILITY & ZERO CLIPPING: Headlines 44px..102px, text-wrap: balance, line-height 0.98..1.14, supporting text 22px..30px, micro labels >= 14px. Maintain >= 4.5:1 (aim >= 7:1) WCAG contrast behind EVERY single word — when ink sits on {{PLATE_0}}, add a smooth multi-stop directional gradient scrim or clean frosted/solid panel with generous padding so not a single letter is obscured. Never cut off text, never include internal tags like "4:5", "QC", or "AI ART-DIRECTED".
7. CAROUSEL ("pdf_deck"): When slides.length > 1, compose all ${input.slides.length} slides sharing the same cohesive palette & typography while varying each slide's internal visual rhythm (e.g. cover with {{PLATE_0}}, body slides combining custom inline <svg> step diagrams / pull-quote compositions / stat callouts / two-column contrasts, crisp closer with "01 / ${input.slides.length}" page badges).`;

    const modelChain = [
      "gemini-3-flash-preview",
      GEMINI_MODELS.visionQc,
      GEMINI_MODELS.writerPrimary,
    ];

    let lastErr: unknown;
    for (const model of modelChain) {
      try {
        const res = await callGeminiGenerateJson<BespokeCompositionDto>({
          apiKey,
          model,
          systemInstruction,
          parts,
          schema: BespokeCompositionDtoSchema,
          timeoutMs: 22000,
          maxRetries: 0,
          temperature: isRepair ? 0.25 : 0.88,
          maxOutputTokens: 8192,
          normalize: (parsed) => {
            if (!parsed || typeof parsed !== "object") return parsed;
            const obj = parsed as Record<string, unknown>;
            return {
              styleCss:
                typeof obj.styleCss === "string"
                  ? obj.styleCss.replace(/^```css\s*|\s*```$/gi, "").trim().slice(0, 28000)
                  : "",
              slidesHtml:
                typeof obj.slidesHtml === "string"
                  ? obj.slidesHtml.replace(/^```html\s*|\s*```$/gi, "").trim().slice(0, 48000)
                  : "",
              compositionSummary:
                typeof obj.compositionSummary === "string" && obj.compositionSummary.trim()
                  ? obj.compositionSummary.trim().slice(0, 280)
                  : "Bespoke editorial composition",
            };
          },
          operationName: `gemini_compose_bespoke_${model}`,
          telemetry: {
            task: "compose_bespoke",
            promptVersion: isRepair ? "compose-bespoke-repair@v1" : "compose-bespoke@v1",
          },
        });
        return {
          styleCss: res.data.styleCss,
          slidesHtml: res.data.slidesHtml,
          compositionSummary: res.data.compositionSummary,
          costMicros: res.costMicros,
        };
      } catch (err) {
        lastErr = err;
        if (err instanceof ProviderError && err.category === "USER_ACTION_REQUIRED") {
          throw err;
        }
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new ProviderError({
          category: "TRANSIENT",
          code: "GEMINI_BESPOKE_COMPOSE_FAILED",
          message: "All multimodal bespoke visual composer models failed",
          retryable: true,
        });
  }

  async auditRenderedVisual(
    pngBuffer: Buffer,
    intendedHeadline: string,
    options?: {
      brandBlendUsed?: boolean;
      expectedPalette?: {
        primaryHex: string;
        secondaryHex?: string;
        paperHex: string;
        inkHex: string;
      };
      expectedFonts?: {
        displayFont: string;
        bodyFont: string;
      };
    }
  ): Promise<VisualQcDto> {
    const env = getEnv();
    const apiKey = env.GEMINI_API_KEY ?? "";
    const mimeType = detectImageMimeType(pngBuffer);
    const validFixes = new Set([
      "none",
      "move_to_bottom_band",
      "tighten_copy",
      "flip_contrast",
      "regenerate_plate",
    ]);

    const brandCheckNote = options?.brandBlendUsed && options.expectedPalette
      ? ` Brand Identity Check REQUIRED: Verify the visual strictly uses the expected brand palette (primary ${options.expectedPalette.primaryHex}, secondary ${options.expectedPalette.secondaryHex ?? options.expectedPalette.primaryHex}, paper ${options.expectedPalette.paperHex}, ink ${options.expectedPalette.inkHex}) and typography feel (${options.expectedFonts?.displayFont ?? ""} / ${options.expectedFonts?.bodyFont ?? ""}). Flag mobile_readability_pass=false or score <= 6 if completely off-brand or if text/logo contrast fails.`
      : "";

    const qcSystemPrompt = `Ruthlessly audit this rendered 1080x1350 LinkedIn visual and return strictly valid JSON: {"face_or_subject_overlap": boolean, "logo_collision": boolean, "text_clipped_or_overflowing": boolean, "mobile_readability_pass": boolean, "whitespace_cleanliness_score": integer 1..10, "fix_action": "none" | "move_to_bottom_band" | "tighten_copy" | "flip_contrast" | "regenerate_plate", "critique": string (<=220 chars specific visual critique if any flaw exists, or "Clean crisp editorial hierarchy")}. Be strict: fail mobile_readability_pass or score <= 6 if ANY word has weak contrast over busy image pixels, overlaps a focal subject, looks clipped at slide edges, or has broken/invisible branding.${brandCheckNote}`;

    const qcModels = [
      GEMINI_MODELS.visionSaliency,
      "gemini-3-flash-preview",
      GEMINI_MODELS.visionQc,
    ];

    let lastErr: unknown;
    for (const model of qcModels) {
      try {
        const res = await callGeminiGenerateJson({
          apiKey,
          model,
          systemInstruction: qcSystemPrompt,
          parts: [
            { text: `Intended headline: ${intendedHeadline}` },
            {
              inline_data: {
                mime_type: mimeType,
                data: pngBuffer.toString("base64"),
              },
            },
          ],
          schema: VisualQcDtoSchema,
          timeoutMs: 10000,
          maxRetries: 0,
          temperature: 0.1,
          normalize: (parsed) => {
            if (!parsed || typeof parsed !== "object") return parsed;
            const obj = parsed as Record<string, unknown>;
            const rawScore = Number(obj.whitespace_cleanliness_score);
            const score = Number.isFinite(rawScore)
              ? Math.min(10, Math.max(1, Math.round(rawScore)))
              : 9;
            const fix =
              typeof obj.fix_action === "string" && validFixes.has(obj.fix_action)
                ? obj.fix_action
                : "none";
            return {
              face_or_subject_overlap: Boolean(obj.face_or_subject_overlap),
              logo_collision: Boolean(obj.logo_collision),
              text_clipped_or_overflowing: Boolean(obj.text_clipped_or_overflowing),
              mobile_readability_pass:
                typeof obj.mobile_readability_pass === "boolean"
                  ? obj.mobile_readability_pass
                  : true,
              whitespace_cleanliness_score: score,
              fix_action: fix,
              ...(typeof obj.critique === "string" && obj.critique.trim()
                ? { critique: obj.critique.trim().slice(0, 360) }
                : {}),
            };
          },
          operationName: `gemini_vision_qc_gate_${model}`,
          telemetry: {
            task: "vision_qc",
            promptVersion: "vision-qc@v1",
          },
        });
        return res.data;
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new ProviderError({
          category: "TRANSIENT",
          code: "GEMINI_QC_FAILED",
          message: "All Gemini QC gate models failed",
          retryable: true,
        });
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
    displayFontCandidates?: string[];
    bodyFontCandidates?: string[];
    cssColorTokens?: Array<{ role: string; hex: string; source: string }>;
    screenshotPalette?: Array<{
      hex: string;
      pct: number;
      saturation: number;
      luminance: number;
      isBackgroundLikely?: boolean;
    }>;
  }): Promise<ExtractedBrandVisualsDto> {
    const env = getEnv();
    const apiKey = env.GEMINI_API_KEY ?? "";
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
          displayFontCandidates: input.displayFontCandidates ?? [],
          bodyFontCandidates: input.bodyFontCandidates ?? [],
          cssColorTokens: (input.cssColorTokens ?? []).slice(0, 20),
          screenshotPalette: input.screenshotPalette ?? [],
          detectedHexColors: input.detectedHexColors ?? [],
        }),
      },
    ];

    if (input.screenshotPng.length > 256) {
      parts.push({
        inline_data: {
          mime_type: detectImageMimeType(input.screenshotPng),
          data: input.screenshotPng.toString("base64"),
        },
      });
    }

    const extractSystemInstruction = `Extract the EXACT Brand Kit and company positioning from this website screenshot, pixel color clusters (screenshotPalette), semantic CSS tokens (cssColorTokens), CSS font candidates (displayFontCandidates / bodyFontCandidates / detectedFonts), logo candidates, and site copy.
CRITICAL ACCURACY RULES:
- Use EXACT hex codes observed in the screenshot & CSS tokens (NEVER invent or substitute generic blue #134E8E!).
- paperHex: the site's actual dominant background canvas color (#FFFFFF or dark #0A0A0A/#111111 ARE valid when the website actually uses them — match screenshotPalette edge/background cluster or page_bg/bg_var token!).
- inkHex: the site's actual main heading/body text color (#000000/#111111 or #FFFFFF/#F5F5F5 on dark sites ARE valid — choose high contrast against paperHex matching heading_ink / page_ink / ink_var).
- primaryHex: the site's signature accent/CTA/brand color (match chromatic screenshotPalette or brand_var/cta_bg tokens). IMPORTANT: if the site is genuinely minimalist monochrome (black, white, off-white/stone with zero chromatic accent), pick its real dominant dark/charcoal signature hex (e.g. #111111 or #000000) instead of inventing a fake saturated color!
- accentHex: the site's secondary contrast surface or secondary highlight hex from screenshotPalette / cssColorTokens.
- displayFont & bodyFont: pick the EXACT font family names from displayFontCandidates / bodyFontCandidates / detectedFonts matching what is rendered on headings and body copy (clean readable names, never CSS hash prefixes).
- selectedLogoUrl: pick the brand's own SVG/PNG logo or header mark from candidateLogos; NEVER pick client/partner showcase logos.
- coreOfferSummary: 1-2 sharp sentences explaining what this company actually builds/sells and for whom strictly from the site copy.
Return strictly valid JSON: {"primaryHex": "#RRGGBB", "accentHex": "#RRGGBB", "paperHex": "#RRGGBB", "inkHex": "#RRGGBB", "displayFont": string, "bodyFont": string, "selectedLogoUrl": "https://..." | null, "coreOfferSummary": string}.`;

    const extractModels = [
      "gemini-3-flash-preview",
      GEMINI_MODELS.visionQc,
      GEMINI_MODELS.visionSaliency,
    ];

    let extractedData: z.infer<typeof RawBrandKitSchema> | null = null;
    for (const model of extractModels) {
      try {
        const res = await callGeminiGenerateJson({
          apiKey,
          model,
          systemInstruction: extractSystemInstruction,
          parts,
          schema: RawBrandKitSchema,
          timeoutMs: 20000,
          maxRetries: 0,
          temperature: 0.1,
          operationName: `gemini_vision_brand_kit_${model}`,
          telemetry: {
            task: "brand_kit_extract",
            promptVersion: "brand-kit@v1",
          },
        });
        extractedData = res.data;
        break;
      } catch (err) {
        if (err instanceof ProviderError && err.category === "USER_ACTION_REQUIRED") {
          throw err;
        }
      }
    }

    const bgPixel =
      input.screenshotPalette?.find((c) => c.isBackgroundLikely)?.hex ??
      input.cssColorTokens?.find((t) => t.role === "bg_var" || t.role === "page_bg")?.hex;
    const inkCss =
      input.cssColorTokens?.find((t) => t.role === "heading_ink" || t.role === "page_ink" || t.role === "ink_var")?.hex ??
      input.screenshotPalette?.find((c) => c.hex !== bgPixel && (bgPixel ? c.saturation < 0.25 : false))?.hex;
    const chromaticPixel = input.screenshotPalette?.find((c) => c.saturation >= 0.16)?.hex;
    const brandTokenHex = input.cssColorTokens?.find(
      (t) => t.role === "brand_var" || t.role === "cta_bg" || t.role === "meta_theme"
    )?.hex;

    const fallbackPaperHex = bgPixel ?? "#F7F6F2";
    const fallbackInkHex = inkCss ?? "#121210";
    const fallbackPrimaryHex =
      chromaticPixel ??
      brandTokenHex ??
      input.detectedHexColors?.[0] ??
      fallbackInkHex;
    const fallbackAccentHex =
      input.cssColorTokens?.find((t) => t.hex !== fallbackPrimaryHex && t.hex !== fallbackPaperHex)?.hex ??
      input.detectedHexColors?.[1] ??
      fallbackPrimaryHex;

    const paperHex = normalizeHex(extractedData?.paperHex, fallbackPaperHex);
    const inkHex = normalizeHex(extractedData?.inkHex, fallbackInkHex);
    const primaryHex = normalizeHex(extractedData?.primaryHex, fallbackPrimaryHex);
    const accentHex = normalizeHex(extractedData?.accentHex, fallbackAccentHex);

    const preferredFallbackLogo =
      input.candidateLogos.find((c) => c.format === "svg")?.url ??
      input.candidateLogos.find((c) => c.format === "png" || c.format === "webp")?.url ??
      input.candidateLogos[0]?.url ??
      null;
    const selectedLogoUrl =
      normalizeLogoUrl(extractedData?.selectedLogoUrl) ?? preferredFallbackLogo;

    const cleanDisplayCandidate =
      demangleFontFamilyName(extractedData?.displayFont ?? "") ??
      input.displayFontCandidates?.[0] ??
      input.detectedFonts?.[0] ??
      "Instrument Serif";
    const cleanBodyCandidate =
      demangleFontFamilyName(extractedData?.bodyFont ?? "") ??
      input.bodyFontCandidates?.[0] ??
      input.detectedFonts?.[1] ??
      input.detectedFonts?.[0] ??
      "Inter";

    const fallbackSummary =
      input.pageDescription?.trim() ||
      (input.pageTitle
        ? `${input.pageTitle} — extracted from ${input.websiteUrl ?? "company website"}.`
        : "Company positioning extracted from website.");

    return ExtractedBrandVisualsDtoSchema.parse({
      primaryHex,
      paperHex,
      inkHex,
      accentHex,
      displayFont: cleanDisplayCandidate,
      bodyFont: cleanBodyCandidate,
      selectedLogoUrl,
      coreOfferSummary:
        extractedData?.coreOfferSummary?.trim().slice(0, 380) || fallbackSummary,
    });
  }
}
