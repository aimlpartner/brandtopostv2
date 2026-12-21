"use client";

import type { IcpRole } from "@brandtopost/contracts";
import { useState, useTransition } from "react";

const ICP_CARDS: ReadonlyArray<{
  key: Exclude<IcpRole, "custom">;
  title: string;
  subtitle: string;
}> = [
  {
    key: "founder",
    title: "Founder / Business Owner",
    subtitle: "Building a product or company",
  },
  {
    key: "freelancer",
    title: "Freelancer / Consultant",
    subtitle: "Landing high-ticket clients & retainers",
  },
  {
    key: "ghostwriter",
    title: "Ghostwriter / Agency",
    subtitle: "Writing for founders, execs & clients",
  },
  {
    key: "job_aspirant",
    title: "Job Aspirant / Career Growth",
    subtitle: "Standing out to recruiters & hiring managers",
  },
  {
    key: "influencer",
    title: "LinkedIn Influencer / Creator",
    subtitle: "Growing audience, reach & sponsorships",
  },
  {
    key: "executive",
    title: "Executive / Operator",
    subtitle: "Sharing leadership & industry lessons",
  },
];

export interface Step1IcpProps {
  initialIcp: IcpRole;
  initialCustomRole: string;
  onSelectIcpPreview: (icp: IcpRole, customRole: string) => void;
  onNext: (icp: IcpRole, customRole: string) => Promise<void>;
}

export function Step1Icp({
  initialIcp,
  initialCustomRole,
  onSelectIcpPreview,
  onNext,
}: Step1IcpProps) {
  const [selectedIcp, setSelectedIcp] = useState<IcpRole>(initialIcp);
  const [customRole, setCustomRole] = useState<string>(initialCustomRole);
  const [isPending, startTransition] = useTransition();

  function handlePick(icp: IcpRole) {
    setSelectedIcp(icp);
    onSelectIcpPreview(icp, customRole);
  }

  function handleContinue() {
    startTransition(async () => {
      await onNext(selectedIcp, customRole);
    });
  }

  return (
    <section id="step-1" className="max-w-2xl mx-auto">
      <div className="text-center mb-5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-cobalt">
          Let’s Personalize Your Workspace
        </span>
        <h1 className="font-display font-semibold tracking-[-0.03em] text-4xl sm:text-[42px] leading-tight text-ink mt-1.5 mb-1">
          Who are you on LinkedIn?
        </h1>
        <p className="text-sm text-ink-soft">
          Everything we ask next adapts immediately to the path you pick.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-2.5">
        {ICP_CARDS.map((card) => (
          <button
            key={card.key}
            type="button"
            data-icp={card.key}
            onClick={() => handlePick(card.key)}
            className={`tap-card text-left px-4 py-3 rounded-xl border border-rule bg-white ${
              selectedIcp === card.key ? "selected" : ""
            }`}
          >
            <div className="text-sm font-semibold">{card.title}</div>
            <div className="sub text-xs text-muted mt-0.5">{card.subtitle}</div>
          </button>
        ))}
      </div>

      <div className="mb-3">
        <button
          type="button"
          data-icp="custom"
          onClick={() => handlePick("custom")}
          className={`tap-card w-full text-left px-4 py-2.5 rounded-xl border border-dashed border-muted/60 bg-paper flex items-center justify-between ${
            selectedIcp === "custom" ? "selected" : ""
          }`}
        >
          <div>
            <span className="text-sm font-semibold">+ Something else...</span>
            <span className="sub text-xs text-muted ml-2">
              Write your own role
            </span>
          </div>
          <span className="sub text-xs text-muted">Custom</span>
        </button>
      </div>

      {selectedIcp === "custom" ? (
        <div className="mb-3">
          <input
            type="text"
            value={customRole}
            onChange={(e) => {
              setCustomRole(e.target.value);
              onSelectIcpPreview("custom", e.target.value);
            }}
            placeholder="Type your exact role (e.g., Indie Game Dev, Medical Researcher, Fractional CFO)..."
            className="clean-input w-full rounded-xl px-4 py-2.5 text-sm text-ink"
          />
        </div>
      ) : null}

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          disabled={isPending}
          onClick={handleContinue}
          className="w-full sm:w-auto px-8 py-3 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
        >
          {isPending ? "Saving…" : "Next →"}
        </button>
      </div>
    </section>
  );
}
