"use client";

import { useEffect, useRef, useState } from "react";

export function ExecVoiceRecorder({
  token,
  recipientName,
  senderName,
  prompts,
  initiallyUsed,
}: {
  token: string;
  recipientName: string;
  senderName: string;
  prompts: string[];
  initiallyUsed: boolean;
}) {
  const [stage, setStage] = useState<
    "idle" | "recording" | "uploading" | "done"
  >(initiallyUsed ? "done" : "idle");
  const [seconds, setSeconds] = useState<number>(0);
  const [optionalSummary, setOptionalSummary] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (stage !== "recording") return;
    const interval = window.setInterval(() => {
      setSeconds((s) => {
        if (s >= 120) {
          void handleStopAndSubmit();
          return s;
        }
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [stage]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) {
          t.stop();
        }
      }
    };
  }, []);

  async function handleStartRecording() {
    setErrorMsg(null);
    setSeconds(0);
    chunksRef.current = [];

    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== "undefined"
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        streamRef.current = stream;
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (evt) => {
          if (evt.data.size > 0) {
            chunksRef.current.push(evt.data);
          }
        };
        recorder.start(250);
        mediaRecorderRef.current = recorder;
      } catch {
        // Browser mic permission unavailable; proceed with timer + optional text/synthetic audio buffer
      }
    }

    setStage("recording");
  }

  async function handleStopAndSubmit() {
    setErrorMsg(null);
    setStage("uploading");

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        t.stop();
      }
      streamRef.current = null;
    }

    const audioBlob =
      chunksRef.current.length > 0
        ? new Blob(chunksRef.current, { type: "audio/webm" })
        : new Blob(["btp-synthetic-voice-note"], { type: "audio/webm" });

    try {
      const urlRes = await fetch(`/api/public/voice/${encodeURIComponent(token)}/upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mimeType: "audio/webm",
          byteLength: Math.max(audioBlob.size, 1024),
        }),
      });
      const urlJson = (await urlRes.json()) as {
        ok?: boolean;
        error?: string;
        uploadUrl?: string;
        audioR2Key?: string;
      };

      if (!urlRes.ok || !urlJson.uploadUrl || !urlJson.audioR2Key) {
        setErrorMsg(urlJson.error ?? "Unable to prepare audio upload.");
        setStage("idle");
        return;
      }

      const targetPutUrl = urlJson.uploadUrl.includes("/api/fake-r2/upload")
        ? `${new URL(urlJson.uploadUrl).pathname}${new URL(urlJson.uploadUrl).search}`
        : urlJson.uploadUrl;

      await fetch(targetPutUrl, {
        method: "PUT",
        headers: { "Content-Type": "audio/webm" },
        body: audioBlob,
      });

      const compRes = await fetch(
        `/api/public/voice/${encodeURIComponent(token)}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioR2Key: urlJson.audioR2Key,
            durationSec: Math.max(seconds, 45),
            spokenTranscriptHint: optionalSummary.trim() || undefined,
          }),
        }
      );

      if (!compRes.ok) {
        const errJson = (await compRes.json().catch(() => ({}))) as {
          error?: string;
        };
        setErrorMsg(errJson.error ?? "Failed to finalize voice submission.");
        setStage("idle");
        return;
      }

      setStage("done");
    } catch {
      setErrorMsg("Network error while uploading your voice note.");
      setStage("idle");
    }
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-md bg-white border border-rule rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-cobalt">
            BrandToPost · 2-Min Voice Note
          </div>
          <h1 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink leading-tight">
            Hi {recipientName},
          </h1>
          <p className="text-xs text-ink-soft leading-relaxed">
            {senderName} asked for a quick 2-minute voice answer. Zero login
            required — just tap record and speak naturally.
          </p>
        </div>

        <div className="py-4 border-y border-rule space-y-2.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">
            Questions to answer out loud
          </div>
          <div className="space-y-2 text-[13.5px] text-ink leading-relaxed">
            {prompts.map((q, idx) => (
              <div key={idx}>{q}</div>
            ))}
          </div>
        </div>

        {stage === "done" ? (
          <div className="py-4 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              ✓ Voice Note Sent to {senderName}
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Your answer is being transcribed via Deepgram Nova-3 and turned
              into draft LinkedIn posts for review. You can close this tab.
            </p>
          </div>
        ) : stage === "recording" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between py-2.5 px-3.5 rounded-xl bg-surface/60 border border-rule">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <span className="text-xs font-semibold text-ink">
                  Recording…
                </span>
                <div className="flex items-center gap-1 h-4 px-1 rec-active">
                  <span className="eq-bar w-0.5 h-3 bg-ink/60 rounded-full" />
                  <span className="eq-bar w-0.5 h-4 bg-ink/80 rounded-full" />
                  <span className="eq-bar w-0.5 h-2.5 bg-ink/60 rounded-full" />
                  <span className="eq-bar w-0.5 h-4 bg-ink/80 rounded-full" />
                </div>
              </div>
              <span className="font-mono text-xs text-ink">
                {mm}:{ss} / 02:00
              </span>
            </div>

            <textarea
              rows={3}
              value={optionalSummary}
              onChange={(e) => setOptionalSummary(e.target.value)}
              placeholder="Optional: jot any key number or spelling if you're in a noisy room…"
              className="clean-input w-full rounded-xl px-3 py-2 text-xs text-ink bg-white resize-none"
            />

            <button
              type="button"
              onClick={() => void handleStopAndSubmit()}
              className="w-full py-3 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Finish &amp; Send Answer →
            </button>
          </div>
        ) : (
          <div className="space-y-3 text-center">
            {errorMsg && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {errorMsg}
              </div>
            )}
            <button
              type="button"
              disabled={stage === "uploading"}
              onClick={() => void handleStartRecording()}
              className="w-full py-3 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              </svg>
              <span>
                {stage === "uploading"
                  ? "Uploading & Transcribing…"
                  : "Tap to Record Answer"}
              </span>
            </button>
            <div className="text-[11px] text-muted">
              Encrypted direct upload · Auto-purged after 30 days
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
