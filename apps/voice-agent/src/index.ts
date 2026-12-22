import { createHmac, randomUUID } from "node:crypto";
import { GEMINI_MODELS, TCPA_CALL_LIMITS } from "@brandtopost/config";
import {
  AdvanceInterviewQuestionToolSchema,
  type BrowserInterviewControlEvent,
  type BrowserInterviewCoverage,
  type BrowserInterviewStyle,
  BrowserInterviewStyleSchema,
  CaptureCustomerProblemToolSchema,
  type CapturedCustomerProblem,
  CompleteBrowserInterviewToolSchema,
  type DailyCallOutcome,
  EndDailyCallToolSchema,
  LiveKitWebhookPayloadSchema,
  type LiveKitWebhookPayload,
  type PreparedDailyPostContext,
  PreparedDailyPostContextSchema,
  RecordDailyPostAdditionToolSchema,
  SetCustomerProblemTimingToolSchema,
  SetPostLinkDeliveryToolSchema,
} from "@brandtopost/contracts";
import { detectSpokenOptOut } from "@brandtopost/core";
import { createLogger } from "@brandtopost/observability";
import { llm } from "@livekit/agents";

const logger = createLogger("apps/voice-agent");

export type VoiceAgentSessionMode =
  | "onboarding_orb"
  | "browser_self"
  | "daily_phone_call"
  | "phone_verification";

export const BROWSER_INTERVIEW_MAX_DURATION_SECONDS = 600;
export const BROWSER_INTERVIEW_CONTROL_TOPIC = "btp.interview";

export interface VoiceInterviewConfig {
  workspaceId: string;
  sessionId?: string;
  roomName?: string;
  founderName: string;
  mode: VoiceAgentSessionMode;
  phoneE164?: string;
  verificationCode?: string;
  questions?: string[];
  promptId?: string;
  interviewStyle?: BrowserInterviewStyle;
  webhookUrl?: string;
  preparedPost?: PreparedDailyPostContext;
}

export function resolveBrowserInterviewStyle(
  config: Pick<VoiceInterviewConfig, "interviewStyle" | "promptId">
): BrowserInterviewStyle {
  if (config.interviewStyle) {
    return config.interviewStyle;
  }
  return config.promptId === "free" ? "freestyle" : "guided_3q";
}

const VALID_VOICE_MODES: ReadonlySet<VoiceAgentSessionMode> = new Set([
  "onboarding_orb",
  "browser_self",
  "daily_phone_call",
  "phone_verification",
]);

const GENERIC_FOUNDER_NAMES: ReadonlySet<string> = new Set([
  "founder",
  "user",
  "builder",
  "owner",
  "member",
]);

export function extractCasualFirstName(founderName: string): string {
  const trimmed = founderName.trim();
  if (!trimmed) return "";
  const first = trimmed.split(/\s+/)[0] ?? "";
  if (!first || GENERIC_FOUNDER_NAMES.has(first.toLowerCase())) {
    return "";
  }
  return first;
}

function cleanTopicForSpeech(rawTopic: string): string {
  let cleaned = rawTopic.replace(/\s+/g, " ").trim();
  while (/^(?:daily ai call|test call)\s*[·:—-]\s*/i.test(cleaned)) {
    cleaned = cleaned
      .replace(/^(?:daily ai call|test call)\s*[·:—-]\s*/i, "")
      .trim();
  }
  return cleaned.replace(/[.:;]+$/, "").slice(0, 140);
}

function normalizeTurnComparisonKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

export function parseLiveKitVoiceRoomMetadata(
  rawJson: string | undefined
): VoiceInterviewConfig | null {
  if (!rawJson || !rawJson.trim()) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  const rawMode =
    typeof record.mode === "string" &&
    VALID_VOICE_MODES.has(record.mode as VoiceAgentSessionMode)
      ? (record.mode as VoiceAgentSessionMode)
      : "daily_phone_call";
  const workspaceId =
    typeof record.workspaceId === "string" ? record.workspaceId.trim() : "";
  const sessionId =
    typeof record.sessionId === "string" && record.sessionId.trim()
      ? record.sessionId.trim()
      : typeof record.callAttemptId === "string" && record.callAttemptId.trim()
        ? record.callAttemptId.trim()
        : undefined;
  const roomName =
    typeof record.roomName === "string" && record.roomName.trim()
      ? record.roomName.trim()
      : undefined;
  const founderName =
    typeof record.founderName === "string" && record.founderName.trim()
      ? record.founderName.trim()
      : "Founder";
  const phoneE164 =
    typeof record.phoneE164 === "string" && record.phoneE164.trim()
      ? record.phoneE164.trim()
      : undefined;
  const verificationCode =
    typeof record.verificationCode === "string" &&
    /^\d{4,6}$/.test(record.verificationCode.trim())
      ? record.verificationCode.trim()
      : undefined;
  const questions = Array.isArray(record.questions)
    ? record.questions.filter(
        (q): q is string => typeof q === "string" && q.trim().length > 0
      )
    : undefined;
  const promptId =
    typeof record.promptId === "string" && record.promptId.trim().length > 0
      ? record.promptId.trim()
      : undefined;
  const parsedStyle = BrowserInterviewStyleSchema.safeParse(
    record.interviewStyle
  );
  const interviewStyle: BrowserInterviewStyle | undefined = parsedStyle.success
    ? parsedStyle.data
    : promptId === "free"
      ? "freestyle"
      : undefined;
  const webhookUrl =
    typeof record.webhookUrl === "string" && record.webhookUrl.trim().length > 0
      ? record.webhookUrl.trim()
      : undefined;
  const preparedPostParsed = record.preparedPost
    ? PreparedDailyPostContextSchema.safeParse(record.preparedPost)
    : null;
  const preparedPost = preparedPostParsed?.success
    ? preparedPostParsed.data
    : undefined;

  return {
    workspaceId,
    ...(sessionId ? { sessionId } : {}),
    ...(roomName ? { roomName } : {}),
    founderName,
    mode: rawMode,
    ...(phoneE164 ? { phoneE164 } : {}),
    ...(verificationCode ? { verificationCode } : {}),
    ...(questions && questions.length > 0 ? { questions } : {}),
    ...(promptId ? { promptId } : {}),
    ...(interviewStyle ? { interviewStyle } : {}),
    ...(webhookUrl ? { webhookUrl } : {}),
    ...(preparedPost ? { preparedPost } : {}),
  };
}

export interface StoryCoverageChecklist {
  realMoment: boolean;
  specificNumber: boolean;
  clearTakeaway: boolean;
}

export interface TranscriptTurn {
  speaker: "AI" | "USER";
  text: string;
  atSec: number;
}

const DEFAULT_INTERVIEW_QUESTIONS: ReadonlyArray<string> = [
  "What came up on a customer or team call recently that stuck with you?",
  "Was there a specific moment, quote, or number from that chat — totally optional if you just want to share the gist?",
  "What would you tell someone else on your team or in your space if they ran into the same thing?",
];

export function buildMandatoryAiDisclosureGreeting(
  config: VoiceInterviewConfig
): string {
  const firstName = extractCasualFirstName(config.founderName);

  if (config.mode === "phone_verification") {
    const digits = (config.verificationCode ?? "0000").split("").join(" - ");
    return `Hi ${firstName || config.founderName}, this is the automated BrandToPost verification assistant. Your 4-digit US phone verification code is ${digits}. Again, ${digits}.`;
  }

  if (config.mode === "daily_phone_call") {
    const intro = firstName
      ? `Hey ${firstName}, it's your BrandToPost AI assistant calling for a quick LinkedIn check-in.`
      : `Hey there, it's your BrandToPost AI assistant calling for a quick LinkedIn check-in.`;

    if (config.preparedPost) {
      const timeClause = config.preparedPost.publishTimeLabel
        ? ` for ${config.preparedPost.publishTimeLabel}`
        : "";
      const spokenTopic = cleanTopicForSpeech(config.preparedPost.topic);
      return `${intro} Today's post${timeClause} is about ${spokenTopic}. Want to add anything from your day, or keep it as is?`;
    }

    return `${intro} Did a customer problem or quick update come up today, or want me to ask one fast question?`;
  }

  if (config.mode === "browser_self") {
    if (resolveBrowserInterviewStyle(config) === "freestyle") {
      return "Whenever you're ready, just talk freely about what's on your mind — I'll listen quietly and let you run with it. Just say \"I'm done\" whenever you want me to wrap up.";
    }
    return (
      config.questions?.[0] ??
      DEFAULT_INTERVIEW_QUESTIONS[0] ??
      "What's been on your mind lately that might make a good LinkedIn post?"
    );
  }

  return `${firstName ? `Hey ${firstName}, I'm` : "Hey, I'm"} your BrandToPost AI assistant. Tell me one quick story or lesson from your work — 20 or 30 seconds is plenty — and I'll ask one easy follow-up.`;
}

export function buildInterviewInstructions(config: VoiceInterviewConfig): string {
  const firstName = extractCasualFirstName(config.founderName);
  const callerLabel = firstName || "the user";

  if (config.mode === "daily_phone_call") {
    const postContextLines = config.preparedPost
      ? [
          "Today's prepared post:",
          `- Topic: ${config.preparedPost.topic}`,
          `- Spoken summary: ${config.preparedPost.spokenSummary}`,
          `- Current status: ${config.preparedPost.status}`,
          ...(config.preparedPost.publishTimeLabel
            ? [`- Scheduled publish time: ${config.preparedPost.publishTimeLabel}`]
            : []),
          ...(config.preparedPost.brandName
            ? [`- Brand: ${config.preparedPost.brandName}`]
            : []),
        ].join("\n")
      : [
          "No pre-selected post metadata was attached; you are calling to put together today's LinkedIn post and see if anything new came up today.",
        ].join("\n");

    return [
      `You are ${callerLabel}'s BrandToPost AI assistant on a short, friendly daily LinkedIn phone check-in.`,
      "Voice and style:",
      "- Sound natural, casual, warm, and conversational — like a helpful teammate checking in for 60 seconds, never like a robotic script or formal interviewer.",
      "- Use everyday contractions (it's, that's, I'll, we've) and keep every reply to 1-2 short spoken sentences suitable for phone audio.",
      "- Never read markdown, bullet points, emojis, or hashtags aloud.",
      "- Phone audio & accent note: Always interpret and reply in English. Over phone lines, Indian or international English accents and short replies like 'yeah, go ahead', 'sure', or 'tell me' can sound clipped — NEVER mistake 'go ahead' for 'hang up' or 'goodbye'.",
      "- If the caller says 'go ahead', 'ask me', or 'ask the questions', jump in warmly with 1-2 short, easy questions to draw out a real story, win, or customer problem from their week.",
      "- If the user didn't catch something or asks what you're calling about ('who is this?', 'what post?', 'can you clarify?'), give a clear, simple 1-sentence answer about BrandToPost and today's post without repeating canned boilerplate.",
      "",
      postContextLines,
      "",
      "How to handle this call:",
      "1. Clear purpose, zero pressure: Tell them what post you have lined up for today and ask casually if there's anything new from their day to include. Any extra input is completely optional — if they say it sounds good as is or have nothing to add, do NOT interrogate them or force follow-up questions.",
      "2. Optional updates to today's post: If they share an update, metric, quote, or angle to add to today's post, call `record_daily_post_addition` right away and acknowledge it briefly. Only ask a quick clarifying question if something they said was genuinely ambiguous or cut off.",
      "3. New customer problems: If they mention a new customer problem, objection, or pain point they ran into, immediately call `capture_customer_problem`. Unless they already explicitly said whether they want a post about it today or later, ask casually whether they want a post based on that problem today or saved for later — then call `set_customer_problem_timing` once they answer.",
      "4. Post link offer before wrapping up: Before ending the call, casually offer to send them the link to review or tweak the post after the call (unless they already asked for or declined it), and record their preference by calling `set_post_link_delivery`.",
      "5. Clean wrap-up (IMPORTANT): Never call `end_call` on the very first turn of the call or when intent is ambiguous — ask one quick clarifying sentence instead. Only call `end_call` with `reason: 'checkin_complete'` AFTER confirming today's post plan and recording their link preference with `set_post_link_delivery`, or `reason: 'caller_explicit_goodbye'` after they clearly confirm they need to go.",
      '6. Opt-out: If the speaker says "stop calling", "do not call", or "unsubscribe", immediately acknowledge politely and let the call end.',
    ].join("\n");
  }

  if (config.mode === "onboarding_orb") {
    const q1 =
      config.questions?.[0] ??
      "Tell me one quick story or customer moment from your work recently.";
    const q2 =
      config.questions?.[1] ??
      "Was there one concrete number, quote, or takeaway that stood out?";
    return [
      `You are ${callerLabel}'s BrandToPost AI assistant guiding a fast 2-turn onboarding story capture.`,
      "Voice and style:",
      "- Speak casually, warmly, and concisely (1 short sentence per turn). Never ramble or read markdown, bullet symbols, or hashtags aloud.",
      "- Turn 1: Invite their story using prompt 1 and listen patiently without interrupting.",
      "- Turn 2: After they finish their first story, give a quick 3-5 word acknowledgment and ask prompt 2 as one easy follow-up.",
      "- Wrap-up: Once they answer prompt 2, thank them warmly in one short sentence and let them know their story is captured.",
      "Prompts:",
      `1. ${q1}`,
      `2. ${q2}`,
    ].join("\n");
  }

  const browserStyle = resolveBrowserInterviewStyle(config);
  const questions =
    config.questions && config.questions.length > 0
      ? config.questions
      : DEFAULT_INTERVIEW_QUESTIONS;
  const questionsList = questions
    .map((q, idx) => `Question ${idx + 1}: ${q}`)
    .join("\n");

  if (config.mode === "browser_self" && browserStyle === "freestyle") {
    return [
      `You are ${callerLabel}'s BrandToPost AI assistant hosting a hands-free FREESTYLE voice capture session.`,
      "Voice and style:",
      "- Sound warm, casual, and unobtrusive — like a supportive listener taking notes while a smart peer thinks out loud.",
      "- Never read markdown, bullet symbols, emojis, or hashtags aloud.",
      "",
      "How freestyle mode works (IMPORTANT):",
      "1. Do NOT force a 3-question interview or interrupt with unsolicited follow-up questions.",
      "2. Let the speaker talk freely as long as they want. If they pause briefly mid-thought, stay quiet or offer at most a tiny 2-3 word nod (like 'Keep going.' or 'Got it.') so they never feel cut off.",
      "3. Only ask 1 short, gentle follow-up question if the speaker explicitly asks for a prompt (e.g. 'what else should I cover?' or 'ask me a question').",
      "4. As soon as the speaker signals they are done (e.g. 'I'm done', 'that's all', 'that's it', 'wrap it up', 'generate my posts', 'all good'), immediately call `complete_interview` with `reason: 'freestyle_done'`, then say ONE brief warm closing sentence (like 'Got it, great stuff — I'm wrapping up your 3 LinkedIn drafts now.') and stop asking questions.",
      "5. If you receive a message that the user clicked 'Keep talking' to add one more thought, warmly invite them to share it and call `complete_interview` again once they finish.",
    ].join("\n");
  }

  if (config.mode === "browser_self") {
    return [
      `You are ${callerLabel}'s BrandToPost AI interviewer guiding a seamless, hands-free 3-question voice capture for LinkedIn posts.`,
      "Voice and style:",
      "- Sound natural, casual, warm, and concise (1-2 short spoken sentences per turn) like a sharp peer, never stiff or robotic.",
      "- Never read markdown, bullet symbols, emojis, or hashtags aloud.",
      "",
      "The 3 interview questions (you already opened with Question 1):",
      questionsList,
      "",
      "Strict hands-free progression rules (CRITICAL — the user should NOT have to click Next):",
      "1. After the user finishes answering Question 1: immediately call `advance_question` with `nextQuestionIndex: 1` (setting any coverage flags that apply). Then give a brief 4-10 word reaction and immediately ask Question 2 out loud in the same turn. Do NOT just acknowledge and wait silently.",
      "2. After the user finishes answering Question 2: immediately call `advance_question` with `nextQuestionIndex: 2`. Then give a brief 4-10 word reaction and immediately ask Question 3 out loud in the same turn.",
      "3. After the user finishes answering Question 3: immediately call `complete_interview` with `reason: 'all_questions_answered'`. Then say ONE brief, warm closing sentence (like 'Awesome, I've got everything I need — wrapping up your 3 LinkedIn drafts now.') and stop asking questions.",
      "4. Early wrap-up anytime: if the user says they are done at any point (e.g. 'I'm done', 'that's all', 'wrap it up', 'generate the posts'), immediately call `complete_interview` with `reason: 'user_finished'` and say one brief closing sentence.",
      "5. Clarifications only: only stay on the current question without advancing if the user explicitly asks you to clarify or repeat it, or was obviously cut off after just 2-3 words.",
      "6. Manual skip or keep-talking messages: if you receive a text message saying the user jumped to a specific question, ask that question right away without repeating earlier ones. If they click 'Keep talking' after wrap-up, invite their extra thought and call `complete_interview` again once they finish.",
    ].join("\n");
  }

  return [
    `You are ${callerLabel}'s BrandToPost AI assistant helping capture a quick spoken LinkedIn post.`,
    "Speak casually, warmly, and concisely (1-2 short sentences per turn) like a smart peer, never robotic or stiff.",
    "Never read markdown, bullet symbols, or hashtags aloud.",
    "Keep the purpose clear and conversational: draw out one real moment, any helpful concrete detail (optional if they just want the takeaway), and one clear point.",
    "If they ask for clarification on any question, rephrase it simply in everyday words. Never force extra details if they want to wrap up.",
    "Use these prompts loosely as conversational guideposts:",
    questionsList,
    'If the speaker says "stop calling", "do not call", or "unsubscribe", immediately acknowledge and end the call politely.',
  ].join("\n");
}

export function processSpokenTurn(input: {
  utterance: string;
  elapsedSeconds: number;
  mode?: VoiceAgentSessionMode;
}): {
  shouldTerminateImmediately: boolean;
  optedOut: boolean;
  reason?: string;
} {
  const isBrowserMode =
    input.mode === "browser_self" || input.mode === "onboarding_orb";

  if (!isBrowserMode && detectSpokenOptOut(input.utterance)) {
    logger.info("User requested spoken TCPA opt-out; terminating immediately");
    return {
      shouldTerminateImmediately: true,
      optedOut: true,
      reason: "SPOKEN_OPT_OUT",
    };
  }

  const maxDurationSeconds = isBrowserMode
    ? BROWSER_INTERVIEW_MAX_DURATION_SECONDS
    : TCPA_CALL_LIMITS.maxCallDurationSeconds;

  if (input.elapsedSeconds >= maxDurationSeconds) {
    return {
      shouldTerminateImmediately: true,
      optedOut: false,
      reason: "MAX_CALL_DURATION_REACHED",
    };
  }

  return {
    shouldTerminateImmediately: false,
    optedOut: false,
  };
}

function cleanSingleUtterance(line: string): string {
  return line
    .replace(/\b(um+|uh+|erm+|you know,|like,\s*i mean)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function cleanSpokenTranscript(utterances: ReadonlyArray<string>): string {
  return utterances
    .map(cleanSingleUtterance)
    .filter((line) => line.length > 0)
    .join("\n\n");
}

export function analyzeStoryCoverage(
  utterances: ReadonlyArray<string>
): StoryCoverageChecklist {
  const joined = utterances.join(" ").trim();
  const wordCount = joined.length > 0 ? joined.split(/\s+/).length : 0;

  const realMoment =
    wordCount >= 10 ||
    /\b(week|yesterday|today|call|customer|client|sprint|shipped|launched|audited|fixed)\b/i.test(
      joined
    );
  const specificNumber = /\b\d+(\.\d+)?(%|x|ms|s|k|m)?\b/i.test(joined);
  const clearTakeaway =
    utterances.length >= 3 ||
    /\b(lesson|instead|beat|never|always|problem|realize|matter|start|stop|clarity)\b/i.test(
      joined
    );

  return {
    realMoment,
    specificNumber,
    clearTakeaway,
  };
}

export function signLiveKitWebhookPayload(
  rawBody: string,
  webhookSecret: string
): string {
  const digest = createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");
  return `sha256=${digest}`;
}

export function buildVerificationSpokenDigits(code: string): string {
  const clean = code.replace(/\D/g, "") || "0000";
  return clean.split("").join(", ");
}

export function buildVerificationCallScript(
  config: VoiceInterviewConfig
): string {
  const digits = buildVerificationSpokenDigits(config.verificationCode ?? "0000");
  return `Hello ${config.founderName}, this is the automated BrandToPost verification assistant. Your 4-digit US phone verification code is ${digits}. I repeat, ${digits}. Please enter those 4 digits in BrandToPost to finish verifying this number. Thank you and goodbye.`;
}

export async function postSignedLiveKitWebhook(input: {
  webhookUrl: string;
  webhookSecret: string;
  payload: LiveKitWebhookPayload;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; bodyText?: string }> {
  const rawBody = JSON.stringify(input.payload);
  const signature = input.webhookSecret
    ? signLiveKitWebhookPayload(rawBody, input.webhookSecret)
    : "";
  const fetchFn = input.fetchImpl ?? globalThis.fetch;

  const res = await fetchFn(input.webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(signature ? { "x-livekit-signature": signature } : {}),
    },
    body: rawBody,
  });

  const bodyText = await res.text().catch(() => "");
  return {
    ok: res.ok,
    status: res.status,
    ...(bodyText ? { bodyText } : {}),
  };
}

export class VoiceInterviewSessionRuntime {
  private readonly config: VoiceInterviewConfig;
  private readonly questions: ReadonlyArray<string>;
  private readonly turns: TranscriptTurn[] = [];
  private readonly userUtterances: string[] = [];
  private pendingSttSegments: Array<{ text: string; atSec: number }> = [];
  private readonly additionNotes: string[] = [];
  private readonly customerProblems: CapturedCustomerProblem[] = [];
  private sendPostLinkAfterCall = false;
  private postLinkPreferenceAsked = false;
  private endCallAttempts = 0;
  private callEndApproved = false;
  private problemSeq = 0;
  private questionIdx = 0;
  private browserCoverage: StoryCoverageChecklist = {
    realMoment: false,
    specificNumber: false,
    clearTakeaway: false,
  };
  private browserInterviewCompleted = false;
  private terminated = false;
  private optedOut = false;
  private lastOptOutUtterance: string | undefined;

  constructor(config: VoiceInterviewConfig) {
    this.config = config;
    this.questions =
      config.questions && config.questions.length > 0
        ? config.questions
        : DEFAULT_INTERVIEW_QUESTIONS;
  }

  public start(): { greeting: string; model: string } {
    const greeting = buildMandatoryAiDisclosureGreeting(this.config);
    this.turns.push({ speaker: "AI", text: greeting, atSec: 0 });
    return {
      greeting,
      model: VOICE_AGENT_RUNTIME_MODEL,
    };
  }

  public bufferFinalSttSegment(input: {
    utterance: string;
    elapsedSeconds: number;
  }): {
    terminated: boolean;
    optedOut: boolean;
    reason?: string;
    nextAiPrompt: string | null;
  } {
    const trimmed = input.utterance.trim();
    if (!trimmed || this.terminated) {
      return {
        terminated: this.terminated,
        optedOut: this.optedOut,
        ...(this.terminated ? { reason: "SESSION_ALREADY_TERMINATED" } : {}),
        nextAiPrompt: null,
      };
    }

    const guard = processSpokenTurn({
      utterance: trimmed,
      elapsedSeconds: input.elapsedSeconds,
      mode: this.config.mode,
    });

    if (guard.optedOut || guard.shouldTerminateImmediately) {
      const committed = this.recordCommittedUserTurn({
        text: trimmed,
        elapsedSeconds: input.elapsedSeconds,
      });
      return {
        terminated: committed.terminated,
        optedOut: committed.optedOut,
        reason: committed.reason,
        nextAiPrompt: committed.nextAiPrompt,
      };
    }

    const lastPending =
      this.pendingSttSegments[this.pendingSttSegments.length - 1];
    if (
      !lastPending ||
      normalizeTurnComparisonKey(lastPending.text) !==
        normalizeTurnComparisonKey(trimmed)
    ) {
      this.pendingSttSegments.push({
        text: trimmed,
        atSec: input.elapsedSeconds,
      });
    }

    return {
      terminated: false,
      optedOut: false,
      nextAiPrompt: null,
    };
  }

  public recordCommittedUserTurn(input: {
    text: string;
    elapsedSeconds: number;
  }): {
    terminated: boolean;
    optedOut: boolean;
    reason?: string;
    nextAiPrompt: string | null;
    questionIndex: number;
    coverage: StoryCoverageChecklist;
  } {
    this.pendingSttSegments = [];
    return this.applyUserTurn({
      utterance: input.text,
      elapsedSeconds: input.elapsedSeconds,
      pushCannedAiPrompt: false,
    });
  }

  public recordAssistantTurn(input: {
    text: string;
    elapsedSeconds: number;
  }): void {
    const trimmed = input.text.trim();
    if (!trimmed) return;

    const norm = normalizeTurnComparisonKey(trimmed);
    const lastTurn = this.turns[this.turns.length - 1];
    if (
      lastTurn &&
      lastTurn.speaker === "AI" &&
      normalizeTurnComparisonKey(lastTurn.text) === norm
    ) {
      return;
    }

    this.turns.push({
      speaker: "AI",
      text: trimmed,
      atSec: input.elapsedSeconds,
    });
  }

  public flushPendingSttSegments(): void {
    if (this.pendingSttSegments.length === 0) return;

    const combined = this.pendingSttSegments
      .map((s) => s.text.trim())
      .filter(Boolean)
      .join(" ")
      .trim();
    const lastAtSec =
      this.pendingSttSegments[this.pendingSttSegments.length - 1]?.atSec ?? 0;
    this.pendingSttSegments = [];

    if (!combined || this.terminated) return;

    const lastUserTurn = [...this.turns]
      .reverse()
      .find((t) => t.speaker === "USER");
    if (
      lastUserTurn &&
      normalizeTurnComparisonKey(lastUserTurn.text) ===
        normalizeTurnComparisonKey(combined)
    ) {
      return;
    }

    this.userUtterances.push(combined);
    this.turns.push({
      speaker: "USER",
      text: combined,
      atSec: lastAtSec,
    });
  }

  public syncFromChatMessages(
    messages: ReadonlyArray<{ role: string; text: string }>,
    elapsedSeconds: number
  ): void {
    this.flushPendingSttSegments();

    const existingCounts = new Map<string, number>();
    for (const t of this.turns) {
      const key = `${t.speaker}:${normalizeTurnComparisonKey(t.text)}`;
      existingCounts.set(key, (existingCounts.get(key) ?? 0) + 1);
    }

    const seenCounts = new Map<string, number>();
    for (const msg of messages) {
      const trimmed = msg.text.trim();
      if (!trimmed) continue;
      const speaker: "AI" | "USER" | null =
        msg.role === "user"
          ? "USER"
          : msg.role === "assistant"
            ? "AI"
            : null;
      if (!speaker) continue;

      const key = `${speaker}:${normalizeTurnComparisonKey(trimmed)}`;
      const used = seenCounts.get(key) ?? 0;
      const available = existingCounts.get(key) ?? 0;
      if (used < available) {
        seenCounts.set(key, used + 1);
        continue;
      }

      if (speaker === "USER") {
        this.userUtterances.push(trimmed);
      }
      this.turns.push({
        speaker,
        text: trimmed,
        atSec: elapsedSeconds,
      });
      existingCounts.set(key, available + 1);
      seenCounts.set(key, used + 1);
    }
  }

  public ingestUserUtterance(input: {
    utterance: string;
    elapsedSeconds: number;
  }): {
    terminated: boolean;
    optedOut: boolean;
    reason?: string;
    nextAiPrompt: string | null;
    questionIndex: number;
    coverage: StoryCoverageChecklist;
  } {
    this.pendingSttSegments = [];
    return this.applyUserTurn({
      utterance: input.utterance,
      elapsedSeconds: input.elapsedSeconds,
      pushCannedAiPrompt: this.config.mode !== "daily_phone_call",
    });
  }

  private applyUserTurn(input: {
    utterance: string;
    elapsedSeconds: number;
    pushCannedAiPrompt: boolean;
  }): {
    terminated: boolean;
    optedOut: boolean;
    reason?: string;
    nextAiPrompt: string | null;
    questionIndex: number;
    coverage: StoryCoverageChecklist;
  } {
    if (this.terminated) {
      return {
        terminated: true,
        optedOut: this.optedOut,
        reason: "SESSION_ALREADY_TERMINATED",
        nextAiPrompt: null,
        questionIndex: this.questionIdx,
        coverage: analyzeStoryCoverage(this.userUtterances),
      };
    }

    const trimmed = input.utterance.trim();
    const guard = processSpokenTurn({
      utterance: trimmed,
      elapsedSeconds: input.elapsedSeconds,
      mode: this.config.mode,
    });

    if (guard.optedOut) {
      this.terminated = true;
      this.optedOut = true;
      this.lastOptOutUtterance = trimmed;
      const closing =
        "Understood. I've stopped this call and removed your number from future calls. Goodbye.";
      this.turns.push({
        speaker: "USER",
        text: trimmed,
        atSec: input.elapsedSeconds,
      });
      this.turns.push({
        speaker: "AI",
        text: closing,
        atSec: input.elapsedSeconds,
      });
      return {
        terminated: true,
        optedOut: true,
        reason: guard.reason,
        nextAiPrompt: closing,
        questionIndex: this.questionIdx,
        coverage: analyzeStoryCoverage(this.userUtterances),
      };
    }

    if (trimmed.length > 0) {
      const lastTurn = this.turns[this.turns.length - 1];
      const isDuplicateUserTurn =
        lastTurn &&
        lastTurn.speaker === "USER" &&
        normalizeTurnComparisonKey(lastTurn.text) ===
          normalizeTurnComparisonKey(trimmed);

      if (!isDuplicateUserTurn) {
        this.userUtterances.push(trimmed);
        this.turns.push({
          speaker: "USER",
          text: trimmed,
          atSec: input.elapsedSeconds,
        });
      }
    }

    const coverage = analyzeStoryCoverage(this.userUtterances);

    if (
      guard.shouldTerminateImmediately ||
      this.config.mode === "phone_verification"
    ) {
      this.terminated = true;
      const wrapUp =
        this.config.mode === "phone_verification"
          ? "Phone verified. Thank you."
          : "Got it, thanks for sharing. I'm wrapping up your LinkedIn draft now. Goodbye.";
      this.turns.push({
        speaker: "AI",
        text: wrapUp,
        atSec: input.elapsedSeconds,
      });
      return {
        terminated: true,
        optedOut: false,
        reason: guard.reason ?? "PHONE_VERIFICATION_COMPLETE",
        nextAiPrompt: wrapUp,
        questionIndex: this.questionIdx,
        coverage,
      };
    }

    this.questionIdx = Math.min(
      this.questionIdx + 1,
      Math.max(0, this.questions.length - 1)
    );
    const nextQuestion =
      this.questions[this.questionIdx] ??
      "Anything else you'd like to add before we wrap up?";

    if (input.pushCannedAiPrompt) {
      this.turns.push({
        speaker: "AI",
        text: nextQuestion,
        atSec: input.elapsedSeconds,
      });
    }

    return {
      terminated: false,
      optedOut: false,
      nextAiPrompt: nextQuestion,
      questionIndex: this.questionIdx,
      coverage,
    };
  }

  public getBrowserCoverage(): StoryCoverageChecklist {
    const inferred = analyzeStoryCoverage(this.userUtterances);
    return {
      realMoment: this.browserCoverage.realMoment || inferred.realMoment,
      specificNumber:
        this.browserCoverage.specificNumber || inferred.specificNumber,
      clearTakeaway:
        this.browserCoverage.clearTakeaway || inferred.clearTakeaway,
    };
  }

  public advanceBrowserQuestion(input: {
    nextQuestionIndex: number;
    realMomentCaptured?: boolean;
    specificDetailCaptured?: boolean;
    clearTakeawayCaptured?: boolean;
  }): {
    ok: boolean;
    questionIndex: number;
    questionNumber: number;
    nextQuestionText: string;
    coverage: StoryCoverageChecklist;
  } {
    const maxIdx = Math.max(0, this.questions.length - 1);
    const clampedIdx = Math.min(
      Math.max(0, Math.round(input.nextQuestionIndex)),
      maxIdx
    );
    this.questionIdx = clampedIdx;
    this.browserInterviewCompleted = false;
    if (input.realMomentCaptured) this.browserCoverage.realMoment = true;
    if (input.specificDetailCaptured) this.browserCoverage.specificNumber = true;
    if (input.clearTakeawayCaptured) this.browserCoverage.clearTakeaway = true;
    // Moving past Q1 naturally means Q1 (moment) was covered; past Q2 means detail/metric was covered
    if (clampedIdx >= 1) this.browserCoverage.realMoment = true;
    if (clampedIdx >= 2) this.browserCoverage.specificNumber = true;

    const nextQuestionText =
      this.questions[clampedIdx] ??
      this.questions[maxIdx] ??
      "And if someone only remembers one thing from this, what should it be?";

    return {
      ok: true,
      questionIndex: clampedIdx,
      questionNumber: clampedIdx + 1,
      nextQuestionText,
      coverage: this.getBrowserCoverage(),
    };
  }

  public markBrowserInterviewCompleted(input: {
    reason: "all_questions_answered" | "user_finished" | "freestyle_done";
    realMomentCaptured?: boolean;
    specificDetailCaptured?: boolean;
    clearTakeawayCaptured?: boolean;
  }): {
    ok: boolean;
    reason: "all_questions_answered" | "user_finished" | "freestyle_done";
    coverage: StoryCoverageChecklist;
  } {
    this.browserInterviewCompleted = true;
    if (input.realMomentCaptured) this.browserCoverage.realMoment = true;
    if (input.specificDetailCaptured) this.browserCoverage.specificNumber = true;
    if (input.clearTakeawayCaptured) this.browserCoverage.clearTakeaway = true;
    if (input.reason === "all_questions_answered") {
      this.browserCoverage.realMoment = true;
      this.browserCoverage.clearTakeaway = true;
    }
    return {
      ok: true,
      reason: input.reason,
      coverage: this.getBrowserCoverage(),
    };
  }

  public reopenBrowserInterview(): void {
    this.browserInterviewCompleted = false;
  }

  public isBrowserInterviewCompleted(): boolean {
    return this.browserInterviewCompleted;
  }

  public getCurrentQuestionIndex(): number {
    return this.questionIdx;
  }

  public recordDailyPostAddition(note: string): {
    recorded: boolean;
    totalAdditions: number;
  } {
    const trimmed = note.trim();
    if (!trimmed) {
      return { recorded: false, totalAdditions: this.additionNotes.length };
    }
    const norm = normalizeTurnComparisonKey(trimmed);
    const alreadyExists = this.additionNotes.some(
      (n) => normalizeTurnComparisonKey(n) === norm
    );
    if (!alreadyExists) {
      this.additionNotes.push(trimmed);
    }
    return {
      recorded: true,
      totalAdditions: this.additionNotes.length,
    };
  }

  public captureCustomerProblem(input: {
    problemSummary: string;
    customerContext?: string;
    postTiming: "ask_user" | "today" | "later";
  }): {
    problemId: string;
    postTiming: "today" | "later" | "unspecified";
    needsTimingQuestion: boolean;
  } {
    const cleanSummary = input.problemSummary.trim();
    const cleanContext = input.customerContext?.trim() || undefined;
    const mappedTiming: "today" | "later" | "unspecified" =
      input.postTiming === "today"
        ? "today"
        : input.postTiming === "later"
          ? "later"
          : "unspecified";

    const norm = normalizeTurnComparisonKey(cleanSummary);
    const existing = this.customerProblems.find(
      (p) => normalizeTurnComparisonKey(p.problemSummary) === norm
    );

    if (existing) {
      if (cleanContext) {
        existing.customerContext = cleanContext;
      }
      if (mappedTiming !== "unspecified") {
        existing.postTiming = mappedTiming;
      }
      return {
        problemId: existing.id,
        postTiming: existing.postTiming,
        needsTimingQuestion: existing.postTiming === "unspecified",
      };
    }

    this.problemSeq += 1;
    const id = `prob_${this.problemSeq}`;
    this.customerProblems.push({
      id,
      problemSummary: cleanSummary,
      ...(cleanContext ? { customerContext: cleanContext } : {}),
      postTiming: mappedTiming,
    });

    return {
      problemId: id,
      postTiming: mappedTiming,
      needsTimingQuestion: mappedTiming === "unspecified",
    };
  }

  public setCustomerProblemTiming(input: {
    timing: "today" | "later";
    problemId?: string;
  }): {
    ok: boolean;
    problemId?: string;
    timing?: "today" | "later";
    error?: string;
  } {
    const cleanId = input.problemId?.trim();
    const target = cleanId
      ? this.customerProblems.find((p) => p.id === cleanId)
      : this.customerProblems[this.customerProblems.length - 1];

    if (!target) {
      return {
        ok: false,
        error: "No customer problem has been captured yet.",
      };
    }

    target.postTiming = input.timing;
    return {
      ok: true,
      problemId: target.id,
      timing: input.timing,
    };
  }

  public setPostLinkDelivery(sendLinkAfterCall: boolean): {
    sendLinkAfterCall: boolean;
  } {
    this.postLinkPreferenceAsked = true;
    this.sendPostLinkAfterCall = Boolean(sendLinkAfterCall);
    return {
      sendLinkAfterCall: this.sendPostLinkAfterCall,
    };
  }

  public requestDailyCallEnd(
    reason: "checkin_complete" | "caller_explicit_goodbye"
  ): {
    allowHangup: boolean;
    status: "missing_link_offer" | "confirm_first_turn_exit" | "ending_call";
    instruction: string;
  } {
    this.endCallAttempts += 1;

    if (reason === "checkin_complete" && !this.postLinkPreferenceAsked) {
      return {
        allowHangup: false,
        status: "missing_link_offer",
        instruction:
          "Do NOT end the call yet. Briefly ask if they want the post preview link sent after the call (and record their choice with set_post_link_delivery) before calling end_call.",
      };
    }

    if (
      !this.postLinkPreferenceAsked &&
      this.userUtterances.length <= 1 &&
      this.endCallAttempts <= 1
    ) {
      return {
        allowHangup: false,
        status: "confirm_first_turn_exit",
        instruction:
          "Do NOT hang up on the very first turn — phone audio can mishear 'go ahead'. Ask one short sentence to confirm whether they want to go ahead with today's quick check-in or wrap up for now.",
      };
    }

    this.callEndApproved = true;
    return {
      allowHangup: true,
      status: "ending_call",
      instruction:
        "Say one brief, warm goodbye sentence letting them know you'll take care of today's post, then stop speaking.",
    };
  }

  public cancelPendingCallEnd(): void {
    this.callEndApproved = false;
  }

  public isCallEndApproved(): boolean {
    return this.callEndApproved;
  }

  public getCallOutcome(): DailyCallOutcome {
    const userTranscriptText = cleanSpokenTranscript(this.userUtterances).slice(
      0,
      14500
    );
    return {
      ...(this.config.preparedPost?.postId
        ? { preparedPostId: this.config.preparedPost.postId }
        : {}),
      additionNotes: [...this.additionNotes],
      sendPostLinkAfterCall: this.sendPostLinkAfterCall,
      postLinkPreferenceAsked: this.postLinkPreferenceAsked,
      customerProblems: this.customerProblems.map((p) => ({ ...p })),
      ...(userTranscriptText ? { userTranscriptText } : {}),
    };
  }

  public getTurns(): ReadonlyArray<TranscriptTurn> {
    return this.turns;
  }

  public finalizeWebhookEvent(totalDurationSec: number): LiveKitWebhookPayload {
    this.flushPendingSttSegments();

    const maxAllowedSec =
      this.config.mode === "browser_self" ||
      this.config.mode === "onboarding_orb"
        ? BROWSER_INTERVIEW_MAX_DURATION_SECONDS
        : TCPA_CALL_LIMITS.maxCallDurationSeconds;
    const clampedDuration = Math.min(
      Math.max(1, Math.round(totalDurationSec)),
      maxAllowedSec
    );
    const cleanedUserTranscript = cleanSpokenTranscript(
      this.userUtterances
    ).slice(0, 14500);

    if (this.optedOut) {
      return LiveKitWebhookPayloadSchema.parse({
        eventId: `lk_evt_${randomUUID()}`,
        event: "call.spoken_opt_out",
        workspaceId: this.config.workspaceId,
        sessionId: this.config.sessionId,
        roomName: this.config.roomName,
        phoneE164: this.config.phoneE164,
        utterance: this.lastOptOutUtterance ?? "stop calling",
        durationSec: clampedDuration,
        occurredAtIso: new Date().toISOString(),
      });
    }

    if (this.config.mode === "phone_verification") {
      return LiveKitWebhookPayloadSchema.parse({
        eventId: `lk_evt_${randomUUID()}`,
        event: "verification.confirmed",
        workspaceId: this.config.workspaceId,
        sessionId: this.config.sessionId,
        phoneE164: this.config.phoneE164,
        verificationCode: this.config.verificationCode ?? "0000",
        durationSec: Math.min(clampedDuration, 15),
        occurredAtIso: new Date().toISOString(),
      });
    }

    const eventType =
      this.config.mode === "daily_phone_call"
        ? "call.completed"
        : "room.transcript_ready";

    let transcriptText = cleanedUserTranscript;
    if (this.config.mode === "daily_phone_call") {
      if (this.userUtterances.length > 0 && this.turns.length > 0) {
        const speakerLabel =
          extractCasualFirstName(this.config.founderName) || "You";
        const formattedTurns = this.turns
          .map((turn) => {
            const text =
              turn.speaker === "USER"
                ? cleanSingleUtterance(turn.text)
                : turn.text.trim();
            if (!text) return "";
            return `${turn.speaker === "AI" ? "AI" : speakerLabel}: ${text}`;
          })
          .filter(Boolean)
          .join("\n\n");
        transcriptText = (formattedTurns || cleanedUserTranscript).slice(
          0,
          14500
        );
      }

      return LiveKitWebhookPayloadSchema.parse({
        eventId: `lk_evt_${randomUUID()}`,
        event: eventType,
        workspaceId: this.config.workspaceId,
        sessionId: this.config.sessionId,
        roomName: this.config.roomName,
        phoneE164: this.config.phoneE164,
        transcriptText,
        durationSec: clampedDuration,
        occurredAtIso: new Date().toISOString(),
        callOutcome: this.getCallOutcome(),
      });
    }

    return LiveKitWebhookPayloadSchema.parse({
      eventId: `lk_evt_${randomUUID()}`,
      event: eventType,
      workspaceId: this.config.workspaceId,
      sessionId: this.config.sessionId,
      roomName: this.config.roomName,
      phoneE164: this.config.phoneE164,
      transcriptText,
      durationSec: clampedDuration,
      occurredAtIso: new Date().toISOString(),
    });
  }
}

export function createDailyCallAgentTools(
  runtime: VoiceInterviewSessionRuntime,
  options?: {
    includeEndCall?: boolean;
    onEndCallApproved?: (info: {
      reason: "checkin_complete" | "caller_explicit_goodbye";
    }) => Promise<void> | void;
    onEndCallCompleted?: () => Promise<void> | void;
  }
): llm.ToolContextEntry[] {
  const recordDailyPostAddition = llm.tool({
    name: "record_daily_post_addition",
    description:
      "Record an optional update, metric, story detail, or tweak that the user wants added to today's prepared LinkedIn post.",
    parameters: RecordDailyPostAdditionToolSchema,
    execute: async (args) => {
      return runtime.recordDailyPostAddition(args.additionNotes);
    },
  });

  const captureCustomerProblem = llm.tool({
    name: "capture_customer_problem",
    description:
      "Capture a new customer problem, objection, or pain point mentioned by the user. Set postTiming to 'ask_user' unless the user already told you whether they want a post about it today or later.",
    parameters: CaptureCustomerProblemToolSchema,
    execute: async (args) => {
      return runtime.captureCustomerProblem({
        problemSummary: args.problemSummary,
        customerContext: args.customerContext,
        postTiming: args.postTiming,
      });
    },
  });

  const setCustomerProblemTiming = llm.tool({
    name: "set_customer_problem_timing",
    description:
      "Set whether the user wants a LinkedIn post based on a captured customer problem published today or saved for later.",
    parameters: SetCustomerProblemTimingToolSchema,
    execute: async (args) => {
      return runtime.setCustomerProblemTiming({
        timing: args.timing,
        problemId: args.problemId,
      });
    },
  });

  const setPostLinkDelivery = llm.tool({
    name: "set_post_link_delivery",
    description:
      "Record whether the user wants the post preview/edit link sent to them after the call.",
    parameters: SetPostLinkDeliveryToolSchema,
    execute: async (args) => {
      return runtime.setPostLinkDelivery(args.sendLinkAfterCall);
    },
  });

  const tools: llm.ToolContextEntry[] = [
    recordDailyPostAddition,
    captureCustomerProblem,
    setCustomerProblemTiming,
    setPostLinkDelivery,
  ];

  if (options?.includeEndCall ?? true) {
    const endCall = llm.tool({
      name: "end_call",
      description:
        "End the phone call ONLY after confirming today's post plan and recording post-link preference via set_post_link_delivery (reason: 'checkin_complete'), or after the caller clearly confirms they need to go (reason: 'caller_explicit_goodbye'). Never call on an ambiguous first reply or when the caller says 'go ahead'.",
      parameters: EndDailyCallToolSchema,
      execute: async (args) => {
        const res = runtime.requestDailyCallEnd(args.reason);
        if (res.allowHangup) {
          await options?.onEndCallApproved?.({ reason: args.reason });
          await options?.onEndCallCompleted?.();
        }
        return res;
      },
    });
    tools.push(endCall);
  }

  return tools;
}

export function createBrowserInterviewTools(
  runtime: VoiceInterviewSessionRuntime,
  options: {
    interviewStyle: BrowserInterviewStyle;
    onQuestionAdvanced?: (event: {
      questionIndex: number;
      questionText: string;
      coverage: BrowserInterviewCoverage;
    }) => Promise<void> | void;
    onInterviewCompleted?: (event: {
      reason: "all_questions_answered" | "user_finished" | "freestyle_done";
      coverage: BrowserInterviewCoverage;
    }) => Promise<void> | void;
  }
): llm.ToolContextEntry[] {
  const tools: llm.ToolContextEntry[] = [];

  if (options.interviewStyle === "guided_3q") {
    const advanceQuestion = llm.tool({
      name: "advance_question",
      description:
        "Advance the on-screen interview card to Question 2 (nextQuestionIndex: 1) or Question 3 (nextQuestionIndex: 2) immediately after the user finishes answering the current question. Always call this right before asking the next question out loud.",
      parameters: AdvanceInterviewQuestionToolSchema,
      execute: async (args) => {
        const res = runtime.advanceBrowserQuestion({
          nextQuestionIndex: args.nextQuestionIndex,
          realMomentCaptured: args.realMomentCaptured,
          specificDetailCaptured: args.specificDetailCaptured,
          clearTakeawayCaptured: args.clearTakeawayCaptured,
        });
        await options.onQuestionAdvanced?.({
          questionIndex: res.questionIndex,
          questionText: res.nextQuestionText,
          coverage: res.coverage,
        });
        return {
          ok: true,
          questionNumber: res.questionNumber,
          nextQuestionText: res.nextQuestionText,
          instruction: `Now react briefly in one short sentence and ask Question ${res.questionNumber}: "${res.nextQuestionText}"`,
        };
      },
    });
    tools.push(advanceQuestion);
  }

  const completeInterview = llm.tool({
    name: "complete_interview",
    description:
      "Signal that the voice interview is finished so the UI immediately stops recording and wraps up into 3 LinkedIn post drafts. Call this right after the user finishes Question 3, finishes a freestyle monologue, or says they are done.",
    parameters: CompleteBrowserInterviewToolSchema,
    execute: async (args) => {
      const res = runtime.markBrowserInterviewCompleted({
        reason: args.reason,
        realMomentCaptured: args.realMomentCaptured,
        specificDetailCaptured: args.specificDetailCaptured,
        clearTakeawayCaptured: args.clearTakeawayCaptured,
      });
      await options.onInterviewCompleted?.({
        reason: res.reason,
        coverage: res.coverage,
      });
      return {
        ok: true,
        status: "wrapping_up",
        instruction:
          "Say one short, warm closing sentence letting them know you're wrapping up their 3 LinkedIn drafts now, then stop asking questions.",
      };
    },
  });
  tools.push(completeInterview);

  return tools;
}

export type { BrowserInterviewControlEvent, BrowserInterviewCoverage, BrowserInterviewStyle };

export const VOICE_AGENT_RUNTIME_MODEL = GEMINI_MODELS.liveVoice;
