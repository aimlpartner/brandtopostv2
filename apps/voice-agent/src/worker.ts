import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TCPA_CALL_LIMITS } from "@brandtopost/config";
import { createLogger } from "@brandtopost/observability";
import { signLiveKitServerToken } from "@brandtopost/providers";
import {
  cli,
  defineAgent,
  type JobContext,
  ServerOptions,
  voice,
} from "@livekit/agents";
import * as google from "@livekit/agents-plugin-google";
import dotenv from "dotenv";
import {
  buildInterviewInstructions,
  buildVerificationCallScript,
  createDailyCallAgentTools,
  parseLiveKitVoiceRoomMetadata,
  postSignedLiveKitWebhook,
  VOICE_AGENT_RUNTIME_MODEL,
  type VoiceInterviewConfig,
  VoiceInterviewSessionRuntime,
} from "./index.js";

const logger = createLogger("apps/voice-agent:worker");
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function loadLocalEnvFallback(): void {
  if (!process.env.LIVEKIT_URL) {
    const repoRoot = resolve(__dirname, "../../..");
    for (const envName of [".env.vercel.local", ".env"]) {
      const candidate = resolve(repoRoot, envName);
      if (existsSync(candidate)) {
        dotenv.config({ path: candidate, override: false });
      }
    }
  }
  if (!process.env.GOOGLE_API_KEY && process.env.GEMINI_API_KEY) {
    process.env.GOOGLE_API_KEY = process.env.GEMINI_API_KEY;
  }
}

loadLocalEnvFallback();

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function resolveWebhookEndpoint(config: VoiceInterviewConfig): string | null {
  if (config.webhookUrl) {
    return config.webhookUrl;
  }
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim();
  if (!appUrl) {
    return null;
  }
  return `${appUrl.replace(/\/$/, "")}/api/webhooks/livekit`;
}

async function deleteLiveKitRoomFallback(roomName: string): Promise<void> {
  const wsUrl = (process.env.LIVEKIT_URL ?? "").trim();
  const apiKey = (process.env.LIVEKIT_API_KEY ?? "").trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET ?? "").trim();
  if (!wsUrl || !apiKey || !apiSecret || !roomName) {
    return;
  }

  const host = wsUrl
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://")
    .replace(/\/$/, "");

  const token = signLiveKitServerToken({
    apiKey,
    apiSecret,
    identity: "btp_worker_cleanup",
    roomName,
    ttlSec: 60,
    video: { roomAdmin: true, room: roomName },
  });

  await fetch(`${host}/twirp/livekit.RoomService/DeleteRoom`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ room: roomName }),
  }).catch(() => undefined);
}

async function hangupRoom(ctx: JobContext): Promise<void> {
  const roomName = ctx.room.name ?? "";
  try {
    await ctx.deleteRoom();
  } catch {
    if (roomName) {
      await deleteLiveKitRoomFallback(roomName);
    }
  }
}

function resolveInterviewConfig(ctx: JobContext): VoiceInterviewConfig | null {
  const fromJob = parseLiveKitVoiceRoomMetadata(ctx.job.metadata);
  if (fromJob) return fromJob;

  const fromRoom = parseLiveKitVoiceRoomMetadata(ctx.room.metadata);
  if (fromRoom) return fromRoom;

  for (const participant of ctx.room.remoteParticipants.values()) {
    const fromParticipant = parseLiveKitVoiceRoomMetadata(participant.metadata);
    if (fromParticipant) return fromParticipant;
  }

  return null;
}

type RemoteParticipantRef = Awaited<
  ReturnType<JobContext["waitForParticipant"]>
>;

async function waitForActiveSipOrRemoteParticipant(
  ctx: JobContext,
  isSipMode: boolean,
  preResolvedParticipant?: RemoteParticipantRef
): Promise<RemoteParticipantRef | null> {
  const participant =
    preResolvedParticipant ??
    Array.from(ctx.room.remoteParticipants.values())[0] ??
    (await ctx.waitForParticipant());

  if (!isSipMode) {
    return participant;
  }

  const initialStatus = participant.attributes["sip.callStatus"];
  if (!initialStatus || initialStatus === "active") {
    await sleep(500);
    return participant;
  }

  const answered = await new Promise<boolean>((resolveAnswered) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      ctx.room.off("participantAttributesChanged", onAttrChanged);
      ctx.room.off("participantDisconnected", onDisconnected);
      resolveAnswered(ok);
    };

    const timeoutId = setTimeout(() => {
      finish(participant.attributes["sip.callStatus"] === "active");
    }, 35_000);

    const onAttrChanged = (
      changed: Record<string, string>,
      changedParticipant: { identity: string }
    ) => {
      if (changedParticipant.identity !== participant.identity) return;
      const status =
        changed["sip.callStatus"] ?? participant.attributes["sip.callStatus"];
      if (status === "active") {
        finish(true);
      } else if (status === "hangup" || status === "failed") {
        finish(false);
      }
    };

    const onDisconnected = (disconnected: { identity: string }) => {
      if (disconnected.identity === participant.identity) {
        finish(false);
      }
    };

    ctx.room.on("participantAttributesChanged", onAttrChanged);
    ctx.room.on("participantDisconnected", onDisconnected);
  });

  if (!answered) {
    return null;
  }

  await sleep(500);
  return participant;
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    loadLocalEnvFallback();
    await ctx.connect();

    let config = resolveInterviewConfig(ctx);
    let initialParticipant: RemoteParticipantRef | undefined;

    if (!config) {
      initialParticipant =
        Array.from(ctx.room.remoteParticipants.values())[0] ??
        (await ctx.waitForParticipant());
      config =
        resolveInterviewConfig(ctx) ??
        parseLiveKitVoiceRoomMetadata(initialParticipant.metadata);
    }

    if (!config) {
      logger.warn(
        { roomName: ctx.room.name },
        "No BrandToPost metadata found for LiveKit job; exiting cleanly"
      );
      ctx.shutdown("missing_brandtopost_metadata");
      return;
    }

    const isSipMode =
      config.mode === "phone_verification" ||
      config.mode === "daily_phone_call";
    const webhookUrl = resolveWebhookEndpoint(config);
    const webhookSecret = (process.env.LIVEKIT_WEBHOOK_SECRET ?? "").trim();

    logger.info(
      {
        roomName: ctx.room.name,
        mode: config.mode,
        workspaceId: config.workspaceId,
      },
      "Voice worker connected to room"
    );

    const participant = await waitForActiveSipOrRemoteParticipant(
      ctx,
      isSipMode,
      initialParticipant
    );
    if (!participant) {
      logger.info(
        { roomName: ctx.room.name, mode: config.mode },
        "Remote SIP participant disconnected before answering"
      );
      if (
        config.mode === "daily_phone_call" &&
        webhookUrl &&
        config.workspaceId &&
        config.sessionId
      ) {
        await postSignedLiveKitWebhook({
          webhookUrl,
          webhookSecret,
          payload: {
            eventId: `lk_noans_${Date.now()}`,
            event: "call.no_answer",
            workspaceId: config.workspaceId,
            sessionId: config.sessionId,
            roomName: ctx.room.name,
            phoneE164: config.phoneE164,
            occurredAtIso: new Date().toISOString(),
          },
        }).catch((err: unknown) => {
          logger.warn({ err }, "Failed posting call.no_answer webhook");
        });
      }
      await hangupRoom(ctx);
      ctx.shutdown("participant_not_answered");
      return;
    }

    const geminiApiKey = (
      process.env.GEMINI_API_KEY ??
      process.env.GOOGLE_API_KEY ??
      ""
    ).trim();

    if (config.mode === "phone_verification") {
      const session = new voice.AgentSession({
        llm: new google.realtime.RealtimeModel({
          model: VOICE_AGENT_RUNTIME_MODEL,
          voice: "Kore",
          language: "en-US",
          ...(geminiApiKey ? { apiKey: geminiApiKey } : {}),
        }),
      });

      const verifier = new voice.Agent({
        instructions:
          "Automated BrandToPost US phone verification assistant. Speak ONLY the exact verification message instructed to you, clearly and calmly, pronouncing each digit individually. Never add greetings, commentary, or follow-up questions.",
      });

      await session.start({
        agent: verifier,
        room: ctx.room,
        inputOptions: {
          participantIdentity: participant.identity,
        },
      });

      const script = buildVerificationCallScript(config);
      const handle = session.generateReply({
        instructions: `Speak this exact message verbatim and nothing else: "${script}"`,
        allowInterruptions: false,
      });
      await handle.waitForPlayout();
      await sleep(1500);

      await session.close().catch(() => undefined);
      await hangupRoom(ctx);
      ctx.shutdown("verification_code_delivered");
      return;
    }

    // Interview modes: daily_phone_call | browser_self | onboarding_orb
    const runtime = new VoiceInterviewSessionRuntime(config);
    const started = runtime.start();
    const startedAtMs = Date.now();
    let maxCapTimer: ReturnType<typeof setTimeout> | null = null;
    let sessionRef: voice.AgentSession | null = null;
    let finalizePromise: Promise<void> | null = null;

    const finalizeAndPostWebhook = (reason: string): Promise<void> => {
      if (finalizePromise) return finalizePromise;
      finalizePromise = (async () => {
        if (maxCapTimer) {
          clearTimeout(maxCapTimer);
          maxCapTimer = null;
        }

        const elapsedSec = Math.max(
          1,
          Math.round((Date.now() - startedAtMs) / 1000)
        );

        if (sessionRef) {
          const historyMessages: Array<{ role: string; text: string }> = [];
          for (const item of sessionRef.history.items) {
            if (item.type === "message") {
              const text = item.textContent?.trim();
              if (text) {
                historyMessages.push({ role: item.role, text });
              }
            }
          }
          runtime.syncFromChatMessages(historyMessages, elapsedSec);
        } else {
          runtime.flushPendingSttSegments();
        }

        const payload = runtime.finalizeWebhookEvent(elapsedSec);

        if (
          config.mode === "onboarding_orb" ||
          config.mode === "browser_self"
        ) {
          logger.info(
            { reason, mode: config.mode, roomName: ctx.room.name },
            "Browser voice session ended; browser owns transcript submission"
          );
          return;
        }

        if (!webhookUrl || !config.workspaceId) {
          logger.info(
            { reason, roomName: ctx.room.name },
            "Interview finished without webhook target"
          );
          return;
        }

        try {
          const res = await postSignedLiveKitWebhook({
            webhookUrl,
            webhookSecret,
            payload,
          });
          logger.info(
            {
              reason,
              event: payload.event,
              status: res.status,
              ok: res.ok,
              workspaceId: config.workspaceId,
            },
            "Delivered signed LiveKit webhook"
          );
        } catch (err: unknown) {
          logger.error(
            { err, reason, workspaceId: config.workspaceId },
            "Failed to deliver signed LiveKit webhook"
          );
        }
      })();
      return finalizePromise;
    };

    const session = new voice.AgentSession({
      llm: new google.realtime.RealtimeModel({
        model: VOICE_AGENT_RUNTIME_MODEL,
        voice: "Kore",
        language: "en-US",
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        ...(geminiApiKey ? { apiKey: geminiApiKey } : {}),
      }),
    });
    sessionRef = session;

    const interviewer = new voice.Agent({
      instructions: buildInterviewInstructions(config),
      ...(config.mode === "daily_phone_call"
        ? {
            tools: createDailyCallAgentTools(runtime, {
              includeEndCall: isSipMode,
            }),
          }
        : {}),
    });

    const handleTerminationTurn = (turn: {
      terminated: boolean;
      optedOut: boolean;
      reason?: string;
      nextAiPrompt: string | null;
    }) => {
      if (turn.optedOut) {
        void (async () => {
          try {
            await session.interrupt({ force: true });
          } catch {
            // ignore if nothing playing
          }
          const optOutMsg =
            turn.nextAiPrompt ??
            "Understood. I've stopped this call and removed your number from future calls. Goodbye.";
          await session
            .generateReply({
              instructions: `Speak this brief closing verbatim and nothing else: "${optOutMsg}"`,
              allowInterruptions: false,
            })
            .waitForPlayout()
            .catch(() => undefined);
          await finalizeAndPostWebhook("spoken_opt_out");
          await session.close().catch(() => undefined);
          await hangupRoom(ctx);
          ctx.shutdown("spoken_opt_out");
        })();
        return;
      }

      if (turn.terminated && turn.reason === "MAX_CALL_DURATION_REACHED") {
        void (async () => {
          await session
            .generateReply({
              instructions:
                'Speak this brief closing verbatim and nothing else: "Got it, thanks for sharing. I\'m wrapping up your LinkedIn draft now. Goodbye."',
              allowInterruptions: false,
            })
            .waitForPlayout()
            .catch(() => undefined);
          await finalizeAndPostWebhook("max_call_duration");
          await session.close().catch(() => undefined);
          await hangupRoom(ctx);
          ctx.shutdown("max_call_duration");
        })();
      }
    };

    session.on(
      voice.AgentSessionEventTypes.ConversationItemAdded,
      (ev: voice.ConversationItemAddedEvent) => {
        if (ev.item.type !== "message") return;
        const text = ev.item.textContent?.trim();
        if (!text) return;

        const elapsedSeconds = Math.round((Date.now() - startedAtMs) / 1000);
        if (ev.item.role === "user") {
          const turn = runtime.recordCommittedUserTurn({
            text,
            elapsedSeconds,
          });
          handleTerminationTurn(turn);
        } else if (ev.item.role === "assistant") {
          runtime.recordAssistantTurn({
            text,
            elapsedSeconds,
          });
        }
      }
    );

    session.on(
      voice.AgentSessionEventTypes.Error,
      (ev: voice.ErrorEvent) => {
        logger.error(
          {
            err: ev.error,
            source: ev.source,
            mode: config.mode,
            roomName: ctx.room.name,
          },
          "Voice AgentSession error"
        );
      }
    );

    session.on(
      voice.AgentSessionEventTypes.UserInputTranscribed,
      (ev: voice.UserInputTranscribedEvent) => {
        if (!ev.isFinal) return;
        const utterance = ev.transcript.trim();
        if (!utterance) return;

        logger.info(
          {
            mode: config.mode,
            roomName: ctx.room.name,
            chars: utterance.length,
          },
          "User input transcribed"
        );

        const elapsedSeconds = Math.round((Date.now() - startedAtMs) / 1000);
        const turn = runtime.bufferFinalSttSegment({
          utterance,
          elapsedSeconds,
        });
        handleTerminationTurn(turn);
      }
    );

    session.on(voice.AgentSessionEventTypes.Close, () => {
      void finalizeAndPostWebhook("session_closed");
    });

    const isBrowserMode =
      config.mode === "browser_self" || config.mode === "onboarding_orb";
    const maxDurationMs = isBrowserMode
      ? 600_000
      : TCPA_CALL_LIMITS.maxCallDurationSeconds * 1000;
    const capReason = isBrowserMode ? "hard_timer_600s" : "hard_timer_180s";
    const capClosingText = isBrowserMode
      ? "Thanks for sharing. We hit our 10-minute session limit, and you can finish generating your drafts now. Goodbye."
      : "Thanks for sharing. We hit our 3-minute call limit, and your LinkedIn drafts are being generated now. Goodbye.";

    maxCapTimer = setTimeout(() => {
      void (async () => {
        await session
          .generateReply({
            instructions: `Speak this brief closing verbatim and nothing else: "${capClosingText}"`,
            allowInterruptions: true,
          })
          .waitForPlayout()
          .catch(() => undefined);
        await finalizeAndPostWebhook(capReason);
        await session.close().catch(() => undefined);
        await hangupRoom(ctx);
        ctx.shutdown(capReason);
      })();
    }, maxDurationMs);

    ctx.room.on("trackSubscribed", (_track, publication, remote) => {
      logger.info(
        {
          roomName: ctx.room.name,
          mode: config.mode,
          participantIdentity: remote.identity,
          trackSid: publication.sid,
          source: publication.source,
        },
        "Subscribed to remote participant track"
      );
    });

    ctx.room.on("participantDisconnected", (disconnected) => {
      if (disconnected.identity === participant.identity) {
        void (async () => {
          await finalizeAndPostWebhook("participant_disconnected");
          await session.close().catch(() => undefined);
          ctx.shutdown("participant_disconnected");
        })();
      }
    });

    ctx.addShutdownCallback(async () => {
      await finalizeAndPostWebhook("job_shutdown");
    });

    await session.start({
      agent: interviewer,
      room: ctx.room,
      inputOptions: {
        participantIdentity: participant.identity,
      },
    });

    await session
      .generateReply({
        instructions: `Open the conversation by speaking this greeting naturally and warmly: "${started.greeting}"`,
        allowInterruptions: true,
      })
      .waitForPlayout()
      .catch(() => undefined);
  },
});

const invokedScript = process.argv[1]
  ? resolve(process.argv[1]).toLowerCase()
  : "";
const selfScript = resolve(__filename).toLowerCase();

if (invokedScript === selfScript || process.env.LIVEKIT_AGENT_AUTO_START === "1") {
  const configuredAgentName = (process.env.LIVEKIT_AGENT_NAME ?? "").trim();
  cli.runApp(
    new ServerOptions({
      agent: __filename,
      ...(configuredAgentName ? { agentName: configuredAgentName } : {}),
    })
  );
}
