import { describe, expect, it } from "vitest";
import {
  analyzeStoryCoverage,
  buildMandatoryAiDisclosureGreeting,
  cleanSpokenTranscript,
  parseLiveKitVoiceRoomMetadata,
  processSpokenTurn,
  signLiveKitWebhookPayload,
  VOICE_AGENT_RUNTIME_MODEL,
  VoiceInterviewSessionRuntime,
} from "./index";

describe("@brandtopost/voice-agent", () => {
  it("includes explicit AI identification and honors spoken stop-calling immediately", () => {
    expect(VOICE_AGENT_RUNTIME_MODEL).toBe("gemini-4-live");

    const greeting = buildMandatoryAiDisclosureGreeting({
      workspaceId: "00000000-0000-4000-a000-000000000001",
      founderName: "Arjun",
      mode: "daily_phone_call",
    });
    expect(greeting).toContain("automated BrandToPost AI Ghostwriter");
    expect(greeting).toContain("stop calling");

    const optOut = processSpokenTurn({
      utterance: "Hey please stop calling my phone",
      elapsedSeconds: 12,
    });
    expect(optOut.shouldTerminateImmediately).toBe(true);
    expect(optOut.optedOut).toBe(true);
  });

  it("progresses through a 3-question interview, tracks story coverage, cleans fillers, and emits a validated webhook", () => {
    const runtime = new VoiceInterviewSessionRuntime({
      workspaceId: "00000000-0000-4000-a000-000000000001",
      sessionId: "00000000-0000-4000-a000-000000000010",
      roomName: "btp_studio_00000001",
      founderName: "Arjun",
      mode: "browser_self",
    });

    const start = runtime.start();
    expect(start.model).toBe("gemini-4-live");
    expect(start.greeting).toContain("surprised you");

    const t1 = runtime.ingestUserUtterance({
      utterance:
        "Um on a customer call this week a founder showed me untouched drafts.",
      elapsedSeconds: 18,
    });
    expect(t1.terminated).toBe(false);
    expect(t1.questionIndex).toBe(1);
    expect(t1.coverage.realMoment).toBe(true);

    const t2 = runtime.ingestUserUtterance({
      utterance:
        "Uh we switched him to 2 voice notes and he booked 6 demos in 7 days.",
      elapsedSeconds: 45,
    });
    expect(t2.terminated).toBe(false);
    expect(t2.questionIndex).toBe(2);
    expect(t2.coverage.specificNumber).toBe(true);

    const t3 = runtime.ingestUserUtterance({
      utterance: "The lesson is capture raw stories instead of templates.",
      elapsedSeconds: 74,
    });
    expect(t3.terminated).toBe(true);
    expect(t3.coverage.clearTakeaway).toBe(true);

    const webhook = runtime.finalizeWebhookEvent(74);
    expect(webhook.event).toBe("room.transcript_ready");
    expect(webhook.transcriptText).not.toMatch(/\bUm\b|\bUh\b/);
    expect(webhook.transcriptText).toContain("6 demos in 7 days");

    const sig = signLiveKitWebhookPayload(
      JSON.stringify(webhook),
      "lk_secret_test"
    );
    expect(sig.startsWith("sha256=")).toBe(true);
  });

  it("enforces the 180-second hard call duration cap and emits spoken opt-out webhooks", () => {
    const maxCap = processSpokenTurn({
      utterance: "Still rambling past three minutes",
      elapsedSeconds: 180,
    });
    expect(maxCap.shouldTerminateImmediately).toBe(true);
    expect(maxCap.optedOut).toBe(false);
    expect(maxCap.reason).toBe("MAX_CALL_DURATION_REACHED");

    const callRuntime = new VoiceInterviewSessionRuntime({
      workspaceId: "00000000-0000-4000-a000-000000000001",
      sessionId: "00000000-0000-4000-a000-000000000011",
      founderName: "Arjun",
      mode: "daily_phone_call",
      phoneE164: "+14158904321",
    });
    callRuntime.start();
    const res = callRuntime.ingestUserUtterance({
      utterance: "Please do not call me anymore",
      elapsedSeconds: 9,
    });
    expect(res.terminated).toBe(true);
    expect(res.optedOut).toBe(true);

    const optOutPayload = callRuntime.finalizeWebhookEvent(9);
    expect(optOutPayload.event).toBe("call.spoken_opt_out");
    expect(optOutPayload.phoneE164).toBe("+14158904321");

    expect(cleanSpokenTranscript(["Um   hello   world"])).toBe("hello world");
    expect(
      analyzeStoryCoverage([
        "On a client call we lifted conversion 31% — clarity beats cleverness.",
      ])
    ).toEqual({
      realMoment: true,
      specificNumber: true,
      clearTakeaway: true,
    });
  });

  it("parses LiveKit outbound SIP room metadata cleanly for verification and daily calls", () => {
    const verifyCfg = parseLiveKitVoiceRoomMetadata(
      JSON.stringify({
        mode: "phone_verification",
        workspaceId: "ws-1",
        callAttemptId: "attempt-1",
        roomName: "btp_sip_attempt-1",
        founderName: "Garvit",
        phoneE164: "+14158904321",
        verificationCode: "4829",
      })
    );
    expect(verifyCfg).toEqual({
      mode: "phone_verification",
      workspaceId: "ws-1",
      sessionId: "attempt-1",
      roomName: "btp_sip_attempt-1",
      founderName: "Garvit",
      phoneE164: "+14158904321",
      verificationCode: "4829",
    });

    const dailyCfg = parseLiveKitVoiceRoomMetadata(
      JSON.stringify({
        mode: "daily_phone_call",
        workspaceId: "ws-2",
        sessionId: "sess-2",
        founderName: "MINIM",
        phoneE164: "+14155552671",
      })
    );
    expect(dailyCfg?.mode).toBe("daily_phone_call");
    expect(dailyCfg?.sessionId).toBe("sess-2");
    expect(parseLiveKitVoiceRoomMetadata("{bad-json")).toBeNull();
    expect(parseLiveKitVoiceRoomMetadata(undefined)).toBeNull();
  });
});
