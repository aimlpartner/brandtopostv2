"use client";

import { type FormEvent, useEffect, useState } from "react";

type RoleOption = "founder" | "executive" | "creator" | "marketing" | "agency";

interface SignupPass {
  email: string;
  role: RoleOption;
  referralCode: string;
  queuePosition: number;
  priorityBoosted: boolean;
}

const ROLE_OPTIONS: readonly { id: RoleOption; label: string }[] = [
  { id: "founder", label: "Founder" },
  { id: "executive", label: "Executive" },
  { id: "creator", label: "Creator" },
  { id: "marketing", label: "Marketing" },
  { id: "agency", label: "Agency" },
];

export function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RoleOption>("founder");
  const [referredBy, setReferredBy] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number>(342);
  const [spotsRemaining, setSpotsRemaining] = useState<number>(158);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pass, setPass] = useState<SignupPass | null>(null);
  const [alreadyJoined, setAlreadyJoined] = useState(false);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://brandtopost.com");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      const refParam = new URLSearchParams(window.location.search).get("ref");
      if (refParam && /^BTP-[A-Z0-9]{4,12}$/i.test(refParam.trim())) {
        setReferredBy(refParam.trim().toUpperCase());
      }
    }

    let cancelled = false;
    fetch("/api/public/waitlist", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: { totalCount?: number; spotsRemaining?: number } | null
        ) => {
          if (!cancelled && data?.totalCount) {
            setTotalCount(data.totalCount);
            if (typeof data.spotsRemaining === "number") {
              setSpotsRemaining(data.spotsRemaining);
            }
          }
        }
      )
      .catch(() => {
        // Ignore transient network errors and retain baseline count
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/public/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          role,
          referredBy,
        }),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        error?: string;
        alreadyJoined?: boolean;
        totalCount?: number;
        signup?: SignupPass;
      };

      if (!res.ok || !payload.ok || !payload.signup) {
        setError(payload.error ?? "Could not join waitlist. Please try again.");
        setSubmitting(false);
        return;
      }

      setPass(payload.signup);
      setAlreadyJoined(Boolean(payload.alreadyJoined));
      if (typeof payload.totalCount === "number") {
        setTotalCount(payload.totalCount);
      }
    } catch {
      setError("Network error while reserving your spot. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyInvite() {
    if (!pass) return;
    const inviteUrl = `${origin}/?ref=${pass.referralCode}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored in non-clipboard environments
    }
  }

  if (pass) {
    const inviteUrl = `${origin}/?ref=${pass.referralCode}`;
    const paddedPass = String(pass.queuePosition).padStart(4, "0");

    return (
      <div
        id="request-access"
        className="w-full max-w-xl mx-auto text-left"
      >
        <div className="relative rounded-2xl p-[1.5px] pass-sheen bg-gradient-to-r from-[#2DD4BF] via-[#38BDF8] via-[#FBBF24] to-[#FB7185] shadow-[0_30px_80px_-24px_rgba(13,148,136,0.55)]">
          <div className="rounded-[15px] bg-[#0B151E] p-6 sm:p-7 space-y-5 text-[#F6FBFB]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#2DD4BF]">
                FOUNDING COHORT · PASS #{paddedPass}
              </div>
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#FBBF24]">
                {alreadyJoined
                  ? "Spot Already Reserved"
                  : pass.priorityBoosted
                    ? "Priority Invited"
                    : "Cohort 01 Confirmed"}
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="serif-display text-3xl font-normal text-white leading-[1.12] pb-1">
                You&apos;re on the list,{" "}
                <em className="italic text-[#38BDF8]">{pass.role}.</em>
              </h3>
              <p className="text-xs text-[#B9D5DC]">
                Confirmation queued for{" "}
                <span className="font-mono text-white">{pass.email}</span>.
                Inviting one peer moves your cohort wave up automatically.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <div className="flex-1 rounded-xl bg-white/[0.05] border border-white/15 px-3.5 py-2.5 text-xs font-mono text-[#CFE9EE] truncate">
                {inviteUrl}
              </div>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="px-4 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#14B8A6] text-[#041317] text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                {copied ? "Copied ✓" : "Copy invite link"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10 text-[11px] font-mono text-[#8CB0BA]">
              <span>PASS ID: {pass.referralCode}</span>
              <a
                href={`https://x.com/intent/tweet?text=${encodeURIComponent(
                  `Just joined the Cohort 01 waitlist for @BrandToPost — turning 2-minute voice notes into unmistakable posts & visuals. ${inviteUrl}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="text-[#38BDF8] hover:text-white transition-colors"
              >
                Share to skip the line →
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="request-access" className="w-full max-w-xl mx-auto space-y-4">
      {referredBy ? (
        <div className="text-[11px] font-mono text-[#34D399] tracking-wide">
          Priority invite applied ({referredBy}) — fast-tracked in Cohort 01
        </div>
      ) : null}

      {/* Clean Role Selector Tabs (no clunky dots/bubbles) */}
      <div
        role="radiogroup"
        aria-label="Your primary role"
        className="flex flex-wrap items-center justify-center gap-1.5"
      >
        {ROLE_OPTIONS.map((item) => {
          const active = role === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setRole(item.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                active
                  ? "bg-white/14 text-white border border-white/25"
                  : "text-[#9BBAC4] hover:text-white border border-transparent hover:bg-white/5"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col sm:flex-row items-stretch gap-2.5 p-1.5 rounded-2xl bg-white/[0.06] border border-white/15 backdrop-blur-md focus-within:border-[#2DD4BF]/70 transition-colors"
      >
        <label htmlFor="waitlist-email" className="sr-only">
          Work or personal email address
        </label>
        <input
          id="waitlist-email"
          name="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="founder@company.com"
          className="flex-1 bg-transparent px-4 py-3 text-sm text-white placeholder:text-[#7D9EA8] focus:outline-none"
        />
        <button
          type="submit"
          disabled={submitting}
          className="px-6 py-3 rounded-xl bg-[#0D9488] hover:bg-[#14B8A6] disabled:opacity-60 text-[#041317] text-xs sm:text-sm font-semibold transition-colors shrink-0 cursor-pointer"
        >
          {submitting ? "Reserving…" : "Request early access →"}
        </button>
      </form>

      {error ? (
        <p role="alert" className="text-xs text-[#FB7185] font-medium">
          {error}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#9BBAC4]">
          <span>
            <strong className="text-[#2DD4BF] font-semibold">
              {totalCount.toLocaleString()}+
            </strong>{" "}
            founders &amp; operators in Cohort 01
          </span>
          <span className="text-white/25">·</span>
          <span className="text-[#FBBF24]">
            {spotsRemaining} founding seats remaining
          </span>
        </div>
      )}
    </div>
  );
}
