"use client";

import type { VibeOption } from "@brandtopost/core";
import { useState, useTransition } from "react";

export interface Step5GuardrailsProps {
  availableVibes: VibeOption[];
  availablePeeves: string[];
  initialVibes: string[];
  initialPeeves: string[];
  onBack: () => void;
  onNext: (vibes: string[], peeves: string[]) => Promise<void>;
}

export function Step5Guardrails({
  availableVibes,
  availablePeeves,
  initialVibes,
  initialPeeves,
  onBack,
  onNext,
}: Step5GuardrailsProps) {
  const [selectedVibes, setSelectedVibes] = useState<string[]>(
    initialVibes.length > 0
      ? initialVibes
      : availableVibes.slice(0, 2).map((v) => v.title)
  );
  const [peeveOptions, setPeeveOptions] = useState<string[]>(
    Array.from(new Set([...availablePeeves, ...initialPeeves]))
  );
  const [selectedPeeves, setSelectedPeeves] = useState<string[]>(
    initialPeeves.length > 0 ? initialPeeves : availablePeeves.slice(0, 3)
  );
  const [showCustomPeeveBox, setShowCustomPeeveBox] = useState(false);
  const [customPeeve, setCustomPeeve] = useState("");
  const [isPending, startTransition] = useTransition();

  function toggleVibe(title: string) {
    setSelectedVibes((prev) =>
      prev.includes(title) ? prev.filter((x) => x !== title) : [...prev, title]
    );
  }

  function togglePeeve(peeve: string) {
    setSelectedPeeves((prev) =>
      prev.includes(peeve) ? prev.filter((x) => x !== peeve) : [...prev, peeve]
    );
  }

  function handleAddPeeve() {
    const raw = customPeeve.trim();
    if (!raw) return;
    const formatted = raw.startsWith("✕") ? raw : `✕ ${raw}`;
    if (!peeveOptions.includes(formatted)) {
      setPeeveOptions((prev) => [...prev, formatted]);
    }
    if (!selectedPeeves.includes(formatted)) {
      setSelectedPeeves((prev) => [...prev, formatted]);
    }
    setCustomPeeve("");
    setShowCustomPeeveBox(false);
  }

  function handleContinue() {
    const finalVibes =
      selectedVibes.length > 0
        ? selectedVibes
        : [availableVibes[0]?.title ?? "Blunt & Direct"];
    startTransition(async () => {
      await onNext(finalVibes, selectedPeeves);
    });
  }

  return (
    <section id="step-5" className="w-full max-w-5xl mx-auto">
      <div className="mb-5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">
          Voice &amp; Tone
        </span>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mt-1.5">
          <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl sm:text-[36px] leading-[1.1] text-ink">
            How do you talk—and what makes you cringe?
          </h2>
          <p className="text-xs sm:text-sm text-ink-soft shrink-0">
            Pick 1–2 tones on the left · Block habits on the right
          </p>
        </div>
      </div>

      {/* Widescreen 2-Column Split: Left = Tone Cards (7 cols), Right = Guardrails (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Zone: Tone Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {availableVibes.map((vibe) => {
            const isSelected = selectedVibes.includes(vibe.title);
            return (
              <button
                key={vibe.title}
                type="button"
                onClick={() => toggleVibe(vibe.title)}
                className={`group text-left px-4 py-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  isSelected
                    ? "bg-[#EEF4FF]/45 border-cobalt shadow-[0_2px_12px_rgba(5,98,239,0.10)]"
                    : "bg-white border-rule hover:border-cobalt/50"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink">
                    {vibe.title}
                  </div>
                  <div className="text-xs text-ink-soft leading-relaxed mt-1">
                    {vibe.quote}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] shrink-0 mt-0.5 transition-colors ${
                    isSelected
                      ? "bg-cobalt text-white"
                      : "border border-rule group-hover:border-cobalt/60 text-transparent"
                  }`}
                >
                  ✓
                </span>
              </button>
            );
          })}
        </div>

        {/* Right Zone: Dedicated Guardrails Card */}
        <div className="lg:col-span-5 bg-white border border-rule rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-ink">
                Phrases &amp; habits to block
              </span>
              <button
                type="button"
                onClick={() => setShowCustomPeeveBox((v) => !v)}
                className="text-xs font-medium text-cobalt hover:underline transition-colors cursor-pointer"
              >
                {showCustomPeeveBox ? "Cancel" : "+ Add rule"}
              </button>
            </div>
            <p className="text-xs text-muted mb-3.5">
              {selectedPeeves.length} active — we’ll never use these in your
              drafts.
            </p>

            <div className="flex flex-wrap gap-2">
              {peeveOptions.map((peeve) => {
                const isSelected = selectedPeeves.includes(peeve);
                const cleanLabel = peeve.replace(/^✕\s*/, "");
                return (
                  <button
                    key={peeve}
                    type="button"
                    onClick={() => togglePeeve(peeve)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-full border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-surface border-ink/25 text-ink font-medium"
                        : "bg-paper/50 border-rule/80 text-muted hover:border-muted/60 hover:text-ink-soft"
                    }`}
                  >
                    <span
                      className={
                        isSelected
                          ? "text-rose-700 text-[10px]"
                          : "text-muted/60 text-[10px]"
                      }
                    >
                      {isSelected ? "✕" : "+"}
                    </span>
                    <span>{cleanLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {showCustomPeeveBox ? (
            <div className="mt-4 pt-3 border-t border-rule/70 flex gap-2">
              <input
                type="text"
                value={customPeeve}
                onChange={(e) => setCustomPeeve(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddPeeve();
                  }
                }}
                placeholder="e.g., Never start with 'I’m thrilled to share'"
                className="clean-input flex-1 rounded-xl px-3 py-2 text-xs text-ink"
              />
              <button
                type="button"
                onClick={handleAddPeeve}
                className="px-3.5 py-2 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Add
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="text-xs text-muted hover:text-ink transition-colors cursor-pointer"
        >
          ← Back
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={handleContinue}
          className="px-8 py-3 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
        >
          {isPending ? "Saving…" : "Next →"}
        </button>
      </div>
    </section>
  );
}
