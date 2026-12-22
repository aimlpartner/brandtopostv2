"use client";

import {
  CALENDAR_TIMEZONE_OPTIONS,
  getTimezoneOption,
  VOICE_INTERVIEW_PROMPTS,
} from "@brandtopost/config";
import type {
  BrowserInterviewCoverage,
  DailyCallPublishMode,
} from "@brandtopost/contracts";
import type {
  VoiceAndTeamWorkspaceState,
  WorkspaceCoreState,
} from "@brandtopost/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  BrowserAudioRecorder,
  type GeminiAgentTurnState,
  LiveKitGeminiVoiceClient,
} from "@/lib/livekit-voice-client";
import {
  LinkedInPostCard,
  deriveLinkedInInitials,
} from "../../../_components/linkedin";
import { TimePickerField } from "../../_components/time-picker-field";
import {
  acceptVoiceDraftAction,
  confirmPhoneVerifyCodeAction,
  createExecVoiceLinkAction,
  fanOutTranscriptAction,
  getVoiceWorkspaceSnapshotAction,
  saveDailyCallScheduleAction,
  simulateExecVoiceReplyAction,
  startPhoneVerifyCallAction,
  triggerTestCallAction,
  updateVoiceTimezoneAction,
  updateVoiceTranscriptAction,
} from "../actions";

type VoiceTabMode = "self" | "call" | "link";
type SelfSubState = "ready" | "live" | "result";

interface LiveTranscriptRow {
  id: string;
  speaker: "AI" | "YOU";
  text: string;
}

type LiveVoiceEngine =
  | "connecting"
  | "gemini-live"
  | "gemini-transcribe"
  | "demo";

const CALL_DAYS: ReadonlyArray<{ iso: number; short: string; name: string }> = [
  { iso: 1, short: "M", name: "Mon" },
  { iso: 2, short: "T", name: "Tue" },
  { iso: 3, short: "W", name: "Wed" },
  { iso: 4, short: "T", name: "Thu" },
  { iso: 5, short: "F", name: "Fri" },
  { iso: 6, short: "S", name: "Sat" },
  { iso: 7, short: "S", name: "Sun" },
];

const RETRY_OPTIONS: ReadonlyArray<{
  mins: 0 | 15 | 30 | 60;
  label: string;
}> = [
  { mins: 15, label: "Call again in 15 minutes" },
  { mins: 30, label: "Call again in 30 minutes" },
  { mins: 60, label: "Call again in 1 hour" },
  { mins: 0, label: "Skip today" },
];

const PUBLISH_MODE_OPTIONS: ReadonlyArray<{
  mode: DailyCallPublishMode;
  label: string;
}> = [
  { mode: "auto", label: "Publish automatically" },
  { mode: "email_preview_15m", label: "15m Email preview (cancel link)" },
];

const EXEC_LINK_PRESETS: Record<"eng" | "founder" | "win", string> = {
  eng: "1. What was the trickiest scaling bottleneck we fixed this sprint?\n2. What advice would you give another CTO hitting the same wall?",
  founder:
    "1. What customer conversation stuck with you most this week?\n2. What common industry advice do you strongly disagree with right now?",
  win: "1. What exact result did a client achieve this week (before vs. after)?\n2. What single change actually drove that win?",
};

function format24To12(hhmm: string): string {
  const parts = hhmm.split(":").map(Number);
  const hRaw = parts[0] ?? 8;
  const mRaw = parts[1] ?? 15;
  const ampm = hRaw >= 12 ? "PM" : "AM";
  const h12 = hRaw % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(mRaw).padStart(2, "0")} ${ampm}`;
}

function toTotalMinutes(hhmm: string): number {
  const parts = hhmm.split(":").map((part) => Number.parseInt(part, 10));
  const h = Number.isFinite(parts[0]) ? Math.min(23, Math.max(0, parts[0]!)) : 8;
  const m = Number.isFinite(parts[1]) ? Math.min(59, Math.max(0, parts[1]!)) : 0;
  return h * 60 + m;
}

function addMinutesTo24h(hhmm: string, deltaMins: number): string {
  const nextTotal = Math.min(23 * 60 + 55, Math.max(0, toTotalMinutes(hhmm) + deltaMins));
  const h = Math.floor(nextTotal / 60);
  const m = nextTotal % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatPublishGapHint(callHhmm: string, pubHhmm: string): string {
  const diff = toTotalMinutes(pubHhmm) - toTotalMinutes(callHhmm);
  if (diff <= 0) {
    return "Earlier than call time · publishes right after call";
  }
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m after call`;
  if (hrs > 0) return `${hrs}h after call`;
  return `${mins}m after call`;
}

function normalizeTenUsDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

function formatNationalUsInput(phoneE164: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  const ten =
    digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length === 10) {
    return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  }
  return phoneE164.replace(/^\+1\s*/, "");
}

function buildRawUsPhonePayload(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("+")) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }
  return `+1 ${trimmed}`;
}

export interface VoiceStudioSipStatus {
  configured: boolean;
  issueCode?: string;
  message?: string;
  agentNameConfigured: boolean;
  trunkName?: string;
  trunkAddress?: string;
  callerIdNumbers?: string[];
  authConfigured?: boolean;
}

export function VoiceStudio({
  initialWs,
  initialVoiceTeam,
  isLiveMode = false,
  sipStatus = { configured: true, agentNameConfigured: true },
}: {
  initialWs: WorkspaceCoreState;
  initialVoiceTeam: VoiceAndTeamWorkspaceState;
  isLiveMode?: boolean;
  sipStatus?: VoiceStudioSipStatus;
}) {
  const router = useRouter();
  const [ws, setWs] = useState<WorkspaceCoreState>(initialWs);
  const [voiceTeam, setVoiceTeam] =
    useState<VoiceAndTeamWorkspaceState>(initialVoiceTeam);

  const [mode, setMode] = useState<VoiceTabMode>("self");
  const [subState, setSubState] = useState<SelfSubState>("ready");
  const [promptIdx, setPromptIdx] = useState<number>(0);
  const [activeRecId, setActiveRecId] = useState<string | null>(
    initialVoiceTeam.recordings[0]?.id ?? null
  );

  // Live browser interview state
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null);
  const [liveEngine, setLiveEngine] = useState<LiveVoiceEngine>("demo");
  const [agentTurnState, setAgentTurnState] =
    useState<GeminiAgentTurnState>("initializing");
  const [wrapUpState, setWrapUpState] = useState<{
    active: boolean;
    secondsLeft: number;
    reason: string;
    canKeepTalking: boolean;
  } | null>(null);
  const [agentCoverage, setAgentCoverage] = useState<BrowserInterviewCoverage>({
    realMoment: false,
    specificNumber: false,
    clearTakeaway: false,
  });
  const [isTranscribingAudio, setIsTranscribingAudio] =
    useState<boolean>(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] =
    useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [hasDetectedMicSignal, setHasDetectedMicSignal] =
    useState<boolean>(false);
  const [qIdx, setQIdx] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [paused, setPaused] = useState<boolean>(false);
  const [liveRows, setLiveRows] = useState<LiveTranscriptRow[]>([]);
  const [capturedReplies, setCapturedReplies] = useState<string[]>([]);
  const [manualUtterance, setManualUtterance] = useState<string>("");
  const [editableTranscript, setEditableTranscript] = useState<string>("");

  const liveClientRef = useRef<LiveKitGeminiVoiceClient | null>(null);
  const recorderRef = useRef<BrowserAudioRecorder | null>(null);
  const userSegmentsRef = useRef<Map<string, string>>(new Map());
  const manualRepliesRef = useRef<string[]>([]);
  const simTimersRef = useRef<number[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const isFinishingRef = useRef<boolean>(false);
  const liveSessionIdRef = useRef<string | null>(null);
  const elapsedSecRef = useRef<number>(0);
  const wrapUpActiveRef = useRef<boolean>(false);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);

  // Mode 2: Exec magic link state
  const [execName, setExecName] = useState<string>(isLiveMode ? "" : "Rohan (CTO)");
  const [execQuestions, setExecQuestions] = useState<string>(
    EXEC_LINK_PRESETS.eng
  );
  const [mintedExecLink, setMintedExecLink] = useState<{
    url: string;
    rawToken: string;
    voiceSessionId: string;
  } | null>(null);

  // Mode 3: Daily AI Phone Call settings state
  const [callEnabled, setCallEnabled] = useState<boolean>(
    initialVoiceTeam.callSchedule.enabled
  );
  const [phoneInput, setPhoneInput] = useState<string>(
    formatNationalUsInput(initialVoiceTeam.callSchedule.phoneE164)
  );
  const [phoneVerified, setPhoneVerified] = useState<boolean>(
    initialVoiceTeam.callSchedule.phoneVerified
  );
  const [tcpaConsented, setTcpaConsented] = useState<boolean>(
    initialVoiceTeam.callSchedule.tcpaConsented
  );
  const [callTime, setCallTime] = useState<string>(
    initialVoiceTeam.callSchedule.localCallTime
  );
  const [activeDays, setActiveDays] = useState<number[]>(
    initialVoiceTeam.callSchedule.activeDays
  );
  const [retryMins, setRetryMins] = useState<0 | 15 | 30 | 60>(
    initialVoiceTeam.callSchedule.retryDelayMins
  );
  const [publishTime, setPublishTime] = useState<string>(
    initialVoiceTeam.callSchedule.localPublishTime
  );
  const [publishMode, setPublishMode] = useState<DailyCallPublishMode>(
    initialVoiceTeam.callSchedule.publishMode
  );
  const [autoVisual, setAutoVisual] = useState<boolean>(
    initialVoiceTeam.callSchedule.autoVisual
  );
  const [pendingOtpHint, setPendingOtpHint] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState<string>("");
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [callAction, setCallAction] = useState<
    "verify" | "otp" | "save" | "test" | "tz" | null
  >(null);
  const [callBanner, setCallBanner] = useState<string | null>(
    initialVoiceTeam.callSchedule.lastCallBanner
  );
  const [latestPreviewUrl, setLatestPreviewUrl] = useState<string | null>(null);

  // Custom dropdowns ("retry" | "pubmode" | "tz" | null)
  const [openMenu, setOpenMenu] = useState<"retry" | "pubmode" | "tz" | null>(
    null
  );
  const callPanelRef = useRef<HTMLDivElement | null>(null);

  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
  }

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Close custom dropdowns on outside click or Escape
  useEffect(() => {
    if (!openMenu) return;
    function onDocPointerDown(e: PointerEvent) {
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(`[data-dropdown-menu="${openMenu}"]`)
      ) {
        return;
      }
      setOpenMenu(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenMenu(null);
      }
    }
    document.addEventListener("pointerdown", onDocPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onDocPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  // Realtime SSE listener on voice_sessions
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as { table?: string };
        if (parsed.table === "voice_sessions") {
          void getVoiceWorkspaceSnapshotAction().then((snap) => {
            setWs(snap.ws);
            setVoiceTeam(snap.voiceTeam);
          });
        }
      } catch {
        // ignore keepalive
      }
    };
    return () => es.close();
  }, []);

  function clearLiveTimers() {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    for (const id of simTimersRef.current) {
      window.clearTimeout(id);
    }
    simTimersRef.current = [];
    if (liveClientRef.current) {
      void liveClientRef.current.disconnect();
      liveClientRef.current = null;
    }
    if (recorderRef.current) {
      recorderRef.current.abort();
      recorderRef.current = null;
    }
    setAudioPlaybackBlocked(false);
    setMicLevel(0);
    setHasDetectedMicSignal(false);
    setWrapUpState(null);
    wrapUpActiveRef.current = false;
    isFinishingRef.current = false;
  }

  useEffect(() => {
    return () => clearLiveTimers();
  }, []);

  useEffect(() => {
    liveSessionIdRef.current = liveSessionId;
  }, [liveSessionId]);

  useEffect(() => {
    elapsedSecRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    wrapUpActiveRef.current = Boolean(wrapUpState?.active);
  }, [wrapUpState]);

  // Auto-scroll live transcript to newest turn
  useEffect(() => {
    if (subState !== "live") return;
    const el = transcriptScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [liveRows, subState]);

  // Live MM:SS clock while recording (freezes when paused or wrapping up)
  useEffect(() => {
    if (subState !== "live" || paused || wrapUpState?.active) return;
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    timerIntervalRef.current = interval;
    return () => window.clearInterval(interval);
  }, [subState, paused, wrapUpState?.active]);

  // 3-second auto-generate countdown after the AI finishes wrapping up
  useEffect(() => {
    if (!wrapUpState?.active || subState !== "live") return;
    if (wrapUpState.secondsLeft <= 0) {
      void handleFinishInterview();
      return;
    }
    const timeout = window.setTimeout(() => {
      setWrapUpState((prev) =>
        prev && prev.active
          ? { ...prev, secondsLeft: Math.max(0, prev.secondsLeft - 1) }
          : prev
      );
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [wrapUpState?.active, wrapUpState?.secondsLeft, subState]);

  const activePrompt =
    VOICE_INTERVIEW_PROMPTS[promptIdx] ?? VOICE_INTERVIEW_PROMPTS[0]!;
  const isFreestyle = activePrompt.id === "free";
  const activeRecording =
    voiceTeam.recordings.find((r) => r.id === activeRecId) ??
    voiceTeam.recordings[0] ??
    null;

  useEffect(() => {
    if (activeRecording) {
      setEditableTranscript(activeRecording.transcript);
    }
  }, [activeRecording?.id, activeRecording?.transcript]);

  const tzOpt = getTimezoneOption(ws.timezone);
  const founderFirst = ws.brain.displayName.split(" ")[0] ?? "Arjun";

  // Story coverage flags during live interview (agent-confirmed + real content signals)
  const joinedLive = capturedReplies.join(" ").trim();
  const liveWordCount = joinedLive ? joinedLive.split(/\s+/).length : 0;
  const hasStoryMoment =
    Boolean(agentCoverage.realMoment) ||
    (!isFreestyle && qIdx >= 1) ||
    liveWordCount >= 18 ||
    /\b(call|week|customer|client|founder|shipped|fixed|yesterday|today)\b/i.test(
      joinedLive
    );
  const hasSpecificMetric =
    Boolean(agentCoverage.specificNumber) ||
    (!isFreestyle && qIdx >= 2) ||
    /\b\d+(\.\d+)?(%|x|ms|s|k|m)?\b/i.test(joinedLive) ||
    (isFreestyle && liveWordCount >= 45);
  const hasClearTakeaway =
    Boolean(agentCoverage.clearTakeaway) ||
    Boolean(wrapUpState?.active) ||
    /\b(lesson|instead|always|never|advice|remember|takeaway|realize|matter)\b/i.test(
      joinedLive
    );

  function mergeCoverage(next?: BrowserInterviewCoverage) {
    if (!next) return;
    setAgentCoverage((prev) => ({
      realMoment: Boolean(prev.realMoment || next.realMoment),
      specificNumber: Boolean(prev.specificNumber || next.specificNumber),
      clearTakeaway: Boolean(prev.clearTakeaway || next.clearTakeaway),
    }));
  }

  function enterWrapUpCountdown(input: {
    reason: string;
    canKeepTalking: boolean;
    coverage?: BrowserInterviewCoverage;
  }) {
    if (isFinishingRef.current || wrapUpActiveRef.current) return;
    wrapUpActiveRef.current = true;
    mergeCoverage(input.coverage);
    setMicLevel(0);
    // Stop mic immediately so the user knows recording has ended
    if (liveClientRef.current) {
      void liveClientRef.current.setMicEnabled(false);
    }
    setWrapUpState({
      active: true,
      secondsLeft: 3,
      reason: input.reason,
      canKeepTalking: input.canKeepTalking,
    });
  }

  function handleKeepTalking() {
    if (!wrapUpState?.active || isFinishingRef.current) return;
    wrapUpActiveRef.current = false;
    setWrapUpState(null);
    setPaused(false);
    if (liveClientRef.current) {
      void liveClientRef.current.setMicEnabled(true);
      void liveClientRef.current.sendTextPrompt(
        "The user clicked Keep talking to add one more thought before wrapping up. Invite them briefly to continue and call complete_interview again once they finish."
      );
    } else if (isLiveMode) {
      void startStudioRecorderFallback();
    }
  }

  function syncCapturedReplies() {
    const combined = [
      ...userSegmentsRef.current.values(),
      ...manualRepliesRef.current,
    ]
      .map((s) => s.trim())
      .filter(Boolean);
    setCapturedReplies(combined);
    return combined;
  }

  function upsertLiveRow(id: string, speaker: "AI" | "YOU", text: string) {
    setLiveRows((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { id, speaker, text };
        return next;
      }
      return [...prev, { id, speaker, text }];
    });
  }

  async function startStudioRecorderFallback() {
    try {
      const recorder = new BrowserAudioRecorder({
        onMicLevel: (level) => {
          setMicLevel(level);
          if (level > 0.04) {
            setHasDetectedMicSignal(true);
          }
        },
      });
      await recorder.start();
      recorderRef.current = recorder;
      setLiveEngine("gemini-transcribe");
      setLiveRows((prev) =>
        prev.length > 0
          ? prev
          : [
              {
                id: "ai-0",
                speaker: "AI",
                text: isFreestyle
                  ? "Whenever you're ready, speak freely about what's on your mind — click Finish when you're done."
                  : activePrompt.questions[0],
              },
            ]
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Microphone unavailable — type your answers below."
      );
    }
  }

  async function startLiveVoiceInterview() {
    clearLiveTimers();
    setMode("self");
    setSubState("live");
    setElapsedSec(0);
    elapsedSecRef.current = 0;
    setPaused(false);
    setQIdx(0);
    setAgentTurnState("initializing");
    setAgentCoverage({
      realMoment: false,
      specificNumber: false,
      clearTakeaway: false,
    });
    setWrapUpState(null);
    wrapUpActiveRef.current = false;
    isFinishingRef.current = false;
    setIsTranscribingAudio(false);
    userSegmentsRef.current.clear();
    manualRepliesRef.current = [];
    setCapturedReplies([]);
    setManualUtterance("");
    setLiveEngine(isLiveMode ? "connecting" : "demo");

    const q1 = activePrompt.questions[0];
    // In live LiveKit mode, the agent's real spoken greeting populates the transcript via lk.transcription.
    setLiveRows(isLiveMode ? [] : [{ id: "ai-0", speaker: "AI", text: q1 }]);

    // Request authenticated LiveKit studio room token (< 2s)
    let sessionPayload: {
      sessionId?: string;
      roomName?: string;
      participantToken?: string;
      wsUrl?: string;
    } | null = null;

    try {
      const res = await fetch("/api/voice/web-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ promptId: activePrompt.id }),
      });
      if (res.ok) {
        sessionPayload = (await res.json()) as {
          sessionId?: string;
          roomName?: string;
          participantToken?: string;
          wsUrl?: string;
        };
        if (sessionPayload.sessionId) {
          setLiveSessionId(sessionPayload.sessionId);
          liveSessionIdRef.current = sessionPayload.sessionId;
        }
      }
    } catch {
      sessionPayload = null;
    }

    if (isLiveMode) {
      const wsUrl = sessionPayload?.wsUrl ?? "";
      const participantToken = sessionPayload?.participantToken ?? "";
      const canConnectLiveKit =
        Boolean(wsUrl) &&
        Boolean(participantToken) &&
        !wsUrl.includes("fake.livekit.local");

      if (canConnectLiveKit) {
        const client = new LiveKitGeminiVoiceClient({
          onStateChange: (state) => {
            if (state === "agent_ready") {
              setLiveEngine("gemini-live");
            }
          },
          onAgentTurnStateChange: (turnState) => {
            setAgentTurnState(turnState);
          },
          onInterviewControl: (evt) => {
            if (evt.type === "question_advanced") {
              if (!isFreestyle) {
                setQIdx(Math.min(2, Math.max(0, evt.questionIndex)));
              }
              mergeCoverage(evt.coverage);
            } else if (evt.type === "interview_completed") {
              enterWrapUpCountdown({
                reason: evt.reason,
                canKeepTalking: evt.reason !== "max_duration_reached",
                coverage: evt.coverage,
              });
            }
          },
          onTranscript: (evt) => {
            const rowSpeaker: "AI" | "YOU" =
              evt.speaker === "USER" ? "YOU" : "AI";
            upsertLiveRow(`lk-${evt.segmentId}`, rowSpeaker, evt.text);
            if (evt.speaker === "USER") {
              userSegmentsRef.current.set(evt.segmentId, evt.text);
              syncCapturedReplies();
            }
          },
          onAudioPlaybackBlocked: (blocked) => {
            setAudioPlaybackBlocked(blocked);
          },
          onMicLevel: (level) => {
            if (wrapUpActiveRef.current) return;
            setMicLevel(level);
            if (level > 0.04) {
              setHasDetectedMicSignal(true);
            }
          },
          onAgentEnded: (reason) => {
            liveClientRef.current = null;
            setAudioPlaybackBlocked(false);
            setMicLevel(0);
            if (isFinishingRef.current) return;
            const currentLines = syncCapturedReplies();
            if (currentLines.length > 0) {
              enterWrapUpCountdown({
                reason,
                canKeepTalking: false,
              });
            } else {
              setPaused(true);
              showToast(
                "Companion disconnected — click Start Check-In to reconnect or type below."
              );
            }
          },
          onFallbackNeeded: () => {
            liveClientRef.current = null;
            setAudioPlaybackBlocked(false);
            void startStudioRecorderFallback();
          },
          onError: (msg) => {
            liveClientRef.current = null;
            setAudioPlaybackBlocked(false);
            showToast(msg);
          },
        });
        liveClientRef.current = client;
        await client.connect({
          wsUrl,
          token: participantToken,
          agentJoinTimeoutMs: 18000,
        });
      } else {
        await startStudioRecorderFallback();
      }
      return;
    }

    // Helpful automatic demo reply ONLY in fake/demo mode
    const t1 = window.setTimeout(() => {
      if (manualRepliesRef.current.length > 0) return;
      const reply0 = activePrompt.sampleReplies[0];
      if (!reply0) return;
      manualRepliesRef.current.push(reply0);
      syncCapturedReplies();
      setLiveRows((rows) => [
        ...rows,
        { id: "sim-you-0", speaker: "YOU", text: reply0 },
      ]);
    }, 2200);
    simTimersRef.current.push(t1);
  }

  function handleTogglePause() {
    setPaused((prev) => {
      const nextPaused = !prev;
      if (liveClientRef.current) {
        void liveClientRef.current.setMicEnabled(!nextPaused);
      } else if (recorderRef.current) {
        if (nextPaused) {
          recorderRef.current.pause();
        } else {
          recorderRef.current.resume();
        }
      }
      return nextPaused;
    });
  }

  async function handleAdvanceQuestion() {
    if (
      liveEngine === "gemini-transcribe" &&
      recorderRef.current?.isRecording
    ) {
      const activeRec = recorderRef.current;
      recorderRef.current = null;
      setIsTranscribingAudio(true);
      try {
        const res = await activeRec.stopAndTranscribe(
          activePrompt.questions[qIdx] ?? activePrompt.title
        );
        if (!res.empty && res.text) {
          manualRepliesRef.current.push(res.text);
          syncCapturedReplies();
          setLiveRows((rows) => [
            ...rows,
            { id: `gem-turn-${Date.now()}`, speaker: "YOU", text: res.text },
          ]);
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not transcribe audio turn."
        );
      } finally {
        setIsTranscribingAudio(false);
      }
    }

    if (qIdx >= 2) {
      if (!isLiveMode && capturedReplies.length < 3) {
        const reply2 = activePrompt.sampleReplies[2];
        if (reply2) {
          manualRepliesRef.current.push(reply2);
          syncCapturedReplies();
          setLiveRows((rows) => [
            ...rows,
            { id: `you-end-${Date.now()}`, speaker: "YOU", text: reply2 },
          ]);
        }
      }
      showToast("All 3 questions ready — click Finish & Generate 3 Posts");
      return;
    }

    const curIdx = qIdx;
    if (!isLiveMode && capturedReplies.length <= curIdx) {
      const fallbackReply =
        activePrompt.sampleReplies[curIdx] ?? activePrompt.sampleReplies[0];
      if (fallbackReply) {
        manualRepliesRef.current.push(fallbackReply);
        syncCapturedReplies();
        setLiveRows((rows) => [
          ...rows,
          { id: `you-step-${curIdx}`, speaker: "YOU", text: fallbackReply },
        ]);
      }
    }

    const nextIdx = curIdx + 1;
    const nextQ =
      activePrompt.questions[nextIdx] ?? activePrompt.questions[2];
    setQIdx(nextIdx);

    if (liveEngine === "gemini-live" && liveClientRef.current) {
      void liveClientRef.current.sendTextPrompt(
        `The user skipped ahead to Question ${nextIdx + 1} of 3: "${nextQ}". Acknowledge briefly and ask this question now without repeating earlier questions.`
      );
    } else {
      setLiveRows((rows) => [
        ...rows,
        { id: `ai-step-${nextIdx}`, speaker: "AI", text: nextQ },
      ]);
      if (liveEngine === "gemini-transcribe" && !paused) {
        await startStudioRecorderFallback();
      }
    }

    if (!isLiveMode) {
      const tNext = window.setTimeout(() => {
        if (manualRepliesRef.current.length > nextIdx) return;
        const sample =
          activePrompt.sampleReplies[nextIdx] ?? activePrompt.sampleReplies[1];
        if (!sample) return;
        manualRepliesRef.current.push(sample);
        syncCapturedReplies();
        setLiveRows((rows) => [
          ...rows,
          { id: `sim-you-${nextIdx}`, speaker: "YOU", text: sample },
        ]);
      }, 2000);
      simTimersRef.current.push(tNext);
    }
  }

  function handleAppendSpokenNote(e: React.FormEvent) {
    e.preventDefault();
    const clean = manualUtterance.trim();
    if (!clean) return;
    manualRepliesRef.current.push(clean);
    syncCapturedReplies();
    setLiveRows((rows) => [
      ...rows,
      { id: `manual-${Date.now()}`, speaker: "YOU", text: clean },
    ]);
    setManualUtterance("");
  }

  async function handleFinishInterview() {
    if (isFinishingRef.current) return;
    isFinishingRef.current = true;
    wrapUpActiveRef.current = false;
    setWrapUpState(null);

    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    for (const id of simTimersRef.current) {
      window.clearTimeout(id);
    }
    simTimersRef.current = [];

    if (liveClientRef.current) {
      const client = liveClientRef.current;
      liveClientRef.current = null;
      await client.disconnect();
    }

    if (recorderRef.current?.isRecording) {
      const activeRec = recorderRef.current;
      recorderRef.current = null;
      setIsTranscribingAudio(true);
      try {
        const res = await activeRec.stopAndTranscribe(activePrompt.title);
        if (!res.empty && res.text) {
          manualRepliesRef.current.push(res.text);
          setLiveRows((rows) => [
            ...rows,
            { id: `gem-final-${Date.now()}`, speaker: "YOU", text: res.text },
          ]);
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not transcribe final audio segment."
        );
      } finally {
        setIsTranscribingAudio(false);
      }
    }

    const syncedLines = syncCapturedReplies();
    const lines =
      syncedLines.length >= 1
        ? syncedLines
        : isLiveMode
          ? []
          : [...activePrompt.sampleReplies];
    if (lines.length === 0) {
      isFinishingRef.current = false;
      showToast("Speak into your mic or type a quick note below before finishing.");
      return;
    }
    const transcriptText = lines.join("\n\n");
    const dur = Math.max(elapsedSecRef.current, 15);

    startTransition(async () => {
      try {
        const res = await fanOutTranscriptAction({
          voiceSessionId: liveSessionIdRef.current ?? undefined,
          title: activePrompt.title.slice(0, 48),
          transcriptText,
          durationSec: dur,
        });
        setWs(res.snapshot.ws);
        setVoiceTeam(res.snapshot.voiceTeam);
        setActiveRecId(res.recordingId);
        setSubState("result");
        showToast("Check-in captured — 3 post angles ready for your approval");
      } catch (err) {
        isFinishingRef.current = false;
        showToast(
          err instanceof Error
            ? err.message
            : "Could not generate posts — please click Finish & Generate 3 Posts again."
        );
      }
    });
  }

  function openSavedRecording(recId: string) {
    clearLiveTimers();
    setActiveRecId(recId);
    setMode("self");
    setSubState("result");
  }

  function resetInterview() {
    clearLiveTimers();
    setMode("self");
    setSubState("ready");
    setElapsedSec(0);
    setPaused(false);
  }

  function handleOpenAngleInPosts(recordingId: string, angleId: string) {
    startTransition(async () => {
      const res = await acceptVoiceDraftAction({ recordingId, angleId });
      if (res.ok) {
        router.push("/posts");
      }
    });
  }

  function handleSaveTranscriptEdits() {
    if (!activeRecording || editableTranscript.trim().length < 5) return;
    startTransition(async () => {
      const snap = await updateVoiceTranscriptAction({
        recordingId: activeRecording.id,
        transcriptText: editableTranscript,
      });
      setWs(snap.ws);
      setVoiceTeam(snap.voiceTeam);
      showToast("Saved clean transcript");
    });
  }

  function toggleCallDay(dayIso: number) {
    if (activeDays.includes(dayIso)) {
      if (activeDays.length === 1) {
        showToast("Keep at least 1 active day or toggle Scheduled Call off");
        return;
      }
      setActiveDays(activeDays.filter((d) => d !== dayIso));
    } else {
      setActiveDays([...activeDays, dayIso].sort((a, b) => a - b));
    }
  }

  function handleStartPhoneVerify() {
    setVerifyError(null);
    setCallAction("verify");
    startTransition(async () => {
      try {
        const res = await startPhoneVerifyCallAction({
          rawPhone: buildRawUsPhonePayload(phoneInput),
        });
        setWs(res.snapshot.ws);
        setVoiceTeam(res.snapshot.voiceTeam);
        if (!res.ok) {
          const msg = res.error ?? "Could not place verification call.";
          setPhoneVerified(false);
          setPendingOtpHint(null);
          setVerifyError(msg);
          showToast(msg);
          return;
        }
        setVerifyError(null);
        setPhoneVerified(false);
        setPendingOtpHint(res.devPreviewCode ?? "sent");
        if (res.devPreviewCode) {
          setOtpInput(res.devPreviewCode);
        }
        showToast(
          isLiveMode
            ? "Call answered! Ask them for the 4-digit spoken code and enter it below."
            : "Placed 10-second US verification call — enter the 4-digit code"
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Network error placing verification call.";
        setPendingOtpHint(null);
        setVerifyError(msg);
        showToast(msg);
      } finally {
        setCallAction(null);
      }
    });
  }

  function handleConfirmOtpCode() {
    if (!/^\d{4,6}$/.test(otpInput.trim())) {
      const msg = "Enter the 4-digit code spoken on the verification call";
      setVerifyError(msg);
      showToast(msg);
      return;
    }
    setVerifyError(null);
    setCallAction("otp");
    startTransition(async () => {
      try {
        const res = await confirmPhoneVerifyCodeAction({
          code: otpInput.trim(),
          tcpaConsented,
        });
        setWs(res.snapshot.ws);
        setVoiceTeam(res.snapshot.voiceTeam);
        if (!res.verified) {
          const msg = res.error ?? "Invalid verification code";
          setVerifyError(msg);
          showToast(msg);
          return;
        }
        setVerifyError(null);
        setPhoneVerified(true);
        setPendingOtpHint(null);
        setOtpInput("");
        showToast(`Verified +1 ${formatNationalUsInput(phoneInput)} via 10s voice call`);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Could not confirm OTP code.";
        setVerifyError(msg);
        showToast(msg);
      } finally {
        setCallAction(null);
      }
    });
  }

  function handleSaveDailyCallSchedule(overrideEnabled?: boolean) {
    const nextEnabled = overrideEnabled ?? callEnabled;
    setVerifyError(null);
    setCallAction("save");
    startTransition(async () => {
      try {
        const res = await saveDailyCallScheduleAction({
          enabled: nextEnabled,
          rawPhone: buildRawUsPhonePayload(phoneInput),
          tcpaConsented,
          localCallTime: callTime,
          activeDays,
          retryDelayMins: retryMins,
          localPublishTime: publishTime,
          publishMode,
          autoVisual,
        });
        setWs(res.snapshot.ws);
        setVoiceTeam(res.snapshot.voiceTeam);
        if (!res.ok) {
          if (overrideEnabled !== undefined) {
            setCallEnabled(res.snapshot.voiceTeam.callSchedule.enabled);
          }
          const msg = res.error ?? "Could not save schedule";
          setVerifyError(msg);
          showToast(msg);
          return;
        }
        setCallEnabled(nextEnabled);
        if (overrideEnabled !== undefined) {
          showToast(
            nextEnabled
              ? `Scheduled Call enabled — calls ${format24To12(callTime)} (${tzOpt.shortLabel})`
              : "Scheduled Call paused"
          );
        } else {
          showToast(
            nextEnabled
              ? `Saved — calls ${format24To12(callTime)} (${tzOpt.shortLabel}), auto-posts ${format24To12(publishTime)}`
              : `Schedule saved (${format24To12(callTime)} → ${format24To12(publishTime)} ${tzOpt.shortLabel}) · toggle On when ready`
          );
        }
      } catch (err) {
        if (overrideEnabled !== undefined) {
          setCallEnabled(!nextEnabled);
        }
        const msg =
          err instanceof Error ? err.message : "Could not save call schedule.";
        showToast(msg);
      } finally {
        setCallAction(null);
      }
    });
  }

  function handleChangeTimezone(nextIana: string) {
    setOpenMenu(null);
    if (nextIana === ws.timezone) return;
    setCallAction("tz");
    startTransition(async () => {
      try {
        const snap = await updateVoiceTimezoneAction({ timezone: nextIana });
        setWs(snap.ws);
        setVoiceTeam(snap.voiceTeam);
        const nextOpt = getTimezoneOption(nextIana);
        showToast(`Timezone updated to ${nextOpt.shortLabel}`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Could not update timezone."
        );
      } finally {
        setCallAction(null);
      }
    });
  }

  function handleTestDailyCall() {
    setVerifyError(null);
    setCallAction("test");
    setCallBanner(`Dialing +1 ${formatNationalUsInput(phoneInput)} · AI Ghostwriter disclosure…`);
    startTransition(async () => {
      try {
        const saveRes = await saveDailyCallScheduleAction({
          enabled: callEnabled,
          rawPhone: buildRawUsPhonePayload(phoneInput),
          tcpaConsented,
          localCallTime: callTime,
          activeDays,
          retryDelayMins: retryMins,
          localPublishTime: publishTime,
          publishMode,
          autoVisual,
        });
        setWs(saveRes.snapshot.ws);
        setVoiceTeam(saveRes.snapshot.voiceTeam);
        if (!saveRes.ok) {
          const msg = saveRes.error ?? "Check your phone and schedule first.";
          setCallBanner(null);
          setVerifyError(msg);
          showToast(msg);
          return;
        }

        const res = await triggerTestCallAction();
        setWs(res.snapshot.ws);
        setVoiceTeam(res.snapshot.voiceTeam);
        if (!res.ok) {
          const msg = res.error ?? "Unable to place test call";
          setCallBanner(null);
          setVerifyError(msg);
          showToast(msg);
          return;
        }
        setLatestPreviewUrl(res.previewCancelUrl ?? null);
        setCallBanner(
          res.snapshot.voiceTeam.callSchedule.lastCallBanner ??
            (isLiveMode
              ? "Dialing your verified US number — answer your phone."
              : `Done — post scheduled for ${format24To12(publishTime)}`)
        );
        showToast(
          isLiveMode
            ? "Dialing your verified US number — answer your phone"
            : `Call transcribed & scheduled for ${format24To12(publishTime)}`
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Unable to place test call.";
        setCallBanner(null);
        setVerifyError(msg);
        showToast(msg);
      } finally {
        setCallAction(null);
      }
    });
  }

  function handleMintExecLink() {
    if (!execName.trim()) {
      showToast("Enter who you are asking first");
      return;
    }
    startTransition(async () => {
      const res = await createExecVoiceLinkAction({
        recipientName: execName.trim(),
        questionsText: execQuestions,
      });
      setWs(res.snapshot.ws);
      setVoiceTeam(res.snapshot.voiceTeam);
      setMintedExecLink({
        url: res.url,
        rawToken: res.rawToken,
        voiceSessionId: res.voiceSessionId,
      });
      showToast(`Created 2-min no-login phone link for ${execName.trim()}`);
    });
  }

  function handleSimulateExecReply() {
    startTransition(async () => {
      const res = await simulateExecVoiceReplyAction({
        recipientName: execName.trim() || "Executive",
        voiceSessionId: mintedExecLink?.voiceSessionId,
      });
      setWs(res.snapshot.ws);
      setVoiceTeam(res.snapshot.voiceTeam);
      setActiveRecId(res.recordingId);
      setMode("self");
      setSubState("result");
      showToast(`${execName.trim() || "Executive"}'s voice note arrived & generated 3 posts!`);
    });
  }

  async function copyToClipboard(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      showToast(label);
    }
  }

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const ss = String(elapsedSec % 60).padStart(2, "0");

  const activeDayNames = CALL_DAYS.filter((d) =>
    activeDays.includes(d.iso)
  ).map((d) => d.name);
  const daySummary =
    activeDays.length === 7
      ? "daily"
      : activeDays.length === 5 &&
          !activeDays.includes(6) &&
          !activeDays.includes(7)
        ? "Mon–Fri"
        : activeDayNames.join(", ");

  const activeRetryLabel =
    RETRY_OPTIONS.find((r) => r.mins === retryMins)?.label ??
    "Call again in 30 minutes";
  const activePubModeLabel =
    PUBLISH_MODE_OPTIONS.find((p) => p.mode === publishMode)?.label ??
    "Publish automatically";

  const savedSchedule = voiceTeam.callSchedule;
  const savedDaysKey = [...savedSchedule.activeDays].sort((a, b) => a - b).join(",");
  const currentDaysKey = [...activeDays].sort((a, b) => a - b).join(",");
  const hasUnsavedScheduleChanges =
    callTime !== savedSchedule.localCallTime ||
    publishTime !== savedSchedule.localPublishTime ||
    currentDaysKey !== savedDaysKey ||
    retryMins !== savedSchedule.retryDelayMins ||
    publishMode !== savedSchedule.publishMode ||
    autoVisual !== savedSchedule.autoVisual ||
    tcpaConsented !== savedSchedule.tcpaConsented ||
    normalizeTenUsDigits(phoneInput) !==
      normalizeTenUsDigits(savedSchedule.phoneE164);

  const publishBeforeOrAtCall =
    toTotalMinutes(publishTime) <= toTotalMinutes(callTime);
  const suggestedPublishAfterCall = addMinutesTo24h(callTime, 45);
  const publishGapLabel = formatPublishGapHint(callTime, publishTime);

  return (
    <section className="flex flex-col h-full overflow-hidden bg-transparent">
      {/* Top Header + 3-Mode Switcher */}
      <header className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0 flex-wrap">
          <h1 className="font-display text-[15px] font-semibold text-ink shrink-0">
            Calling Assistant
          </h1>
          <div className="inline-flex bg-surface p-0.5 rounded-lg border border-[#0562EF]/15 shrink-0">
            <button
              type="button"
              onClick={() => setMode("self")}
              className={`px-3 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === "self"
                  ? "bg-cobalt text-white"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
              <span>Quick Check-In</span>
            </button>

            <button
              type="button"
              onClick={() => setMode("call")}
              className={`px-3 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === "call"
                  ? "bg-cobalt text-white"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>Scheduled Call</span>
              {callEnabled && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMode("link")}
              className={`px-3 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === "link"
                  ? "bg-cobalt text-white"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
              <span>Ask a Teammate</span>
            </button>
          </div>
        </div>
        <span className="hidden lg:inline text-xs text-emerald-700 font-medium shrink-0">
          Your schedule · Nothing forced
        </span>
      </header>

      {/* Full-Bleed Un-Boxed 2-Pane Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Rail */}
        <aside className="w-[276px] shrink-0 border-r border-[#0562EF]/10 bg-white/44 backdrop-blur-md p-4 overflow-y-auto flex flex-col justify-between">
          <div className="space-y-4">
            <button
              type="button"
              onClick={resetInterview}
              className="w-full py-2 px-3 rounded-lg border border-rule bg-white hover:border-ink text-xs font-medium text-ink flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span>New check-in</span>
            </button>

            {/* Compact Scheduled Call Status Row */}
            <button
              type="button"
              onClick={() => setMode("call")}
              className="w-full text-left py-2.5 px-2.5 border-y border-rule/80 hover:bg-surface/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      callEnabled ? "bg-emerald-600" : "bg-muted"
                    }`}
                  />
                  <span>Scheduled Call (+1 US)</span>
                </div>
                <div className="text-[11px] text-muted mt-0.5 truncate">
                  {callEnabled
                    ? `${format24To12(callTime)} → Auto-post ${format24To12(publishTime)}`
                    : `Paused · ${format24To12(callTime)} → ${format24To12(publishTime)}`}
                </div>
              </div>
              <span className="text-[11px] text-cobalt font-medium shrink-0">
                Edit
              </span>
            </button>

            <div className="space-y-1">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Saved Recordings ({voiceTeam.recordings.length})
              </div>
              <div className="space-y-0.5">
                {voiceTeam.recordings.map((r) => {
                  const isActive =
                    mode === "self" &&
                    subState === "result" &&
                    activeRecId === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => openSavedRecording(r.id)}
                      className={`w-full text-left px-2.5 py-2.5 rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? "bg-surface text-ink"
                          : "hover:bg-surface/60 text-ink-soft hover:text-ink"
                      }`}
                    >
                      <div className="text-xs font-semibold text-ink truncate">
                        {r.title}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5 flex items-center justify-between">
                        <span className="truncate">{r.source}</span>
                        <span className="font-mono shrink-0 ml-2">
                          {r.durationLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-4 mt-6 border-t border-rule space-y-2 text-[11px] text-muted">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              How It Works
            </div>
            <div className="flex gap-2">
              <span className="font-mono text-ink">01</span>
              <span>Pick a guided topic or Freestyle</span>
            </div>
            <div className="flex gap-2">
              <span className="font-mono text-ink">02</span>
              <span>Talk hands-free — AI paces &amp; wraps up</span>
            </div>
            <div className="flex gap-2">
              <span className="font-mono text-ink">03</span>
              <span>Auto-turns your words into 3 posts</span>
            </div>
          </div>
        </aside>

        {/* Right Editorial Canvas */}
        <div className="flex-1 overflow-y-auto px-8 sm:px-10 py-8 bg-white/28">
          <div className={subState === "result" && mode === "self" ? "max-w-[1180px]" : "max-w-4xl"}>
            {/* ========================================================= */}
            {/* MODE 1: RECORD YOURSELF (Ready / Live / Result)           */}
            {/* ========================================================= */}
            {mode === "self" && (
              <div className="space-y-8">
                {subState === "ready" && (
                  <div className="space-y-8">
                    <div className="pb-6 border-b border-rule space-y-1.5">
                      <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-cobalt">
                        Calling Assistant · Feedback &amp; Learning Loop
                      </div>
                      <h2 className="font-display font-semibold tracking-[-0.03em] text-4xl text-ink leading-tight">
                        Brief your companion on your schedule.
                      </h2>
                      <p className="text-[13px] text-ink-soft max-w-2xl leading-relaxed">
                        Not a forced daily interview. Pick a focus below and hit{" "}
                        <strong>Start Check-In</strong> so your marketing
                        companion can ask 3 brief follow-ups, learn how you
                        think, and draft 3 posts ready for your approval.
                      </p>
                    </div>

                    {/* Step 1: Pick Conversation Topic */}
                    <div className="space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Step 1 · What do you want to talk about?
                      </div>
                      <div className="divide-y divide-rule/80 border-y border-rule">
                        {VOICE_INTERVIEW_PROMPTS.map((p, idx) => {
                          const selected = idx === promptIdx;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setPromptIdx(idx)}
                              className={`w-full text-left py-3.5 px-2 flex items-start justify-between gap-4 transition-colors cursor-pointer ${
                                selected
                                  ? "bg-surface/65"
                                  : "hover:bg-surface/35"
                              }`}
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <span
                                  className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                    selected
                                      ? "border-cobalt bg-cobalt"
                                      : "border-muted/60 bg-white"
                                  }`}
                                >
                                  {selected && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-[13.5px] font-semibold text-ink">
                                    {p.title}
                                  </div>
                                  <div className="text-xs text-muted mt-0.5">
                                    {p.desc}
                                  </div>
                                </div>
                              </div>
                              <span className="font-mono text-[11px] text-muted shrink-0">
                                0{idx + 1}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Step 2: Start Talking CTA */}
                    <div className="pt-1 flex flex-wrap items-center gap-5">
                      <button
                        type="button"
                        onClick={() => void startLiveVoiceInterview()}
                        className="px-6 py-3 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-[13px] font-semibold flex items-center gap-2.5 transition-colors shadow-sm cursor-pointer"
                      >
                        <svg
                          className="w-4 h-4"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" x2="12" y1="19" y2="22" />
                        </svg>
                        <span>Start Check-In</span>
                      </button>

                      {voiceTeam.recordings[0] && (
                        <button
                          type="button"
                          onClick={() =>
                            openSavedRecording(voiceTeam.recordings[0]!.id)
                          }
                          className="text-xs text-ink-soft hover:text-ink underline underline-offset-4 cursor-pointer"
                        >
                          See an example finished recording →
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {subState === "live" && (
                  <div className="space-y-7">
                    {/* Live Top Control Strip */}
                    <div className="pb-5 border-b border-rule space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              wrapUpState?.active
                                ? "bg-emerald-600"
                                : paused
                                  ? "bg-muted"
                                  : liveEngine === "gemini-live" &&
                                      agentTurnState === "speaking"
                                    ? "bg-cobalt animate-pulse"
                                    : liveEngine === "gemini-live" &&
                                        agentTurnState === "thinking"
                                      ? "bg-cobalt/70 animate-pulse"
                                      : "bg-red-500 animate-pulse"
                            }`}
                          />
                          <span className="text-xs font-semibold text-ink">
                            {wrapUpState?.active
                              ? "Check-in complete · mic off"
                              : isTranscribingAudio
                                ? "Transcribing…"
                                : paused
                                  ? "Check-in paused"
                                  : liveEngine === "connecting"
                                    ? "Connecting to your companion…"
                                    : liveEngine === "gemini-transcribe"
                                      ? "Recording your voice"
                                      : liveEngine === "gemini-live" &&
                                          agentTurnState === "speaking"
                                        ? "Companion is speaking…"
                                        : liveEngine === "gemini-live" &&
                                            agentTurnState === "thinking"
                                          ? "Companion is thinking…"
                                          : isFreestyle
                                            ? "Listening — speak freely"
                                            : "Your turn — listening"}
                          </span>
                          <div
                            aria-label="Microphone input level"
                            className="flex items-center gap-1 h-4 px-1"
                          >
                            {[0.55, 0.9, 1, 0.85, 0.5].map((weight, idx) => {
                              const activeLevel =
                                paused || wrapUpState?.active
                                  ? 0
                                  : isLiveMode
                                    ? micLevel
                                    : 0.45;
                              const barHeightPx = Math.round(
                                3 + Math.min(1, activeLevel * weight * 1.35) * 13
                              );
                              return (
                                <span
                                  key={idx}
                                  style={{ height: `${barHeightPx}px` }}
                                  className={`w-0.5 rounded-full transition-[height] duration-75 ${
                                    activeLevel > 0.04
                                      ? "bg-cobalt"
                                      : "bg-ink/35"
                                  }`}
                                />
                              );
                            })}
                          </div>
                          <span className="font-mono text-xs text-muted">
                            {mm}:{ss}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {audioPlaybackBlocked && !wrapUpState?.active && (
                            <button
                              type="button"
                              onClick={() =>
                                void liveClientRef.current?.resumeAudioPlayback()
                              }
                              className="px-3.5 py-1.5 rounded-full border border-cobalt/40 bg-cobalt/5 hover:bg-cobalt/10 text-xs font-medium text-cobalt transition-colors cursor-pointer"
                            >
                              Enable AI voice
                            </button>
                          )}
                          {!wrapUpState?.active && (
                            <button
                              type="button"
                              disabled={isTranscribingAudio}
                              onClick={handleTogglePause}
                              className="px-3.5 py-1.5 rounded-full border border-rule bg-white hover:border-ink text-xs font-medium text-ink transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {paused ? "Resume" : "Pause"}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isPending || isTranscribingAudio}
                            onClick={() => void handleFinishInterview()}
                            className="px-4 py-1.5 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            {isTranscribingAudio
                              ? "Transcribing…"
                              : isPending
                                ? "Drafting 3 Posts…"
                                : "Finish & Generate 3 Posts →"}
                          </button>
                        </div>
                      </div>

                      {wrapUpState?.active && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-semibold text-emerald-900">
                              {wrapUpState.reason === "max_duration_reached"
                                ? `10-minute session limit reached — drafting your 3 posts in ${wrapUpState.secondsLeft}s…`
                                : `Check-in complete — drafting your 3 posts in ${wrapUpState.secondsLeft}s…`}
                            </div>
                            <div className="text-[11.5px] text-emerald-800/80">
                              Your microphone is off. Sit tight, or click Keep
                              talking to add one more thought.
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {wrapUpState.canKeepTalking && (
                              <button
                                type="button"
                                onClick={handleKeepTalking}
                                className="px-3 py-1.5 rounded-full border border-emerald-300 bg-white hover:border-emerald-500 text-xs font-medium text-emerald-900 transition-colors cursor-pointer"
                              >
                                Keep talking
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => void handleFinishInterview()}
                              className="px-3.5 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                            >
                              Generate now →
                            </button>
                          </div>
                        </div>
                      )}

                      {liveEngine === "gemini-transcribe" &&
                        !paused &&
                        !wrapUpState?.active && (
                          <div className="text-[11.5px] text-ink-soft">
                            Recording your voice —{" "}
                            {isFreestyle ? (
                              <>
                                click{" "}
                                <strong className="text-ink">
                                  Finish &amp; Generate 3 Posts
                                </strong>{" "}
                                whenever you&apos;re done.
                              </>
                            ) : (
                              <>
                                click{" "}
                                <strong className="text-ink">
                                  Skip question
                                </strong>{" "}
                                or{" "}
                                <strong className="text-ink">
                                  Finish &amp; Generate 3 Posts
                                </strong>{" "}
                                to transcribe.
                              </>
                            )}
                          </div>
                        )}

                      {isLiveMode &&
                        !paused &&
                        !wrapUpState?.active &&
                        elapsedSec >= 6 &&
                        !hasDetectedMicSignal &&
                        (liveEngine === "gemini-live" ||
                          liveEngine === "gemini-transcribe") && (
                          <div className="text-[11.5px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1.5">
                            No microphone audio detected yet — check your
                            browser or system microphone input, or type your
                            answer below.
                          </div>
                        )}
                    </div>

                    {/* Current AI Question Focus (Guided 3Q vs Pure Freestyle Monologue) */}
                    {isFreestyle ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                            Freestyle · Hands-free monologue
                          </span>
                          <span className="text-xs text-muted">
                            {liveEngine === "gemini-live"
                              ? 'Say "I\'m done" anytime to wrap up'
                              : "Click Finish whenever you're ready"}
                          </span>
                        </div>
                        <div className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink leading-snug">
                          {liveEngine === "gemini-live"
                            ? "Just talk — say \"I'm done\" whenever you're ready"
                            : "Just talk — hit Finish whenever you're ready"}
                        </div>
                        <p className="text-xs text-ink-soft">
                          No rigid questions. Speak naturally at your own pace
                          and we&apos;ll shape your words into 3 LinkedIn posts.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                              Question {qIdx + 1} of 3 · Answer out loud
                            </span>
                            <div
                              aria-label="Check-in question progress"
                              className="flex items-center gap-1"
                            >
                              {[0, 1, 2].map((step) => (
                                <span
                                  key={step}
                                  className={`h-1.5 rounded-full transition-all duration-300 ${
                                    step < qIdx
                                      ? "w-4 bg-emerald-600"
                                      : step === qIdx
                                        ? "w-6 bg-cobalt"
                                        : "w-4 bg-rule"
                                  }`}
                                />
                              ))}
                            </div>
                            {liveEngine === "gemini-live" && (
                              <span className="hidden sm:inline text-[11px] text-muted">
                                Hands-free · moves ahead automatically
                              </span>
                            )}
                          </div>
                          {qIdx < 2 && !wrapUpState?.active && (
                            <button
                              type="button"
                              disabled={isTranscribingAudio}
                              onClick={() => void handleAdvanceQuestion()}
                              className="text-xs font-medium text-ink-soft hover:text-ink cursor-pointer disabled:opacity-60"
                            >
                              Skip question →
                            </button>
                          )}
                        </div>
                        <div className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink leading-snug">
                          {activePrompt.questions[qIdx] ??
                            activePrompt.questions[0]}
                        </div>
                      </div>
                    )}

                    {/* Story Coverage Progress Line */}
                    <div className="py-3 border-y border-rule/80 flex flex-wrap items-center gap-5 text-xs">
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-muted">
                        Captured so far:
                      </span>
                      <span
                        className={
                          hasStoryMoment
                            ? "text-emerald-700 font-medium"
                            : "text-muted"
                        }
                      >
                        {hasStoryMoment ? "✓ Real moment" : "○ Real moment"}
                      </span>
                      <span
                        className={
                          hasSpecificMetric
                            ? "text-emerald-700 font-medium"
                            : "text-muted"
                        }
                      >
                        {hasSpecificMetric
                          ? "✓ Specific detail"
                          : "○ Specific detail"}
                      </span>
                      <span
                        className={
                          hasClearTakeaway
                            ? "text-emerald-700 font-medium"
                            : "text-muted"
                        }
                      >
                        {hasClearTakeaway
                          ? "✓ Clear takeaway"
                          : "○ Clear takeaway"}
                      </span>
                    </div>

                    {/* Live Unfolding Transcript + Optional Spoken Input */}
                    <div className="space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Live Transcript
                      </div>
                      <div
                        ref={transcriptScrollRef}
                        className="space-y-3.5 text-[13.5px] leading-relaxed max-h-[280px] overflow-y-auto pr-2"
                      >
                        {liveRows.length === 0 ? (
                          <div className="text-xs text-muted italic">
                            {liveEngine === "connecting"
                              ? "Connecting your marketing companion…"
                              : "Transcript will appear here as you speak…"}
                          </div>
                        ) : (
                          liveRows.map((row) => (
                            <div key={row.id} className="flex gap-3">
                              <span
                                className={`text-[11px] font-mono font-semibold w-20 shrink-0 mt-0.5 ${
                                  row.speaker === "AI"
                                    ? "text-cobalt"
                                    : "text-ink"
                                }`}
                              >
                                {row.speaker === "AI" ? "Companion" : "You"}
                              </span>
                              <div
                                className={`flex-1 ${
                                  row.speaker === "AI"
                                    ? "text-ink-soft"
                                    : "text-ink"
                                }`}
                              >
                                {row.text}
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <form
                        onSubmit={handleAppendSpokenNote}
                        className="pt-2 flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={manualUtterance}
                          onChange={(e) => setManualUtterance(e.target.value)}
                          placeholder="No mic handy? Type a quick answer here and press Enter…"
                          className="clean-input flex-1 rounded-lg px-3 py-2 text-xs text-ink bg-white"
                        />
                        <button
                          type="submit"
                          className="px-3 py-2 rounded-lg border border-rule bg-white hover:border-ink text-xs font-medium text-ink cursor-pointer"
                        >
                          Add line
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                {subState === "result" && activeRecording && (
                  <div className="space-y-8">
                    <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-emerald-700">
                          ✓ Transcribed &amp; Filler-Free
                        </div>
                        <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                          {activeRecording.title}
                        </h2>
                        <div className="text-xs text-muted mt-1">
                          {activeRecording.speaker} · {activeRecording.source} ·{" "}
                          {activeRecording.durationLabel} ·{" "}
                          {activeRecording.angles.length} LinkedIn posts
                          extracted
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {activeRecording.previewCancelUrl && (
                          <Link
                            href={activeRecording.previewCancelUrl.replace(
                              /^https?:\/\/[^/]+/i,
                              ""
                            )}
                            target="_blank"
                            className="px-3.5 py-1.5 rounded-full border border-rule bg-white hover:border-ink text-xs font-medium text-cobalt transition-colors"
                          >
                            Preview / edit post link ↗
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={resetInterview}
                          className="px-3.5 py-1.5 rounded-full border border-rule bg-white hover:border-ink text-xs font-medium text-ink cursor-pointer"
                        >
                          + Record another
                        </button>
                      </div>
                    </div>

                    {/* 3 Extracted Post Angles as Exact LinkedIn Previews */}
                    <div className="space-y-3.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Pick a Post Draft Built From Your Words
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                        {activeRecording.angles.map((angle) => {
                          const trimmedBody = angle.body.trim();
                          const trimmedHook = angle.hook.trim();
                          const fullAngleBody = trimmedBody
                            .toLowerCase()
                            .startsWith(trimmedHook.toLowerCase())
                            ? trimmedBody
                            : `${trimmedHook}\n\n${trimmedBody}`;
                          return (
                            <div key={angle.id} className="flex flex-col gap-2.5">
                              <div className="px-1 flex items-center justify-between gap-2">
                                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-cobalt truncate">
                                  {angle.label}
                                </span>
                                <span className="text-[10.5px] text-muted shrink-0">
                                  Voice draft
                                </span>
                              </div>
                              <LinkedInPostCard
                                author={{
                                  name: ws.brain.displayName,
                                  headline:
                                    ws.brain.headline.slice(0, 68) ||
                                    "LinkedIn Creator",
                                  avatarUrl:
                                    ws.brain.avatarUrl &&
                                    !ws.brain.avatarUrl.includes("pravatar.cc")
                                      ? ws.brain.avatarUrl
                                      : null,
                                  initials: deriveLinkedInInitials(
                                    ws.brain.displayName
                                  ),
                                  avatarBg: ws.brand.primaryHex || "#0562EF",
                                  connectionDegree: "1st",
                                  timestampLabel: "Just now",
                                }}
                                bodyText={fullAngleBody}
                                engagement={{
                                  mode: "preview",
                                  rightLabel: "From check-in",
                                }}
                              />
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  handleOpenAngleInPosts(
                                    activeRecording.id,
                                    angle.id
                                  )
                                }
                                className="w-full py-2 px-4 rounded-xl bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                              >
                                Open in Posts →
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Clean Editable Transcript */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Clean Spoken Transcript
                        </div>
                        <div className="flex items-center gap-4">
                          {editableTranscript !== activeRecording.transcript && (
                            <button
                              type="button"
                              onClick={handleSaveTranscriptEdits}
                              className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
                            >
                              Save edits
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void copyToClipboard(
                                editableTranscript,
                                "Transcript copied!"
                              )
                            }
                            className="text-xs font-medium text-cobalt hover:underline cursor-pointer"
                          >
                            Copy transcript
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={8}
                        value={editableTranscript}
                        onChange={(e) => setEditableTranscript(e.target.value)}
                        className="w-full border-l-2 border-rule pl-4 py-1 bg-transparent text-[13px] text-ink-soft leading-relaxed focus:outline-none focus:border-ink resize-y"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ========================================================= */}
            {/* MODE 2: SEND LINK TO SOMEONE ELSE (/v/[token])            */}
            {/* ========================================================= */}
            {mode === "link" && (
              <div className="space-y-8">
                <div className="pb-6 border-b border-rule space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                    No-Login Executive &amp; Client Links
                  </div>
                  <h2 className="font-display font-semibold tracking-[-0.03em] text-4xl text-ink leading-tight">
                    Collect a 2-minute voice note from someone else.
                  </h2>
                  <p className="text-[13px] text-ink-soft max-w-2xl leading-relaxed">
                    For busy CEOs, teammates, or agency clients who never log
                    into content tools. Send them one private link — they tap
                    record on their phone, answer 2 quick questions, and their
                    clean transcript lands right in your Saved Recordings.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
                  {/* Left 7 cols */}
                  <div className="lg:col-span-7 space-y-5">
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Who are you asking?
                      </label>
                      <input
                        type="text"
                        value={execName}
                        onChange={(e) => setExecName(e.target.value)}
                        className="clean-input w-full rounded-lg px-3.5 py-2.5 text-[13px] text-ink bg-white"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          2 questions they will see on their phone
                        </label>
                        <div className="flex items-center gap-2.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              setExecQuestions(EXEC_LINK_PRESETS.eng)
                            }
                            className="text-ink-soft hover:text-ink underline underline-offset-2 cursor-pointer"
                          >
                            Eng fix
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExecQuestions(EXEC_LINK_PRESETS.founder)
                            }
                            className="text-ink-soft hover:text-ink underline underline-offset-2 cursor-pointer"
                          >
                            Founder story
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExecQuestions(EXEC_LINK_PRESETS.win)
                            }
                            className="text-ink-soft hover:text-ink underline underline-offset-2 cursor-pointer"
                          >
                            Customer win
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={4}
                        value={execQuestions}
                        onChange={(e) => setExecQuestions(e.target.value)}
                        className="clean-input w-full rounded-lg px-3.5 py-2.5 text-[13px] leading-relaxed text-ink bg-white resize-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleMintExecLink}
                        className="px-5 py-2.5 rounded-full bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        Create 2-Min Phone Link →
                      </button>
                      <span className="text-[11px] text-muted">
                        Zero signup · SHA-256 single-use token · iOS &amp;
                        Android browsers
                      </span>
                    </div>

                    {mintedExecLink && (
                      <div className="pt-4 border-t border-rule space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                          ✓ Private Phone Link Ready to Share
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-3.5 rounded-lg bg-white border border-rule">
                          <span className="font-mono text-xs text-ink truncate">
                            {mintedExecLink.url}
                          </span>
                          <div className="flex items-center gap-3 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void copyToClipboard(
                                  mintedExecLink.url,
                                  "Copied no-login phone link!"
                                )
                              }
                              className="text-xs font-semibold text-cobalt hover:underline cursor-pointer"
                            >
                              Copy link
                            </button>
                            <Link
                              href={`/v/${mintedExecLink.rawToken}`}
                              target="_blank"
                              className="text-xs font-medium text-ink-soft hover:text-ink underline"
                            >
                              Open link ↗
                            </Link>
                            {!isLiveMode ? (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={handleSimulateExecReply}
                                className="text-xs font-medium text-ink-soft hover:text-ink underline cursor-pointer"
                              >
                                Simulate their reply
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right 5 cols: Live Mobile Phone Preview */}
                  <div className="lg:col-span-5">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted mb-2.5">
                      What They See On Their Phone
                    </div>
                    <div className="mx-auto max-w-[290px] rounded-[28px] border-[5px] border-ink bg-white p-5 shadow-sm space-y-4">
                      <div className="w-12 h-1 rounded-full bg-rule mx-auto" />
                      <div className="space-y-1 pt-1">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-cobalt">
                          BrandToPost · 2-Min Voice Note
                        </div>
                        <div className="text-sm font-semibold text-ink">
                          Hi {execName.trim() || "Guest"},
                        </div>
                        <p className="text-[11.5px] text-ink-soft leading-relaxed">
                          {founderFirst} asked for a quick 2-minute voice
                          answer. No login needed.
                        </p>
                      </div>
                      <div className="py-3 border-y border-rule/80 text-[12px] text-ink leading-relaxed whitespace-pre-line">
                        {execQuestions.trim() ||
                          "1. Share one quick lesson from this week."}
                      </div>
                      <div className="pt-1 space-y-2 text-center">
                        <div className="w-full py-2.5 rounded-full bg-cobalt text-white text-xs font-semibold flex items-center justify-center gap-2">
                          <svg
                            className="w-3.5 h-3.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          </svg>
                          <span>Tap to Record Answer</span>
                        </div>
                        <div className="text-[10px] text-muted">
                          Transcribed automatically
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* MODE 3: DAILY AI PHONE CALL (5 Calm Linear Rows, US +1)   */}
            {/* ========================================================= */}
            {mode === "call" && (
              <div ref={callPanelRef} className="max-w-2xl space-y-6">
                {/* Simple 1-Line Header + Master Toggle */}
                <div className="pb-5 border-b border-rule flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-ink">
                      Scheduled Calling Assistant
                    </h2>
                    <p className="text-xs text-muted mt-0.5">
                      Calls only on the schedule you set—with an optional
                      summary beforehand—as a calm feedback and learning loop.
                      Nothing is forced.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={`text-xs font-medium ${
                        callEnabled ? "text-emerald-700" : "text-muted"
                      }`}
                    >
                      {callEnabled ? "On" : "Off"}
                    </span>
                    <button
                      type="button"
                      aria-pressed={callEnabled}
                      onClick={() => handleSaveDailyCallSchedule(!callEnabled)}
                      className={`w-10 h-5 rounded-full transition-colors relative cursor-pointer ${
                        callEnabled ? "bg-cobalt" : "bg-rule"
                      }`}
                    >
                      <span
                        className={`block w-3.5 h-3.5 rounded-full bg-white shadow-sm transform transition-transform ${
                          callEnabled ? "translate-x-5" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {isLiveMode && !sipStatus.configured && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 space-y-1">
                    <div className="font-medium">
                      US (+1) outbound calling is temporarily unavailable
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-900">
                      Phone calling is currently being configured for this
                      workspace. You can use Record Yourself in the meantime.
                    </p>
                  </div>
                )}

                {/* 5 Calm Horizontal Setting Rows (Zero <select>) */}
                <div className="divide-y divide-rule/80 border-b border-rule">
                  {/* Row 1: US +1 Phone Number + 10s Voice OTP Verify */}
                  <div className="py-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div className="sm:col-span-4">
                        <div className="text-xs font-medium text-ink">
                          US phone number
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            phoneVerified
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }`}
                        >
                          {phoneVerified ? "✓ Verified (+1 US)" : "Unverified"}
                        </div>
                      </div>
                      <div className="sm:col-span-8 flex items-center gap-2">
                        <span className="clean-input rounded-lg px-2.5 py-2 text-xs font-mono text-ink bg-surface/50 shrink-0">
                          +1 US
                        </span>
                        <input
                          type="tel"
                          value={phoneInput}
                          onChange={(e) => {
                            setPhoneInput(e.target.value);
                            setPhoneVerified(false);
                            setVerifyError(null);
                          }}
                          placeholder="(415) 890-4321"
                          className="clean-input flex-1 rounded-lg px-3 py-2 text-xs font-mono text-ink bg-white"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={handleStartPhoneVerify}
                          className="px-2.5 py-2 rounded-lg border border-rule bg-white hover:border-ink text-xs font-medium text-ink shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          {callAction === "verify"
                            ? "Dialing…"
                            : "10s Verify Call"}
                        </button>
                      </div>
                    </div>

                    {isLiveMode && callAction === "verify" && (
                      <div className="sm:ml-[33.333%] text-[11px] text-cobalt bg-cobalt/5 border border-cobalt/20 rounded-lg px-3 py-2">
                        Dialing +1 {formatNationalUsInput(phoneInput)} — waiting up to 30s for them to pick up…
                      </div>
                    )}

                    {verifyError && (
                      <div className="sm:ml-[33.333%] text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {verifyError}
                      </div>
                    )}

                    {pendingOtpHint && !phoneVerified && (
                      <div className="sm:ml-[33.333%] flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          maxLength={6}
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value)}
                          placeholder="4-digit spoken code"
                          className="clean-input w-36 rounded-lg px-3 py-1.5 text-xs font-mono text-ink bg-white"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={handleConfirmOtpCode}
                          className="px-3 py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium cursor-pointer"
                        >
                          Confirm OTP
                        </button>
                        {pendingOtpHint !== "sent" && (
                          <span className="font-mono text-[11px] text-muted">
                            Dev spoken code: {pendingOtpHint}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Row 2: Daily Call Time & Days */}
                  <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-4 space-y-1">
                      <div className="text-xs font-medium text-ink">
                        Call schedule
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative inline-block" data-dropdown-menu="tz">
                          <button
                            type="button"
                            disabled={callAction === "tz"}
                            onClick={() =>
                              setOpenMenu(openMenu === "tz" ? null : "tz")
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rule bg-sidebar/70 hover:border-cobalt/60 text-[10.5px] font-mono text-ink-soft hover:text-ink transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <span>
                              {callAction === "tz" ? "Saving…" : tzOpt.shortLabel}
                            </span>
                            <svg
                              className={`w-2.5 h-2.5 text-muted transition-transform ${
                                openMenu === "tz" ? "rotate-180 text-cobalt" : ""
                              }`}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </button>

                          {openMenu === "tz" && (
                            <div className="absolute left-0 top-full mt-1.5 w-60 bg-white border border-rule rounded-xl shadow-lg py-1 z-50 text-xs sim-pop-in">
                              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted border-b border-rule/70">
                                Workspace timezone
                              </div>
                              {CALENDAR_TIMEZONE_OPTIONS.map((opt) => (
                                <button
                                  key={opt.iana}
                                  type="button"
                                  onClick={() => handleChangeTimezone(opt.iana)}
                                  className={`w-full text-left px-3 py-1.5 hover:bg-surface text-ink flex items-center justify-between gap-2 cursor-pointer ${
                                    opt.iana === ws.timezone
                                      ? "font-semibold text-cobalt bg-surface/50"
                                      : ""
                                  }`}
                                >
                                  <span className="truncate">{opt.menuLabel}</span>
                                  {opt.iana === ws.timezone && (
                                    <span className="text-cobalt text-[11px]">✓</span>
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <span className="text-[10.5px] text-muted">
                          · 8am–9pm TCPA
                        </span>
                      </div>
                    </div>
                    <div className="sm:col-span-8 flex flex-wrap items-center gap-3">
                      <TimePickerField
                        label="Scheduled call time"
                        value={callTime}
                        onChange={setCallTime}
                        timezoneLabel={tzOpt.shortLabel}
                        minHour24={8}
                        maxHour24={20}
                        constraintHint="8:00 AM – 9:00 PM local (TCPA)"
                        isModified={callTime !== savedSchedule.localCallTime}
                        presets={[
                          { label: "08:15 AM", time24: "08:15" },
                          { label: "09:00 AM", time24: "09:00" },
                          { label: "11:00 AM", time24: "11:00" },
                          { label: "02:00 PM", time24: "14:00" },
                          { label: "05:30 PM", time24: "17:30" },
                        ]}
                      />
                      <div className="flex items-center gap-1">
                        {CALL_DAYS.map((d) => {
                          const active = activeDays.includes(d.iso);
                          return (
                            <button
                              key={d.iso}
                              type="button"
                              title={d.name}
                              onClick={() => toggleCallDay(d.iso)}
                              className={`w-7 h-7 rounded-full text-[11px] font-medium transition-colors border flex items-center justify-center cursor-pointer ${
                                active
                                  ? "bg-ink text-paper border-ink"
                                  : "bg-white text-muted border-rule hover:border-ink hover:text-ink"
                              }`}
                            >
                              {d.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Missed Call Retry (Custom Popover — Zero <select>) */}
                  <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-4">
                      <div className="text-xs font-medium text-ink">
                        If I miss the call
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">
                        Max 2 retries · zero spam
                      </div>
                    </div>
                    <div className="sm:col-span-8">
                      <div className="relative inline-block" data-dropdown-menu="retry">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenu(openMenu === "retry" ? null : "retry")
                          }
                          className="clean-input rounded-lg px-3 py-2 text-xs text-ink bg-white flex items-center justify-between gap-4 min-w-[215px] cursor-pointer"
                        >
                          <span>{activeRetryLabel}</span>
                          <svg
                            className="w-3.5 h-3.5 text-muted"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="m6 9 6 6 6-6" />
                          </svg>
                        </button>

                        {openMenu === "retry" && (
                          <div className="absolute left-0 top-full mt-1.5 w-56 bg-white border border-rule rounded-xl shadow-lg py-1 z-40 text-xs">
                            {RETRY_OPTIONS.map((opt) => (
                              <button
                                key={opt.mins}
                                type="button"
                                onClick={() => {
                                  setRetryMins(opt.mins);
                                  setOpenMenu(null);
                                }}
                                className={`w-full text-left px-3 py-1.5 hover:bg-surface text-ink cursor-pointer ${
                                  opt.mins === retryMins ? "font-semibold" : ""
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row 4: Auto-Publish Time & Mode */}
                  <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-4">
                      <div className="text-xs font-medium text-ink">
                        Auto-post to LinkedIn
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">
                        Published via bundle.social
                      </div>
                    </div>
                    <div className="sm:col-span-8 flex flex-wrap items-center gap-2.5">
                      <TimePickerField
                        label="Auto-post to LinkedIn"
                        value={publishTime}
                        onChange={setPublishTime}
                        timezoneLabel={tzOpt.shortLabel}
                        isModified={publishTime !== savedSchedule.localPublishTime}
                        constraintHint={publishGapLabel}
                        presets={[
                          {
                            label: "+45m after call",
                            time24: addMinutesTo24h(callTime, 45),
                          },
                          {
                            label: "+1h 15m after call",
                            time24: addMinutesTo24h(callTime, 75),
                          },
                          { label: "09:30 AM", time24: "09:30" },
                          { label: "12:30 PM", time24: "12:30" },
                          { label: "05:00 PM", time24: "17:00" },
                        ]}
                      />
                      <div className="relative" data-dropdown-menu="pubmode">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenu(
                              openMenu === "pubmode" ? null : "pubmode"
                            )
                          }
                          className="clean-input h-10 rounded-xl px-3.5 text-xs text-ink bg-white flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <span>{activePubModeLabel}</span>
                          <svg
                            className="w-3.5 h-3.5 text-muted"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                          >
                            <path d="m6 9 6 6 6-6" />
                          </svg>
                        </button>

                        {openMenu === "pubmode" && (
                          <div className="absolute left-0 top-full mt-1.5 w-64 bg-white border border-rule rounded-xl shadow-lg py-1 z-40 text-xs">
                            {PUBLISH_MODE_OPTIONS.map((opt) => (
                              <button
                                key={opt.mode}
                                type="button"
                                onClick={() => {
                                  setPublishMode(opt.mode);
                                  setOpenMenu(null);
                                }}
                                className={`w-full text-left px-3 py-1.5 hover:bg-surface text-ink cursor-pointer ${
                                  opt.mode === publishMode
                                    ? "font-semibold"
                                    : ""
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row 5: Auto Visual + US TCPA Consent */}
                  <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                    <div className="sm:col-span-4">
                      <div className="text-xs font-medium text-ink">
                        Visual &amp; TCPA consent
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">
                        {voiceTeam.callSchedule.callMinutesUsedThisMonth} /{" "}
                        {voiceTeam.callSchedule.callMinutesLimit}m used
                      </div>
                    </div>
                    <div className="sm:col-span-8 space-y-2.5">
                      <label className="flex items-center gap-2 text-xs text-ink-soft cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoVisual}
                          onChange={(e) => setAutoVisual(e.target.checked)}
                          className="accent-ink"
                        />
                        <span>Auto-generate 4:5 visual based on what I say</span>
                      </label>

                      <label className="flex items-start gap-2 text-[11.5px] text-ink-soft leading-relaxed cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tcpaConsented}
                          onChange={(e) => setTcpaConsented(e.target.checked)}
                          className="accent-ink mt-0.5"
                        />
                        <span>
                          I consent to scheduled automated AI Ghostwriter calls
                          to my verified +1 number (8:00 AM–9:00 PM local). Say{" "}
                          <span className="font-mono text-ink">
                            &quot;stop calling&quot;
                          </span>{" "}
                          anytime to opt out immediately.
                        </span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Live Call -> Publish Timeline Preview + Actions */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-rule bg-sidebar/60 px-4 py-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11.5px] font-medium">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            callEnabled ? "bg-emerald-600" : "bg-amber-500"
                          }`}
                        />
                        <span
                          className={
                            callEnabled ? "text-emerald-800" : "text-ink"
                          }
                        >
                          {callEnabled
                            ? `Active · ${daySummary} (${tzOpt.shortLabel})`
                            : `Paused · Previewing ${daySummary} (${tzOpt.shortLabel})`}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-muted">
                        +1 {phoneInput || "(415) 890-4321"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-rule font-mono text-[11.5px] font-semibold text-ink">
                        <span className="text-[10px] font-sans font-medium uppercase tracking-wider text-muted">
                          Call
                        </span>
                        <span>{format24To12(callTime)}</span>
                      </span>
                      <span className="text-muted text-xs">→</span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-rule font-mono text-[11.5px] font-semibold text-ink">
                        <span className="text-[10px] font-sans font-medium uppercase tracking-wider text-muted">
                          {publishMode === "auto" ? "Auto-post" : "15m Preview"}
                        </span>
                        <span>{format24To12(publishTime)}</span>
                      </span>
                      <span className="text-[11px] text-muted">
                        · {publishGapLabel}
                        {retryMins > 0
                          ? ` · retries in ${retryMins}m if missed`
                          : " · skips day if missed"}
                      </span>
                    </div>

                    {!callEnabled && (
                      <div className="text-[11px] text-ink-soft">
                        Save your preferred times anytime, then toggle{" "}
                        <strong className="text-ink">On</strong> above whenever
                        you&apos;re ready for scheduled assistant calls.
                      </div>
                    )}

                    {publishBeforeOrAtCall && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900">
                        <span>
                          Publish time ({format24To12(publishTime)}) is earlier
                          than your call ({format24To12(callTime)}) — posts will
                          schedule immediately after the call finishes.
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPublishTime(suggestedPublishAfterCall)
                          }
                          className="px-2.5 py-1 rounded-md bg-white border border-amber-300 hover:border-amber-500 font-mono text-[10.5px] font-semibold text-amber-950 transition-colors cursor-pointer shrink-0"
                        >
                          Set publish to {format24To12(suggestedPublishAfterCall)}
                        </button>
                      </div>
                    )}
                  </div>

                  {callBanner && (
                    <div className="text-xs text-ink-soft border-l-2 border-cobalt pl-3 py-0.5 space-y-1">
                      <div>{callBanner}</div>
                      {latestPreviewUrl && (
                        <div>
                          <Link
                            href={latestPreviewUrl.replace(
                              /^https?:\/\/[^/]+/i,
                              ""
                            )}
                            target="_blank"
                            className="font-medium text-cobalt hover:underline"
                          >
                            Open 15-minute post preview / cancel link ↗
                          </Link>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSaveDailyCallSchedule()}
                      className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                        hasUnsavedScheduleChanges
                          ? "bg-cobalt hover:bg-cobalt-hover text-white shadow-sm"
                          : "bg-ink hover:bg-cobalt text-paper"
                      }`}
                    >
                      {callAction === "save" ? "Saving…" : "Save schedule"}
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleTestDailyCall}
                      className="px-3.5 py-2 rounded-lg border border-rule bg-white hover:border-ink text-xs font-medium text-ink-soft hover:text-ink transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {callAction === "test" ? "Dialing…" : "Test call now"}
                    </button>
                    {hasUnsavedScheduleChanges ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        Unsaved changes
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-emerald-700">
                        ✓ Schedule saved
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Calm Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-ink text-paper px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium">
          {toast}
        </div>
      )}
    </section>
  );
}
