import { createHmac, randomUUID } from "node:crypto";
import { GEMINI_MODELS, TCPA_CALL_LIMITS } from "@brandtopost/config";
import {
  LiveKitWebhookPayloadSchema,
  type LiveKitWebhookPayload,
} from "@brandtopost/contracts";
import { detectSpokenOptOut } from "@brandtopost/core";
import { createLogger } from "@brandtopost/observability";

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
}

const VALID_VOICE_MODES: ReadonlySet<VoiceAgentSessionMode> = new Set([
  "onboarding_orb",
  "browser_self",
  "daily_phone_call",
  "phone_verification",
]);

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
  "What happened on a customer or team call this week that surprised you?",
  "What was the exact number, quote, or turning point that stood out?",
  "What lesson would you tell another builder who hits that exact moment?",
];

export function buildMandatoryAiDisclosureGreeting(
  config: VoiceInterviewConfig
): string {
  if (config.mode === "phone_verification") {
    const digits = (config.verificationCode ?? "0000").split("").join(" - ");
    return `Hi ${config.founderName}, this is the automated BrandToPost verification assistant. Your 4-digit US phone verification code is ${digits}. Again, ${digits}.`;
  }

  if (config.mode === "daily_phone_call") {
    const firstQuestion =
      config.questions?.[0] ?? "What happened this week that surprised you?";
    return `Hi ${config.founderName}, this is your automated BrandToPost AI Ghostwriter calling for your 2-minute LinkedIn interview. Say "stop calling" anytime to opt out. ${firstQuestion}`;
  }

  if (config.mode === "browser_self") {
    return (
      config.questions?.[0] ??
      DEFAULT_INTERVIEW_QUESTIONS[0] ??
      "What happened this week that surprised you?"
    );
  }

  return `Hi ${config.founderName}, I am your BrandToPost AI Ghostwriter. Share one real story or lesson in 25 seconds and I will ask one quick follow-up.`;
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

export function cleanSpokenTranscript(utterances: ReadonlyArray<string>): string {
  return utterances
    .map((line) =>
      line
        .replace(/\b(um+|uh+|erm+|you know,|like,\s*i mean)\b/gi, "")
        .replace(/\s{2,}/g, " ")
        .trim()
    )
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
        "Understood. I have stopped this call and removed your number from future automated calls. Goodbye.";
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
      this.userUtterances.push(trimmed);
      this.turns.push({
        speaker: "USER",
        text: trimmed,
        atSec: input.elapsedSeconds,
      });
    }

    const coverage = analyzeStoryCoverage(this.userUtterances);

    if (
      guard.shouldTerminateImmediately ||
      this.config.mode === "phone_verification" ||
      this.questionIdx >= this.questions.length - 1
    ) {
      this.terminated = true;
      const wrapUp =
        this.config.mode === "phone_verification"
          ? "Phone verified. Thank you."
          : "Got it. Turning your words into clean LinkedIn drafts now.";
      this.turns.push({
        speaker: "AI",
        text: wrapUp,
        atSec: input.elapsedSeconds,
      });
      return {
        terminated: true,
        optedOut: false,
        reason: guard.reason ?? "INTERVIEW_COMPLETE",
        nextAiPrompt: wrapUp,
        questionIndex: this.questionIdx,
        coverage,
      };
    }

    this.questionIdx += 1;
    const nextQuestion =
      this.questions[this.questionIdx] ??
      "What is the single takeaway readers should remember?";
    this.turns.push({
      speaker: "AI",
      text: nextQuestion,
      atSec: input.elapsedSeconds,
    });

    return {
      terminated: false,
      optedOut: false,
      nextAiPrompt: nextQuestion,
      questionIndex: this.questionIdx,
      coverage,
    };
  }

  public getTurns(): ReadonlyArray<TranscriptTurn> {
    return this.turns;
  }

  public finalizeWebhookEvent(totalDurationSec: number): LiveKitWebhookPayload {
    const clampedDuration = Math.min(
      Math.max(1, Math.round(totalDurationSec)),
      TCPA_CALL_LIMITS.maxCallDurationSeconds
    );
    const cleanedTranscript = cleanSpokenTranscript(this.userUtterances);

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

    return LiveKitWebhookPayloadSchema.parse({
      eventId: `lk_evt_${randomUUID()}`,
      event: eventType,
      workspaceId: this.config.workspaceId,
      sessionId: this.config.sessionId,
      roomName: this.config.roomName,
      phoneE164: this.config.phoneE164,
      transcriptText: cleanedTranscript,
      durationSec: clampedDuration,
      occurredAtIso: new Date().toISOString(),
    });
  }
}

export const VOICE_AGENT_RUNTIME_MODEL = GEMINI_MODELS.liveVoice;
