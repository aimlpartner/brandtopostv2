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
        const logoVariant =
          typeof s.logoVariant === "string" && validLogoVariants.has(s.logoVariant)
            ? s.logoVariant
            : "monogram";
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
      brandBlendUsed: Boolean(obj.brandBlendUsed),
      palette: {
        paperHex: normalizeHexColor(pal.paperHex, "#F7F6F2"),
        inkHex: normalizeHexColor(pal.inkHex, "#121210"),
        accentHex: normalizeHexColor(pal.accentHex, "#134E8E"),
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
      authorSignature:
        typeof obj.authorSignature === "string" && obj.authorSignature.trim()
          ? obj.authorSignature.trim().slice(0, 80)
          : "Author",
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
  normalize?: (parsed: unknown) => unknown;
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

      const parsedJson: unknown = JSON.parse(stripMarkdownCodeFences(rawText));
      const candidate = input.normalize ? input.normalize(parsedJson) : parsedJson;
      const validated = input.schema.parse(candidate);

      const promptTok = body.usageMetadata?.promptTokenCount ?? 0;
      const outTok = body.usageMetadata?.candidatesTokenCount ?? 0;
      const costMicros = Math.round(promptTok * 4 + outTok * 20);
      return { data: validated, costMicros };
    },
    {
      operationName: input.operationName,
      timeoutMs: input.timeoutMs,
      maxRetries: input.maxRetries ?? 1,
    }
  );
}

const TASK_JSON_CONTRACT_SPECS: Record<LlmTaskKind, string> = {
  writer: `Return JSON matching: {"hook": string (5..210 chars), "bodyBlocks": string[] (2..12 short paragraphs, no URLs, no em-dashes), "fullBodyText": string (paragraphs joined by "\\n\\n", 40..2800 chars), "extractedUrls": string[], "suggestedFirstComment": string | null, "suggestedVisualFormat": "none" | "single" | "pdf_deck", "antiSlopClean": true}.`,
  team_rewriter: `Return JSON matching: {"hook": string (5..210 chars), "bodyBlocks": string[] (2..10 short paragraphs adapted to the teammate's roleTitle and voiceNotes), "fullBodyText": string (paragraphs joined by "\\n\\n"), "extractedUrls": string[], "suggestedFirstComment": string | null, "suggestedVisualFormat": "single", "antiSlopClean": true}.`,
  style_cloner: `Return JSON matching: {"version": 6, "vibeLabel": string, "mobileFormatting": {"targetCharsPerLine": number (30..70), "maxLinesPerParagraph": number (1..4), "hookMaxChars": number (60..210), "usesNumberedLists": boolean}, "signatureMoves": string[] (2..6 items), "hardRules": string[] (2..8 items), "antiSlopClean": true}.`,
  art_director: `Return JSON matching: {"version": 1, "aspectRatio": "4:5", "visualFamily": "editorial_still_life" | "ink_sketch" | "matte_text_plate" | "vector_svg_data", "brandBlendUsed": boolean, "palette": {"paperHex": "#F7F6F2", "inkHex": "#121210", "accentHex": "#RRGGBB"}, "fonts": {"displayFont": "Instrument Serif", "bodyFont": "Inter"}, "authorSignature": string, "slides": Array<{"slideIndex": number (0-based), "kind": "single" | "cover" | "body" | "closer", "eyebrow"?: string (1..3 crisp topic words, <=22 chars), "headline": string (punchy self-contained 4..8 word complete headline, <=56 chars), "supportingText"?: string (optional 1 short complete sentence <=10 words, <=72 chars — never copy-paste raw opening lines of captionBody), "layoutMode": "continuous_overlay" | "bottom_paper_band" | "matte_editorial" | "svg_data", "cleanPlatePrompt"?: string, "solvedBox": {"origin_x": number (0..0.3), "origin_y": number (0.1..0.7), "width": number (0.5..0.88), "height": number (0.2..0.65)}, "measuredLuminance": number (0..255), "textInkHex": "#121210" | "#FAF7F2", "logoCorner": "top_left" | "top_right" | "bottom_left" | "bottom_right", "logoVariant": "none" | "monogram" | "dark_svg" | "light_svg"}>}. Use 1 slide ("single") when visualFormat="single", or 5 slides ("cover", 3x "body", "closer") when visualFormat="pdf_deck". For visualFormat="single", ALWAYS choose "editorial_still_life" or "ink_sketch" with a vivid, concrete, topic- and brand-grounded cleanPlatePrompt (tactile objects, setting, lighting, palette harmony, calm negative space for text) — only choose "matte_text_plate" or "vector_svg_data" if customArtDirection explicitly requests a text-only quote card or chart. NEVER use phrases like "AI ART-DIRECTED", "EDITORIAL PLATE", "4:5 PLATE", or "QC" in eyebrow or headline.`,
  brain_synthesizer: `Return JSON matching: {"overview": string, "visualKitNotes": string, "offers": string, "icp": string, "proofStats": string, "battlecards": string, "lexicon": string}.`,
  starter_posts: `Write 3 original LinkedIn starter posts strictly grounded in the user's inputs.
CRITICAL GROUNDING RULES:
- If hasCompanyBrand is false (Personal-Only mode): write 100% authentic personal operator/founder posts grounded strictly in authorDisplayName, authorHeadline, role, selectedGoals, selectedVibes, roleVibeOverride, personalStory, and sampleLinkedInPosts. NEVER invent a software product or SaaS company, NEVER say "We built ...", and NEVER mention "BrandToPost", "Brandtopost", "Brandtopost System", "2-Minute Voice Rant", "ChatGPT talking to itself", or "stop sounding like a robot on LinkedIn".
- If hasCompanyBrand is true: ground all 3 posts in the user's real brandName, websiteUrl, offerSummary, and brandDocsSnippet -- never mention "BrandToPost" unless their own domain/company is literally BrandToPost.
- Obey blockedPeeves strictly (zero banned AI buzzwords, zero em-dashes, no excessive emojis).
Return strictly valid JSON matching:
{
  "quotePost": {
    "lines": string[] (2..8 concise scannable LinkedIn paragraphs),
    "quoteHeadline": string (punchy self-contained 4..8 word editorial visual headline, <= 54 chars),
    "eyebrow": string (1..3 crisp topic words, <= 22 chars),
    "supportingText": string (1 complete punchy subline, <= 72 chars),
    "cleanPlatePrompt": string (vivid tactile warm editorial still-life / workplace photograph grounded in the topic, natural daylight, calm composition, STRICTLY NO text/words/letters/logos/screens)
  },
  "comparisonPost": {
    "lines": string[] (2..8 concise LinkedIn paragraphs),
    "visualHeadline": string (punchy 4..8 word headline summarizing the shift, <= 54 chars),
    "eyebrow": string (1..3 crisp topic words, <= 22 chars),
    "supportingText": string (1 complete punchy subline contrasting before vs after, <= 76 chars),
    "cleanPlatePrompt": string (vivid tactile warm editorial photograph grounded in the post story/domain, natural daylight, calm composition, STRICTLY NO text/words/letters/logos/screens),
    "compLeftTitle": string (2..4 word old way label),
    "compLeftStat": string (short contrast reality),
    "compRightTitle": string (2..4 word new way label),
    "compRightStat": string (short real outcome)
  },
  "carouselPost": {
    "lines": string[] (1..5 intro LinkedIn caption paragraphs),
    "eyebrow": string (1..3 crisp topic words, <= 22 chars),
    "slides": string[] (5 punchy sequential slide headlines for a 5-slide LinkedIn carousel),
    "coverPlatePrompt": string (tactile editorial still-life photograph for slide 1 cover grounded in the framework, natural light, STRICTLY NO text/words/letters/logos/screens)
  }
}.`,
  idea_suggestions: `Generate 4 original, highly specific LinkedIn post ideas strictly grounded in the user's real brand (brandName, brandOneLiner, brandWhyNow, brandElevatorPitch, brandDocsExcerpt, verifiedStats), personal context (authorDisplayName, authorHeadline, authorBio, activeGoals, stories, contrarianTakes, pillars), and currently selected voice style (voiceStyleName, voiceTag, voiceHooks, voiceRhythm). NEVER output generic BrandToPost or unrelated SaaS filler ("Customer call lesson", "Pricing simplification win", "3-step writing system", "2-minute voice rant", "daily AI templates", "blank AI prompt boxes") unless the user's brand literally builds that. Avoid repeating any label in excludeLabels. Mix post types across "story", "contrarian", "howto", "win", "bts". For "proof", ONLY include a verified stat/detail present in the input or leave "" (empty string) — NEVER fabricate fake numbers. Return strictly valid JSON matching: {"ideas": Array<{"label": string (crisp 2..5 word chip label, <=40 chars), "type": "story" | "contrarian" | "howto" | "win" | "bts", "topic": string (1 sharp sentence tailored to their brand/domain & voice, 12..220 chars), "proof": string (real detail from input or "")}>} with 4 items.`,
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
      req.task === "brain_synthesizer";

    const failoverChain =
      req.task === "starter_posts"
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
      isFastStructuredTask || req.task === "starter_posts" ? 9000 : 10000;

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
          normalize: (parsed) => sanitizeTaskPayload(req.task, parsed),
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
    const safePrompt = `Magazine-grade editorial photography or fine architectural illustration: ${input.prompt}. Rich natural lighting, tactile materials, shallow depth of field, intentional calm negative space in the upper or lower third for clean typography. Avoid recognizable close-up human faces (hands, silhouettes, environments, and objects are welcome). Strictly NO text, NO letters, NO words, NO numbers, NO readable phone screens, NO engraved logos, NO watermarks, NO stock clichés, NO neon tech gradients.`;

    const plateChain = [
      { model: "gemini-3.1-flash-image", timeoutMs: 15000 },
      { model: "gemini-3.1-flash-lite-image", timeoutMs: 10000 },
      { model: GEMINI_MODELS.imagePlate, timeoutMs: 16000 },
    ] as const;

    let lastErr: unknown;
    for (const candidate of plateChain) {
      try {
        return await withTimeoutAndRetry(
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
              costMicros: 33600,
            };
          },
          {
            operationName: `gemini_generate_clean_plate_${candidate.model}`,
            timeoutMs: candidate.timeoutMs,
            maxRetries: 0,
          }
        );
      } catch (err) {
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
    });
    return res.data;
  }

  async auditRenderedVisual(
    pngBuffer: Buffer,
    intendedHeadline: string
  ): Promise<VisualQcDto> {
    const env = getEnv();
    const mimeType = detectImageMimeType(pngBuffer);
    const validFixes = new Set([
      "none",
      "move_to_bottom_band",
      "tighten_copy",
      "flip_contrast",
      "regenerate_plate",
    ]);
    const res = await callGeminiGenerateJson({
      apiKey: env.GEMINI_API_KEY ?? "",
      model: GEMINI_MODELS.visionSaliency,
      systemInstruction:
        'Audit this rendered 4:5 LinkedIn visual and return strictly valid JSON: {"face_or_subject_overlap": boolean, "logo_collision": boolean, "text_clipped_or_overflowing": boolean, "mobile_readability_pass": boolean, "whitespace_cleanliness_score": integer 1..10, "fix_action": "none" | "move_to_bottom_band" | "tighten_copy" | "flip_contrast" | "regenerate_plate"}.',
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
        };
      },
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
