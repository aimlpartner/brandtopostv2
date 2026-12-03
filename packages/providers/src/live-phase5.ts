import { createHash, createHmac, randomUUID } from "node:crypto";
import { GEMINI_MODELS, getEnv } from "@brandtopost/config";
import { UsPhoneE164Schema } from "@brandtopost/contracts";
import { classifyHttpStatus, ProviderError, withTimeoutAndRetry } from "./errors";
import type {
  AsyncTranscriberPort,
  EmailSenderPort,
  ObjectStoragePort,
  VoiceAgentPort,
} from "./ports";

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function sha256Hex(payload: string | Buffer): string {
  return createHash("sha256").update(payload).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

export function signLiveKitRoomToken(input: {
  apiKey: string;
  apiSecret: string;
  roomName: string;
  identity: string;
  metadataJson: string;
  ttlSec?: number;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = input.ttlSec ?? 900;
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    iss: input.apiKey,
    sub: input.identity,
    nbf: nowSec - 5,
    exp: nowSec + ttlSec,
    jti: randomUUID(),
    metadata: input.metadataJson,
    video: {
      roomJoin: true,
      room: input.roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    },
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const sig = createHmac("sha256", input.apiSecret)
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${sig}`;
}

function toHttpLiveKitHost(wsOrHttpUrl: string): string {
  return wsOrHttpUrl
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://")
    .replace(/\/$/, "");
}

export class LiveKitVoiceAgentAdapter implements VoiceAgentPort {
  private get credentials() {
    const env = getEnv();
    return {
      wsUrl: env.LIVEKIT_URL ?? "",
      apiKey: env.LIVEKIT_API_KEY ?? "",
      apiSecret: env.LIVEKIT_API_SECRET ?? "",
      sipTrunkId: env.LIVEKIT_US_SIP_TRUNK_ID ?? "",
    };
  }

  async createWebCallToken(input: {
    workspaceId: string;
    sessionKind: "onboarding" | "studio";
    contextSummary: string;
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

    const roomName = `btp_${input.sessionKind}_${input.workspaceId.slice(0, 8)}_${Date.now()}`;
    const metadataJson = JSON.stringify({
      workspaceId: input.workspaceId,
      sessionKind: input.sessionKind,
      model: GEMINI_MODELS.liveVoice,
      contextSummary: input.contextSummary,
    });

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
    },
    idempotencyKey: string
  ) {
    const phoneCheck = UsPhoneE164Schema.safeParse(input.phoneE164);
    if (!phoneCheck.success) {
      throw new ProviderError({
        category: "PERMANENT",
        code: "NON_US_PHONE_BLOCKED",
        message: "Outbound AI calls are restricted to US +1 E.164 numbers",
        retryable: false,
      });
    }

    const creds = this.credentials;
    const roomName = `btp_sip_${input.callAttemptId}`;
    const adminJwt = signLiveKitRoomToken({
      apiKey: creds.apiKey,
      apiSecret: creds.apiSecret,
      roomName,
      identity: "btp_sip_dispatcher",
      metadataJson: JSON.stringify({
        callAttemptId: input.callAttemptId,
        model: GEMINI_MODELS.liveVoice,
        contextSummary: input.contextSummary,
      }),
      ttlSec: 300,
    });

    return withTimeoutAndRetry(
      async (signal) => {
        const host = toHttpLiveKitHost(creds.wsUrl);
        const res = await fetch(
          `${host}/twirp/livekit.SIP/CreateSIPParticipant`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${adminJwt}`,
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              sip_trunk_id: creds.sipTrunkId,
              sip_call_to: input.phoneE164,
              room_name: roomName,
              participant_identity: `phone_${input.callAttemptId.slice(0, 8)}`,
              participant_name: "Founder US Phone",
              participant_metadata: JSON.stringify({
                callAttemptId: input.callAttemptId,
                model: GEMINI_MODELS.liveVoice,
                contextSummary: input.contextSummary,
              }),
            }),
            signal,
          }
        );

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "livekit_sip");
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
        timeoutMs: 10_000,
        maxRetries: 1,
      }
    );
  }

  async dispatchVerificationCall(
    input: { phoneE164: string; code: string },
    idempotencyKey: string
  ) {
    const attemptSeed = sha256Hex(`verify:${idempotencyKey}`);
    const syntheticUuid = `${attemptSeed.slice(0, 8)}-${attemptSeed.slice(8, 12)}-4${attemptSeed.slice(13, 16)}-a${attemptSeed.slice(17, 20)}-${attemptSeed.slice(20, 32)}`;
    return this.dispatchOutboundUsCall(
      {
        phoneE164: input.phoneE164,
        callAttemptId: syntheticUuid,
        contextSummary: `10-second BrandToPost US phone verification code: ${input.code}`,
      },
      idempotencyKey
    );
  }
}

export class DeepgramNova3TranscriberAdapter implements AsyncTranscriberPort {
  async transcribeAudioUrl(signedAudioUrl: string) {
    const env = getEnv();
    const apiKey = env.DEEPGRAM_API_KEY ?? "";

    return withTimeoutAndRetry(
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
    input: { to: string; subject: string; htmlBody: string },
    idempotencyKey: string
  ) {
    const env = getEnv();
    const apiKey = env.RESEND_API_KEY ?? "";

    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to: [input.to],
            subject: input.subject,
            html: input.htmlBody,
          }),
          signal,
        });

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "resend");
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
  }
}
