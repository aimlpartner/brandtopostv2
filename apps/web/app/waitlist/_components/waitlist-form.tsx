"use client";

import { useEffect, useId, useState, type FormEvent } from "react";

type FormStage = "idle" | "submitting" | "error" | "qualify" | "share";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ROLE_TO_API: Record<string, string> = {
  "Founder / CEO": "founder",
  "Consultant / Coach": "consultant",
  "Small business owner": "small_business",
  "Creator / Personal brand": "creator",
  "Marketing professional": "marketing",
  "Agency / Team": "agency",
};

const ROLES: ReadonlyArray<string> = [
  "Founder / CEO",
  "Consultant / Coach",
  "Small business owner",
  "Creator / Personal brand",
  "Marketing professional",
  "Agency / Team",
];

const CHALLENGES: ReadonlyArray<string> = [
  "I don’t know what to post.",
  "I don’t have time to create content.",
  "AI content doesn’t sound like me.",
  "I struggle to post consistently.",
  "I need help managing multiple brands or people.",
  "I need a better way to distribute content.",
];

function buildLinkedInCopy(waitlistUrl: string): string {
  return `Most marketing tools either leave you staring at a blank screen or push rigid daily routines that break the moment client work gets busy.

That’s why I’m excited about BrandToPost—an AI marketing companion built for consultants and founders.

You build your Brand Brain once (ICP, competitors, voice, target market, industry—even usable inside Claude via MCP), agents research X, Facebook and LinkedIn daily for trends and formats, timely campaigns around festivals and news land in your queue, and a calling assistant checks in only on your schedule as a learning loop.

You stay the boss. Nothing is forced.

Early access is open: ${waitlistUrl}`;
}

export function WaitlistForm({
  variant = "light",
  buttonLabel = "Join the waitlist →",
  helperText = "Free to join. No credit card. No spam.",
  leadInTitle,
  leadInBody,
}: {
  variant?: "light" | "blue";
  buttonLabel?: string;
  helperText?: string;
  leadInTitle?: string;
  leadInBody?: string;
}) {
  const inputId = useId();
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [stage, setStage] = useState<FormStage>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [selectedChallenge, setSelectedChallenge] = useState<string | null>(
    null
  );
  const [referredBy, setReferredBy] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState("https://brandtopost.com/waitlist");
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPost, setCopiedPost] = useState(false);

  const isBlue = variant === "blue";

  useEffect(() => {
    if (typeof window !== "undefined") {
      const origin = window.location.origin;
      setShareUrl(`${origin}/waitlist`);
      const refParam = new URLSearchParams(window.location.search).get("ref");
      if (refParam) {
        setReferredBy(refParam.trim());
      }
    }
  }, []);

  async function handleEmailSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = email.trim();

    if (!EMAIL_REGEX.test(trimmed)) {
      setStage("error");
      setErrorMessage("Enter a valid work email.");
      return;
    }

    setErrorMessage("");
    setStage("submitting");

    try {
      const res = await fetch("/api/public/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmed,
          role: "founder",
          referredBy,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        signup?: { email?: string; referralCode?: string };
      } | null;

      if (!res.ok || !json?.ok) {
        setStage("error");
        setErrorMessage(
          json?.error ?? "Something went wrong. Please try again."
        );
        return;
      }

      if (json.signup?.referralCode && typeof window !== "undefined") {
        setShareUrl(
          `${window.location.origin}/waitlist?ref=${encodeURIComponent(
            json.signup.referralCode
          )}`
        );
      }

      setSubmittedEmail(json.signup?.email ?? trimmed);
      setStage("qualify");
    } catch {
      setStage("error");
      setErrorMessage("Could not connect right now. Please try again.");
    }
  }

  async function handleQualificationComplete() {
    if (submittedEmail && (selectedRole || selectedChallenge)) {
      try {
        await fetch("/api/public/waitlist", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: submittedEmail,
            role: selectedRole ? (ROLE_TO_API[selectedRole] ?? "founder") : null,
            challenge: selectedChallenge ?? null,
          }),
        });
      } catch {
        // Best-effort optional qualification save
      }
    }
    setStage("share");
  }

  async function handleCopyReferralLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setCopiedLink(false);
    }
  }

  async function handleCopyLinkedInDraft() {
    try {
      await navigator.clipboard.writeText(buildLinkedInCopy(shareUrl));
      setCopiedPost(true);
      setTimeout(() => setCopiedPost(false), 2200);
    } catch {
      setCopiedPost(false);
    }
  }

  if (stage === "qualify") {
    return (
      <div
        aria-live="polite"
        className="rounded-3xl border border-[#0562EF]/20 bg-[#FFFFFF] text-[#0A0A0A] p-6 sm:p-7 space-y-6 text-left shadow-[0_20px_50px_-24px_rgba(5,98,239,0.2)]"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-5 w-5 rounded-full bg-[#0562EF] text-[#FFFFFF] font-bold text-xs flex items-center justify-center shrink-0"
              >
                ✓
              </span>
              <p className="font-display font-semibold text-lg">
                You’re on the list
              </p>
            </div>
            <p className="text-xs sm:text-sm text-[#0A0A0A]/65">
              Saved <span className="font-medium text-[#0A0A0A]">{submittedEmail}</span>.
              Optional: help us tailor early access to your workflow.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setStage("share")}
            className="text-xs font-medium text-[#0562EF] underline underline-offset-4 shrink-0 cursor-pointer hover:opacity-80"
          >
            Skip
          </button>
        </div>

        {/* Question 1 */}
        <div className="space-y-2.5">
          <p className="text-xs sm:text-sm font-semibold text-[#0A0A0A]">
            What best describes you?
          </p>
          <div className="flex flex-wrap gap-2">
            {ROLES.map((role) => {
              const selected = selectedRole === role;
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedRole(selected ? null : role)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition cursor-pointer ${
                    selected
                      ? "bg-[#0562EF] text-[#FFFFFF] border-[#0562EF] font-semibold"
                      : "bg-[#FFFFFF] border-[#0562EF]/20 text-[#0A0A0A]/80 hover:border-[#0562EF]"
                  }`}
                >
                  {role}
                </button>
              );
            })}
          </div>
        </div>

        {/* Question 2 */}
        <div className="space-y-2.5">
          <p className="text-xs sm:text-sm font-semibold text-[#0A0A0A]">
            What’s your biggest content challenge?
          </p>
          <div className="flex flex-wrap gap-2">
            {CHALLENGES.map((challenge) => {
              const selected = selectedChallenge === challenge;
              return (
                <button
                  key={challenge}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    setSelectedChallenge(selected ? null : challenge)
                  }
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition text-left cursor-pointer ${
                    selected
                      ? "bg-[#0562EF] text-[#FFFFFF] border-[#0562EF] font-semibold"
                      : "bg-[#FFFFFF] border-[#0562EF]/20 text-[#0A0A0A]/80 hover:border-[#0562EF]"
                  }`}
                >
                  {challenge}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-1">
          <button
            type="button"
            onClick={handleQualificationComplete}
            className="rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-6 py-2.5 text-sm transition cursor-pointer"
          >
            Continue →
          </button>

          <button
            type="button"
            onClick={() => setStage("share")}
            className="text-xs font-medium text-[#0A0A0A]/55 hover:text-[#0562EF] cursor-pointer"
          >
            Skip this step
          </button>
        </div>
      </div>
    );
  }

  if (stage === "share") {
    const linkedInText = buildLinkedInCopy(shareUrl);
    const linkedInHref = `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(
      linkedInText
    )}`;
    const emailSubject = "Early access to BrandToPost";
    const emailBody = `Thought of you—BrandToPost is building an AI marketing companion for consultants and founders (Brand Brain usable in Claude via MCP, daily channel research, timely campaign suggestions, and flexible approval-first scheduling—nothing forced).\n\nJoin the early-access waitlist here: ${shareUrl}`;
    const mailtoHref = `mailto:?subject=${encodeURIComponent(
      emailSubject
    )}&body=${encodeURIComponent(emailBody)}`;

    return (
      <div
        aria-live="polite"
        className="rounded-3xl border border-[#0562EF]/20 bg-[#FFFFFF] text-[#0A0A0A] p-6 sm:p-7 space-y-5 text-left shadow-[0_20px_50px_-24px_rgba(5,98,239,0.2)]"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-6 w-6 rounded-full bg-[#0562EF] text-[#FFFFFF] font-bold text-xs flex items-center justify-center shrink-0"
            >
              ✓
            </span>
            <p className="font-display font-semibold text-lg sm:text-xl leading-snug">
              You’re on the list. Now help us build something useful.
            </p>
          </div>

          <p className="text-sm leading-relaxed text-[#0A0A0A]/70">
            &ldquo;Know someone who has a lot to say but never has time to post?
            Invite them to BrandToPost.&rdquo;
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyReferralLink}
            className="rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-4 py-2.5 text-xs sm:text-sm transition cursor-pointer"
          >
            {copiedLink ? "Referral link copied ✓" : "Copy referral link"}
          </button>

          <a
            href={linkedInHref}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-[#0562EF]/25 text-[#0562EF] hover:border-[#0562EF] px-4 py-2.5 text-xs sm:text-sm font-medium transition"
          >
            Share on LinkedIn
          </a>

          <a
            href={mailtoHref}
            className="rounded-full border border-[#0562EF]/25 text-[#0562EF] hover:border-[#0562EF] px-4 py-2.5 text-xs sm:text-sm font-medium transition"
          >
            Share by email
          </a>
        </div>

        <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0A0A0A]/55">
          <span>Confirmed for {submittedEmail}</span>
          <button
            type="button"
            onClick={handleCopyLinkedInDraft}
            className="text-[#0562EF] font-medium underline underline-offset-4 hover:opacity-80 cursor-pointer"
          >
            {copiedPost
              ? "LinkedIn post text copied ✓"
              : "Copy suggested LinkedIn post"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {leadInTitle || leadInBody ? (
        <div className="space-y-1 text-center">
          {leadInTitle ? (
            <p
              className={`font-display font-semibold text-base sm:text-lg ${
                isBlue ? "text-[#FFFFFF]" : "text-[#0A0A0A]"
              }`}
            >
              {leadInTitle}
            </p>
          ) : null}
          {leadInBody ? (
            <p
              className={`text-xs sm:text-sm ${
                isBlue ? "text-[#FFFFFF]/80" : "text-[#0A0A0A]/60"
              }`}
            >
              {leadInBody}
            </p>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={handleEmailSubmit} noValidate className="w-full">
        <div
          className={`flex flex-col sm:flex-row sm:items-center gap-2 rounded-2xl sm:rounded-full border p-2 sm:p-1.5 transition-all bg-[#FFFFFF] text-[#0A0A0A] ${
            isBlue
              ? "border-[#FFFFFF] shadow-[0_18px_40px_-16px_rgba(0,0,0,0.28)]"
              : "border-[#0562EF]/30 focus-within:border-[#0562EF] focus-within:ring-4 focus-within:ring-[#0562EF]/15 shadow-[0_14px_34px_-20px_rgba(5,98,239,0.25)]"
          }`}
        >
          <label htmlFor={inputId} className="sr-only">
            Your work email
          </label>

          <input
            id={inputId}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (stage === "error") {
                setStage("idle");
                setErrorMessage("");
              }
            }}
            disabled={stage === "submitting"}
            placeholder="Your work email"
            className="w-full sm:flex-1 bg-transparent border-0 outline-none px-4 py-2.5 text-sm sm:text-base min-w-0 text-[#0A0A0A] placeholder:text-[#0A0A0A]/40"
          />

          <button
            type="submit"
            disabled={stage === "submitting"}
            className="w-full sm:w-auto shrink-0 rounded-full bg-[#0562EF] hover:bg-[#0452C9] disabled:opacity-65 disabled:cursor-not-allowed text-[#FFFFFF] font-semibold px-6 py-3 text-sm sm:text-base transition cursor-pointer"
          >
            {stage === "submitting" ? "Joining…" : buttonLabel}
          </button>
        </div>

        <div aria-live="polite" className="mt-3 text-center">
          {stage === "error" && errorMessage ? (
            <p
              role="alert"
              className={`text-xs sm:text-sm font-medium ${
                isBlue ? "text-[#FFFFFF] underline" : "text-red-600"
              }`}
            >
              {errorMessage}
            </p>
          ) : (
            <p
              className={`text-xs ${
                isBlue ? "text-[#FFFFFF]/80" : "text-[#0A0A0A]/55"
              }`}
            >
              {helperText}
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
