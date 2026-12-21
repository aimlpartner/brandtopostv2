"use client";

import type { ConnectedLinkedInAccount } from "@brandtopost/contracts";
import { useEffect, useState, useTransition } from "react";

export interface Step3LinkedInProps {
  linkedinAccount: ConnectedLinkedInAccount | null;
  analyzedPostsCount: number;
  scanStatus: "idle" | "running" | "ready" | "skipped" | "failed";
  isLiveMode: boolean;
  onConnectOneClick: () => Promise<void>;
  onSkip: () => Promise<void>;
  onBack: () => void;
  onContinue: () => void;
}

export function Step3LinkedIn({
  linkedinAccount,
  analyzedPostsCount,
  scanStatus,
  isLiveMode,
  onConnectOneClick,
  onSkip,
  onBack,
  onContinue,
}: Step3LinkedInProps) {
  const [isConnecting, startConnect] = useTransition();
  const [isSkipping, startSkip] = useTransition();
  const [oauthError, setOauthError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("li_error");
    if (err === "connect_failed") {
      setOauthError(
        "Could not start LinkedIn authorization. Please try again or skip for now and connect from your workspace."
      );
    } else if (err === "not_connected" || err === "missing_team") {
      setOauthError(
        "LinkedIn connection did not complete. Please authorize your personal LinkedIn account or skip for now."
      );
    }
  }, []);

  return (
    <section id="step-3" className="max-w-xl mx-auto">
      <div className="flex justify-center mb-3">
        <span className="px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          ✓ Path locked — now let’s study your real LinkedIn voice
        </span>
      </div>

      <div className="text-center mb-6">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">
          Automatic Voice Sync
        </span>
        <h2 className="font-display font-semibold tracking-[-0.03em] text-4xl sm:text-[42px] leading-tight text-ink mt-1.5 mb-2">
          Connect LinkedIn in one click.
        </h2>
        <p className="text-sm text-ink-soft max-w-md mx-auto">
          No hunting for your profile URL. We study your past posts and match
          top creators in your space quietly in the background while you pick
          your tone and share one quick story.
        </p>
      </div>

      <div className="bg-white border border-rule rounded-2xl p-7 text-center max-w-md mx-auto space-y-4">
        {oauthError ? (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs text-left">
            {oauthError}
          </div>
        ) : null}

        {!linkedinAccount ? (
          isLiveMode ? (
            <a
              href="/api/linkedin/connect?returnTo=/onboarding"
              className="w-full py-4 px-5 bg-linkedin hover:bg-[#004182] text-white text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-3 shadow-sm cursor-pointer"
            >
              <span className="w-6 h-6 rounded bg-white text-linkedin font-bold text-xs flex items-center justify-center">
                in
              </span>
              <span>Connect LinkedIn in 1 Click</span>
            </a>
          ) : (
            <button
              type="button"
              disabled={isConnecting}
              onClick={() => startConnect(onConnectOneClick)}
              className="w-full py-4 px-5 bg-linkedin hover:bg-[#004182] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-3 shadow-sm cursor-pointer"
            >
              <span className="w-6 h-6 rounded bg-white text-linkedin font-bold text-xs flex items-center justify-center">
                in
              </span>
              <span>
                {isConnecting
                  ? "Connecting LinkedIn..."
                  : "Connect LinkedIn in 1 Click"}
              </span>
            </button>
          )
        ) : (
          <div className="flex items-center justify-between p-4 rounded-xl bg-surface border border-rule text-left">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-ink text-paper text-xs font-semibold flex items-center justify-center shrink-0">
                {linkedinAccount.displayName
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div>
                <div className="text-xs font-semibold text-ink">
                  {linkedinAccount.displayName} · LinkedIn Connected
                </div>
                <div className="text-xs text-cobalt flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-cobalt animate-pulse" />
                  <span>
                    {scanStatus === "ready"
                      ? `Analyzed ${analyzedPostsCount} past posts & matched niche creators ✓`
                      : `Reading ${analyzedPostsCount} past posts & matching top industry creators...`}
                  </span>
                </div>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded shrink-0">
              {scanStatus === "ready" ? "Ready" : "Syncing"}
            </span>
          </div>
        )}

        {!linkedinAccount ? (
          <div className="pt-1">
            <button
              type="button"
              disabled={isSkipping}
              onClick={() => startSkip(onSkip)}
              className="text-xs text-muted hover:text-ink underline underline-offset-4 cursor-pointer"
            >
              Skip LinkedIn connect for now →
            </button>
          </div>
        ) : null}
      </div>

      <div className="mt-7 flex items-center justify-between max-w-md mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="text-xs text-muted hover:text-ink cursor-pointer"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={onContinue}
          className="px-8 py-3 bg-cobalt hover:bg-cobalt-hover text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
        >
          Continue →
        </button>
      </div>
    </section>
  );
}
