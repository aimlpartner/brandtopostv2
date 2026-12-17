"use client";

import type { CalendarTimezoneOption } from "@brandtopost/config";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";
import {
  openStripeBillingPortalAction,
  startStripeUpgradeCheckoutAction,
} from "../../analytics/actions";
import { updateProfileDetailsAction } from "../actions";

export interface ProfileSnapshotForm {
  displayName: string;
  headline: string;
  location: string;
  cadence: string;
  bio: string;
  timezone: string;
}

export interface ProfileStudioProps {
  workspaceId: string;
  email: string;
  avatarUrl: string;
  initialProfile: ProfileSnapshotForm;
  linkedin: {
    connected: boolean;
    slug: string;
    analyzedPostsCount: number;
  };
  workspaceSummary: {
    companyBrandEnabled: boolean;
    brandName: string;
    primaryHex: string;
    activeVoiceName: string;
    activeVoiceTag: string;
    postsCount: number;
    scheduledCount: number;
    publishedCount: number;
  };
  usage: {
    plan: "free" | "pro" | "team";
    visualsUsed: number;
    visualsLimit: number;
    callMinutesUsed: number;
    callMinutesLimit: number;
  };
  timezoneOptions: CalendarTimezoneOption[];
}

const CADENCE_SUGGESTIONS = ["3x / week", "4x / week", "5x / week"] as const;

export function ProfileStudio({
  workspaceId,
  email,
  avatarUrl,
  initialProfile,
  linkedin,
  workspaceSummary,
  usage,
  timezoneOptions,
}: ProfileStudioProps) {
  const [savedProfile, setSavedProfile] =
    useState<ProfileSnapshotForm>(initialProfile);
  const [form, setForm] = useState<ProfileSnapshotForm>(initialProfile);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isSaving, startSave] = useTransition();
  const [isBillingPending, startBilling] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const isDirty = useMemo(
    () =>
      form.displayName.trim() !== savedProfile.displayName.trim() ||
      form.headline.trim() !== savedProfile.headline.trim() ||
      form.location.trim() !== savedProfile.location.trim() ||
      form.cadence.trim() !== savedProfile.cadence.trim() ||
      form.bio.trim() !== savedProfile.bio.trim() ||
      form.timezone !== savedProfile.timezone,
    [form, savedProfile]
  );

  const initials =
    form.displayName
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "ME";

  const visualsPct = Math.min(
    100,
    Math.round((usage.visualsUsed / Math.max(usage.visualsLimit, 1)) * 100)
  );
  const callsPct = Math.min(
    100,
    Math.round(
      (usage.callMinutesUsed / Math.max(usage.callMinutesLimit, 1)) * 100
    )
  );

  const planLabel =
    usage.plan === "free"
      ? "Free Starter"
      : usage.plan === "team"
        ? "Team Workspace"
        : "Pro Workspace";

  function handleSave() {
    if (!form.displayName.trim()) {
      setToast("Display name cannot be empty.");
      return;
    }
    if (isSaving) return;
    startSave(async () => {
      try {
        const res = await updateProfileDetailsAction(form);
        setSavedProfile(res.profile);
        setForm(res.profile);
        setToast("✓ Profile details saved");
      } catch (err) {
        setToast(
          err instanceof Error && err.message.trim().length > 0
            ? err.message.slice(0, 180)
            : "Could not save profile changes — please try again."
        );
      }
    });
  }

  async function handleCopyWorkspaceId() {
    try {
      await navigator.clipboard.writeText(workspaceId);
      setCopiedId(true);
      setToast("Workspace ID copied");
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      setToast("Copy failed — select and copy manually.");
    }
  }

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) {
        throw new Error("Sign out request failed");
      }
      window.location.assign("/login?logged_out=1");
    } catch {
      setIsLoggingOut(false);
      setToast("Could not sign out right now — please try again.");
    }
  }

  return (
    <div className="flex flex-col h-full bg-paper text-ink">
      {/* Top Bar */}
      <header className="h-14 shrink-0 border-b border-rule/80 bg-paper/95 px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-[15px] font-semibold text-ink tracking-tight">
            Profile &amp; Account
          </h1>
          <span className="hidden sm:inline-block text-[11px] font-mono text-muted">
            Personal settings &amp; session
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!isDirty || isSaving}
            onClick={handleSave}
            className="px-4 py-1.5 bg-ink hover:bg-cobalt disabled:opacity-45 text-paper text-xs font-medium rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            {isSaving ? (
              <>
                <CircularProgressSpinner percent={72} size="xs" tone="light" />
                <span>Saving…</span>
              </>
            ) : (
              <span>Save changes</span>
            )}
          </button>

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={() => void handleLogout()}
            className="px-3.5 py-1.5 border border-rule bg-white hover:border-red-300 hover:text-red-700 text-xs font-medium text-ink-soft rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {isLoggingOut ? (
              <>
                <CircularProgressSpinner percent={74} size="xs" tone="dark" />
                <span>Signing out…</span>
              </>
            ) : (
              <span>Log out</span>
            )}
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-5xl mx-auto space-y-6 pb-8">
          {/* Identity Hero Card */}
          <section className="bg-white border border-rule rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-16 h-16 rounded-full overflow-hidden bg-ink text-paper text-lg font-serif font-semibold flex items-center justify-center shrink-0 border border-rule">
                {avatarUrl && !avatarFailed ? (
                  <img
                    src={avatarUrl}
                    alt={form.displayName}
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="serif-heading text-2xl leading-tight text-ink truncate">
                    {form.displayName || "Account Owner"}
                  </h2>
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface border border-rule text-ink-soft">
                    {planLabel}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border ${
                      linkedin.connected
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        linkedin.connected ? "bg-emerald-600" : "bg-amber-500"
                      }`}
                    />
                    <span>
                      {linkedin.connected
                        ? "LinkedIn connected"
                        : "LinkedIn not connected"}
                    </span>
                  </span>
                </div>
                {form.headline ? (
                  <p className="text-xs text-ink-soft truncate">
                    {form.headline}
                  </p>
                ) : null}
                <p className="text-xs font-mono text-muted truncate">{email}</p>
              </div>
            </div>

            <div className="flex items-center gap-5 shrink-0 border-t md:border-t-0 md:border-l border-rule pt-4 md:pt-0 md:pl-6">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted font-mono">
                  Posts
                </div>
                <div className="text-lg font-semibold text-ink font-mono">
                  {workspaceSummary.postsCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted font-mono">
                  Scheduled
                </div>
                <div className="text-lg font-semibold text-ink font-mono">
                  {workspaceSummary.scheduledCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted font-mono">
                  Published
                </div>
                <div className="text-lg font-semibold text-ink font-mono">
                  {workspaceSummary.publishedCount}
                </div>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Column: Basic Details & Workspace Preferences */}
            <div className="lg:col-span-2 space-y-6">
              {/* Basic Details */}
              <section className="bg-white border border-rule rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Basic Details
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      Used across your post signatures, visual watermarks, and
                      author bio.
                    </p>
                  </div>
                  {isDirty ? (
                    <span className="text-[11px] font-mono text-cobalt">
                      Unsaved changes
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="profile-display-name"
                      className="block text-[11px] font-medium text-muted mb-1"
                    >
                      Full Name
                    </label>
                    <input
                      id="profile-display-name"
                      type="text"
                      value={form.displayName}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          displayName: e.target.value,
                        }))
                      }
                      placeholder="Your full name"
                      className="clean-input w-full rounded-xl px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-headline"
                      className="block text-[11px] font-medium text-muted mb-1"
                    >
                      Headline / Role
                    </label>
                    <input
                      id="profile-headline"
                      type="text"
                      value={form.headline}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          headline: e.target.value,
                        }))
                      }
                      placeholder="Founder, Operator, Advisor…"
                      className="clean-input w-full rounded-xl px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-location"
                      className="block text-[11px] font-medium text-muted mb-1"
                    >
                      Location
                    </label>
                    <input
                      id="profile-location"
                      type="text"
                      value={form.location}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          location: e.target.value,
                        }))
                      }
                      placeholder="City, Country"
                      className="clean-input w-full rounded-xl px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-cadence"
                      className="block text-[11px] font-medium text-muted mb-1"
                    >
                      Target Posting Cadence
                    </label>
                    <input
                      id="profile-cadence"
                      type="text"
                      value={form.cadence}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          cadence: e.target.value,
                        }))
                      }
                      placeholder="e.g. 4x / week"
                      className="clean-input w-full rounded-xl px-3.5 py-2.5 text-sm text-ink"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {CADENCE_SUGGESTIONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({ ...prev, cadence: preset }))
                          }
                          className={`text-[10px] px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                            form.cadence === preset
                              ? "border-ink bg-ink text-paper"
                              : "border-rule bg-surface text-ink-soft hover:border-ink/40"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-bio"
                    className="block text-[11px] font-medium text-muted mb-1"
                  >
                    Short Author Bio
                  </label>
                  <textarea
                    id="profile-bio"
                    rows={3}
                    value={form.bio}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, bio: e.target.value }))
                    }
                    placeholder="What you build, who you help, and what you write about on LinkedIn…"
                    className="clean-input w-full rounded-xl px-3.5 py-2.5 text-sm text-ink resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-rule/80">
                  <div>
                    <div className="text-[11px] font-medium text-muted mb-1">
                      Account Email
                    </div>
                    <div className="rounded-xl border border-rule bg-surface/70 px-3.5 py-2 text-xs font-mono text-ink-soft flex items-center justify-between gap-2">
                      <span className="truncate">{email}</span>
                      <span className="text-[10px] text-muted shrink-0">
                        Verified
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-muted mb-1">
                      Workspace ID
                    </div>
                    <div className="rounded-xl border border-rule bg-surface/70 px-3.5 py-2 text-xs font-mono text-ink-soft flex items-center justify-between gap-2">
                      <span className="truncate">{workspaceId}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyWorkspaceId()}
                        className="text-[11px] text-cobalt hover:underline cursor-pointer shrink-0 font-sans font-medium"
                      >
                        {copiedId ? "Copied ✓" : "Copy"}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-rule/80 flex items-center justify-end gap-2.5">
                  {isDirty ? (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => setForm(savedProfile)}
                      className="px-3.5 py-2 border border-rule text-xs rounded-lg text-ink-soft hover:text-ink hover:border-ink cursor-pointer"
                    >
                      Reset
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={!isDirty || isSaving}
                    onClick={handleSave}
                    className="px-5 py-2 bg-ink hover:bg-cobalt disabled:opacity-45 text-paper text-xs font-medium rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {isSaving ? (
                      <>
                        <CircularProgressSpinner
                          percent={72}
                          size="xs"
                          tone="light"
                        />
                        <span>Saving…</span>
                      </>
                    ) : (
                      <span>Save details</span>
                    )}
                  </button>
                </div>
              </section>

              {/* Workspace & Preferences */}
              <section className="bg-white border border-rule rounded-2xl p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Workspace &amp; Preferences
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Scheduling timezone and active creative defaults.
                  </p>
                </div>

                <div className="divide-y divide-rule/80 text-xs">
                  <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-ink">
                        Publishing Timezone
                      </div>
                      <div className="text-muted mt-0.5">
                        Used for calendar slots and scheduled LinkedIn posts.
                      </div>
                    </div>
                    <select
                      aria-label="Publishing Timezone"
                      value={form.timezone}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          timezone: e.target.value,
                        }))
                      }
                      className="clean-input rounded-lg px-3 py-2 text-xs text-ink bg-paper sm:w-64"
                    >
                      {timezoneOptions.map((tz) => (
                        <option key={tz.iana} value={tz.iana}>
                          {tz.menuLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-rule"
                        style={{ backgroundColor: workspaceSummary.primaryHex }}
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-ink">
                          Brand Scope &amp; Visual Kit
                        </div>
                        <div className="text-muted truncate mt-0.5">
                          {workspaceSummary.companyBrandEnabled
                            ? workspaceSummary.brandName
                              ? `Company Brand (${workspaceSummary.brandName}) + Personal`
                              : "Company Brand + Personal"
                            : "Personal-Only mode active"}
                        </div>
                      </div>
                    </div>
                    <Link
                      href="/company"
                      className="text-xs font-medium text-cobalt hover:underline shrink-0"
                    >
                      Manage →
                    </Link>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-medium text-ink">
                        Default Writing Voice
                      </div>
                      <div className="text-muted truncate mt-0.5">
                        {workspaceSummary.activeVoiceName}
                        {workspaceSummary.activeVoiceTag
                          ? ` · ${workspaceSummary.activeVoiceTag}`
                          : ""}
                      </div>
                    </div>
                    <Link
                      href="/styles"
                      className="text-xs font-medium text-cobalt hover:underline shrink-0"
                    >
                      Switch voice →
                    </Link>
                  </div>

                  <div className="pt-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium text-ink">
                        My Brain &amp; Guardrails
                      </div>
                      <div className="text-muted mt-0.5">
                        Edit personal stories, principles, and banned phrases.
                      </div>
                    </div>
                    <Link
                      href="/brain"
                      className="text-xs font-medium text-cobalt hover:underline shrink-0"
                    >
                      Open My Brain →
                    </Link>
                  </div>
                </div>
              </section>
            </div>

            {/* Right Column: Connected Accounts, Plan & Usage, Session */}
            <div className="space-y-6">
              {/* Connected Accounts */}
              <section className="bg-white border border-rule rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Connected Accounts
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Manage LinkedIn publishing &amp; authentication.
                  </p>
                </div>

                <div className="rounded-xl border border-rule bg-surface/60 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            linkedin.connected
                              ? "bg-emerald-600"
                              : "bg-amber-500"
                          }`}
                        />
                        <span>LinkedIn</span>
                      </div>
                      <div className="text-[11px] font-mono text-muted truncate mt-0.5">
                        {linkedin.connected
                          ? linkedin.slug
                            ? `linkedin.com/in/${linkedin.slug}`
                            : "Connected profile"
                          : "Not connected yet"}
                      </div>
                      {linkedin.connected && linkedin.analyzedPostsCount > 0 ? (
                        <div className="text-[11px] text-ink-soft mt-1">
                          {linkedin.analyzedPostsCount} historical posts synced
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href="/api/linkedin/connect?returnTo=%2Fprofile"
                      className="px-3 py-1.5 bg-ink hover:bg-cobalt text-paper text-[11px] font-medium rounded-lg transition-colors"
                    >
                      {linkedin.connected
                        ? "Reconnect LinkedIn →"
                        : "Connect LinkedIn →"}
                    </a>
                    {linkedin.connected ? (
                      <Link
                        href="/analytics"
                        className="text-[11px] font-medium text-cobalt hover:underline"
                      >
                        Sync analytics →
                      </Link>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-xl border border-rule bg-paper p-3.5 text-xs space-y-1">
                  <div className="font-medium text-ink">Sign-in Session</div>
                  <div className="font-mono text-[11px] text-muted truncate">
                    {email}
                  </div>
                  <div className="text-[11px] text-emerald-700">
                    Active encrypted workspace session
                  </div>
                </div>
              </section>

              {/* Plan & Monthly Usage */}
              <section className="bg-white border border-rule rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Plan &amp; Usage
                    </h3>
                    <p className="text-xs text-muted mt-0.5">{planLabel}</p>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-surface border border-rule text-ink">
                    {usage.plan}
                  </span>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-ink-soft">AI Visuals</span>
                      <span className="font-mono text-ink">
                        {usage.visualsUsed}/{usage.visualsLimit}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          visualsPct >= 100 ? "bg-amber-600" : "bg-ink"
                        }`}
                        style={{ width: `${visualsPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-ink-soft">Voice Call Minutes</span>
                      <span className="font-mono text-ink">
                        {usage.callMinutesUsed}/{usage.callMinutesLimit}m
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          callsPct >= 100 ? "bg-amber-600" : "bg-cobalt"
                        }`}
                        style={{ width: `${callsPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-1 flex flex-wrap gap-2">
                  {usage.plan === "free" ? (
                    <button
                      type="button"
                      disabled={isBillingPending}
                      onClick={() => {
                        startBilling(async () => {
                          try {
                            const { checkoutUrl } =
                              await startStripeUpgradeCheckoutAction({
                                plan: "pro",
                              });
                            window.location.assign(checkoutUrl);
                          } catch {
                            setToast(
                              "Could not start checkout right now — please try again."
                            );
                          }
                        });
                      }}
                      className="w-full py-2 bg-ink hover:bg-cobalt disabled:opacity-60 text-paper text-xs font-medium rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      {isBillingPending ? (
                        <CircularProgressSpinner
                          percent={70}
                          size="xs"
                          tone="light"
                        />
                      ) : null}
                      <span>Upgrade to Pro →</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBillingPending}
                      onClick={() => {
                        startBilling(async () => {
                          try {
                            const { portalUrl } =
                              await openStripeBillingPortalAction();
                            window.location.assign(portalUrl);
                          } catch {
                            setToast(
                              "Could not open billing portal — please try again."
                            );
                          }
                        });
                      }}
                      className="w-full py-2 border border-rule hover:border-ink disabled:opacity-60 text-xs font-medium text-ink rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      {isBillingPending ? (
                        <CircularProgressSpinner
                          percent={70}
                          size="xs"
                          tone="dark"
                        />
                      ) : null}
                      <span>Manage Billing →</span>
                    </button>
                  )}
                </div>
              </section>

              {/* Session & Logout */}
              <section className="bg-white border border-rule rounded-2xl p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Session &amp; Security
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Sign out of this browser session and return to the login
                    screen.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => void handleLogout()}
                  className="w-full py-2.5 px-4 border border-red-200 bg-red-50/70 hover:bg-red-100/80 text-red-800 text-xs font-semibold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {isLoggingOut ? (
                    <>
                      <CircularProgressSpinner
                        percent={76}
                        size="xs"
                        tone="dark"
                      />
                      <span>Signing out…</span>
                    </>
                  ) : (
                    <span>Log out of BrandToPost</span>
                  )}
                </button>
              </section>
            </div>
          </div>
        </div>
      </main>

      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 bg-ink text-paper text-xs px-4 py-2.5 rounded-lg shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
