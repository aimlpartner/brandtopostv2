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
    <section id="step-5" className="max-w-2xl mx-auto">
      <div className="text-center mb-4">
        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-cobalt">
          Voice &amp; Guardrails
        </span>
        <h2 className="serif-heading text-4xl sm:text-[42px] leading-tight font-normal text-ink mt-1 mb-1">
          How do you talk—and what makes you cringe?
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
        {availableVibes.map((vibe) => {
          const isSelected = selectedVibes.includes(vibe.title);
          return (
            <button
              key={vibe.title}
              type="button"
              onClick={() => toggleVibe(vibe.title)}
              className={`tap-card text-left px-4 py-2.5 rounded-xl border border-rule bg-white ${
                isSelected ? "selected" : ""
              }`}
            >
              <div className="text-sm font-semibold">{vibe.title}</div>
              <div className="sub text-xs text-muted mt-0.5">{vibe.quote}</div>
            </button>
          );
        })}
      </div>

      <div className="bg-white border border-rule rounded-2xl p-3.5 mb-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-muted">
            Block these forever (“✕ Not For” rules)
          </span>
          <button
            type="button"
            onClick={() => setShowCustomPeeveBox((v) => !v)}
            className="text-[11px] font-medium text-cobalt hover:underline cursor-pointer"
          >
            + Add pet peeve
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {peeveOptions.map((peeve) => {
            const isSelected = selectedPeeves.includes(peeve);
            return (
              <button
                key={peeve}
                type="button"
                onClick={() => togglePeeve(peeve)}
                className={`tap-pill px-3 py-1 text-[11px] font-medium rounded-full border border-rule bg-paper ${
                  isSelected ? "selected" : ""
                }`}
              >
                {peeve}
              </button>
            );
          })}
        </div>

        {showCustomPeeveBox ? (
          <div className="mt-2 flex gap-2">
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
              className="clean-input flex-1 rounded-xl px-3 py-1.5 text-xs text-ink"
            />
            <button
              type="button"
              onClick={handleAddPeeve}
              className="px-3.5 py-1.5 bg-ink text-paper text-xs font-medium rounded-xl cursor-pointer"
            >
              Add
            </button>
          </div>
        ) : null}
      </div>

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
          className="px-8 py-3 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-sm font-medium rounded-xl transition-colors cursor-pointer"
        >
          {isPending ? "Saving…" : "Next →"}
        </button>
      </div>
    </section>
  );
}
