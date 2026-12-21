"use client";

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

export interface GeminiTranscriptEvent {
  segmentId: string;
  speaker: "USER" | "AI";
  text: string;
  isFinal: boolean;
}

export interface LiveKitGeminiVoiceCallbacks {
  onStateChange?: (state: GeminiVoiceClientState) => void;
  onTranscript?: (evt: GeminiTranscriptEvent) => void;
  onFallbackNeeded?: (reason: string) => void;
  onError?: (message: string, isMicDenied: boolean) => void;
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

export class BrowserAudioRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private mimeType = "audio/webm";
  private active = false;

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

    const selectedMime = selectSupportedRecorderMime();
    const recorder = selectedMime
      ? new MediaRecorder(stream, { mimeType: selectedMime })
      : new MediaRecorder(stream);

    this.mimeType = (selectedMime || recorder.mimeType || "audio/webm")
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
      throw new Error(json.error || "Gemini audio transcription failed.");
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
      void el.play().catch(() => undefined);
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

    room.on(RoomEvent.ParticipantConnected, () => {
      markAgentReady();
    });

    room.on(RoomEvent.Disconnected, () => {
      this.clearAgentJoinTimer();
      this.cleanupAudioElements();
      if (!this.disconnected) {
        this.disconnected = true;
        this.callbacks.onStateChange?.("disconnected");
      }
    });

    // Primary LiveKit Agents transcription stream (`lk.transcription`)
    room.registerTextStreamHandler(
      "lk.transcription",
      async (reader, participantInfo) => {
        if (this.disconnected) return;
        const attrs = reader.info.attributes ?? {};
        const segmentId = attrs["lk.segment_id"] || reader.info.id;
        const streamIsFinal = attrs["lk.transcription_final"] === "true";
        const localId = room.localParticipant.identity;
        const publishOnBehalf = attrs["lk.publish_on_behalf"];
        const isUser =
          participantInfo.identity === localId ||
          (Boolean(publishOnBehalf) && publishOnBehalf === localId);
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
      (segments: TranscriptionSegment[], participant?: Participant) => {
        if (this.disconnected) return;
        const localId = room.localParticipant.identity;
        const isUser = participant?.identity === localId;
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

      this.callbacks.onStateChange?.("connected");

      // Attach any already-present remote audio tracks
      for (const remote of room.remoteParticipants.values()) {
        markAgentReady();
        for (const pub of remote.audioTrackPublications.values()) {
          if (pub.track) {
            attachAudioTrack(pub.track as RemoteTrack);
          }
        }
      }

      if (!this.agentReady) {
        const timeoutMs = input.agentJoinTimeoutMs ?? 6000;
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

  async setMicEnabled(enabled: boolean): Promise<void> {
    if (!this.room || this.disconnected) return;
    try {
      await this.room.localParticipant.setMicrophoneEnabled(enabled);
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
    this.clearAgentJoinTimer();
    const room = this.room;
    this.room = null;
    this.cleanupAudioElements();
    if (room) {
      try {
        await room.disconnect();
      } catch {
        // ignore disconnect errors
      }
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
