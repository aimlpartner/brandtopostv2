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
        setOrbHelper("Preparing 1 quick follow-up…");
        setTimeout(() => {
          setShowFollowUp(true);
          setTurn(2);
          setOrbLabel("Tap to reply");
          setOrbHelper("Add one quick proof point—or tap a take below.");
          scrollFeedToBottom();
        }, 380);
      });
    } else {
      streamSpokenWords(interview.a2, setAnswer2, () => {
        setIsListening(false);
        setOrbLabel("Captured ✓");
        setOrbHelper("Ready to combine into your Brand Brain.");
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
            <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
              Quick Story · Optional
            </span>
            <h2 className="serif-heading text-3xl sm:text-[42px] leading-[1.1] font-normal text-ink mt-1.5 mb-2.5">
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

              {answer1 && !showFollowUp ? (
                <div className="rounded-xl bg-paper border border-rule px-4 py-2.5 text-xs sm:text-[13px] text-ink leading-relaxed text-center">
                  {answer1}
                </div>
              ) : null}

              {answer2 ? (
                <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 px-4 py-2.5 text-xs sm:text-[13px] text-ink leading-relaxed flex items-start gap-2">
                  <span className="text-emerald-700 font-semibold shrink-0 mt-0.5">
                    ✓
                  </span>
                  <span>{answer2}</span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center">
            <button
              type="button"
              onClick={handleOrbTap}
              aria-label={orbLabel}
              className="group relative flex items-center justify-center w-16 h-16 cursor-pointer"
            >
              <span className="absolute inset-0 rounded-full border border-cobalt/20 group-hover:scale-105 transition-transform" />
              <span
                className={`${
                  isListening
                    ? "orb-user orb-listening"
                    : answer2
                      ? "bg-emerald-700"
                      : "orb-ai"
                } relative w-13 h-13 rounded-full flex items-center justify-center text-paper transition-all`}
              >
                {answer2 && !isListening ? (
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

            <div className="text-xs font-medium text-ink mt-2">{orbLabel}</div>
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
            className="px-6 py-3 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-sm font-medium rounded-xl transition-colors cursor-pointer"
          >
            {isSaving ? "Combining…" : "Bring Everything Together →"}
          </button>
        </div>
      </div>
    </section>
  );
}
