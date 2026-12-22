import { initializeLogger, voice } from "@livekit/agents";
import { beforeAll, describe, expect, it } from "vitest";
import {
  analyzeStoryCoverage,
  buildInterviewInstructions,
  buildMandatoryAiDisclosureGreeting,
  buildVerificationCallScript,
  buildVerificationSpokenDigits,
  cleanSpokenTranscript,
  createBrowserInterviewTools,
  createDailyCallAgentTools,
  parseLiveKitVoiceRoomMetadata,
  postSignedLiveKitWebhook,
  processSpokenTurn,
  resolveBrowserInterviewStyle,
  signLiveKitWebhookPayload,
  VOICE_AGENT_RUNTIME_MODEL,
  VoiceInterviewSessionRuntime,
} from "./index";

describe("@brandtopost/voice-agent", () => {
  beforeAll(() => {
    initializeLogger({ pretty: false, level: "silent" });
  });

  it("builds casual daily check-in greetings with prepared post context and honors spoken opt-out immediately", () => {
    expect(VOICE_AGENT_RUNTIME_MODEL).toBe("gemini-4-live");

    const greetingWithPost = buildMandatoryAiDisclosureGreeting({
      workspaceId: "00000000-0000-4000-a000-000000000001",
      founderName: "Garvit Bansal",
      mode: "daily_phone_call",
      preparedPost: {
        postId: "post-1",
        topic: "Why deleting 6 setup questions made onboarding feel 3x faster",
        spokenSummary:
          "We removed 6 setup fields and let founders speak for 2 minutes instead.",
        status: "scheduled",
        publishTimeLabel: "09:30 AM",
      },
    });
    expect(greetingWithPost).toContain("Hey Garvit");
    expect(greetingWithPost).toContain("BrandToPost AI assistant");
    expect(greetingWithPost).toContain("09:30 AM");
    expect(greetingWithPost).toContain("deleting 6 setup questions");
    expect(greetingWithPost).not.toContain("Say \"stop calling\" anytime");

    const fallbackGreeting = buildMandatoryAiDisclosureGreeting({
      workspaceId: "00000000-0000-4000-a000-000000000001",
      founderName: "Founder",
      mode: "daily_phone_call",
    });
    expect(fallbackGreeting).toContain("Hey there");
    expect(fallbackGreeting).toContain("customer problem");

    const optOut = processSpokenTurn({
      utterance: "Hey please stop calling my phone",
      elapsedSeconds: 12,
    });
    expect(optOut.shouldTerminateImmediately).toBe(true);
    expect(optOut.optedOut).toBe(true);
  });

  it("captures the entire multi-turn 2m53s call transcript without cutting off after 3 utterances", () => {
    const runtime = new VoiceInterviewSessionRuntime({
      workspaceId: "00000000-0000-4000-a000-000000000001",
      sessionId: "00000000-0000-4000-a000-000000000010",
      roomName: "btp_sip_00000001",
      founderName: "Garvit Bansal",
      mode: "daily_phone_call",
      preparedPost: {
        postId: "post-1",
        topic: "Why deleting 6 setup questions made onboarding feel 3x faster",
        spokenSummary: "We cut 6 setup fields from onboarding.",
        status: "scheduled",
        publishTimeLabel: "09:30 AM",
      },
    });

    const start = runtime.start();
    expect(start.model).toBe("gemini-4-live");
    expect(start.greeting).toContain("Hey Garvit");

    const userTurns = [
      { text: "Can you repeat it?", at: 8 },
      { text: "You're calling from where?", at: 16 },
      { text: "Can you just tell me a little more specific?", at: 26 },
      {
        text: "Oh got it, yeah today a customer told us their team still spends 4 hours every Monday formatting LinkedIn drafts.",
        at: 64,
      },
      {
        text: "They kept getting stuck turning sales call notes into something that sounds human.",
        at: 98,
      },
      { text: "Let's save that customer problem for later, keep today's post as is.", at: 125 },
      { text: "Yeah, send me the post link after this call.", at: 148 },
      { text: "Thanks, talk tomorrow!", at: 168 },
    ];

    for (const [idx, utt] of userTurns.entries()) {
      const res = runtime.recordCommittedUserTurn({
        text: utt.text,
        elapsedSeconds: utt.at,
      });
      expect(res.terminated).toBe(false);
      if (idx === 2) {
        runtime.recordAssistantTurn({
          text: "I'm calling from BrandToPost about your 9:30 AM post on simplifying onboarding. Anything new to add?",
          elapsedSeconds: 30,
        });
      }
    }

    // Trailing final STT segment not yet committed via ConversationItemAdded
    runtime.bufferFinalSttSegment({
      utterance: "Appreciate the quick check-in.",
      elapsedSeconds: 173,
    });

    const webhook = runtime.finalizeWebhookEvent(173);
    expect(webhook.event).toBe("call.completed");
    expect(webhook.durationSec).toBe(173);
    expect(webhook.transcriptText).toContain("Can you repeat it?");
    expect(webhook.transcriptText).toContain("4 hours every Monday formatting LinkedIn drafts");
    expect(webhook.transcriptText).toContain("Thanks, talk tomorrow!");
    expect(webhook.transcriptText).toContain("Appreciate the quick check-in.");
    expect(webhook.callOutcome?.userTranscriptText).toContain(
      "Appreciate the quick check-in."
    );
  });

  it("handles optional extra input and post link delivery via @livekit/agents AgentSession", async () => {
    const config = {
      workspaceId: "00000000-0000-4000-a000-000000000001",
      sessionId: "00000000-0000-4000-a000-000000000020",
      founderName: "Garvit",
      mode: "daily_phone_call" as const,
      preparedPost: {
        postId: "post-abc",
        topic: "Why 2-minute voice notes beat blank-page AI prompts",
        spokenSummary:
          "Sharing a quick story about recording raw thoughts after calls instead of staring at a blank editor.",
        status: "scheduled" as const,
        publishTimeLabel: "09:30 AM",
      },
    };
    const runtime = new VoiceInterviewSessionRuntime(config);
    const started = runtime.start();

    const fakeLlm = new voice.testing.FakeLLM([
      {
        input: "Sounds good as is, no extra updates today.",
        content:
          "Awesome, I'll leave today's post just as it is for 9:30 AM. Want me to send you the post link right after we hang up?",
      },
      {
        input: "Yes please send me the link.",
        toolCalls: [
          {
            name: "set_post_link_delivery",
            args: { sendLinkAfterCall: true },
          },
        ],
      },
      {
        input: JSON.stringify({ sendLinkAfterCall: true }),
        content: "Done — I'll send that link right over. Have a great day!",
      },
    ]);

    const session = new voice.AgentSession({
      llm: fakeLlm,
      vad: null,
    });
    const agent = new voice.Agent({
      instructions: buildInterviewInstructions(config),
      tools: createDailyCallAgentTools(runtime, { includeEndCall: false }),
    });

    session.on(voice.AgentSessionEventTypes.ConversationItemAdded, (ev) => {
      if (ev.item.type !== "message") return;
      const text = ev.item.textContent?.trim();
      if (!text) return;
      if (ev.item.role === "user") {
        runtime.recordCommittedUserTurn({ text, elapsedSeconds: 20 });
      } else if (ev.item.role === "assistant") {
        runtime.recordAssistantTurn({ text, elapsedSeconds: 22 });
      }
    });

    await session.start({ agent });
    runtime.recordAssistantTurn({ text: started.greeting, elapsedSeconds: 0 });

    const r1 = await session
      .run({
        userInput: "Sounds good as is, no extra updates today.",
      })
      .wait();
    r1.expect
      .nextEvent()
      .isMessage({ role: "assistant" });
    r1.expect.noMoreEvents();

    const r2 = await session
      .run({
        userInput: "Yes please send me the link.",
      })
      .wait();
    r2.expect
      .nextEvent()
      .isFunctionCall({
        name: "set_post_link_delivery",
        args: { sendLinkAfterCall: true },
      });
    r2.expect
      .nextEvent()
      .isFunctionCallOutput({
        output: JSON.stringify({ sendLinkAfterCall: true }),
      });
    r2.expect.nextEvent().isMessage({ role: "assistant" });
    r2.expect.noMoreEvents();

    await session.close();

    const payload = runtime.finalizeWebhookEvent(42);
    expect(payload.callOutcome?.preparedPostId).toBe("post-abc");
    expect(payload.callOutcome?.additionNotes).toEqual([]);
    expect(payload.callOutcome?.sendPostLinkAfterCall).toBe(true);
    expect(payload.callOutcome?.postLinkPreferenceAsked).toBe(true);
    expect(payload.transcriptText).toContain("Sounds good as is");
    expect(payload.transcriptText).toContain("Yes please send me the link.");
  });

  it("captures a new customer problem and asks today vs later via @livekit/agents AgentSession", async () => {
    const config = {
      workspaceId: "00000000-0000-4000-a000-000000000001",
      sessionId: "00000000-0000-4000-a000-000000000021",
      founderName: "Garvit",
      mode: "daily_phone_call" as const,
      preparedPost: {
        postId: "post-abc",
        topic: "Why 2-minute voice notes beat blank-page AI prompts",
        spokenSummary: "Quick story about voice notes.",
        status: "scheduled" as const,
        publishTimeLabel: "09:30 AM",
      },
    };
    const runtime = new VoiceInterviewSessionRuntime(config);
    runtime.start();

    const captureOutput = JSON.stringify({
      problemId: "prob_1",
      postTiming: "unspecified",
      needsTimingQuestion: true,
    });
    const timingOutput = JSON.stringify({
      ok: true,
      problemId: "prob_1",
      timing: "later",
    });

    const fakeLlm = new voice.testing.FakeLLM([
      {
        input:
          "A customer told us today they waste hours rewriting AI drafts that sound too robotic.",
        toolCalls: [
          {
            name: "capture_customer_problem",
            args: {
              problemSummary:
                "Customers waste hours rewriting robotic AI drafts",
              customerContext:
                "Shared during today's check-in call",
              postTiming: "ask_user",
            },
          },
        ],
      },
      {
        input: captureOutput,
        content:
          "That's a great angle — I've noted it down. Do you want a post based on that today, or save it for later?",
      },
      {
        input: "Save it for later, keep today's post.",
        toolCalls: [
          {
            name: "set_customer_problem_timing",
            args: {
              timing: "later",
              problemId: "prob_1",
            },
          },
        ],
      },
      {
        input: timingOutput,
        content:
          "Got it, saved for later and keeping today's post on track. Want me to send the post link after we hang up?",
      },
    ]);

    const session = new voice.AgentSession({
      llm: fakeLlm,
      vad: null,
    });
    const agent = new voice.Agent({
      instructions: buildInterviewInstructions(config),
      tools: createDailyCallAgentTools(runtime, { includeEndCall: false }),
    });

    session.on(voice.AgentSessionEventTypes.ConversationItemAdded, (ev) => {
      if (ev.item.type !== "message") return;
      const text = ev.item.textContent?.trim();
      if (!text) return;
      if (ev.item.role === "user") {
        runtime.recordCommittedUserTurn({ text, elapsedSeconds: 30 });
      } else if (ev.item.role === "assistant") {
        runtime.recordAssistantTurn({ text, elapsedSeconds: 32 });
      }
    });

    await session.start({ agent });

    const r1 = await session
      .run({
        userInput:
          "A customer told us today they waste hours rewriting AI drafts that sound too robotic.",
      })
      .wait();
    r1.expect
      .nextEvent()
      .isFunctionCall({ name: "capture_customer_problem" });
    r1.expect
      .nextEvent()
      .isFunctionCallOutput({ output: captureOutput });
    r1.expect.nextEvent().isMessage({ role: "assistant" });
    r1.expect.noMoreEvents();

    const r2 = await session
      .run({
        userInput: "Save it for later, keep today's post.",
      })
      .wait();
    r2.expect
      .nextEvent()
      .isFunctionCall({
        name: "set_customer_problem_timing",
        args: { timing: "later", problemId: "prob_1" },
      });
    r2.expect
      .nextEvent()
      .isFunctionCallOutput({ output: timingOutput });
    r2.expect.nextEvent().isMessage({ role: "assistant" });
    r2.expect.noMoreEvents();

    await session.close();

    const payload = runtime.finalizeWebhookEvent(64);
    expect(payload.callOutcome?.customerProblems).toEqual([
      {
        id: "prob_1",
        problemSummary: "Customers waste hours rewriting robotic AI drafts",
        customerContext: "Shared during today's check-in call",
        postTiming: "later",
      },
    ]);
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

  it("parses LiveKit outbound SIP room metadata cleanly including preparedPost", () => {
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
        founderName: "Garvit Bansal",
        phoneE164: "+14155552671",
        preparedPost: {
          postId: "post-xyz",
          topic: "Why 2-minute calls beat blank docs",
          spokenSummary: "Short story on spoken capture.",
          status: "scheduled",
          publishTimeLabel: "09:30 AM",
        },
      })
    );
    expect(dailyCfg?.mode).toBe("daily_phone_call");
    expect(dailyCfg?.sessionId).toBe("sess-2");
    expect(dailyCfg?.preparedPost?.postId).toBe("post-xyz");
    expect(parseLiveKitVoiceRoomMetadata("{bad-json")).toBeNull();
    expect(parseLiveKitVoiceRoomMetadata(undefined)).toBeNull();

    const withWebhook = parseLiveKitVoiceRoomMetadata(
      JSON.stringify({
        mode: "phone_verification",
        workspaceId: "ws-3",
        founderName: "Garvit",
        verificationCode: "7319",
        webhookUrl: "https://brandtopostv2-cxwj.vercel.app/api/webhooks/livekit",
      })
    );
    expect(withWebhook?.webhookUrl).toBe(
      "https://brandtopostv2-cxwj.vercel.app/api/webhooks/livekit"
    );
  });

  it("formats verification spoken digits, builds OTP script, and signs webhook posts", async () => {
    expect(buildVerificationSpokenDigits("4829")).toBe("4, 8, 2, 9");
    const script = buildVerificationCallScript({
      workspaceId: "ws-1",
      founderName: "Garvit",
      mode: "phone_verification",
      verificationCode: "4829",
    });
    expect(script).toContain("BrandToPost verification assistant");
    expect(script.match(/4, 8, 2, 9/g)?.length).toBe(2);

    const payload = {
      eventId: "lk_evt_test_1",
      event: "call.completed" as const,
      workspaceId: "00000000-0000-4000-a000-000000000001",
      transcriptText: "We shipped voice calling today.",
      durationSec: 45,
      occurredAtIso: new Date().toISOString(),
    };
    const captured: { url?: string; sig?: string; body?: string } = {};
    const res = await postSignedLiveKitWebhook({
      webhookUrl: "https://example.com/api/webhooks/livekit",
      webhookSecret: "whsec_test_123",
      payload,
      fetchImpl: (async (url, init) => {
        captured.url = String(url);
        const h = new Headers(init?.headers);
        captured.sig = h.get("x-livekit-signature") ?? "";
        captured.body = String(init?.body ?? "");
        return new Response(JSON.stringify({ received: true }), { status: 200 });
      }) as typeof fetch,
    });
    expect(res.ok).toBe(true);
    expect(captured.url).toBe("https://example.com/api/webhooks/livekit");
    expect(captured.sig).toBe(
      signLiveKitWebhookPayload(captured.body!, "whsec_test_123")
    );
  });

  it("parses onboarding_orb and browser_self metadata with questions and builds concise onboarding instructions", () => {
    const onboardingCfg = parseLiveKitVoiceRoomMetadata(
      JSON.stringify({
        mode: "onboarding_orb",
        workspaceId: "ws-onb-1",
        roomName: "btp_onboarding_ws-onb-1",
        founderName: "Garvit Bansal",
        questions: [
          "What happened on a customer call this week?",
          "What concrete metric proved it?",
        ],
      })
    );
    expect(onboardingCfg).toEqual({
      mode: "onboarding_orb",
      workspaceId: "ws-onb-1",
      roomName: "btp_onboarding_ws-onb-1",
      founderName: "Garvit Bansal",
      questions: [
        "What happened on a customer call this week?",
        "What concrete metric proved it?",
      ],
    });

    const instructions = buildInterviewInstructions(onboardingCfg!);
    expect(instructions).toContain("2-turn onboarding story capture");
    expect(instructions).toContain("What happened on a customer call this week?");
    expect(instructions).toContain("What concrete metric proved it?");

    const studioCfg = parseLiveKitVoiceRoomMetadata(
      JSON.stringify({
        mode: "browser_self",
        workspaceId: "ws-studio-1",
        sessionId: "sess-123",
        roomName: "btp_studio_ws-studio-1",
        founderName: "Garvit",
        promptId: "free",
        questions: ["Q1", "Q2", "Q3"],
      })
    );
    expect(studioCfg?.mode).toBe("browser_self");
    expect(studioCfg?.sessionId).toBe("sess-123");
    expect(studioCfg?.promptId).toBe("free");
    expect(studioCfg?.interviewStyle).toBe("freestyle");
    expect(resolveBrowserInterviewStyle(studioCfg!)).toBe("freestyle");
    expect(studioCfg?.questions).toEqual(["Q1", "Q2", "Q3"]);
  });

  it("allows browser_self sessions beyond 3 minutes without premature TCPA cutoff or spoken opt-out", () => {
    const midBrowser = processSpokenTurn({
      utterance: "I told my sales reps to stop calling cold leads and focus on inbound stories.",
      elapsedSeconds: 271,
      mode: "browser_self",
    });
    expect(midBrowser.shouldTerminateImmediately).toBe(false);
    expect(midBrowser.optedOut).toBe(false);

    const browserCap = processSpokenTurn({
      utterance: "Wrapping up at ten minutes",
      elapsedSeconds: 600,
      mode: "browser_self",
    });
    expect(browserCap.shouldTerminateImmediately).toBe(true);
    expect(browserCap.reason).toBe("MAX_CALL_DURATION_REACHED");
  });

  it("drives guided 1-2-3 browser interviews hands-free via advance_question and complete_interview tools", async () => {
    const config = {
      workspaceId: "00000000-0000-4000-a000-000000000001",
      sessionId: "00000000-0000-4000-a000-000000000030",
      founderName: "Garvit",
      mode: "browser_self" as const,
      promptId: "call",
      interviewStyle: "guided_3q" as const,
      questions: [
        "What came up on a customer call recently?",
        "Was there a specific number or quote?",
        "What is the one takeaway people should remember?",
      ],
    };

    const instructions = buildInterviewInstructions(config);
    expect(instructions).toContain("advance_question");
    expect(instructions).toContain("complete_interview");

    const runtime = new VoiceInterviewSessionRuntime(config);
    runtime.start();

    const advancedEvents: Array<{ questionIndex: number; questionText: string }> =
      [];
    const completedEvents: Array<{ reason: string }> = [];

    const tools = createBrowserInterviewTools(runtime, {
      interviewStyle: "guided_3q",
      onQuestionAdvanced: (evt) => {
        advancedEvents.push({
          questionIndex: evt.questionIndex,
          questionText: evt.questionText,
        });
      },
      onInterviewCompleted: (evt) => {
        completedEvents.push({ reason: evt.reason });
      },
    });

    const advanceToQ2Out = JSON.stringify({
      ok: true,
      questionNumber: 2,
      nextQuestionText: "Was there a specific number or quote?",
      instruction:
        'Now react briefly in one short sentence and ask Question 2: "Was there a specific number or quote?"',
    });
    const completeOut = JSON.stringify({
      ok: true,
      status: "wrapping_up",
      instruction:
        "Say one short, warm closing sentence letting them know you're wrapping up their 3 LinkedIn drafts now, then stop asking questions.",
    });

    const fakeLlm = new voice.testing.FakeLLM([
      {
        input: "A customer told me they hate staring at blank LinkedIn docs.",
        toolCalls: [
          {
            name: "advance_question",
            args: { nextQuestionIndex: 1, realMomentCaptured: true },
          },
        ],
      },
      {
        input: advanceToQ2Out,
        content:
          "That blank-page friction is so real — was there a specific number or quote from that call?",
      },
      {
        input: "Always wear both developer and user hats. I'm done!",
        toolCalls: [
          {
            name: "complete_interview",
            args: {
              reason: "all_questions_answered",
              clearTakeawayCaptured: true,
            },
          },
        ],
      },
      {
        input: completeOut,
        content:
          "Awesome takeaway — I'm wrapping up your 3 LinkedIn drafts now!",
      },
    ]);

    const session = new voice.AgentSession({ llm: fakeLlm, vad: null });
    const agent = new voice.Agent({ instructions, tools });
    await session.start({ agent });

    const r1 = await session
      .run({
        userInput:
          "A customer told me they hate staring at blank LinkedIn docs.",
      })
      .wait();
    r1.expect
      .nextEvent()
      .isFunctionCall({
        name: "advance_question",
        args: { nextQuestionIndex: 1, realMomentCaptured: true },
      });
    r1.expect.nextEvent().isFunctionCallOutput({ output: advanceToQ2Out });
    r1.expect.nextEvent().isMessage({ role: "assistant" });
    r1.expect.noMoreEvents();

    const r2 = await session
      .run({
        userInput: "Always wear both developer and user hats. I'm done!",
      })
      .wait();
    r2.expect
      .nextEvent()
      .isFunctionCall({
        name: "complete_interview",
        args: {
          reason: "all_questions_answered",
          clearTakeawayCaptured: true,
        },
      });
    r2.expect.nextEvent().isFunctionCallOutput({ output: completeOut });
    r2.expect.nextEvent().isMessage({ role: "assistant" });
    r2.expect.noMoreEvents();

    await session.close();

    expect(advancedEvents).toEqual([
      {
        questionIndex: 1,
        questionText: "Was there a specific number or quote?",
      },
    ]);
    expect(completedEvents).toEqual([{ reason: "all_questions_answered" }]);
    expect(runtime.getCurrentQuestionIndex()).toBe(1);
    expect(runtime.isBrowserInterviewCompleted()).toBe(true);
  });

  it("configures freestyle browser_self as an uninterrupted monologue without advance_question", () => {
    const config = {
      workspaceId: "00000000-0000-4000-a000-000000000001",
      founderName: "Garvit",
      mode: "browser_self" as const,
      promptId: "free",
      interviewStyle: "freestyle" as const,
    };

    const greeting = buildMandatoryAiDisclosureGreeting(config);
    expect(greeting).toContain("talk freely");
    expect(greeting).toContain("I'm done");

    const instructions = buildInterviewInstructions(config);
    expect(instructions).toContain("FREESTYLE");
    expect(instructions).toContain("Do NOT force a 3-question interview");
    expect(instructions).toContain("complete_interview");

    const runtime = new VoiceInterviewSessionRuntime(config);
    const tools = createBrowserInterviewTools(runtime, {
      interviewStyle: "freestyle",
    });
    expect(tools).toHaveLength(1);
  });

  it("strips Daily AI Call prefixes from greeting topics and guards against premature turn-1 end_call hangups", async () => {
    const config = {
      workspaceId: "00000000-0000-4000-a000-000000000001",
      sessionId: "00000000-0000-4000-a000-000000000040",
      founderName: "Garvit Bansal",
      mode: "daily_phone_call" as const,
      preparedPost: {
        postId: "post-clean",
        topic: "Daily AI Call · Daily AI Call · Why peer-vetted crew hiring beats open directories",
        spokenSummary: "Peer-vetted crew networks eliminate production hiring noise.",
        status: "draft" as const,
        publishTimeLabel: "09:30 AM",
      },
    };

    const greeting = buildMandatoryAiDisclosureGreeting(config);
    expect(greeting).toContain("Why peer-vetted crew hiring beats open directories");
    expect(greeting).not.toContain("Daily AI Call");

    const instructions = buildInterviewInstructions(config);
    expect(instructions).toContain("NEVER mistake 'go ahead' for 'hang up'");

    const runtime = new VoiceInterviewSessionRuntime(config);
    runtime.start();

    const approvedReasons: string[] = [];
    const tools = createDailyCallAgentTools(runtime, {
      includeEndCall: true,
      onEndCallApproved: ({ reason }) => {
        approvedReasons.push(reason);
      },
    });

    const firstTurnRefusal = JSON.stringify({
      allowHangup: false,
      status: "confirm_first_turn_exit",
      instruction:
        "Do NOT hang up on the very first turn — phone audio can mishear 'go ahead'. Ask one short sentence to confirm whether they want to go ahead with today's quick check-in or wrap up for now.",
    });
    const missingLinkRefusal = JSON.stringify({
      allowHangup: false,
      status: "missing_link_offer",
      instruction:
        "Do NOT end the call yet. Briefly ask if they want the post preview link sent after the call (and record their choice with set_post_link_delivery) before calling end_call.",
    });
    const linkSavedOutput = JSON.stringify({ sendLinkAfterCall: true });
    const approvedOutput = JSON.stringify({
      allowHangup: true,
      status: "ending_call",
      instruction:
        "Say one brief, warm goodbye sentence letting them know you'll take care of today's post, then stop speaking.",
    });

    const fakeLlm = new voice.testing.FakeLLM([
      {
        input: "Yeah, go ahead.",
        toolCalls: [
          {
            name: "end_call",
            args: { reason: "caller_explicit_goodbye" },
          },
        ],
      },
      {
        input: firstTurnRefusal,
        content:
          "Just checking — did you want to go ahead with today's quick check-in or wrap up for now?",
      },
      {
        input: "Go ahead, today's post sounds good as is.",
        toolCalls: [
          {
            name: "end_call",
            args: { reason: "checkin_complete" },
          },
        ],
      },
      {
        input: missingLinkRefusal,
        content: "Awesome! Want me to email you the post preview link after this call?",
      },
      {
        input: "Yes please send it.",
        toolCalls: [
          {
            name: "set_post_link_delivery",
            args: { sendLinkAfterCall: true },
          },
        ],
      },
      {
        input: linkSavedOutput,
        toolCalls: [
          {
            name: "end_call",
            args: { reason: "checkin_complete" },
          },
        ],
      },
      {
        input: approvedOutput,
        content: "Got it, I'll send that link right over. Have a great day!",
      },
    ]);

    const session = new voice.AgentSession({ llm: fakeLlm, vad: null });
    const agent = new voice.Agent({ instructions, tools });
    await session.start({ agent });

    // Turn 1: premature end_call must be refused so the call does NOT disconnect
    const r1 = await session.run({ userInput: "Yeah, go ahead." }).wait();
    r1.expect
      .nextEvent()
      .isFunctionCall({
        name: "end_call",
        args: { reason: "caller_explicit_goodbye" },
      });
    r1.expect.nextEvent().isFunctionCallOutput({ output: firstTurnRefusal });
    r1.expect.nextEvent().isMessage({ role: "assistant" });
    r1.expect.noMoreEvents();
    expect(approvedReasons).toEqual([]);
    expect(runtime.isCallEndApproved()).toBe(false);

    // Turn 2: checkin_complete before link offer is also refused
    const r2 = await session
      .run({ userInput: "Go ahead, today's post sounds good as is." })
      .wait();
    r2.expect
      .nextEvent()
      .isFunctionCall({
        name: "end_call",
        args: { reason: "checkin_complete" },
      });
    r2.expect.nextEvent().isFunctionCallOutput({ output: missingLinkRefusal });
    r2.expect.nextEvent().isMessage({ role: "assistant" });
    r2.expect.noMoreEvents();
    expect(approvedReasons).toEqual([]);

    // Turn 3: after set_post_link_delivery, end_call is approved cleanly
    const r3 = await session.run({ userInput: "Yes please send it." }).wait();
    r3.expect
      .nextEvent()
      .isFunctionCall({
        name: "set_post_link_delivery",
        args: { sendLinkAfterCall: true },
      });
    r3.expect.nextEvent().isFunctionCallOutput({ output: linkSavedOutput });
    r3.expect
      .nextEvent()
      .isFunctionCall({
        name: "end_call",
        args: { reason: "checkin_complete" },
      });
    r3.expect.nextEvent().isFunctionCallOutput({ output: approvedOutput });
    r3.expect.nextEvent().isMessage({ role: "assistant" });
    r3.expect.noMoreEvents();

    expect(approvedReasons).toEqual(["checkin_complete"]);
    expect(runtime.isCallEndApproved()).toBe(true);

    // If caller speaks during goodbye/settle, cancelling pending end_call resets approval
    runtime.cancelPendingCallEnd();
    expect(runtime.isCallEndApproved()).toBe(false);

    await session.close();
  });
});
