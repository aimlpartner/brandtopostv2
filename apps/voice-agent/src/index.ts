import { createHmac, randomUUID } from "node:crypto";
import { GEMINI_MODELS, TCPA_CALL_LIMITS } from "@brandtopost/config";
import {
  CaptureCustomerProblemToolSchema,
  type CapturedCustomerProblem,
  type DailyCallOutcome,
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
import { beta, llm } from "@livekit/agents";

const logger = createLogger("apps/voice-agent");

export type VoiceAgentSessionMode =
  | "onboarding_orb"
  | "browser_self"
  | "daily_phone_call"
  | "phone_verification";

export interface VoiceInterviewConfig {
  workspaceId: string;
  sessionId?: string;
  roomName?: string;
  founderName: string;
  mode: VoiceAgentSessionMode;
  phoneE164?: string;
  verificationCode?: string;
  questions?: string[];
  webhookUrl?: string;
  preparedPost?: PreparedDailyPostContext;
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
  return rawTopic
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.:;]+$/, "")
    .slice(0, 140);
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
      ? `Hey ${firstName}, it's your BrandToPost AI assistant calling with a quick daily LinkedIn check-in.`
      : `Hey there, it's your BrandToPost AI assistant calling with a quick daily LinkedIn check-in.`;

    if (config.preparedPost) {
      const timeClause = config.preparedPost.publishTimeLabel
        ? ` for ${config.preparedPost.publishTimeLabel}`
        : "";
      const spokenTopic = cleanTopicForSpeech(config.preparedPost.topic);
      return `${intro} I've got today's post lined up${timeClause} — it's about ${spokenTopic}. Is there anything new from your day you want to fold in, or does that sound good as is?`;
    }

    return `${intro} I'm putting together today's LinkedIn post for you. Did anything new come up today — like a customer problem or quick update you'd want included — or would you rather keep today light?`;
  }

  if (config.mode === "browser_self") {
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
      "- If the user didn't catch something or asks what you're calling about ('who is this?', 'what post?', 'can you clarify?'), give a clear, simple 1-sentence answer about BrandToPost and today's post without repeating canned boilerplate.",
      "",
      postContextLines,
      "",
      "How to handle this call:",
      "1. Clear purpose, zero pressure: Tell them what post you have lined up for today and ask casually if there's anything new from their day to include. Any extra input is completely optional — if they say it sounds good as is or have nothing to add, do NOT interrogate them or force follow-up questions.",
      "2. Optional updates to today's post: If they share an update, metric, quote, or angle to add to today's post, call `record_daily_post_addition` right away and acknowledge it briefly. Only ask a quick clarifying question if something they said was genuinely ambiguous or cut off.",
      "3. New customer problems: If they mention a new customer problem, objection, or pain point they ran into, immediately call `capture_customer_problem`. Unless they already explicitly said whether they want a post about it today or later, ask casually whether they want a post based on that problem today or saved for later — then call `set_customer_problem_timing` once they answer.",
      "4. Post link offer before wrapping up: Before ending the call, casually offer to send them the link to review or tweak the post after the call (unless they already asked for or declined it), and record their preference by calling `set_post_link_delivery`.",
      "5. Clean wrap-up: Once you've confirmed what to do for today's post and whether to send the link, call `end_call` to say a brief, warm goodbye and hang up cleanly.",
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

  const questionsList =
    config.questions && config.questions.length > 0
      ? config.questions.map((q, idx) => `${idx + 1}. ${q}`).join("\n")
      : DEFAULT_INTERVIEW_QUESTIONS.map((q, idx) => `${idx + 1}. ${q}`).join(
          "\n"
        );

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
}): {
  shouldTerminateImmediately: boolean;
  optedOut: boolean;
  reason?: string;
} {
  if (detectSpokenOptOut(input.utterance)) {
    logger.info("User requested spoken TCPA opt-out; terminating immediately");
    return {
      shouldTerminateImmediately: true,
      optedOut: true,
      reason: "SPOKEN_OPT_OUT",
    };
  }

  if (input.elapsedSeconds >= TCPA_CALL_LIMITS.maxCallDurationSeconds) {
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
  private problemSeq = 0;
  private questionIdx = 0;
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

    const clampedDuration = Math.min(
      Math.max(1, Math.round(totalDurationSec)),
      TCPA_CALL_LIMITS.maxCallDurationSeconds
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
    tools.push(
      beta.createEndCallTool({
        deleteRoom: true,
        ignoreOnEnter: true,
        endInstructions:
          "Say a brief, warm goodbye and let them know you'll take care of the post.",
        onToolCompleted: options?.onEndCallCompleted,
      })
    );
  }

  return tools;
}

export const VOICE_AGENT_RUNTIME_MODEL = GEMINI_MODELS.liveVoice;
