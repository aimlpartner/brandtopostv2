"use client";

import type { NudgeTone } from "@brandtopost/contracts";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getOrCreateTelemetrySessionId } from "@/app/_components/behavior-tracker";

interface ActiveNudge {
  deliveryId: string;
  ruleKey: string;
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  tone: NudgeTone;
}

export function ContextualNudgeCard() {
  const pathname = usePathname();
  const router = useRouter();
  const [nudge, setNudge] = useState<ActiveNudge | null>(null);
  const [dismissedIds, setDismissedIds] = useState<Record<string, true>>({});

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    let cancelled = false;
    const sessionId = getOrCreateTelemetrySessionId();

    // Calmness + serverless efficiency: skip redundant checks if this session already
    // surfaced a nudge or already checked this path in this session.
    try {
      if (window.sessionStorage.getItem("btp_nudge_shown_sid") === sessionId) {
        return;
      }
      const checkedKey = `btp_nudge_chk:${sessionId}:${pathname}`;
      if (window.sessionStorage.getItem(checkedKey)) {
        return;
      }
    } catch {
      // ignore storage errors
    }

    const timer = window.setTimeout(() => {
      const url = `/api/telemetry/nudge?path=${encodeURIComponent(pathname)}&sessionId=${encodeURIComponent(sessionId)}`;
      void fetch(url, { method: "GET", cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { nudge: null }))
        .then((data: { nudge?: ActiveNudge | null }) => {
          if (cancelled) return;
          try {
            window.sessionStorage.setItem(
              `btp_nudge_chk:${sessionId}:${pathname}`,
              "1"
            );
          } catch {
            // ignore
          }
          if (data?.nudge) {
            try {
              window.sessionStorage.setItem("btp_nudge_shown_sid", sessionId);
            } catch {
              // ignore
            }
            setNudge(data.nudge);
          }
        })
        .catch(() => {
          // Never interrupt workspace UX
        });
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname]);

  if (!nudge || dismissedIds[nudge.deliveryId]) {
    return null;
  }

  const recordInteraction = (action: "clicked" | "dismissed") => {
    const sessionId = getOrCreateTelemetrySessionId();
    void fetch("/api/telemetry/nudge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deliveryId: nudge.deliveryId,
        action,
        sessionId,
        path: pathname,
      }),
      keepalive: true,
    }).catch(() => {});
  };

  const handleDismiss = () => {
    recordInteraction("dismissed");
    setDismissedIds((prev) => ({ ...prev, [nudge.deliveryId]: true }));
    setNudge(null);
  };

  const handleCta = () => {
    recordInteraction("clicked");
    setDismissedIds((prev) => ({ ...prev, [nudge.deliveryId]: true }));
    const href = nudge.ctaHref;
    setNudge(null);
    if (href.startsWith("/")) {
      router.push(href);
    }
  };

  const accentBar =
    nudge.tone === "amber"
      ? "bg-amber-500"
      : nudge.tone === "emerald"
        ? "bg-emerald-600"
        : nudge.tone === "neutral"
          ? "bg-ink"
          : "bg-cobalt";

  const pillClass =
    nudge.tone === "amber"
      ? "text-amber-700 bg-amber-50 border-amber-200"
      : nudge.tone === "emerald"
        ? "text-emerald-700 bg-emerald-50 border-emerald-200"
        : nudge.tone === "neutral"
          ? "text-ink-soft bg-surface border-rule"
          : "text-cobalt bg-blue-50 border-blue-200";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-40 w-[336px] max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-md border border-rule rounded-xl shadow-[0_14px_38px_-14px_rgba(17,19,24,0.22)] overflow-hidden"
    >
      <div className={`h-1 w-full ${accentBar}`} />
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-mono uppercase tracking-[0.08em] ${pillClass}`}
          >
            {nudge.tone === "amber" ? "Heads Up" : "Smart Tip"}
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss suggestion"
            className="text-muted hover:text-ink transition-colors p-0.5 rounded"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div>
          <div className="text-[13px] font-semibold text-ink leading-snug">
            {nudge.headline}
          </div>
          <p className="text-[12px] text-ink-soft leading-relaxed mt-1">
            {nudge.body}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={handleCta}
            className="px-3 py-1.5 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-[11.5px] font-semibold transition-colors"
          >
            {nudge.ctaLabel} →
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="text-[11px] text-muted hover:text-ink transition-colors"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
