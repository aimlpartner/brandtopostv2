"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createMicLevelMonitor } from "@/lib/livekit-voice-client";

type SupportedUploadMime = "audio/webm" | "audio/mp4" | "audio/ogg";

const PREFERRED_AUDIO_MIMES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

function selectSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const candidate of PREFERRED_AUDIO_MIMES) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(candidate)
    ) {
      return candidate;
    }
  }
  return undefined;
}

function normalizeUploadMime(raw: string | undefined): SupportedUploadMime {
  const base = (raw ?? "audio/webm").split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "audio/mp4" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/ogg") return "audio/ogg";
  return "audio/webm";
}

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
  const [micLevel, setMicLevel] = useState<number>(0);
  const [hasDetectedMicSignal, setHasDetectedMicSignal] =
    useState<boolean>(false);
  const [optionalSummary, setOptionalSummary] = useState<string>("");
  const [showTextFallback, setShowTextFallback] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mimeTypeRef = useRef<SupportedUploadMime>("audio/webm");
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const micMonitorCleanupRef = useRef<(() => void) | null>(null);
  const submittingRef = useRef<boolean>(false);

  const releaseMediaResources = useCallback(() => {
    if (micMonitorCleanupRef.current) {
      micMonitorCleanupRef.current();
      micMonitorCleanupRef.current = null;
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        t.stop();
      }
      streamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
      releaseMediaResources();
    };
  }, [releaseMediaResources]);

  const handleStopAndSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setErrorMsg(null);
    setStage("uploading");

    try {
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        await new Promise<void>((resolve) => {
          recorder.addEventListener("stop", () => resolve(), { once: true });
          try {
            recorder.requestData();
          } catch {
            // ignore
          }
          try {
            recorder.stop();
          } catch {
            resolve();
          }
        });
      }
      mediaRecorderRef.current = null;
      releaseMediaResources();

      const mimeType = mimeTypeRef.current;
      const recordedChunks = [...chunksRef.current];
      chunksRef.current = [];

      const recordedBlob =
        recordedChunks.length > 0
          ? new Blob(recordedChunks, { type: mimeType })
          : null;
      const hasRealAudio = Boolean(recordedBlob && recordedBlob.size >= 256);
      const trimmedSummary = optionalSummary.trim();

      if (!hasRealAudio && trimmedSummary.length < 15) {
        setErrorMsg(
          "No audio was captured — check your microphone and try again, or type your answer below."
        );
        setShowTextFallback(true);
        setStage("idle");
        return;
      }

      const uploadBlob = hasRealAudio
        ? recordedBlob!
        : new Blob([trimmedSummary], { type: mimeType });

      const urlRes = await fetch(
        `/api/public/voice/${encodeURIComponent(token)}/upload-url`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mimeType,
            byteLength: Math.max(uploadBlob.size, 256),
          }),
        }
      );
      const urlJson = (await urlRes.json().catch(() => ({}))) as {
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

      const putRes = await fetch(targetPutUrl, {
        method: "PUT",
        headers: { "Content-Type": mimeType },
        body: uploadBlob,
      });

      if (!putRes.ok) {
        setErrorMsg("Failed to upload your voice recording. Please try again.");
        setStage("idle");
        return;
      }

      const compRes = await fetch(
        `/api/public/voice/${encodeURIComponent(token)}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioR2Key: urlJson.audioR2Key,
            durationSec: Math.max(seconds, 1),
            spokenTranscriptHint: trimmedSummary || undefined,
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
    } finally {
      submittingRef.current = false;
    }
  }, [optionalSummary, releaseMediaResources, seconds, token]);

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
  }, [stage, handleStopAndSubmit]);

  async function handleStartRecording() {
    setErrorMsg(null);
    setSeconds(0);
    setHasDetectedMicSignal(false);
    chunksRef.current = [];

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg(
        "Microphone recording is unavailable in this browser — type your answer below instead."
      );
      setShowTextFallback(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const selectedMime = selectSupportedRecorderMime();
      const recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);

      mimeTypeRef.current = normalizeUploadMime(
        selectedMime || recorder.mimeType
      );

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      micMonitorCleanupRef.current = createMicLevelMonitor(stream, (level) => {
        setMicLevel(level);
        if (level > 0.04) {
          setHasDetectedMicSignal(true);
        }
      });

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      setStage("recording");
    } catch (err) {
      releaseMediaResources();
      const isDenied =
        err instanceof Error &&
        (err.name === "NotAllowedError" ||
          err.name === "PermissionDeniedError" ||
          /permission|denied|not allowed/i.test(err.message));
      setErrorMsg(
        isDenied
          ? "Microphone permission was denied — allow mic access to record, or type your answer below."
          : "Could not access your microphone — check your audio device, or type your answer below."
      );
      setShowTextFallback(true);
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
              Your answer is being transcribed and turned into draft LinkedIn
              posts for review. You can close this tab.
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
                <div
                  aria-label="Microphone input level"
                  className="flex items-center gap-1 h-4 px-1"
                >
                  {[0.6, 0.95, 1, 0.7].map((weight, idx) => {
                    const barHeightPx = Math.round(
                      3 + Math.min(1, micLevel * weight * 1.35) * 13
                    );
                    return (
                      <span
                        key={idx}
                        style={{ height: `${barHeightPx}px` }}
                        className={`w-0.5 rounded-full transition-[height] duration-75 ${
                          micLevel > 0.04 ? "bg-cobalt" : "bg-ink/35"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
              <span className="font-mono text-xs text-ink">
                {mm}:{ss} / 02:00
              </span>
            </div>

            {seconds >= 6 && !hasDetectedMicSignal && (
              <div className="text-[11.5px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1.5">
                No microphone audio detected yet — check your mic input or type
                your key points below.
              </div>
            )}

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
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-left">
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

            {showTextFallback && stage === "idle" && (
              <div className="space-y-2.5 pt-2 text-left">
                <textarea
                  rows={3}
                  value={optionalSummary}
                  onChange={(e) => setOptionalSummary(e.target.value)}
                  placeholder="Or type a short answer here instead…"
                  className="clean-input w-full rounded-xl px-3 py-2 text-xs text-ink bg-white resize-none"
                />
                {optionalSummary.trim().length >= 15 && (
                  <button
                    type="button"
                    onClick={() => void handleStopAndSubmit()}
                    className="w-full py-2.5 rounded-full border border-rule bg-white hover:border-ink text-xs font-semibold text-ink transition-colors cursor-pointer"
                  >
                    Send Written Answer →
                  </button>
                )}
              </div>
            )}

            <div className="text-[11px] text-muted">
              Encrypted direct upload · Auto-purged after 30 days
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
