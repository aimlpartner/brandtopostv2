"use client";

import type { ProductEventCategory } from "@brandtopost/contracts";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  capturePostHogClientEvent,
  ensurePostHogClientInitialized,
  identifyPostHogClientUser,
  isPostHogClientConfigured,
  stopPostHogRecordingIfActive,
} from "@/lib/posthog-client";

interface QueuedEvent {
  eventName: string;
  category: ProductEventCategory;
  path: string;
  featureArea?: string;
  sessionId: string;
  durationMs?: number;
  properties: Record<string, unknown>;
  clientTimestampIso: string;
}

const SESSION_STORAGE_KEY = "btp_telemetry_sid";

export function getOrCreateTelemetrySessionId(): string {
  if (typeof window === "undefined") return "sess_ssr";
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && existing.length >= 6) return existing;
    const next = `sess_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, next);
    return next;
  } catch {
    return `sess_${Date.now().toString(36)}`;
  }
}

function inferArea(path: string): string {
  const clean = path.split("?")[0] || "/";
  if (clean.startsWith("/onboarding")) return "onboarding";
  if (clean.startsWith("/posts")) return "posts";
  if (clean.startsWith("/voice")) return "voice";
  if (clean.startsWith("/inspiration")) return "inspiration";
  if (clean.startsWith("/styles")) return "styles";
  if (clean.startsWith("/calendar")) return "calendar";
  if (clean.startsWith("/team")) return "team";
  if (clean.startsWith("/brain")) return "brain";
  if (clean.startsWith("/company")) return "company";
  if (clean.startsWith("/analytics")) return "analytics";
  return "other";
}

function describeElementSafely(el: Element | null): string {
  if (!el) return "unknown";
  const tag = el.tagName.toLowerCase();
  const track = el.getAttribute("data-track");
  if (track) return `${tag}[data-track=${track.slice(0, 40)}]`;
  const role = el.getAttribute("role");
  const aria = el.getAttribute("aria-label");
  if (aria) return `${tag}[aria=${aria.slice(0, 40)}]`;
  if (role) return `${tag}[role=${role.slice(0, 24)}]`;
  if (el.id) return `${tag}#${el.id.slice(0, 32)}`;
  return tag;
}

function mirrorToPostHogIfConfigured(
  identity: {
    userId: string;
    workspaceId: string;
    email?: string;
    fullName?: string;
    plan?: string;
  },
  events: QueuedEvent[]
): void {
  if (!isPostHogClientConfigured() || events.length === 0) return;

  try {
    identifyPostHogClientUser(identity);
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const hostHeader =
      typeof window !== "undefined" ? window.location.host : "";

    for (const ev of events) {
      const fullUrl = origin ? `${origin}${ev.path}` : ev.path;
      const baseProps: Record<string, unknown> = {
        $current_url: fullUrl,
        $pathname: ev.path,
        ...(hostHeader ? { $host: hostHeader } : {}),
        workspace_id: identity.workspaceId,
        ...(identity.plan ? { plan: identity.plan } : {}),
        btp_session_id: ev.sessionId,
        category: ev.category,
        feature_area: ev.featureArea,
        ...(typeof ev.durationMs === "number"
          ? { duration_ms: ev.durationMs }
          : {}),
        ...ev.properties,
      };

      capturePostHogClientEvent(ev.eventName, baseProps);

      if (ev.eventName === "page.view") {
        capturePostHogClientEvent("$pageview", baseProps);
      }
    }
  } catch {
    // Optional hook must never disrupt the app
  }
}

export function BehaviorTracker({
  userId,
  workspaceId,
  email,
  fullName,
  plan,
}: {
  userId: string;
  workspaceId: string;
  email?: string;
  fullName?: string;
  plan?: string;
}) {
  const pathname = usePathname();
  const queueRef = useRef<QueuedEvent[]>([]);
  const sessionIdRef = useRef<string>("sess_init");
  const lastPathRef = useRef<{ path: string; enteredAt: number } | null>(null);
  const recentRouteSwitchesRef = useRef<Array<{ path: string; ts: number }>>([]);
  const lastPingPongAtRef = useRef<number>(0);
  const lastErrorAtRef = useRef<number>(0);
  const lastClickRef = useRef<{ key: string; times: number[]; lastEmit: number }>({
    key: "",
    times: [],
    lastEmit: 0,
  });
  const modalStateRef = useRef<{
    openAt: number | null;
    label: string;
    submitted: boolean;
  }>({ openAt: null, label: "dialog", submitted: false });

  useEffect(() => {
    sessionIdRef.current = getOrCreateTelemetrySessionId();

    // Initialize PostHog Session Replay + Heatmaps immediately on authenticated user load
    if (ensurePostHogClientInitialized()) {
      identifyPostHogClientUser({ userId, workspaceId, email, fullName, plan });
    }

    const enqueue = (ev: Omit<QueuedEvent, "sessionId" | "clientTimestampIso">) => {
      queueRef.current.push({
        ...ev,
        sessionId: sessionIdRef.current,
        clientTimestampIso: new Date().toISOString(),
      });
      if (queueRef.current.length >= 10) {
        flush(false);
      }
    };

    const flush = (useBeacon: boolean) => {
      if (queueRef.current.length === 0) return;
      const batch = queueRef.current.splice(0, 40);
      mirrorToPostHogIfConfigured(
        { userId, workspaceId, email, fullName, plan },
        batch
      );

      const payload = JSON.stringify({ events: batch });
      try {
        if (
          useBeacon &&
          typeof navigator !== "undefined" &&
          typeof navigator.sendBeacon === "function"
        ) {
          const blob = new Blob([payload], { type: "application/json" });
          navigator.sendBeacon("/api/telemetry/events", blob);
          return;
        }
        void fetch("/api/telemetry/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      } catch {
        // Non-blocking telemetry
      }
    };

    // Expose tiny safe hook for explicit semantic events (e.g. onboarding step changes)
    const win = window as typeof window & {
      __btpTrack?: (ev: {
        eventName: string;
        category?: ProductEventCategory;
        path?: string;
        durationMs?: number;
        properties?: Record<string, unknown>;
      }) => void;
    };
    win.__btpTrack = (ev) => {
      const p = ev.path ?? window.location.pathname;
      enqueue({
        eventName: ev.eventName,
        category: ev.category ?? "engagement",
        path: p,
        featureArea: inferArea(p),
        durationMs: ev.durationMs,
        properties: ev.properties ?? {},
      });
    };

    // 1. Rage / dead-click detector (structural selector only, zero text/input values)
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const interactive =
        target?.closest("button, a, [role='button'], [data-track]") ?? target;
      const key = describeElementSafely(interactive);
      const now = Date.now();
      const state = lastClickRef.current;

      if (state.key !== key) {
        state.key = key;
        state.times = [now];
        return;
      }

      state.times = state.times.filter((t) => now - t <= 900);
      state.times.push(now);

      if (state.times.length >= 3 && now - state.lastEmit > 15_000) {
        state.lastEmit = now;
        state.times = [];
        const currentPath = window.location.pathname;
        enqueue({
          eventName: "friction.rage_click",
          category: "friction",
          path: currentPath,
          featureArea: inferArea(currentPath),
          properties: { target: key },
        });
      }
    };

    // 2. Modal / dialog abandonment detector (>20s open, closed without submit)
    const onSubmit = () => {
      if (modalStateRef.current.openAt !== null) {
        modalStateRef.current.submitted = true;
      }
    };

    const observer = new MutationObserver(() => {
      const dialog = document.querySelector("[role='dialog'], [data-modal]");
      const ms = modalStateRef.current;
      if (dialog && ms.openAt === null) {
        ms.openAt = Date.now();
        ms.submitted = false;
        ms.label = describeElementSafely(dialog);
      } else if (!dialog && ms.openAt !== null) {
        const dwellMs = Date.now() - ms.openAt;
        const wasSubmitted = ms.submitted;
        const label = ms.label;
        ms.openAt = null;
        ms.submitted = false;
        if (!wasSubmitted && dwellMs >= 20_000) {
          const currentPath = window.location.pathname;
          enqueue({
            eventName: "friction.modal_abandoned",
            category: "friction",
            path: currentPath,
            featureArea: inferArea(currentPath),
            durationMs: Math.min(dwellMs, 600_000),
            properties: { modalLabel: label },
          });
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // 3. Post-error exit detector
    const onError = () => {
      lastErrorAtRef.current = Date.now();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        const now = Date.now();
        if (lastErrorAtRef.current > 0 && now - lastErrorAtRef.current <= 15_000) {
          lastErrorAtRef.current = 0;
          const currentPath = window.location.pathname;
          enqueue({
            eventName: "friction.post_error_exit",
            category: "friction",
            path: currentPath,
            featureArea: inferArea(currentPath),
            properties: { trigger: "tab_hidden" },
          });
        }
        flush(true);
      }
    };
    const onPageHide = () => flush(true);

    window.addEventListener("click", onClick, { passive: true });
    window.addEventListener("submit", onSubmit, { capture: true, passive: true });
    window.addEventListener("error", onError, { passive: true });
    window.addEventListener("unhandledrejection", onError, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    const interval = window.setInterval(() => flush(false), 15_000);

    return () => {
      window.clearInterval(interval);
      observer.disconnect();
      window.removeEventListener("click", onClick);
      window.removeEventListener("submit", onSubmit, { capture: true });
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onError);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      delete win.__btpTrack;
      flush(true);
      if (window.location.pathname.startsWith("/admin")) {
        stopPostHogRecordingIfActive();
      }
    };
  }, [userId, workspaceId, email, fullName, plan]);

  // 4. Route transitions, dwell time & ping-pong detector
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    const now = Date.now();
    const prev = lastPathRef.current;

    const win = window as typeof window & {
      __btpTrack?: (ev: {
        eventName: string;
        category?: ProductEventCategory;
        path?: string;
        durationMs?: number;
        properties?: Record<string, unknown>;
      }) => void;
    };

    if (prev && prev.path !== pathname) {
      const dwellMs = Math.min(now - prev.enteredAt, 1_800_000);
      if (lastErrorAtRef.current > 0 && now - lastErrorAtRef.current <= 15_000) {
        lastErrorAtRef.current = 0;
        win.__btpTrack?.({
          eventName: "friction.post_error_exit",
          category: "friction",
          path: prev.path,
          durationMs: dwellMs,
          properties: { navigatedTo: pathname },
        });
      }
    }

    lastPathRef.current = { path: pathname, enteredAt: now };
    win.__btpTrack?.({
      eventName: "page.view",
      category: "navigation",
      path: pathname,
      properties: {},
    });

    // Ping-pong / tab thrashing detector (>=4 route switches across <=3 tabs within 30s)
    const switches = recentRouteSwitchesRef.current.filter(
      (s) => now - s.ts <= 30_000
    );
    switches.push({ path: pathname, ts: now });
    recentRouteSwitchesRef.current = switches;

    if (switches.length >= 4 && now - lastPingPongAtRef.current > 60_000) {
      const uniquePaths = new Set(switches.map((s) => s.path));
      if (uniquePaths.size >= 2 && uniquePaths.size <= 3) {
        lastPingPongAtRef.current = now;
        win.__btpTrack?.({
          eventName: "friction.ping_pong",
          category: "friction",
          path: pathname,
          properties: {
            switchesIn30s: switches.length,
            uniqueTabs: uniquePaths.size,
          },
        });
      }
    }
  }, [pathname]);

  return null;
}
