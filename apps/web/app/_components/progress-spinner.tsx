"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface StreamProgressPayload {
  percent: number;
  nextCeiling: number;
  stage?: string;
  label: string;
  postId?: string;
  partialHook?: string;
}

export interface ProgressState {
  active: boolean;
  percent: number;
  nextCeiling: number;
  stage: string;
  label: string;
  postId?: string;
  partialHook?: string;
}

const IDLE_PROGRESS: ProgressState = {
  active: false,
  percent: 0,
  nextCeiling: 0,
  stage: "idle",
  label: "",
};

export function CircularProgressSpinner({
  percent,
  size = "xs",
  tone = "light",
  label,
}: {
  percent: number;
  size?: "xs" | "sm" | "md" | "lg";
  tone?: "light" | "dark" | "cobalt";
  label?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const px = size === "xs" ? 14 : size === "sm" ? 18 : size === "md" ? 38 : 44;
  const stroke =
    size === "xs" ? 2 : size === "sm" ? 2.2 : size === "md" ? 3 : 3.2;
  const radius = (px - stroke * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  const trackStroke =
    tone === "light"
      ? "rgba(255,255,255,0.24)"
      : tone === "cobalt"
        ? "rgba(13,148,136,0.18)"
        : "rgba(15,27,36,0.14)";
  const arcStroke =
    tone === "light"
      ? "#FFFFFF"
      : tone === "cobalt"
        ? "#0D9488"
        : "#0F1B24";
  const textColor =
    tone === "light"
      ? "text-white"
      : tone === "cobalt"
        ? "text-cobalt"
        : "text-ink";

  if (size === "xs" || size === "sm") {
    return (
      <span className="inline-flex items-center gap-1.5 shrink-0">
        <svg
          width={px}
          height={px}
          viewBox={`0 0 ${px} ${px}`}
          className="-rotate-90 block shrink-0"
          aria-hidden="true"
        >
          <circle
            cx={px / 2}
            cy={px / 2}
            r={radius}
            fill="none"
            stroke={trackStroke}
            strokeWidth={stroke}
          />
          <circle
            cx={px / 2}
            cy={px / 2}
            r={radius}
            fill="none"
            stroke={arcStroke}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 180ms ease-out" }}
          />
        </svg>
        <span
          className={`font-mono text-[11px] font-semibold tabular-nums ${textColor}`}
        >
          {clamped}%
        </span>
      </span>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-2 text-center">
      <div
        className="relative inline-flex items-center justify-center shrink-0"
        style={{ width: px, height: px }}
      >
        <svg
          width={px}
          height={px}
          viewBox={`0 0 ${px} ${px}`}
          className="-rotate-90 block"
          aria-hidden="true"
        >
          <circle
            cx={px / 2}
            cy={px / 2}
            r={radius}
            fill="none"
            stroke={trackStroke}
            strokeWidth={stroke}
          />
          <circle
            cx={px / 2}
            cy={px / 2}
            r={radius}
            fill="none"
            stroke={arcStroke}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 220ms ease-out" }}
          />
        </svg>
        <span
          className={`absolute inset-0 flex items-center justify-center font-mono text-[10px] font-semibold tabular-nums ${textColor}`}
        >
          {clamped}%
        </span>
      </div>
      {label && (
        <div
          className={`text-xs font-medium leading-snug max-w-[230px] ${textColor}`}
        >
          {label}
        </div>
      )}
    </div>
  );
}

export function useSmoothServerProgress() {
  const [state, setState] = useState<ProgressState>(IDLE_PROGRESS);
  const timerRef = useRef<number | null>(null);

  const clearTicker = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTicker, [clearTicker]);

  const start = useCallback(
    (initialLabel: string) => {
      clearTicker();
      setState({
        active: true,
        percent: 5,
        nextCeiling: 15,
        stage: "starting",
        label: initialLabel,
      });

      timerRef.current = window.setInterval(() => {
        setState((prev) => {
          if (!prev.active) return prev;
          if (prev.percent >= prev.nextCeiling) return prev;
          const remaining = prev.nextCeiling - prev.percent;
          const step = Math.max(0.35, remaining * 0.14);
          return {
            ...prev,
            percent: Math.min(prev.nextCeiling, prev.percent + step),
          };
        });
      }, 160);
    },
    [clearTicker]
  );

  const pushServerEvent = useCallback((evt: StreamProgressPayload) => {
    setState((prev) => ({
      active: true,
      percent: Math.max(prev.percent, Math.min(99, evt.percent)),
      nextCeiling: Math.max(
        evt.percent,
        Math.min(99, evt.nextCeiling || evt.percent)
      ),
      stage: evt.stage ?? prev.stage,
      label: evt.label || prev.label,
      postId: evt.postId ?? prev.postId,
      partialHook: evt.partialHook ?? prev.partialHook,
    }));
  }, []);

  const finish = useCallback(
    async (doneLabel = "Done") => {
      clearTicker();
      setState((prev) => ({
        ...prev,
        active: true,
        percent: 100,
        nextCeiling: 100,
        stage: "done",
        label: doneLabel,
      }));
      await new Promise((r) => window.setTimeout(r, 200));
      setState(IDLE_PROGRESS);
    },
    [clearTicker]
  );

  const reset = useCallback(() => {
    clearTicker();
    setState(IDLE_PROGRESS);
  }, [clearTicker]);

  return {
    progress: state,
    start,
    pushServerEvent,
    finish,
    reset,
  };
}

export interface TimedStageStep {
  upToPercent: number;
  label: string;
}

export function useTimedStageProgress(stages: TimedStageStep[]) {
  const [state, setState] = useState<{
    active: boolean;
    percent: number;
    label: string;
  }>({ active: false, percent: 0, label: "" });
  const runningRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const stagesRef = useRef(stages);
  stagesRef.current = stages;

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => stopTimer, [stopTimer]);

  const runWithProgress = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      if (runningRef.current) return undefined;
      runningRef.current = true;
      stopTimer();

      const firstLabel = stagesRef.current[0]?.label ?? "Working…";
      setState({ active: true, percent: 6, label: firstLabel });

      timerRef.current = window.setInterval(() => {
        setState((prev) => {
          if (!prev.active) return prev;
          const cap = 92;
          if (prev.percent >= cap) return prev;
          const nextPct = Math.min(
            cap,
            prev.percent + Math.max(0.45, (cap - prev.percent) * 0.08)
          );
          const matchedStage =
            stagesRef.current.find((s) => nextPct <= s.upToPercent) ??
            stagesRef.current.at(-1);
          return {
            active: true,
            percent: nextPct,
            label: matchedStage?.label ?? prev.label,
          };
        });
      }, 150);

      try {
        const result = await fn();
        stopTimer();
        setState((prev) => ({ ...prev, percent: 100 }));
        await new Promise((r) => window.setTimeout(r, 200));
        return result;
      } finally {
        stopTimer();
        runningRef.current = false;
        setState({ active: false, percent: 0, label: "" });
      }
    },
    [stopTimer]
  );

  return {
    progress: state,
    isRunning: state.active,
    runWithProgress,
  };
}

export async function consumeNdjsonStream<T>(
  response: Response,
  onProgress: (evt: StreamProgressPayload) => void
): Promise<T> {
  if (!response.ok) {
    let msg = `Request failed (${response.status})`;
    try {
      const json = (await response.json()) as { error?: string };
      if (json?.error) msg = json.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }

  if (!response.body) {
    throw new Error("Streaming response unavailable.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload: T | null = null;

  const processLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    const parsed = JSON.parse(trimmed) as {
      type?: string;
      error?: string;
    } & Partial<StreamProgressPayload>;

    if (parsed.type === "progress") {
      onProgress({
        percent: typeof parsed.percent === "number" ? parsed.percent : 15,
        nextCeiling:
          typeof parsed.nextCeiling === "number" ? parsed.nextCeiling : 35,
        stage: parsed.stage,
        label: parsed.label ?? "Working…",
        postId: parsed.postId,
        partialHook: parsed.partialHook,
      });
    } else if (parsed.type === "error") {
      throw new Error(parsed.error ?? "Operation failed.");
    } else if (parsed.type === "done") {
      donePayload = parsed as unknown as T;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIdx = buffer.indexOf("\n");
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx);
      buffer = buffer.slice(newlineIdx + 1);
      processLine(line);
      newlineIdx = buffer.indexOf("\n");
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    processLine(buffer);
  }

  if (!donePayload) {
    throw new Error("Stream ended before completion — please try again.");
  }

  return donePayload;
}
