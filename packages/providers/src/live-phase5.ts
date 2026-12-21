import { createHash, createHmac, randomUUID } from "node:crypto";
import {
  estimateGeminiTokenCostMicros,
  GEMINI_MODELS,
  getEnv,
  VENDOR_UNIT_COST_MICROS,
} from "@brandtopost/config";
import {
  getUsPhoneValidationError,
  type PreparedDailyPostContext,
} from "@brandtopost/contracts";
import { createLogger, recordAiCallMetric } from "@brandtopost/observability";
import { classifyHttpStatus, ProviderError, withTimeoutAndRetry } from "./errors";
import type {
  AsyncTranscriberPort,
  EmailSenderPort,
  ObjectStoragePort,
  TransactionalEmailInput,
  VoiceAgentPort,
} from "./ports";

const phase5Logger = createLogger("packages/providers:live-phase5");

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function sha256Hex(payload: string | Buffer): string {
  return createHash("sha256").update(payload).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

export interface LiveKitServerTokenInput {
  apiKey: string;
  apiSecret: string;
  identity?: string;
  roomName?: string;
  ttlSec?: number;
  video?: Record<string, unknown>;
  sip?: { admin?: boolean; call?: boolean };
  agent?: boolean;
  metadataJson?: string;
}

export function signLiveKitServerToken(input: LiveKitServerTokenInput): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = input.ttlSec ?? 300;
  const header = { alg: "HS256", typ: "JWT" };
  const payload: Record<string, unknown> = {
    iss: input.apiKey,
    sub: input.identity ?? "btp_server",
    nbf: nowSec - 5,
    exp: nowSec + ttlSec,
    jti: randomUUID(),
    ...(input.metadataJson !== undefined ? { metadata: input.metadataJson } : {}),
    ...(input.video
      ? {
          video: {
            ...(input.roomName ? { room: input.roomName } : {}),
            ...input.video,
          },
        }
      : {}),
    ...(input.sip ? { sip: input.sip } : {}),
    ...(input.agent !== undefined ? { agent: input.agent } : {}),
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const sig = createHmac("sha256", input.apiSecret)
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${sig}`;
}

export function signLiveKitRoomToken(input: {
  apiKey: string;
  apiSecret: string;
  roomName: string;
  identity: string;
  metadataJson: string;
  ttlSec?: number;
}): string {
  return signLiveKitServerToken({
    apiKey: input.apiKey,
    apiSecret: input.apiSecret,
    identity: input.identity,
    roomName: input.roomName,
    metadataJson: input.metadataJson,
    ttlSec: input.ttlSec ?? 900,
    video: {
      roomJoin: true,
      room: input.roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    },
  });
}

function toHttpLiveKitHost(wsOrHttpUrl: string): string {
  return wsOrHttpUrl
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://")
    .replace(/\/$/, "");
}

const PLACEHOLDER_TRUNK_REGEX =
  /placeholder|changeme|replace|your[_-]?trunk|xxx|dummy|fake|demo|test/i;
const VALID_TRUNK_ID_REGEX = /^ST_[A-Za-z0-9_-]{6,}$/;

export function isPlaceholderLiveKitSipTrunkId(
  raw: string | undefined
): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_TRUNK_REGEX.test(trimmed)) return true;
  return !VALID_TRUNK_ID_REGEX.test(trimmed);
}

export interface LiveKitSipConfigStatus {
  configured: boolean;
  issueCode?:
    | "CREDENTIALS_MISSING"
    | "TRUNK_MISSING"
    | "TRUNK_PLACEHOLDER"
    | "TRUNK_INVALID_FORMAT"
    | "TRUNK_NOT_FOUND"
    | "TRUNK_AUTH_MISSING"
    | "TRUNK_NUMBERS_MISSING"
    | "TRUNK_CHECK_FAILED";
  message?: string;
  agentNameConfigured: boolean;
  trunkName?: string;
  trunkAddress?: string;
  callerIdNumbers?: string[];
  authConfigured?: boolean;
}

export function getLiveKitSipConfigStatus(): LiveKitSipConfigStatus {
  const env = getEnv();
  const wsUrl = (env.LIVEKIT_URL ?? "").trim();
  const apiKey = (env.LIVEKIT_API_KEY ?? "").trim();
  const apiSecret = (env.LIVEKIT_API_SECRET ?? "").trim();
  const trunkId = (env.LIVEKIT_US_SIP_TRUNK_ID ?? "").trim();
  const agentNameConfigured = Boolean((env.LIVEKIT_AGENT_NAME ?? "").trim());

  if (!wsUrl || !apiKey || !apiSecret) {
    return {
      configured: false,
      issueCode: "CREDENTIALS_MISSING",
      message:
        "LiveKit URL, API key, or API secret is missing. Configure LiveKit Cloud credentials to place calls.",
      agentNameConfigured,
    };
  }

  if (!trunkId) {
    return {
      configured: false,
      issueCode: "TRUNK_MISSING",
      message:
        "LIVEKIT_US_SIP_TRUNK_ID is missing. Create a US outbound SIP trunk in LiveKit Cloud and set LIVEKIT_US_SIP_TRUNK_ID=ST_... in your environment variables.",
      agentNameConfigured,
    };
  }

  if (PLACEHOLDER_TRUNK_REGEX.test(trunkId)) {
    return {
      configured: false,
      issueCode: "TRUNK_PLACEHOLDER",
      message:
        "LiveKit outbound US SIP trunk is still set to a placeholder. Create an outbound SIP trunk in LiveKit Cloud (connected to Twilio, Telnyx, or Plivo) and set LIVEKIT_US_SIP_TRUNK_ID=ST_... in your environment variables.",
      agentNameConfigured,
    };
  }

  if (!VALID_TRUNK_ID_REGEX.test(trunkId)) {
    return {
      configured: false,
      issueCode: "TRUNK_INVALID_FORMAT",
      message:
        "LIVEKIT_US_SIP_TRUNK_ID must be a valid LiveKit outbound trunk ID starting with ST_.",
      agentNameConfigured,
    };
  }

  return {
    configured: true,
    agentNameConfigured,
  };
}

interface LiveKitOutboundTrunkItem {
  sip_trunk_id?: string;
  name?: string;
  address?: string;
  numbers?: string[];
  auth_username?: string;
  auth_password?: string;
}

export async function inspectLiveKitSipTrunkHealth(): Promise<LiveKitSipConfigStatus> {
  const base = getLiveKitSipConfigStatus();
  if (!base.configured) {
    return base;
  }

  const env = getEnv();
  const wsUrl = (env.LIVEKIT_URL ?? "").trim();
  const apiKey = (env.LIVEKIT_API_KEY ?? "").trim();
  const apiSecret = (env.LIVEKIT_API_SECRET ?? "").trim();
  const trunkId = (env.LIVEKIT_US_SIP_TRUNK_ID ?? "").trim();
  const host = toHttpLiveKitHost(wsUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const jwt = signLiveKitServerToken({
      apiKey,
      apiSecret,
      identity: "btp_sip_inspector",
      ttlSec: 60,
      sip: { admin: true },
    });

    const res = await fetch(`${host}/twirp/livekit.SIP/ListSIPOutboundTrunk`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwt}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ trunk_ids: [trunkId] }),
      signal: controller.signal,
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        return {
          configured: false,
          issueCode: "CREDENTIALS_MISSING",
          message:
            "LiveKit API credentials were rejected while checking SIP trunk health.",
          agentNameConfigured: base.agentNameConfigured,
        };
      }
      return {
        ...base,
        issueCode: "TRUNK_CHECK_FAILED",
      };
    }

    const json = (await res.json()) as {
      items?: LiveKitOutboundTrunkItem[];
    };
    const items = Array.isArray(json.items) ? json.items : [];
    const item = items.find((t) => t.sip_trunk_id === trunkId) ?? items[0];

    if (!item) {
      return {
        configured: false,
        issueCode: "TRUNK_NOT_FOUND",
        message: `LiveKit outbound SIP trunk ${trunkId} was not found on your LiveKit Cloud project. Verify LIVEKIT_US_SIP_TRUNK_ID.`,
        agentNameConfigured: base.agentNameConfigured,
      };
    }

    const trunkName = item.name?.trim() || undefined;
    const trunkAddress = item.address?.trim() || undefined;
    const numbers = Array.isArray(item.numbers)
      ? item.numbers.map((n) => n.trim()).filter(Boolean)
      : [];
    const hasAuthUsername = Boolean(item.auth_username?.trim());
    const hasAuthPassword = Boolean(item.auth_password?.trim());
    const authConfigured = hasAuthUsername && hasAuthPassword;

    if (numbers.length === 0) {
      return {
        configured: false,
        issueCode: "TRUNK_NUMBERS_MISSING",
        trunkName,
        trunkAddress,
        callerIdNumbers: [],
        authConfigured,
        message: `Outbound SIP trunk ${trunkId} (${trunkName || "unnamed"}) has no US (+1) caller ID phone number in its numbers list.`,
        agentNameConfigured: base.agentNameConfigured,
      };
    }

    if (!authConfigured) {
      return {
        configured: false,
        issueCode: "TRUNK_AUTH_MISSING",
        trunkName,
        trunkAddress,
        callerIdNumbers: numbers,
        authConfigured: false,
        message: `Outbound SIP trunk ${trunkId} (${trunkName || "SIP trunk"} -> ${trunkAddress || "carrier"}) has no SIP auth_username / auth_password configured. LiveKit Cloud uses dynamic outbound IPs, so Plivo Zentrunk and most carriers reject unauthenticated calls (SIP 403/407). Add your carrier SIP Credential List username and password to this trunk in LiveKit Cloud or run pnpm --filter @brandtopost/voice-agent sip:configure.`,
        agentNameConfigured: base.agentNameConfigured,
      };
    }

    return {
      configured: true,
      trunkName,
      trunkAddress,
      callerIdNumbers: numbers,
      authConfigured: true,
      agentNameConfigured: base.agentNameConfigured,
    };
  } catch {
    return {
      ...base,
      issueCode: "TRUNK_CHECK_FAILED",
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseLiveKitTwirpError(status: number, rawBody: string): ProviderError {
  let twirpCode = "";
  let twirpMsg = "";
  let sipStatusCode: string | number | undefined;
  let sipStatusText = "";

  try {
    const parsed = JSON.parse(rawBody) as {
      code?: unknown;
      msg?: unknown;
      meta?: Record<string, unknown>;
    };
    if (typeof parsed.code === "string") {
      twirpCode = parsed.code.trim().toLowerCase();
    }
    if (typeof parsed.msg === "string") {
      twirpMsg = parsed.msg.trim();
    }
    if (parsed.meta && typeof parsed.meta === "object") {
      const codeVal = parsed.meta.sip_status_code;
      if (typeof codeVal === "number" || typeof codeVal === "string") {
        sipStatusCode = codeVal;
      }
      if (typeof parsed.meta.sip_status === "string") {
        sipStatusText = parsed.meta.sip_status.trim();
      }
    }
  } catch {
    const cleanText = rawBody.replace(/\s+/g, " ").trim().slice(0, 180);
    if (cleanText && !cleanText.startsWith("<")) {
      twirpMsg = cleanText;
    }
  }

  const sipDetail =
    sipStatusCode !== undefined
      ? ` (SIP ${sipStatusCode}${sipStatusText ? ` ${sipStatusText}` : ""})`
      : sipStatusText
        ? ` (${sipStatusText})`
        : "";
  const combinedDetail = twirpMsg
    ? `${twirpMsg}${sipDetail}`
    : `HTTP ${status}${sipDetail}`;

  if (
    status === 401 ||
    status === 403 ||
    twirpCode === "unauthenticated" ||
    twirpCode === "permission_denied"
  ) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_AUTH_FAILED",
      message: `LiveKit SIP authorization failed: ${combinedDetail}`,
      retryable: false,
    });
  }

  if (status === 404 || twirpCode === "not_found") {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_TRUNK_NOT_FOUND",
      message: `LiveKit outbound SIP trunk was not found (${combinedDetail}). Verify LIVEKIT_US_SIP_TRUNK_ID in LiveKit Cloud.`,
      retryable: false,
    });
  }

  if (status === 429 || twirpCode === "resource_exhausted") {
    return new ProviderError({
      category: "QUOTA",
      code: "LIVEKIT_SIP_RATE_LIMITED",
      message: `LiveKit SIP rate limit exceeded: ${combinedDetail}`,
      retryable: true,
      retryAfterMs: 2000,
    });
  }

  const sipCodeNum =
    sipStatusCode !== undefined ? Number(sipStatusCode) : Number.NaN;

  if (sipCodeNum === 403 || sipCodeNum === 407) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_CARRIER_AUTH_FAILED",
      message: `SIP carrier rejected call authentication (${combinedDetail}). Verify Plivo Zentrunk Credential List (auth_username / auth_password) on your LiveKit outbound SIP trunk and check US Geo-Permissions & Caller ID.`,
      retryable: false,
    });
  }

  if (sipCodeNum === 486 || sipCodeNum === 600) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_BUSY",
      message: `Recipient line is busy (${combinedDetail}). Try again in a moment.`,
      retryable: false,
    });
  }

  if (sipCodeNum === 603) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_DECLINED",
      message: `Call was declined on the recipient's phone (${combinedDetail}).`,
      retryable: false,
    });
  }

  if (
    sipCodeNum === 480 ||
    sipCodeNum === 408 ||
    twirpCode === "deadline_exceeded"
  ) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_NO_ANSWER",
      message: `Call rang or timed out without being answered (${combinedDetail}). Make sure the recipient can pick up.`,
      retryable: false,
    });
  }

  if (sipCodeNum === 484) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_INVALID_NUMBER",
      message: `SIP carrier rejected the destination phone format (${combinedDetail}).`,
      retryable: false,
    });
  }

  if (
    status === 400 ||
    status === 409 ||
    status === 412 ||
    status === 422 ||
    twirpCode === "invalid_argument" ||
    twirpCode === "failed_precondition" ||
    sipStatusCode !== undefined
  ) {
    return new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "LIVEKIT_SIP_CALL_REJECTED",
      message: `LiveKit SIP rejected call: ${combinedDetail}`,
      retryable: false,
    });
  }

  if (status >= 500 || status === 408) {
    return new ProviderError({
      category: "TRANSIENT",
      code: `LIVEKIT_SIP_UPSTREAM_${status}`,
      message: `LiveKit SIP temporary failure: ${combinedDetail}`,
      retryable: true,
    });
  }

  return new ProviderError({
    category: "PERMANENT",
    code: `LIVEKIT_SIP_BAD_REQUEST_${status}`,
    message: `LiveKit SIP error: ${combinedDetail}`,
    retryable: false,
  });
}

export class LiveKitVoiceAgentAdapter implements VoiceAgentPort {
  private get credentials() {
    const env = getEnv();
    return {
      wsUrl: env.LIVEKIT_URL ?? "",
      apiKey: env.LIVEKIT_API_KEY ?? "",
      apiSecret: env.LIVEKIT_API_SECRET ?? "",
      sipTrunkId: env.LIVEKIT_US_SIP_TRUNK_ID ?? "",
      agentName: (env.LIVEKIT_AGENT_NAME ?? "").trim(),
      appUrl: env.NEXT_PUBLIC_APP_URL,
    };
  }

  async createWebCallToken(input: {
    workspaceId: string;
    sessionKind: "onboarding" | "studio";
    contextSummary: string;
    founderName?: string;
    questions?: string[];
    sessionId?: string;
    promptId?: string;
    interviewStyle?: "guided_3q" | "freestyle";
  }) {
    const creds = this.credentials;
    if (!creds.wsUrl || !creds.apiKey || !creds.apiSecret) {
      throw new ProviderError({
        category: "PERMANENT",
        code: "LIVEKIT_CREDENTIALS_MISSING",
        message: "LiveKit URL/API credentials are not configured",
        retryable: false,
      });
    }

    const mode =
      input.sessionKind === "onboarding" ? "onboarding_orb" : "browser_self";
    const roomName = `btp_${input.sessionKind}_${input.workspaceId.slice(0, 8)}_${Date.now()}`;
    const metadataJson = JSON.stringify({
      mode,
      workspaceId: input.workspaceId,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      roomName,
      founderName: input.founderName?.trim() || "Founder",
      ...(input.questions && input.questions.length > 0
        ? { questions: input.questions }
        : {}),
      ...(input.promptId ? { promptId: input.promptId } : {}),
      ...(input.interviewStyle ? { interviewStyle: input.interviewStyle } : {}),
      sessionKind: input.sessionKind,
      model: GEMINI_MODELS.liveVoice,
      contextSummary: input.contextSummary,
    });

    const host = toHttpLiveKitHost(creds.wsUrl);
    const shortTimeoutSignal = () => AbortSignal.timeout(5000);

    // Best-effort room pre-creation so agent workers can read room metadata immediately
    try {
      const roomJwt = signLiveKitServerToken({
        apiKey: creds.apiKey,
        apiSecret: creds.apiSecret,
        identity: "btp_web_room_creator",
        roomName,
        ttlSec: 120,
        video: { roomCreate: true, roomAdmin: true, room: roomName },
      });
      await fetch(`${host}/twirp/livekit.RoomService/CreateRoom`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${roomJwt}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: roomName,
          empty_timeout: 120,
          max_participants: 4,
          metadata: metadataJson,
        }),
        signal: shortTimeoutSignal(),
      });
    } catch {
      // Non-fatal: participant join creates the room if needed
    }

    if (creds.agentName) {
      try {
        const dispatchJwt = signLiveKitServerToken({
          apiKey: creds.apiKey,
          apiSecret: creds.apiSecret,
          identity: "btp_web_agent_dispatcher",
          roomName,
          ttlSec: 120,
          video: { roomAdmin: true, room: roomName },
        });
        const dispatchRes = await fetch(
          `${host}/twirp/livekit.AgentDispatchService/CreateDispatch`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${dispatchJwt}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              room: roomName,
              agent_name: creds.agentName,
              metadata: metadataJson,
            }),
            signal: shortTimeoutSignal(),
          }
        );
        if (!dispatchRes.ok) {
          const errText = await dispatchRes.text().catch(() => "");
          phase5Logger.warn(
            { roomName, status: dispatchRes.status, errText: errText.slice(0, 180) },
            "LiveKit web agent dispatch returned non-2xx"
          );
        }
      } catch (err) {
        phase5Logger.warn(
          { roomName, err },
          "LiveKit web agent dispatch failed; continuing with participant token"
        );
      }
    }

    const participantToken = signLiveKitRoomToken({
      apiKey: creds.apiKey,
      apiSecret: creds.apiSecret,
      roomName,
      identity: `user_${input.workspaceId.slice(0, 8)}`,
      metadataJson,
      ttlSec: 900,
    });

    return {
      roomName,
      participantToken,
      wsUrl: creds.wsUrl,
    };
  }

  async dispatchOutboundUsCall(
    input: {
      phoneE164: string;
      callAttemptId: string;
      contextSummary: string;
      workspaceId?: string;
      founderName?: string;
      mode?: "daily_phone_call" | "phone_verification";
      verificationCode?: string;
      preparedPost?: PreparedDailyPostContext;
    },
    idempotencyKey: string
  ) {
    const phoneErr = getUsPhoneValidationError(input.phoneE164);
    if (phoneErr) {
      throw new ProviderError({
        category: "USER_ACTION_REQUIRED",
        code: "NON_US_PHONE_BLOCKED",
        message: phoneErr,
        retryable: false,
      });
    }

    const sipStatus = getLiveKitSipConfigStatus();
    if (!sipStatus.configured) {
      throw new ProviderError({
        category: "USER_ACTION_REQUIRED",
        code: "LIVEKIT_SIP_TRUNK_NOT_CONFIGURED",
        message:
          sipStatus.message ??
          "LiveKit outbound US SIP trunk is not configured.",
        retryable: false,
      });
    }

    const creds = this.credentials;
    const roomName = `btp_sip_${input.callAttemptId}`;
    const roomMetadata = JSON.stringify({
      mode: input.mode ?? "daily_phone_call",
      workspaceId: input.workspaceId ?? "",
      sessionId: input.callAttemptId,
      callAttemptId: input.callAttemptId,
      roomName,
      phoneE164: input.phoneE164,
      founderName: input.founderName ?? "Founder",
      ...(input.verificationCode
        ? { verificationCode: input.verificationCode }
        : {}),
      ...(input.preparedPost ? { preparedPost: input.preparedPost } : {}),
      model: GEMINI_MODELS.liveVoice,
      contextSummary: input.contextSummary,
      webhookUrl: `${creds.appUrl.replace(/\/$/, "")}/api/webhooks/livekit`,
    });

    const startedAt = Date.now();
    try {
      const dispatched = await withTimeoutAndRetry(
      async (signal) => {
        const host = toHttpLiveKitHost(creds.wsUrl);

        // Best-effort room pre-creation so agent workers can read room metadata immediately
        try {
          const roomJwt = signLiveKitServerToken({
            apiKey: creds.apiKey,
            apiSecret: creds.apiSecret,
            identity: "btp_room_creator",
            roomName,
            ttlSec: 120,
            video: { roomCreate: true, roomAdmin: true, room: roomName },
          });
          await fetch(`${host}/twirp/livekit.RoomService/CreateRoom`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${roomJwt}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              name: roomName,
              empty_timeout: 120,
              max_participants: 4,
              metadata: roomMetadata,
            }),
            signal,
          });
        } catch {
          // Non-fatal: CreateSIPParticipant creates the room automatically if needed
        }

        if (creds.agentName) {
          const dispatchJwt = signLiveKitServerToken({
            apiKey: creds.apiKey,
            apiSecret: creds.apiSecret,
            identity: "btp_agent_dispatcher",
            roomName,
            ttlSec: 120,
            video: { roomAdmin: true, room: roomName },
          });
          const dispatchRes = await fetch(
            `${host}/twirp/livekit.AgentDispatchService/CreateDispatch`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${dispatchJwt}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                room: roomName,
                agent_name: creds.agentName,
                metadata: roomMetadata,
              }),
              signal,
            }
          );
          if (!dispatchRes.ok) {
            const errText = await dispatchRes.text().catch(() => "");
            throw parseLiveKitTwirpError(dispatchRes.status, errText);
          }
        }

        const sipCallJwt = signLiveKitServerToken({
          apiKey: creds.apiKey,
          apiSecret: creds.apiSecret,
          identity: "btp_sip_dispatcher",
          roomName,
          ttlSec: 300,
          video: { roomJoin: true, roomAdmin: true, room: roomName },
          sip: { call: true },
        });

        const res = await fetch(
          `${host}/twirp/livekit.SIP/CreateSIPParticipant`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${sipCallJwt}`,
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              sip_trunk_id: creds.sipTrunkId.trim(),
              sip_call_to: input.phoneE164,
              room_name: roomName,
              participant_identity: `phone_${input.callAttemptId.slice(0, 8)}`,
              participant_name: "Founder US Phone",
              participant_metadata: roomMetadata,
              wait_until_answered: true,
              ringing_timeout: "30s",
              max_call_duration:
                input.mode === "phone_verification" ? "60s" : "180s",
              play_dialtone: false,
              krisp_enabled: false,
            }),
            signal,
          }
        );

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          throw parseLiveKitTwirpError(res.status, errText);
        }

        const json = (await res.json()) as {
          sip_call_id?: string;
          participant_id?: string;
        };
        const livekitCallId = json.sip_call_id ?? json.participant_id;
        if (!livekitCallId) {
          throw new ProviderError({
            category: "PERMANENT",
            code: "LIVEKIT_INVALID_SIP_RESPONSE",
            message: "LiveKit SIP did not return sip_call_id",
            retryable: false,
          });
        }
        return { livekitCallId };
      },
      {
        operationName: "livekit_dispatch_us_sip_call",
        timeoutMs: 45_000,
        maxRetries: 0,
      }
    );
      recordAiCallMetric({
        workspaceId: input.workspaceId ?? null,
        task: "livekit_outbound_call",
        model: "livekit-us-sip",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: VENDOR_UNIT_COST_MICROS.livekitOutboundPerMinute,
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return dispatched;
    } catch (err) {
      recordAiCallMetric({
        workspaceId: input.workspaceId ?? null,
        task: "livekit_outbound_call",
        model: "livekit-us-sip",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "LIVEKIT_SIP_ERROR",
      });
      throw err;
    }
  }

  async dispatchVerificationCall(
    input: {
      phoneE164: string;
      code: string;
      workspaceId?: string;
      founderName?: string;
    },
    idempotencyKey: string
  ) {
    const attemptSeed = sha256Hex(`verify:${idempotencyKey}`);
    const syntheticUuid = `${attemptSeed.slice(0, 8)}-${attemptSeed.slice(8, 12)}-4${attemptSeed.slice(13, 16)}-a${attemptSeed.slice(17, 20)}-${attemptSeed.slice(20, 32)}`;
    return this.dispatchOutboundUsCall(
      {
        phoneE164: input.phoneE164,
        callAttemptId: syntheticUuid,
        workspaceId: input.workspaceId,
        founderName: input.founderName,
        mode: "phone_verification",
        verificationCode: input.code,
        contextSummary: `10-second BrandToPost US phone verification code: ${input.code}`,
      },
      idempotencyKey
    );
  }
}

function normalizeAudioMimeType(rawMime: string | null | undefined, urlHint?: string): string {
  const base = (rawMime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (base.startsWith("audio/")) {
    return base;
  }
  if (base === "video/webm") {
    return "audio/webm";
  }
  const lowerUrl = (urlHint ?? "").toLowerCase();
  if (lowerUrl.includes(".mp4") || lowerUrl.includes(".m4a")) return "audio/mp4";
  if (lowerUrl.includes(".wav")) return "audio/wav";
  if (lowerUrl.includes(".mp3")) return "audio/mpeg";
  if (lowerUrl.includes(".ogg")) return "audio/ogg";
  return "audio/webm";
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    promptTokensDetails?: Array<{
      modality?: string;
      tokenCount?: number;
    }>;
  };
}

async function callGeminiAudioTranscribeModel(input: {
  apiKey: string;
  model: string;
  audioBuffer: Buffer;
  mimeType: string;
  promptText?: string;
  signal: AbortSignal;
}): Promise<{
  text: string;
  durationSec: number;
  wordsCount: number;
  promptTokens: number;
  outputTokens: number;
}> {
  const INLINE_LIMIT_BYTES = 18 * 1024 * 1024;
  let audioPart:
    | { inlineData: { mimeType: string; data: string } }
    | { fileData: { fileUri: string; mimeType: string } };

  if (input.audioBuffer.byteLength <= INLINE_LIMIT_BYTES) {
    audioPart = {
      inlineData: {
        mimeType: input.mimeType,
        data: input.audioBuffer.toString("base64"),
      },
    };
  } else {
    const uploadRes = await fetch(
      "https://generativelanguage.googleapis.com/upload/v1beta/files",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": input.apiKey,
          "Content-Type": input.mimeType,
        },
        body: new Uint8Array(input.audioBuffer),
        signal: input.signal,
      }
    );
    if (!uploadRes.ok) {
      throw classifyHttpStatus(uploadRes.status, "gemini_files_upload");
    }
    const uploadJson = (await uploadRes.json()) as {
      file?: { uri?: string };
      uri?: string;
    };
    const fileUri = uploadJson.file?.uri ?? uploadJson.uri;
    if (!fileUri) {
      throw new ProviderError({
        category: "PERMANENT",
        code: "GEMINI_FILE_URI_MISSING",
        message: "Gemini Files API did not return a file URI",
        retryable: false,
      });
    }
    audioPart = {
      fileData: {
        fileUri,
        mimeType: input.mimeType,
      },
    };
  }

  const parts: Array<Record<string, unknown>> = [audioPart];
  if (input.promptText) {
    parts.push({ text: input.promptText });
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "x-goog-api-key": input.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [{ parts }],
      }),
      signal: input.signal,
    }
  );

  if (!res.ok) {
    throw classifyHttpStatus(res.status, `gemini_transcribe_${input.model}`);
  }

  const json = (await res.json()) as GeminiGenerateContentResponse;
  const text = (
    json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join(" ") ?? ""
  )
    .replace(/\s+/g, " ")
    .trim();

  if (!text) {
    throw new ProviderError({
      category: "USER_ACTION_REQUIRED",
      code: "GEMINI_EMPTY_TRANSCRIPT",
      message: "Recording contained no audible speech",
      retryable: false,
    });
  }

  const wordsCount = text.split(/\s+/).filter(Boolean).length;
  const audioTokens =
    json.usageMetadata?.promptTokensDetails?.find(
      (d) => d.modality?.toUpperCase() === "AUDIO"
    )?.tokenCount ?? 0;
  const durationSec =
    audioTokens > 0
      ? Math.max(1, Math.round(audioTokens / 25))
      : Math.max(1, Math.round(wordsCount / 2.5));

  return {
    text,
    durationSec,
    wordsCount,
    promptTokens: json.usageMetadata?.promptTokenCount ?? audioTokens,
    outputTokens: json.usageMetadata?.candidatesTokenCount ?? wordsCount,
  };
}

export async function transcribeAudioBufferWithGemini(input: {
  audioBuffer: Buffer;
  mimeType: string;
  contextHint?: string;
}): Promise<{
  text: string;
  durationSec: number;
  wordsCount: number;
  model: string;
}> {
  const env = getEnv();
  const apiKey = (env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new ProviderError({
      category: "PERMANENT",
      code: "GEMINI_API_KEY_MISSING",
      message: "GEMINI_API_KEY is required for Gemini audio transcription",
      retryable: false,
    });
  }

  const cleanMime = normalizeAudioMimeType(input.mimeType);
  const startedAt = Date.now();
  const primaryModel = GEMINI_MODELS.transcribeBatch;
  const fallbackModel = GEMINI_MODELS.visionQc;

  const tryModel = async (model: string, promptText?: string) =>
    withTimeoutAndRetry(
      (signal) =>
        callGeminiAudioTranscribeModel({
          apiKey,
          model,
          audioBuffer: input.audioBuffer,
          mimeType: cleanMime,
          promptText,
          signal,
        }),
      {
        operationName: `gemini_transcribe_${model}`,
        timeoutMs: 35_000,
        maxRetries: 1,
      }
    );

  try {
    const primary = await tryModel(primaryModel);
    recordAiCallMetric({
      task: "gemini_transcribe",
      model: primaryModel,
      promptVersion: "vendor@v1",
      inputTokens: primary.promptTokens,
      outputTokens: primary.outputTokens,
      costMicros: estimateGeminiTokenCostMicros(
        primaryModel,
        primary.promptTokens,
        primary.outputTokens
      ),
      latencyMs: Date.now() - startedAt,
      succeeded: true,
      errorCode: null,
    });
    return {
      text: primary.text,
      durationSec: primary.durationSec,
      wordsCount: primary.wordsCount,
      model: primaryModel,
    };
  } catch (primaryErr) {
    if (
      primaryErr instanceof ProviderError &&
      primaryErr.code === "GEMINI_EMPTY_TRANSCRIPT"
    ) {
      throw primaryErr;
    }

    phase5Logger.warn(
      { primaryModel, fallbackModel, err: primaryErr },
      "Primary Gemini Transcribe 1 call failed; falling back to Gemini native audio"
    );

    const hintLine = input.contextHint?.trim()
      ? ` Context: ${input.contextHint.trim().slice(0, 240)}.`
      : "";
    const fallbackPrompt = `Transcribe this audio accurately into clean, natural English prose. Remove filler words (um, uh, like), fix punctuation, and preserve exact numbers, names, and product terms.${hintLine} Output ONLY the transcript text.`;

    try {
      const fallback = await tryModel(fallbackModel, fallbackPrompt);
      recordAiCallMetric({
        task: "gemini_transcribe",
        model: fallbackModel,
        promptVersion: "fallback@v1",
        inputTokens: fallback.promptTokens,
        outputTokens: fallback.outputTokens,
        costMicros: estimateGeminiTokenCostMicros(
          fallbackModel,
          fallback.promptTokens,
          fallback.outputTokens
        ),
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return {
        text: fallback.text,
        durationSec: fallback.durationSec,
        wordsCount: fallback.wordsCount,
        model: fallbackModel,
      };
    } catch (fallbackErr) {
      recordAiCallMetric({
        task: "gemini_transcribe",
        model: primaryModel,
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode:
          fallbackErr instanceof ProviderError
            ? fallbackErr.code
            : "GEMINI_TRANSCRIBE_ERROR",
      });
      throw fallbackErr;
    }
  }
}

export class GeminiTranscribeAdapter implements AsyncTranscriberPort {
  async transcribeAudioUrl(signedAudioUrl: string) {
    const downloaded = await withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(signedAudioUrl, { method: "GET", signal });
        if (!res.ok) {
          throw classifyHttpStatus(res.status, "r2_audio_download");
        }
        const arrayBuf = await res.arrayBuffer();
        const mimeType = normalizeAudioMimeType(
          res.headers.get("content-type"),
          signedAudioUrl
        );
        return {
          audioBuffer: Buffer.from(arrayBuf),
          mimeType,
        };
      },
      {
        operationName: "gemini_transcribe_download_audio",
        timeoutMs: 25_000,
        maxRetries: 2,
      }
    );

    const transcribed = await transcribeAudioBufferWithGemini({
      audioBuffer: downloaded.audioBuffer,
      mimeType: downloaded.mimeType,
    });
    return {
      text: transcribed.text,
      durationSec: transcribed.durationSec,
      wordsCount: transcribed.wordsCount,
    };
  }
}

export class DeepgramNova3TranscriberAdapter implements AsyncTranscriberPort {
  async transcribeAudioUrl(signedAudioUrl: string) {
    const env = getEnv();
    const apiKey = env.DEEPGRAM_API_KEY ?? "";
    const startedAt = Date.now();

    try {
      const transcribed = await withTimeoutAndRetry(
        async (signal) => {
          const res = await fetch(
            "https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true&filler_words=false",
          {
            method: "POST",
            headers: {
              Authorization: `Token ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ url: signedAudioUrl }),
            signal,
          }
        );

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "deepgram_nova3");
        }

        const json = (await res.json()) as {
          metadata?: { duration?: number };
          results?: {
            channels?: Array<{
              alternatives?: Array<{
                transcript?: string;
                words?: Array<unknown>;
              }>;
            }>;
          };
        };

        const alt = json.results?.channels?.[0]?.alternatives?.[0];
        const text = (alt?.transcript ?? "").trim();
        if (!text) {
          throw new ProviderError({
            category: "USER_ACTION_REQUIRED",
            code: "DEEPGRAM_EMPTY_TRANSCRIPT",
            message: "Recording contained no audible speech",
            retryable: false,
          });
        }

        const durationSec = Math.max(1, Math.round(json.metadata?.duration ?? 60));
        const wordsCount =
          alt?.words?.length ?? text.split(/\s+/).filter(Boolean).length;

        return { text, durationSec, wordsCount };
      },
      {
        operationName: "deepgram_nova3_transcribe",
        timeoutMs: 30_000,
        maxRetries: 2,
      }
    );
      recordAiCallMetric({
        task: "deepgram_transcribe",
        model: "deepgram-nova-3",
        promptVersion: "vendor@v1",
        inputTokens: transcribed.durationSec,
        outputTokens: transcribed.wordsCount,
        costMicros: Math.round(
          (transcribed.durationSec / 60) *
            VENDOR_UNIT_COST_MICROS.deepgramPerMinute
        ),
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return transcribed;
    } catch (err) {
      recordAiCallMetric({
        task: "deepgram_transcribe",
        model: "deepgram-nova-3",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "DEEPGRAM_ERROR",
      });
      throw err;
    }
  }
}

function formatAmzDates(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function deriveS3SigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region = "auto",
  service = "s3"
): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function encodeR2ObjectKey(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export class CloudflareR2ObjectStorageAdapter implements ObjectStoragePort {
  private get r2Config() {
    const env = getEnv();
    const accountId = env.CLOUDFLARE_ACCOUNT_ID ?? "";
    const bucket = env.R2_BUCKET_NAME;
    return {
      host: `${accountId}.r2.cloudflarestorage.com`,
      bucket,
      accessKeyId: env.R2_ACCESS_KEY_ID ?? "",
      secretAccessKey: env.R2_SECRET_ACCESS_KEY ?? "",
    };
  }

  private buildPresignedUrl(input: {
    method: "GET" | "PUT";
    key: string;
    expiresInSec: number;
    now?: Date;
  }): string {
    const cfg = this.r2Config;
    const now = input.now ?? new Date();
    const { amzDate, dateStamp } = formatAmzDates(now);
    const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
    const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeR2ObjectKey(input.key)}`;

    const queryEntries: Array<[string, string]> = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${cfg.accessKeyId}/${credentialScope}`],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(Math.min(Math.max(input.expiresInSec, 60), 86400))],
      ["X-Amz-SignedHeaders", "host"],
    ];
    queryEntries.sort(([a], [b]) => a.localeCompare(b));

    const canonicalQuery = queryEntries
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");

    const canonicalRequest = [
      input.method,
      canonicalUri,
      canonicalQuery,
      `host:${cfg.host}\n`,
      "host",
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const signingKey = deriveS3SigningKey(cfg.secretAccessKey, dateStamp);
    const signature = createHmac("sha256", signingKey)
      .update(stringToSign)
      .digest("hex");

    return `https://${cfg.host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  async putObject(input: { key: string; body: Buffer; contentType: string }) {
    const cfg = this.r2Config;
    const now = new Date();
    const { amzDate, dateStamp } = formatAmzDates(now);
    const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
    const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeR2ObjectKey(input.key)}`;
    const payloadHash = sha256Hex(input.body);

    const canonicalHeaders =
      `content-type:${input.contentType}\n` +
      `host:${cfg.host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest = [
      "PUT",
      canonicalUri,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const signingKey = deriveS3SigningKey(cfg.secretAccessKey, dateStamp);
    const signature = createHmac("sha256", signingKey)
      .update(stringToSign)
      .digest("hex");

    const authHeader = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(`https://${cfg.host}${canonicalUri}`, {
          method: "PUT",
          headers: {
            Authorization: authHeader,
            "Content-Type": input.contentType,
            "x-amz-content-sha256": payloadHash,
            "x-amz-date": amzDate,
          },
          body: new Uint8Array(input.body),
          signal,
        });
        if (!res.ok) {
          throw classifyHttpStatus(res.status, "cloudflare_r2");
        }
        return { key: input.key, sizeBytes: input.body.byteLength };
      },
      {
        operationName: "r2_put_object",
        timeoutMs: 15_000,
        maxRetries: 2,
      }
    );
  }

  async createPresignedUploadUrl(input: {
    key: string;
    contentType: string;
    expiresInSec: number;
  }) {
    return {
      uploadUrl: this.buildPresignedUrl({
        method: "PUT",
        key: input.key,
        expiresInSec: input.expiresInSec,
      }),
      key: input.key,
    };
  }

  async createPresignedDownloadUrl(input: {
    key: string;
    expiresInSec: number;
  }) {
    return {
      downloadUrl: this.buildPresignedUrl({
        method: "GET",
        key: input.key,
        expiresInSec: input.expiresInSec,
      }),
    };
  }

  async deleteObject(key: string) {
    const cfg = this.r2Config;
    const now = new Date();
    const { amzDate, dateStamp } = formatAmzDates(now);
    const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
    const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeR2ObjectKey(key)}`;
    const emptyHash = sha256Hex("");

    const canonicalHeaders =
      `host:${cfg.host}\n` +
      `x-amz-content-sha256:${emptyHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest = [
      "DELETE",
      canonicalUri,
      "",
      canonicalHeaders,
      signedHeaders,
      emptyHash,
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const signingKey = deriveS3SigningKey(cfg.secretAccessKey, dateStamp);
    const signature = createHmac("sha256", signingKey)
      .update(stringToSign)
      .digest("hex");

    const authHeader = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    await withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(`https://${cfg.host}${canonicalUri}`, {
          method: "DELETE",
          headers: {
            Authorization: authHeader,
            "x-amz-content-sha256": emptyHash,
            "x-amz-date": amzDate,
          },
          signal,
        });
        if (!res.ok && res.status !== 404) {
          throw classifyHttpStatus(res.status, "cloudflare_r2");
        }
      },
      {
        operationName: "r2_delete_object",
        timeoutMs: 8000,
        maxRetries: 2,
      }
    );
  }
}

export class ResendEmailSenderAdapter implements EmailSenderPort {
  async sendTransactionalEmail(
    input: TransactionalEmailInput,
    idempotencyKey: string
  ) {
    const env = getEnv();
    const apiKey = (env.RESEND_API_KEY ?? "").trim();
    if (!apiKey) {
      throw new ProviderError({
        category: "USER_ACTION_REQUIRED",
        code: "RESEND_API_KEY_MISSING",
        message: "RESEND_API_KEY is not configured for live email delivery.",
        retryable: false,
      });
    }

    const recipients = (Array.isArray(input.to) ? input.to : [input.to])
      .map((addr) => addr.trim())
      .filter(Boolean);

    if (recipients.length === 0) {
      throw new ProviderError({
        category: "PERMANENT",
        code: "RESEND_RECIPIENT_MISSING",
        message: "At least one recipient email address is required.",
        retryable: false,
      });
    }

    const safeIdempotencyKey =
      idempotencyKey.length <= 250
        ? idempotencyKey
        : `btp_${sha256Hex(idempotencyKey)}`;

    const payload: Record<string, unknown> = {
      from: env.EMAIL_FROM,
      to: recipients,
      subject: input.subject,
      html: input.htmlBody,
    };
    if (input.textBody && input.textBody.trim().length > 0) {
      payload.text = input.textBody;
    }
    const resolvedReplyTo = (input.replyTo ?? env.EMAIL_REPLY_TO ?? "").trim();
    if (resolvedReplyTo.length > 0) {
      payload.reply_to = resolvedReplyTo;
    }
    if (input.tags && input.tags.length > 0) {
      payload.tags = input.tags.slice(0, 10).map((t) => ({
        name: t.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64),
        value: t.value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64),
      }));
    }

    const startedAt = Date.now();
    try {
      const sent = await withTimeoutAndRetry(
        async (signal) => {
          const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": safeIdempotencyKey,
          },
          body: JSON.stringify(payload),
          signal,
        });

        if (!res.ok) {
          let resendErrorDetail = "";
          let resendErrorName = "";
          try {
            const errJson = (await res.json()) as {
              message?: string;
              name?: string;
            };
            resendErrorDetail = errJson.message ?? "";
            resendErrorName = errJson.name ?? "";
          } catch {
            // Non-JSON upstream error body
          }

          phase5Logger.warn(
            {
              status: res.status,
              resendErrorName,
              resendErrorDetail,
              from: env.EMAIL_FROM,
              recipientCount: recipients.length,
            },
            "Resend transactional email delivery rejected"
          );

          const baseErr = classifyHttpStatus(res.status, "resend");
          if (resendErrorDetail) {
            throw new ProviderError({
              category: baseErr.category,
              code: baseErr.code,
              message: `${baseErr.message}: ${resendErrorDetail}`,
              retryable: baseErr.retryable,
              retryAfterMs: baseErr.retryAfterMs,
            });
          }
          throw baseErr;
        }

        const json = (await res.json()) as { id?: string };
        if (!json.id) {
          throw new ProviderError({
            category: "PERMANENT",
            code: "RESEND_INVALID_RESPONSE",
            message: "Resend did not return message id",
            retryable: false,
          });
        }
        return { messageId: json.id };
      },
      {
        operationName: "resend_send_transactional_email",
        timeoutMs: 8000,
        maxRetries: 2,
      }
    );
      recordAiCallMetric({
        task: "resend_email",
        model: "resend-transactional",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: recipients.length,
        costMicros: VENDOR_UNIT_COST_MICROS.resendEmail * recipients.length,
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return sent;
    } catch (err) {
      recordAiCallMetric({
        task: "resend_email",
        model: "resend-transactional",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "RESEND_ERROR",
      });
      throw err;
    }
  }
}
