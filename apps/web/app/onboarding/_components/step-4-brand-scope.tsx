"use client";

import type { IcpOnboardingConfig } from "@brandtopost/core";
import { useState, useTransition } from "react";

export interface Step4BrandScopeProps {
  config: IcpOnboardingConfig;
  initialHasWebsite: boolean;
  initialWebsiteUrl: string;
  onModePreviewChange: (hasWebsite: boolean) => void;
  onBack: () => void;
  onNext: (hasWebsite: boolean, websiteUrl: string) => Promise<void>;
}

export function Step4BrandScope({
  config,
  initialHasWebsite,
  initialWebsiteUrl,
  onModePreviewChange,
  onBack,
  onNext,
}: Step4BrandScopeProps) {
  const [hasWebsite, setHasWebsite] = useState(initialHasWebsite);
  const [websiteUrl, setWebsiteUrl] = useState(
    initialWebsiteUrl && !initialWebsiteUrl.includes("brandtopost.com")
      ? initialWebsiteUrl
      : ""
  );
  const [isPending, startTransition] = useTransition();

  function handleModeSelect(mode: boolean) {
    setHasWebsite(mode);
    onModePreviewChange(mode);
  }

  function handleContinue() {
    startTransition(async () => {
      await onNext(hasWebsite, websiteUrl);
    });
  }

  return (
    <section id="step-4" className="max-w-xl mx-auto">
      <div className="text-center mb-5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">
          Brand Scope
        </span>
        <h2 className="font-display font-semibold tracking-[-0.03em] text-4xl sm:text-[42px] leading-tight text-ink mt-1.5 mb-1.5">
          {config.step4Heading}
        </h2>
        <p className="text-sm text-ink-soft">{config.step4Sub}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <button
          type="button"
          onClick={() => handleModeSelect(true)}
          className={`tap-card text-left p-4 rounded-2xl border border-rule bg-white ${
            hasWebsite ? "selected" : ""
          }`}
        >
          <div className="text-sm font-semibold">{config.yesTitle}</div>
          <div className="sub text-xs text-muted mt-0.5">{config.yesSub}</div>
        </button>

        <button
          type="button"
          onClick={() => handleModeSelect(false)}
          className={`tap-card text-left p-4 rounded-2xl border border-rule bg-white ${
            !hasWebsite ? "selected" : ""
          }`}
        >
          <div className="text-sm font-semibold">No — personal brand only</div>
          <div className="sub text-xs text-muted mt-0.5">
            Skip website &amp; product questions completely
          </div>
        </button>
      </div>

      {hasWebsite ? (
        <div className="bg-white border border-rule rounded-2xl p-5 mb-5">
          <label
            htmlFor="company-url-input"
            className="block text-xs font-medium text-ink mb-1.5"
          >
            Website or Portfolio URL
          </label>
          <input
            id="company-url-input"
            type="url"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder={config.sitePlaceholder}
            className="clean-input w-full rounded-xl px-4 py-3 text-sm text-ink"
          />
          <p className="text-[11px] text-muted mt-2">
            Runs silently in the background while you pick your tone &amp; share
            one quick story.
          </p>
        </div>
      ) : (
        <div className="bg-surface/80 border border-rule rounded-2xl p-5 mb-5 text-center">
          <div className="text-xs font-semibold text-ink mb-1">
            Pure Personal Brand Mode Active
          </div>
          <p className="text-xs text-ink-soft leading-relaxed">
            Zero website or product pitch clutter—100% focused on your personal
            voice and visuals.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="text-xs text-muted hover:text-ink cursor-pointer"
        >
          ← Back
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={handleContinue}
          className="px-8 py-3 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
        >
          {isPending
            ? "Starting…"
            : hasWebsite
              ? "Start Website Scan & Continue →"
              : "Continue (Personal Brand Mode) →"}
        </button>
      </div>
    </section>
  );
}
