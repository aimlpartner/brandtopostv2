"use client";

import { useState, useTransition } from "react";

export interface Step2GoalsProps {
  roleLabel: string;
  availableGoals: string[];
  selectedGoals: string[];
  onBack: () => void;
  onNext: (goals: string[]) => Promise<void>;
}

export function Step2Goals({
  roleLabel,
  availableGoals,
  selectedGoals: initialGoals,
  onBack,
  onNext,
}: Step2GoalsProps) {
  const mergedOptions = Array.from(
    new Set([...availableGoals, ...initialGoals])
  );
  const [options, setOptions] = useState<string[]>(mergedOptions);
  const [selected, setSelected] = useState<string[]>(
    initialGoals.length > 0 ? initialGoals : availableGoals.slice(0, 2)
  );
  const [showCustomBox, setShowCustomBox] = useState(false);
  const [customGoal, setCustomGoal] = useState("");
  const [isPending, startTransition] = useTransition();

  function toggleGoal(goal: string) {
    setSelected((prev) =>
      prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]
    );
  }

  function handleAddCustomGoal() {
    const trimmed = customGoal.trim();
    if (!trimmed) return;
    if (!options.includes(trimmed)) {
      setOptions((prev) => [...prev, trimmed]);
    }
    if (!selected.includes(trimmed)) {
      setSelected((prev) => [...prev, trimmed]);
    }
    setCustomGoal("");
    setShowCustomBox(false);
  }

  function handleContinue() {
    const finalGoals =
      selected.length > 0 ? selected : availableGoals.slice(0, 1);
    startTransition(async () => {
      await onNext(finalGoals);
    });
  }

  return (
    <section id="step-2" className="max-w-2xl mx-auto">
      <div className="text-center mb-5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">
          {roleLabel} Endgame
        </span>
        <h2 className="font-display font-semibold tracking-[-0.03em] text-4xl sm:text-[42px] leading-tight text-ink mt-1.5 mb-1">
          Be honest—what do you actually want from LinkedIn?
        </h2>
        <p className="text-sm text-ink-soft">
          Tap 1 or 2 outcomes that matter most right now.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
        {options.map((goal) => {
          const isSelected = selected.includes(goal);
          return (
            <button
              key={goal}
              type="button"
              onClick={() => toggleGoal(goal)}
              className={`tap-card text-left px-4 py-3 rounded-xl border border-rule bg-white ${
                isSelected ? "selected" : ""
              }`}
            >
              <div className="text-sm font-medium">{goal}</div>
            </button>
          );
        })}
      </div>

      <div className="mb-5">
        <button
          type="button"
          onClick={() => setShowCustomBox((v) => !v)}
          className="text-xs font-medium text-cobalt hover:underline underline-offset-4 cursor-pointer"
        >
          + Add your own goal...
        </button>
        {showCustomBox ? (
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={customGoal}
              onChange={(e) => setCustomGoal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomGoal();
                }
              }}
              placeholder="Type your custom goal..."
              className="clean-input flex-1 rounded-xl px-3.5 py-2 text-xs text-ink"
            />
            <button
              type="button"
              onClick={handleAddCustomGoal}
              className="px-4 py-2 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-xl cursor-pointer"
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
          className="px-8 py-3 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
        >
          {isPending ? "Saving…" : "Next →"}
        </button>
      </div>
    </section>
  );
}
