"use client";

import type { KickoffInterviewTemplate } from "@brandtopost/core";
import { useEffect, useRef, useState, useTransition } from "react";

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
  const [answer1, setAnswer1] = useState(initialAnswer1);
  const [answer2, setAnswer2] = useState(initialAnswer2);
  const [showFollowUp, setShowFollowUp] = useState(Boolean(initialAnswer1));
  const [orbLabel, setOrbLabel] = useState(
    initialAnswer2 ? "Done ✓" : initialAnswer1 ? "Tap to Reply" : "Tap to Talk"
  );
  const [orbHelper, setOrbHelper] = useState(
    initialAnswer2
      ? "Story captured & background scan 100% finished!"
      : "Speak for 25 seconds — your AI Ghostwriter will ask 1 smart follow-up."
  );
  const [isSaving, startSave] = useTransition();
  const streamTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (streamTimerRef.current) {
        clearInterval(streamTimerRef.current);
      }
    };
  }, []);

  function scrollFeedToBottom() {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }

  function streamSpokenWords(
    fullText: string,
    setter: (val: string) => void,
    onComplete: () => void
  ) {
    const words = fullText.split(" ");
    let index = 0;
    setter("");

    if (streamTimerRef.current) {
      clearInterval(streamTimerRef.current);
    }

    streamTimerRef.current = setInterval(() => {
      if (index >= words.length) {
        if (streamTimerRef.current) {
          clearInterval(streamTimerRef.current);
          streamTimerRef.current = null;
        }
        onComplete();
        return;
      }
      const nextWord = words[index] ?? "";
      index += 1;
      setter(words.slice(0, index).join(" "));
      void nextWord;
      scrollFeedToBottom();
    }, 60);
  }

  async function handleOrbTap() {
    if (isListening) return;
    setIsListening(true);
    setOrbLabel("Listening...");
    setOrbHelper("Speak naturally—your ghostwriter is listening...");

    try {
      await fetch("/api/voice/onboarding-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contextSummary: `${displayRole} · ${primaryVibe}`,
        }),
      });
    } catch {
      // Graceful fallback to local capture if offline
    }

    if (turn === 1) {
      streamSpokenWords(interview.a1, setAnswer1, () => {
        setIsListening(false);
        setOrbHelper("AI Ghostwriter is asking 1 quick follow-up...");
        setTimeout(() => {
          setShowFollowUp(true);
          setTurn(2);
          setOrbLabel("Tap to Reply");
          setOrbHelper("Tap the circle to answer the AI’s follow-up question.");
          scrollFeedToBottom();
        }, 380);
      });
    } else {
      streamSpokenWords(interview.a2, setAnswer2, () => {
        setIsListening(false);
        setOrbLabel("Done ✓");
        setOrbHelper("Story captured & background scan 100% finished!");
        onToast('Story captured — click "Bring Everything Together →"');
      });
    }
  }

  function handleQuickPill(text: string) {
    if (isListening) return;
    if (turn === 1) {
      setAnswer1(text);
      setTimeout(() => {
        setShowFollowUp(true);
        setTurn(2);
        setOrbLabel("Tap to Reply");
        setOrbHelper("Answer the follow-up question by voice—or tap below.");
        scrollFeedToBottom();
      }, 300);
    } else {
      setAnswer2(text);
      setOrbLabel("Done ✓");
      setOrbHelper("Story captured & scan finished! Click next below.");
    }
  }

  function handleAdvance(skip: boolean) {
    startSave(async () => {
      await onNext(skip ? "" : answer1, skip ? "" : answer2);
    });
  }

  const activePills = turn === 1 ? interview.pills1 : interview.pills2;

  return (
    <section id="step-6" className="max-w-2xl mx-auto">
      <div className="text-center mb-4">
        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-cobalt">
          30-Second AI Ghostwriter
        </span>
        <h2 className="serif-heading text-3xl sm:text-[38px] leading-tight font-normal text-ink mt-1 mb-1">
          Let’s pull out one real story while your scan wraps up.
        </h2>
        <p className="text-xs sm:text-sm text-ink-soft max-w-lg mx-auto">
          Talk for 25 seconds (or tap a thought below) so your fetched profile,
          brand context, and real story come together.
        </p>
      </div>

      <div className="bg-white border border-rule rounded-2xl p-5 space-y-4">
        <div
          ref={feedRef}
          className="space-y-2.5 max-h-[190px] overflow-y-auto pr-1"
        >
          <div className="flex items-start gap-2.5">
            <div className="w-7 h-7 rounded-full bg-cobalt text-paper text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
              AI
            </div>
            <div className="bg-surface rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-[13px] text-ink leading-relaxed">
              “As a <strong>{displayRole}</strong> with a{" "}
              <strong>{primaryVibe}</strong> voice, {interview.q1}”
            </div>
          </div>

          {answer1 ? (
            <div className="flex items-start justify-end gap-2">
              <div className="bg-ink text-paper rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed max-w-md">
                {answer1}
              </div>
            </div>
          ) : null}

          {showFollowUp ? (
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-full bg-cobalt text-paper text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                AI
              </div>
              <div className="bg-surface rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-[13px] text-ink leading-relaxed">
                “{interview.q2}”
              </div>
            </div>
          ) : null}

          {answer2 ? (
            <div className="flex items-start justify-end gap-2">
              <div className="bg-ink text-paper rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed max-w-md">
                {answer2}
              </div>
            </div>
          ) : null}
        </div>

        <div className="pt-3 border-t border-rule flex flex-col items-center">
          <button
            type="button"
            onClick={handleOrbTap}
            className="relative flex items-center justify-center w-24 h-24 mb-1.5 cursor-pointer"
          >
            <div className="absolute inset-0 rounded-full border border-cobalt/25" />
            <div
              className={`${
                isListening ? "orb-user orb-listening" : "orb-ai"
              } relative w-20 h-20 rounded-full flex flex-col items-center justify-center text-center text-paper transition-all`}
            >
              <div className="flex items-center gap-1 h-3.5">
                <span className="vbar w-1 h-2 bg-paper/90 rounded-full" />
                <span className="vbar w-1 h-3.5 bg-paper rounded-full" />
                <span className="vbar w-1 h-3.5 bg-paper rounded-full" />
                <span className="vbar w-1 h-2.5 bg-paper/90 rounded-full" />
              </div>
              <span className="text-[9px] tracking-widest uppercase mt-1">
                {orbLabel}
              </span>
            </div>
          </button>

          <p className="text-[11px] text-muted text-center">{orbHelper}</p>

          <div className="mt-3 w-full">
            <div className="text-[11px] text-muted text-center mb-1.5">
              Or tap a thought if you can’t talk right now:
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {activePills.map((pill) => (
                <button
                  key={pill}
                  type="button"
                  onClick={() => handleQuickPill(pill)}
                  className="px-3 py-1 rounded-full border border-rule bg-paper hover:border-ink text-[11px] text-ink transition-colors cursor-pointer"
                >
                  {pill}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="text-xs text-muted hover:text-ink cursor-pointer"
          >
            ← Back
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleAdvance(true)}
            className="text-xs font-medium text-ink-soft hover:text-ink underline underline-offset-4 cursor-pointer"
          >
            Skip Voice → Combine My Profile
          </button>
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={() => handleAdvance(false)}
          className="w-full sm:w-auto px-6 py-3 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-sm font-medium rounded-xl transition-colors cursor-pointer"
        >
          {isSaving ? "Combining…" : "Bring Everything Together →"}
        </button>
      </div>
    </section>
  );
}
