"use client";

import type { KickoffInterviewTemplate } from "@brandtopost/core";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  BrowserAudioRecorder,
  LiveKitGeminiVoiceClient,
} from "@/lib/livekit-voice-client";

export interface Step6VoiceKickoffProps {
  displayRole: string;
  primaryVibe: string;
  interview: KickoffInterviewTemplate;
  initialAnswer1: string;
  initialAnswer2: string;
  onToast: (message: string) => void;
  onBack: () => void;
  onNext: (answer1: string, answer2: string) => Promise<void>;
}

export function Step6VoiceKickoff({
  displayRole,
  primaryVibe,
  interview,
  initialAnswer1,
  initialAnswer2,
  onToast,
  onBack,
  onNext,
}: Step6VoiceKickoffProps) {
  const [turn, setTurn] = useState<1 | 2>(initialAnswer1 ? 2 : 1);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceEngine, setVoiceEngine] = useState<
    "idle" | "connecting" | "gemini-live" | "gemini-transcribe"
  >("idle");
  const [answer1, setAnswer1] = useState(initialAnswer1);
  const [answer2, setAnswer2] = useState(initialAnswer2);
  const [showFollowUp, setShowFollowUp] = useState(Boolean(initialAnswer1));
  const [orbLabel, setOrbLabel] = useState(
    initialAnswer2
      ? "Captured ✓"
      : initialAnswer1
        ? "Tap to reply"
        : "Tap to speak"
  );
  const [orbHelper, setOrbHelper] = useState(
    initialAnswer2
      ? "Ready to combine into your Brand Brain."
      : "25 seconds is plenty."
  );
  const [isSaving, startSave] = useTransition();
  const liveClientRef = useRef<LiveKitGeminiVoiceClient | null>(null);
  const recorderRef = useRef<BrowserAudioRecorder | null>(null);
  const turnRef = useRef<1 | 2>(initialAnswer1 ? 2 : 1);
  const answer1Ref = useRef(initialAnswer1);
  const answer2Ref = useRef(initialAnswer2);
  const baseAnswerRef = useRef("");
  const turnSegmentsRef = useRef<Map<string, string>>(new Map());
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    turnRef.current = turn;
  }, [turn]);

  useEffect(() => {
    answer1Ref.current = answer1;
  }, [answer1]);

  useEffect(() => {
    answer2Ref.current = answer2;
  }, [answer2]);

  useEffect(() => {
    return () => {
      void liveClientRef.current?.disconnect();
      liveClientRef.current = null;
      recorderRef.current?.abort();
      recorderRef.current = null;
    };
  }, []);

  function scrollFeedToBottom() {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }

  function applyTurnFinalState(latestAnswer: string) {
    if (turnRef.current === 1) {
      if (latestAnswer.trim().length > 0) {
        setShowFollowUp(true);
        setTurn(2);
        turnRef.current = 2;
        setOrbLabel("Tap to speak");
        setOrbHelper("Add one quick proof point—or type below.");
      } else {
        setOrbLabel("Tap to speak");
        setOrbHelper("25 seconds is plenty, or type your answer below.");
      }
    } else {
      setOrbLabel(latestAnswer.trim().length > 0 ? "Captured ✓" : "Tap to reply");
      setOrbHelper(
        latestAnswer.trim().length > 0
          ? "Ready to combine into your Brand Brain."
          : "Add one quick proof point—or type below."
      );
    }
  }

  async function stopMicCapture() {
    if (liveClientRef.current) {
      const client = liveClientRef.current;
      liveClientRef.current = null;
      await client.disconnect();
    }

    const activeRecorder = recorderRef.current;
    if (activeRecorder && activeRecorder.isRecording) {
      recorderRef.current = null;
      setIsListening(false);
      setIsTranscribing(true);
      setOrbLabel("Transcribing with Gemini…");
      setOrbHelper("Cleaning up your spoken answer…");

      let latestAnswer =
        turnRef.current === 1 ? answer1Ref.current : answer2Ref.current;

      try {
        const res = await activeRecorder.stopAndTranscribe(
          turnRef.current === 1 ? interview.q1 : interview.q2
        );
        if (!res.empty && res.text) {
          const merged = [baseAnswerRef.current, res.text]
            .filter(Boolean)
            .join(" ")
            .trim();
          latestAnswer = merged;
          if (turnRef.current === 1) {
            setAnswer1(merged);
            answer1Ref.current = merged;
          } else {
            setAnswer2(merged);
            answer2Ref.current = merged;
          }
          scrollFeedToBottom();
        } else if (!latestAnswer.trim()) {
          onToast(
            "Didn't catch any speech — try speaking a bit closer or type below."
          );
        }
      } catch (err) {
        onToast(
          err instanceof Error
            ? err.message
            : "Could not transcribe audio — type your story below."
        );
      } finally {
        setIsTranscribing(false);
        setVoiceEngine("idle");
        applyTurnFinalState(latestAnswer);
      }
      return;
    }

    setIsListening(false);
    setVoiceEngine("idle");
    const latestAnswer =
      turnRef.current === 1 ? answer1Ref.current : answer2Ref.current;
    applyTurnFinalState(latestAnswer);
  }

  async function startRecorderFallback() {
    try {
      const recorder = new BrowserAudioRecorder();
      await recorder.start();
      recorderRef.current = recorder;
      setVoiceEngine("gemini-transcribe");
      setIsListening(true);
      setOrbLabel("Recording (Gemini Transcribe) · tap to stop");
      setOrbHelper("Speak naturally — tap again to transcribe with Gemini.");
    } catch (err) {
      setIsListening(false);
      setVoiceEngine("idle");
      setOrbLabel("Tap to speak");
      setOrbHelper("Mic permission needed, or type your answer below.");
      onToast(
        err instanceof Error
          ? err.message
          : "Could not start microphone — type your story below."
      );
    }
  }

  async function handleOrbTap() {
    if (isTranscribing) return;
    if (isListening) {
      await stopMicCapture();
      return;
    }

    baseAnswerRef.current = (
      turnRef.current === 1 ? answer1Ref.current : answer2Ref.current
    ).trim();
    turnSegmentsRef.current.clear();

    setIsListening(true);
    setVoiceEngine("connecting");
    setOrbLabel("Connecting to Gemini 4 Live…");
    setOrbHelper("Requesting microphone & connecting…");

    let tokenData: {
      roomName?: string;
      participantToken?: string;
      wsUrl?: string;
    } | null = null;

    try {
      const res = await fetch("/api/voice/onboarding-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contextSummary: `${displayRole} · ${primaryVibe}`,
          questions: [interview.q1, interview.q2],
        }),
      });
      if (res.ok) {
        tokenData = (await res.json()) as {
          roomName?: string;
          participantToken?: string;
          wsUrl?: string;
        };
      }
    } catch {
      tokenData = null;
    }

    const wsUrl = tokenData?.wsUrl ?? "";
    const participantToken = tokenData?.participantToken ?? "";
    const canConnectLiveKit =
      Boolean(wsUrl) &&
      Boolean(participantToken) &&
      !wsUrl.includes("fake.livekit.local");

    if (!canConnectLiveKit) {
      await startRecorderFallback();
      return;
    }

    const client = new LiveKitGeminiVoiceClient({
      onStateChange: (state) => {
        if (state === "agent_ready") {
          setVoiceEngine("gemini-live");
          setOrbLabel("Listening (Gemini 4 Live) · tap to stop");
          setOrbHelper("Speak naturally — Gemini 4 Live is listening & replying.");
        } else if (state === "connected") {
          setOrbLabel("Connecting to Gemini 4 Live…");
          setOrbHelper("Mic live — waiting for Gemini 4 Live to join…");
        }
      },
      onTranscript: (evt) => {
        if (evt.speaker !== "USER") return;
        turnSegmentsRef.current.set(evt.segmentId, evt.text);
        const merged = [
          baseAnswerRef.current,
          ...turnSegmentsRef.current.values(),
        ]
          .filter(Boolean)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        if (!merged) return;
        if (turnRef.current === 1) {
          setAnswer1(merged);
          answer1Ref.current = merged;
        } else {
          setAnswer2(merged);
          answer2Ref.current = merged;
        }
        scrollFeedToBottom();
      },
      onFallbackNeeded: () => {
        liveClientRef.current = null;
        void startRecorderFallback();
      },
      onError: (message) => {
        liveClientRef.current = null;
        setIsListening(false);
        setVoiceEngine("idle");
        setOrbLabel("Tap to speak");
        setOrbHelper(message);
        onToast(message);
      },
    });

    liveClientRef.current = client;
    await client.connect({
      wsUrl,
      token: participantToken,
      agentJoinTimeoutMs: 6000,
    });
  }

  function handleQuickPill(text: string) {
    if (isListening) return;
    if (turn === 1) {
      setAnswer1(text);
      setTimeout(() => {
        setShowFollowUp(true);
        setTurn(2);
        setOrbLabel("Tap to reply");
        setOrbHelper("Add one quick proof point—or tap a take below.");
        scrollFeedToBottom();
      }, 300);
    } else {
      setAnswer2(text);
      setOrbLabel("Captured ✓");
      setOrbHelper("Ready to combine into your Brand Brain.");
    }
  }

  function handleAdvance(skip: boolean) {
    startSave(async () => {
      await onNext(skip ? "" : answer1, skip ? "" : answer2);
    });
  }

  const activePills = turn === 1 ? interview.pills1 : interview.pills2;
  const activeQuestion = showFollowUp ? interview.q2 : interview.q1;
  const shortRole = displayRole.split("/")[0]?.trim() || displayRole;

  return (
    <section id="step-6" className="w-full max-w-5xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Editorial Context + Quick Takes */}
        <div className="lg:col-span-5 flex flex-col justify-between py-1">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">
              Quick Story · Optional
            </span>
            <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl sm:text-[42px] leading-[1.1] text-ink mt-1.5 mb-2.5">
              Let’s pull out one real story.
            </h2>
            <p className="text-sm text-ink-soft leading-relaxed">
              Speak naturally for 25 seconds so your drafts are grounded in your
              lived experience—not generic templates.
            </p>
          </div>

          <div className="mt-6 lg:mt-0 pt-4 border-t border-rule/80">
            {!answer2 ? (
              <>
                <div className="text-xs font-medium text-ink-soft mb-2.5">
                  Can’t talk right now? Pick a quick take:
                </div>
                <div className="space-y-2">
                  {activePills.map((pill) => (
                    <button
                      key={pill}
                      type="button"
                      onClick={() => handleQuickPill(pill)}
                      className="w-full text-left px-4 py-2.5 rounded-xl border border-rule bg-white/75 hover:bg-white hover:border-ink/40 text-xs text-ink-soft hover:text-ink transition-all cursor-pointer"
                    >
                      {pill}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-3 text-xs text-emerald-900">
                <div className="font-semibold">✓ Story &amp; proof captured</div>
                <p className="text-emerald-800/90 mt-0.5">
                  Click “Bring Everything Together →” to review your Brand
                  Brain.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Dedicated Voice Prompt & Mic Studio */}
        <div className="lg:col-span-7 bg-white border border-rule rounded-2xl p-6 sm:p-7 shadow-[0_2px_14px_rgba(18,18,16,0.04)] flex flex-col justify-between min-h-[280px]">
          <div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted mb-5">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-soft">
                <span className="w-1.5 h-1.5 rounded-full bg-cobalt" />
                {showFollowUp ? "Follow-up · 2 of 2" : "Prompt · 1 of 2"}
              </span>
              <span className="truncate">
                {shortRole} · {primaryVibe}
              </span>
            </div>

            <div ref={feedRef} className="space-y-3">
              {answer1 && showFollowUp ? (
                <div className="rounded-xl bg-paper/80 border border-rule/80 px-3.5 py-2 text-xs text-ink-soft flex items-start gap-2">
                  <span className="text-emerald-700 font-semibold shrink-0 mt-0.5">
                    ✓
                  </span>
                  <span className="line-clamp-2">{answer1}</span>
                </div>
              ) : null}

              <p className="text-base sm:text-lg font-medium text-ink leading-relaxed text-center max-w-lg mx-auto py-1">
                “{activeQuestion}”
              </p>

              {!showFollowUp ? (
                <div className="mt-3">
                  <textarea
                    rows={2}
                    value={answer1}
                    onChange={(e) => setAnswer1(e.target.value)}
                    placeholder="Or type your answer in 1–2 sentences…"
                    className="clean-input w-full rounded-xl px-3.5 py-2 text-xs text-ink resize-none"
                  />
                  {answer1.trim().length > 0 ? (
                    <div className="mt-1.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setShowFollowUp(true);
                          setTurn(2);
                          setOrbLabel("Tap to reply");
                          setOrbHelper("Add one quick proof point—or type below.");
                        }}
                        className="text-[11px] font-medium text-cobalt hover:underline cursor-pointer"
                      >
                        Next follow-up question →
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="mt-3">
                  <textarea
                    rows={2}
                    value={answer2}
                    onChange={(e) => setAnswer2(e.target.value)}
                    placeholder="Add one concrete number, quote, or takeaway…"
                    className="clean-input w-full rounded-xl px-3.5 py-2 text-xs text-ink resize-none"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center">
            <button
              type="button"
              disabled={isTranscribing}
              onClick={() => void handleOrbTap()}
              aria-label={orbLabel}
              className="group relative flex items-center justify-center w-16 h-16 cursor-pointer disabled:opacity-70"
            >
              <span className="absolute inset-0 rounded-full border border-cobalt/20 group-hover:scale-105 transition-transform" />
              <span
                className={`${
                  isListening || isTranscribing
                    ? "orb-user orb-listening"
                    : answer2
                      ? "bg-emerald-700"
                      : "orb-ai"
                } relative w-13 h-13 rounded-full flex items-center justify-center text-paper transition-all`}
              >
                {answer2 && !isListening && !isTranscribing ? (
                  <span className="text-base font-semibold">✓</span>
                ) : (
                  <span className="flex items-center gap-1 h-4">
                    <span className="vbar w-1 h-2 bg-paper/90 rounded-full" />
                    <span className="vbar w-1 h-4 bg-paper rounded-full" />
                    <span className="vbar w-1 h-4 bg-paper rounded-full" />
                    <span className="vbar w-1 h-2.5 bg-paper/90 rounded-full" />
                  </span>
                )}
              </span>
            </button>

            <div className="text-xs font-medium text-ink mt-2 flex items-center gap-1.5">
              <span>{orbLabel}</span>
              {voiceEngine === "gemini-live" && (
                <span className="font-mono text-[10px] text-cobalt bg-surface px-1.5 py-0.5 rounded">
                  gemini-4-live
                </span>
              )}
              {voiceEngine === "gemini-transcribe" && (
                <span className="font-mono text-[10px] text-cobalt bg-surface px-1.5 py-0.5 rounded">
                  gemini-transcribe-1
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted text-center mt-0.5">
              {orbHelper}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="text-xs text-muted hover:text-ink transition-colors cursor-pointer"
        >
          ← Back
        </button>

        <div className="flex items-center gap-4 w-full sm:w-auto justify-end">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleAdvance(true)}
            className="text-xs text-muted hover:text-ink transition-colors cursor-pointer"
          >
            Skip story
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleAdvance(false)}
            className="px-6 py-3 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {isSaving ? "Combining…" : "Bring Everything Together →"}
          </button>
        </div>
      </div>
    </section>
  );
}
