"use client";

import {
  BrowserInterviewControlEventSchema,
  type BrowserInterviewControlEvent,
} from "@brandtopost/contracts";
import {
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type TranscriptionSegment,
} from "livekit-client";

export type GeminiVoiceClientState =
  | "connecting"
  | "connected"
  | "agent_ready"
  | "disconnected"
  | "error";

export type GeminiAgentTurnState =
  | "initializing"
  | "listening"
  | "thinking"
  | "speaking";

export interface GeminiTranscriptEvent {
  segmentId: string;
  speaker: "USER" | "AI";
  text: string;
  isFinal: boolean;
}

export interface LiveKitGeminiVoiceCallbacks {
  onStateChange?: (state: GeminiVoiceClientState) => void;
  onAgentTurnStateChange?: (turnState: GeminiAgentTurnState) => void;
  onInterviewControl?: (event: BrowserInterviewControlEvent) => void;
  onTranscript?: (evt: GeminiTranscriptEvent) => void;
  onFallbackNeeded?: (reason: string) => void;
  onAgentEnded?: (reason: string) => void;
  onError?: (message: string, isMicDenied: boolean) => void;
  onAudioPlaybackBlocked?: (blocked: boolean) => void;
  onMicLevel?: (level: number) => void;
}

export interface BrowserAudioRecorderOptions {
  onMicLevel?: (level: number) => void;
}

export interface BrowserTranscribeResult {
  text: string;
  empty: boolean;
  model: string;
  durationSec: number;
}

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

export function createMicLevelMonitor(
  stream: MediaStream,
  onMicLevel: (level: number) => void
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    return () => undefined;
  }

  let audioCtx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let intervalId: number | null = null;
  let stopped = false;

  try {
    audioCtx = new AudioCtx();
    source = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.6;
    source.connect(analyser);

    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => undefined);
    }

    const buffer = new Uint8Array(analyser.fftSize);
    intervalId = window.setInterval(() => {
      if (stopped || !analyser) return;
      analyser.getByteTimeDomainData(buffer);
      let sumSquares = 0;
      for (let i = 0; i < buffer.length; i += 1) {
        const centered = ((buffer[i] ?? 128) - 128) / 128;
        sumSquares += centered * centered;
      }
      const rms = Math.sqrt(sumSquares / buffer.length);
      // Scale typical speech RMS (~0.015–0.18) cleanly into 0..1
      const normalized = Math.min(1, Math.max(0, rms * 6));
      onMicLevel(normalized);
    }, 80);
  } catch {
    if (audioCtx) {
      void audioCtx.close().catch(() => undefined);
    }
    return () => undefined;
  }

  return () => {
    stopped = true;
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
    try {
      source?.disconnect();
    } catch {
      // ignore
    }
    try {
      analyser?.disconnect();
    } catch {
      // ignore
    }
    source = null;
    analyser = null;
    onMicLevel(0);
    if (audioCtx) {
      const ctxToClose = audioCtx;
      audioCtx = null;
      void ctxToClose.close().catch(() => undefined);
    }
  };
}

export class BrowserAudioRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private micMonitorCleanup: (() => void) | null = null;
  private chunks: Blob[] = [];
  private mimeType = "audio/webm";
  private active = false;
  private onMicLevel?: (level: number) => void;

  constructor(options?: BrowserAudioRecorderOptions) {
    this.onMicLevel = options?.onMicLevel;
  }

  get isRecording(): boolean {
    return this.active;
  }

  async start(): Promise<void> {
    this.abort();
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      throw new Error("Microphone recording is unavailable in this browser.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.stream = stream;
    this.chunks = [];

    if (this.onMicLevel) {
      this.micMonitorCleanup = createMicLevelMonitor(stream, this.onMicLevel);
    }

    const selectedMime = selectSupportedRecorderMime();
    const recorder = selectedMime
      ? new MediaRecorder(stream, { mimeType: selectedMime })
      : new MediaRecorder(stream);

    this.mimeType =
      (selectedMime || recorder.mimeType || "audio/webm")
        .split(";")[0]
        ?.trim() || "audio/webm";

    recorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) {
        this.chunks.push(evt.data);
      }
    };

    recorder.start(250);
    this.mediaRecorder = recorder;
    this.active = true;
  }

  pause(): void {
    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      try {
        this.mediaRecorder.pause();
      } catch {
        // ignore unsupported pause
      }
    }
    this.onMicLevel?.(0);
  }

  resume(): void {
    if (this.mediaRecorder && this.mediaRecorder.state === "paused") {
      try {
        this.mediaRecorder.resume();
      } catch {
        // ignore unsupported resume
      }
    }
  }

  async stopAndTranscribe(contextHint?: string): Promise<BrowserTranscribeResult> {
    const recorder = this.mediaRecorder;
    const mimeType = this.mimeType;

    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        const finish = () => resolve();
        recorder.addEventListener("stop", finish, { once: true });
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

    const collectedChunks = [...this.chunks];
    this.releaseStream();

    if (collectedChunks.length === 0) {
      return {
        text: "",
        empty: true,
        model: "gemini-transcribe-1",
        durationSec: 0,
      };
    }

    const blob = new Blob(collectedChunks, { type: mimeType });
    if (blob.size < 256) {
      return {
        text: "",
        empty: true,
        model: "gemini-transcribe-1",
        durationSec: 0,
      };
    }

    const ext = mimeType.includes("mp4")
      ? "m4a"
      : mimeType.includes("ogg")
        ? "ogg"
        : mimeType.includes("wav")
          ? "wav"
          : "webm";

    const formData = new FormData();
    formData.append("audio", blob, `voice-note.${ext}`);
    if (contextHint && contextHint.trim().length > 0) {
      formData.append("contextHint", contextHint.trim().slice(0, 300));
    }

    const res = await fetch("/api/voice/transcribe", {
      method: "POST",
      body: formData,
    });
    const json = (await res.json().catch(() => ({}))) as {
      text?: string;
      empty?: boolean;
      model?: string;
      durationSec?: number;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(json.error || "Audio transcription failed.");
    }

    const text = (json.text ?? "").trim();
    return {
      text,
      empty: Boolean(json.empty) || text.length === 0,
      model: json.model ?? "gemini-transcribe-1",
      durationSec: typeof json.durationSec === "number" ? json.durationSec : 0,
    };
  }

  abort(): void {
    const recorder = this.mediaRecorder;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    this.releaseStream();
  }

  private releaseStream(): void {
    this.active = false;
    this.mediaRecorder = null;
    this.chunks = [];
    if (this.micMonitorCleanup) {
      this.micMonitorCleanup();
      this.micMonitorCleanup = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }
}

export class LiveKitGeminiVoiceClient {
  private room: Room | null = null;
  private audioElements = new Map<string, HTMLAudioElement>();
  private seenStreamSegments = new Set<string>();
  private agentJoinTimer: number | null = null;
  private micMonitorCleanup: (() => void) | null = null;
  private localMicTrackSid: string | null = null;
  private agentReady = false;
  private disconnected = false;
  private callbacks: LiveKitGeminiVoiceCallbacks;

  constructor(callbacks: LiveKitGeminiVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  get isAgentReady(): boolean {
    return this.agentReady;
  }

  async connect(input: {
    wsUrl: string;
    token: string;
    agentJoinTimeoutMs?: number;
  }): Promise<boolean> {
    await this.disconnect();
    this.disconnected = false;
    this.agentReady = false;
    this.localMicTrackSid = null;
    this.seenStreamSegments.clear();
    this.callbacks.onStateChange?.("connecting");

    const room = new Room({
      adaptiveStream: false,
      dynacast: false,
    });
    this.room = room;

    const attachAudioTrack = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      const trackKey = track.sid ?? `audio-${this.audioElements.size}`;
      if (this.audioElements.has(trackKey)) return;
      const el = track.attach() as HTMLAudioElement;
      el.autoplay = true;
      el.setAttribute("playsinline", "true");
      el.style.display = "none";
      document.body.appendChild(el);
      this.audioElements.set(trackKey, el);
      void el.play().catch(() => {
        if (!this.disconnected) {
          this.callbacks.onAudioPlaybackBlocked?.(true);
        }
      });
    };

    const detachAudioTrack = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      const trackKey = track.sid ?? "";
      track.detach().forEach((el) => el.remove());
      if (trackKey) {
        const el = this.audioElements.get(trackKey);
        if (el) {
          el.remove();
          this.audioElements.delete(trackKey);
        }
      }
    };

    const markAgentReady = () => {
      if (this.agentReady || this.disconnected) return;
      this.agentReady = true;
      this.clearAgentJoinTimer();
      this.callbacks.onStateChange?.("agent_ready");
    };

    const isReadyAgentState = (state: string | undefined): boolean =>
      state === "listening" || state === "speaking" || state === "thinking";

    const emitAgentTurnState = (rawState: string | undefined) => {
      if (
        rawState === "initializing" ||
        rawState === "listening" ||
        rawState === "thinking" ||
        rawState === "speaking"
      ) {
        this.callbacks.onAgentTurnStateChange?.(rawState);
      }
    };

    room.on(
      RoomEvent.TrackSubscribed,
      (
        track: RemoteTrack,
        _publication: RemoteTrackPublication,
        _participant: RemoteParticipant
      ) => {
        if (track.kind === Track.Kind.Audio) {
          markAgentReady();
          attachAudioTrack(track);
        }
      }
    );

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      detachAudioTrack(track);
    });

    room.on(
      RoomEvent.ParticipantAttributesChanged,
      (changedAttributes: Record<string, string>, participant: Participant) => {
        if (this.disconnected) return;
        if (participant.identity === room.localParticipant.identity) return;
        const agentState =
          changedAttributes["lk.agent.state"] ??
          participant.attributes["lk.agent.state"];
        emitAgentTurnState(agentState);
        if (isReadyAgentState(agentState)) {
          markAgentReady();
        }
      }
    );

    room.on(RoomEvent.ParticipantDisconnected, () => {
      if (this.disconnected) return;
      if (room.remoteParticipants.size === 0) {
        const wasReady = this.agentReady;
        this.clearAgentJoinTimer();
        void this.disconnect().then(() => {
          if (wasReady) {
            this.callbacks.onAgentEnded?.("agent_disconnected");
          } else {
            this.callbacks.onFallbackNeeded?.("agent_disconnected");
          }
        });
      }
    });

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (this.disconnected) return;
      this.callbacks.onAudioPlaybackBlocked?.(!room.canPlaybackAudio);
    });

    room.on(RoomEvent.Disconnected, () => {
      const wasReady = this.agentReady;
      this.clearAgentJoinTimer();
      this.cleanupMicMonitor();
      this.cleanupAudioElements();
      if (!this.disconnected) {
        this.disconnected = true;
        this.agentReady = false;
        this.callbacks.onAudioPlaybackBlocked?.(false);
        this.callbacks.onStateChange?.("disconnected");
        if (wasReady) {
          this.callbacks.onAgentEnded?.("room_disconnected");
        }
      }
    });

    // Structured BrandToPost interview control events (`btp.interview`)
    room.registerTextStreamHandler("btp.interview", async (reader) => {
      if (this.disconnected) return;
      let raw = "";
      try {
        for await (const chunk of reader) {
          if (this.disconnected) return;
          raw += chunk;
        }
        const trimmed = raw.trim();
        if (!trimmed || this.disconnected) return;
        const json: unknown = JSON.parse(trimmed);
        const parsed = BrowserInterviewControlEventSchema.safeParse(json);
        if (parsed.success) {
          markAgentReady();
          this.callbacks.onInterviewControl?.(parsed.data);
        }
      } catch {
        // Ignore malformed control payload or stream cancelled on disconnect
      }
    });

    const resolveIsUserSpeaker = (
      participantIdentity: string | undefined,
      attrs?: Record<string, string>
    ): boolean => {
      const localId = room.localParticipant.identity;
      if (participantIdentity === localId) return true;
      const publishOnBehalf = attrs?.["lk.publish_on_behalf"];
      if (publishOnBehalf && publishOnBehalf === localId) return true;
      const transcribedTrackId = attrs?.["lk.transcribed_track_id"];
      if (
        transcribedTrackId &&
        this.localMicTrackSid &&
        transcribedTrackId === this.localMicTrackSid
      ) {
        return true;
      }
      return false;
    };

    // Primary LiveKit Agents transcription stream (`lk.transcription`)
    room.registerTextStreamHandler(
      "lk.transcription",
      async (reader, participantInfo) => {
        if (this.disconnected) return;
        const attrs = reader.info.attributes ?? {};
        const segmentId = attrs["lk.segment_id"] || reader.info.id;
        const streamIsFinal = attrs["lk.transcription_final"] === "true";
        const isUser = resolveIsUserSpeaker(participantInfo.identity, attrs);
        const speaker: "USER" | "AI" = isUser ? "USER" : "AI";

        this.seenStreamSegments.add(segmentId);
        markAgentReady();

        let accumulated = "";
        try {
          for await (const chunk of reader) {
            if (this.disconnected) return;
            accumulated += chunk;
            const trimmed = accumulated.trim();
            if (trimmed) {
              this.callbacks.onTranscript?.({
                segmentId,
                speaker,
                text: trimmed,
                isFinal: false,
              });
            }
          }
          const finalText = accumulated.trim();
          if (finalText && !this.disconnected) {
            this.callbacks.onTranscript?.({
              segmentId,
              speaker,
              text: finalText,
              isFinal: streamIsFinal,
            });
          }
        } catch {
          // Stream cancelled on disconnect
        }
      }
    );

    // Secondary guard for legacy TranscriptionReceived packets
    room.on(
      RoomEvent.TranscriptionReceived,
      (
        segments: TranscriptionSegment[],
        participant?: Participant,
        publication?: { trackSid?: string }
      ) => {
        if (this.disconnected) return;
        const isUser = resolveIsUserSpeaker(
          participant?.identity,
          publication?.trackSid
            ? { "lk.transcribed_track_id": publication.trackSid }
            : undefined
        );
        const speaker: "USER" | "AI" = isUser ? "USER" : "AI";
        for (const seg of segments) {
          if (this.seenStreamSegments.has(seg.id)) continue;
          const text = seg.text.trim();
          if (!text) continue;
          markAgentReady();
          this.callbacks.onTranscript?.({
            segmentId: seg.id,
            speaker,
            text,
            isFinal: seg.final,
          });
        }
      }
    );

    try {
      await room.connect(input.wsUrl, input.token);
      if (this.disconnected) {
        await room.disconnect().catch(() => undefined);
        return false;
      }

      await room.startAudio().catch(() => undefined);
      this.callbacks.onAudioPlaybackBlocked?.(!room.canPlaybackAudio);

      try {
        await room.localParticipant.setMicrophoneEnabled(true, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        });
      } catch (micErr) {
        const isDenied =
          micErr instanceof Error &&
          (micErr.name === "NotAllowedError" ||
            micErr.name === "PermissionDeniedError" ||
            /permission|denied|not allowed/i.test(micErr.message));
        await this.disconnect();
        this.callbacks.onStateChange?.("error");
        this.callbacks.onError?.(
          isDenied
            ? "Microphone permission was denied — allow mic access or type below."
            : "Could not access your microphone — check audio device or type below.",
          isDenied
        );
        return false;
      }

      this.attachLocalMicMonitor(room);
      this.callbacks.onStateChange?.("connected");

      // Attach any already-present remote audio tracks or ready agent state
      for (const remote of room.remoteParticipants.values()) {
        const initialAgentState = remote.attributes["lk.agent.state"];
        emitAgentTurnState(initialAgentState);
        if (isReadyAgentState(initialAgentState)) {
          markAgentReady();
        }
        for (const pub of remote.audioTrackPublications.values()) {
          if (pub.track) {
            markAgentReady();
            attachAudioTrack(pub.track as RemoteTrack);
          }
        }
      }

      if (!this.agentReady) {
        const timeoutMs = input.agentJoinTimeoutMs ?? 8000;
        this.agentJoinTimer = window.setTimeout(() => {
          if (!this.agentReady && !this.disconnected) {
            void this.disconnect().then(() => {
              this.callbacks.onFallbackNeeded?.("agent_timeout");
            });
          }
        }, timeoutMs);
      }

      return true;
    } catch {
      await this.disconnect();
      this.callbacks.onFallbackNeeded?.("livekit_connect_failed");
      return false;
    }
  }

  async resumeAudioPlayback(): Promise<boolean> {
    if (!this.room || this.disconnected) return false;
    try {
      await this.room.startAudio();
    } catch {
      // ignore and re-check status below
    }
    for (const el of this.audioElements.values()) {
      void el.play().catch(() => undefined);
    }
    const playable = this.room.canPlaybackAudio;
    this.callbacks.onAudioPlaybackBlocked?.(!playable);
    return playable;
  }

  async setMicEnabled(enabled: boolean): Promise<void> {
    if (!this.room || this.disconnected) return;
    try {
      await this.room.localParticipant.setMicrophoneEnabled(enabled);
      if (enabled) {
        this.attachLocalMicMonitor(this.room);
      } else {
        this.cleanupMicMonitor();
      }
    } catch {
      // ignore if disconnected
    }
  }

  async sendTextPrompt(text: string): Promise<void> {
    if (!this.room || this.disconnected || !text.trim()) return;
    try {
      await this.room.localParticipant.sendText(text.trim(), {
        topic: "lk.chat",
      });
    } catch {
      // ignore if data channel unavailable
    }
  }

  async disconnect(): Promise<void> {
    this.disconnected = true;
    this.agentReady = false;
    this.localMicTrackSid = null;
    this.clearAgentJoinTimer();
    this.cleanupMicMonitor();
    const room = this.room;
    this.room = null;
    this.cleanupAudioElements();
    this.callbacks.onAudioPlaybackBlocked?.(false);
    if (room) {
      try {
        await room.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
  }

  private attachLocalMicMonitor(room: Room): void {
    this.cleanupMicMonitor();
    const micPub = room.localParticipant.getTrackPublication(
      Track.Source.Microphone
    );
    this.localMicTrackSid = micPub?.trackSid ?? null;
    if (!this.callbacks.onMicLevel) return;
    const mediaTrack = micPub?.track?.mediaStreamTrack;
    if (!mediaTrack) return;
    const stream = new MediaStream([mediaTrack]);
    this.micMonitorCleanup = createMicLevelMonitor(
      stream,
      this.callbacks.onMicLevel
    );
  }

  private cleanupMicMonitor(): void {
    if (this.micMonitorCleanup) {
      this.micMonitorCleanup();
      this.micMonitorCleanup = null;
    }
  }

  private clearAgentJoinTimer(): void {
    if (this.agentJoinTimer !== null) {
      window.clearTimeout(this.agentJoinTimer);
      this.agentJoinTimer = null;
    }
  }

  private cleanupAudioElements(): void {
    for (const el of this.audioElements.values()) {
      try {
        el.pause();
        el.srcObject = null;
        el.remove();
      } catch {
        // ignore
      }
    }
    this.audioElements.clear();
  }
}
