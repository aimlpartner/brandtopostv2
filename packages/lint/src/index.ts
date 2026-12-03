import { LINKEDIN_LIMITS } from "@brandtopost/config";

export const CORE_BANNED_CLICHES = [
  "delve",
  "tapestry",
  "thrilled to announce",
  "excited to announce",
  "game-changer",
  "game changer",
  "in today's fast-paced",
  "in today's landscape",
  "let's dive in",
  "unleash",
  "unlock the power",
  "unlock your potential",
  "synergy",
  "testament to",
  "here's the kicker",
  "here is the kicker",
  "let that sink in",
  "paradigm shift",
  "buckle up",
  "plot twist",
  "fast forward to today",
  "quietly revolutionizing",
  "comment yes below",
  "agree? drop a",
  "humbled to share",
] as const;

export interface InspectCaptionOptions {
  extraBannedPhrases?: readonly string[];
  stripUrlsFromBody?: boolean;
  autoSplitDenseParagraphs?: boolean;
}

export interface CaptionHygieneResult {
  cleanedBody: string;
  extractedUrls: string[];
  suggestedFirstComment: string | null;
  firstFoldChars: number;
  fitsMobileFold: boolean;
  detectedCliches: string[];
  hasEmDash: boolean;
  hasEmoji: boolean;
  hasKeywordHashtags: boolean;
  hasSpelledOutNumber: boolean;
  issues: string[];
  antiSlopClean: boolean;
}

export interface LinkedInMobileFoldPreview {
  needsFold: boolean;
  previewText: string;
  fullText: string;
  firstFoldChars: number;
  wrappedMobileLines: number;
}

const URL_REGEX = /https?:\/\/[^\s)]+/gi;
const EMOJI_REGEX = /\p{Extended_Pictographic}/gu;
const KEYWORD_HASHTAG_REGEX = /(^|\s)#[a-zA-Z][a-zA-Z0-9_]+/g;

const WORD_TO_DIGIT: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
};

const SPELLED_NUMBER_UNIT_REGEX =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?|months?|years?|posts?|clients?|demos?|founders?|steps?|hours?|minutes?|seconds?|accounts?|tiers?|calls?)\b/gi;

export function countWrappedMobileLines(paragraph: string): number {
  const trimmed = paragraph.trim();
  if (!trimmed) return 0;
  return trimmed
    .split("\n")
    .reduce(
      (sum, line) =>
        sum +
        Math.max(
          1,
          Math.ceil(line.trim().length / LINKEDIN_LIMITS.mobileCharsPerLine)
        ),
      0
    );
}

export function splitDenseParagraphForMobile(paragraph: string): string {
  const trimmed = paragraph.trim();
  if (!trimmed) return "";
  // Numbered / bulleted lists stay intact
  if (/^(?:\d+\.|[•\-*])\s/.test(trimmed)) {
    return trimmed;
  }
  const mobileLines = countWrappedMobileLines(trimmed);
  if (mobileLines <= 3) {
    return trimmed;
  }

  const sentences = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) {
    return trimmed;
  }

  const blocks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (current && countWrappedMobileLines(candidate) > 3) {
      blocks.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) {
    blocks.push(current);
  }
  return blocks.join("\n\n");
}

export function autoCleanCaptionText(
  rawText: string,
  extraBannedPhrases: readonly string[] = []
): { cleanedText: string; extractedUrls: string[] } {
  const extractedUrls = Array.from(rawText.matchAll(URL_REGEX), (m) => m[0]);

  let text = rawText
    .replace(URL_REGEX, "")
    .replace(/\s*—\s*/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(EMOJI_REGEX, "")
    .replace(KEYWORD_HASHTAG_REGEX, "$1")
    .replace(
      SPELLED_NUMBER_UNIT_REGEX,
      (_match, numWord: string, unit: string) => {
        const digit = WORD_TO_DIGIT[numWord.toLowerCase()] ?? numWord;
        return `${digit} ${unit}`;
      }
    );

  // Strip warm-up cliché prefixes if they open a post
  for (const phrase of [...CORE_BANNED_CLICHES, ...extraBannedPhrases]) {
    const cleanPhrase = phrase.trim();
    if (!cleanPhrase) continue;
    const escaped = cleanPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const openerRe = new RegExp(`^${escaped}[,:!?.\\s]*`, "i");
    text = text.replace(openerRe, "");
  }

  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .replace(/[ \t]{2,}/g, " ")
        .replace(/ +\n/g, "\n")
        .trim()
    )
    .filter(Boolean)
    .map((p) => splitDenseParagraphForMobile(p));

  const cleanedText = paragraphs.join("\n\n").trim();
  return { cleanedText, extractedUrls };
}

export function inspectAndCleanCaption(
  rawCaption: string,
  options: InspectCaptionOptions = {}
): CaptionHygieneResult {
  const stripUrls = options.stripUrlsFromBody ?? true;
  const autoSplit = options.autoSplitDenseParagraphs ?? true;

  const extractedUrls = Array.from(rawCaption.matchAll(URL_REGEX), (m) => m[0]);
  const hasEmDash = rawCaption.includes("—");
  const hasEmoji = /\p{Extended_Pictographic}/u.test(rawCaption);
  const hasKeywordHashtags = /(^|\s)#[a-zA-Z][a-zA-Z0-9_]+/.test(rawCaption);
  const hasSpelledOutNumber = new RegExp(
    SPELLED_NUMBER_UNIT_REGEX.source,
    "i"
  ).test(rawCaption);

  const withoutUrls = stripUrls
    ? rawCaption.replace(URL_REGEX, "")
    : rawCaption;

  let normalizedBody = withoutUrls
    .replace(/\s*—\s*/g, " - ")
    .replace(EMOJI_REGEX, "")
    .replace(KEYWORD_HASHTAG_REGEX, "$1")
    .replace(
      SPELLED_NUMBER_UNIT_REGEX,
      (_match, numWord: string, unit: string) => {
        const digit = WORD_TO_DIGIT[numWord.toLowerCase()] ?? numWord;
        return `${digit} ${unit}`;
      }
    )
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (autoSplit && normalizedBody.length > 0) {
    normalizedBody = normalizedBody
      .split(/\n\s*\n/)
      .map((p) => splitDenseParagraphForMobile(p))
      .filter(Boolean)
      .join("\n\n");
  }

  const lowerRaw = rawCaption.toLowerCase();
  const combinedPhrases = [
    ...CORE_BANNED_CLICHES,
    ...(options.extraBannedPhrases ?? []).map((p) => p.toLowerCase().trim()),
  ].filter(Boolean);

  const detectedCliches = Array.from(
    new Set(combinedPhrases.filter((phrase) => lowerRaw.includes(phrase)))
  );

  const issues: string[] = [];
  if (hasEmDash) {
    issues.push("Em dash (—) detected — replace with a period or line break.");
  }
  if (hasEmoji) {
    issues.push("Emoji detected — hard rule excludes emojis.");
  }
  if (hasKeywordHashtags) {
    issues.push(
      "Keyword #hashtag detected — keep # for numbering (#1) only."
    );
  }
  if (hasSpelledOutNumber) {
    issues.push(
      'Spelled-out number before unit (e.g. "seven days") — write digits ("7 days").'
    );
  }
  for (const cliche of detectedCliches) {
    issues.push(`AI cliché phrase detected: "${cliche}"`);
  }

  const firstParagraph =
    normalizedBody.split(/\n\s*\n/)[0] ?? normalizedBody;
  const firstFoldChars = firstParagraph.length;
  const fitsMobileFold = firstFoldChars <= LINKEDIN_LIMITS.mobileFoldMaxChars;

  const firstUrl = extractedUrls[0];
  const suggestedFirstComment = firstUrl
    ? `Full link & details here: ${firstUrl}`
    : null;

  return {
    cleanedBody: normalizedBody,
    extractedUrls,
    suggestedFirstComment,
    firstFoldChars,
    fitsMobileFold,
    detectedCliches,
    hasEmDash,
    hasEmoji,
    hasKeywordHashtags,
    hasSpelledOutNumber,
    issues,
    antiSlopClean: issues.length === 0,
  };
}

export function computeLinkedInMobileFold(
  bodyText: string,
  hasMedia: boolean
): LinkedInMobileFoldPreview {
  const fullText = bodyText.trim();
  const maxChars = hasMedia ? 128 : LINKEDIN_LIMITS.mobileFoldMaxChars;
  const rawLines = fullText.split("\n");
  const wrappedMobileLines = countWrappedMobileLines(fullText);

  const needsFold =
    fullText.length > maxChars || (hasMedia && rawLines.length > 3);

  if (!needsFold) {
    return {
      needsFold: false,
      previewText: fullText,
      fullText,
      firstFoldChars: fullText.length,
      wrappedMobileLines,
    };
  }

  let snippet = fullText;
  if (hasMedia && rawLines.length > 3) {
    snippet = rawLines.slice(0, 3).join("\n");
  }
  if (snippet.length > maxChars) {
    snippet = snippet.slice(0, maxChars).replace(/\s+\S*$/, "");
  }
  snippet = snippet.replace(/[.\s]+$/, "");

  return {
    needsFold: true,
    previewText: snippet,
    fullText,
    firstFoldChars: snippet.length,
    wrappedMobileLines,
  };
}
