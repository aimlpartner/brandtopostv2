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
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isSaving, startSave] = useTransition();
  const [isBillingPending, startBilling] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!showDeleteModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !isDeletingAccount) {
        setShowDeleteModal(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showDeleteModal, isDeletingAccount]);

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

  const canConfirmDelete = deleteConfirmText.trim().toUpperCase() === "DELETE";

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

  function openDeleteModal() {
    setDeleteConfirmText("");
    setDeleteError(null);
    setShowDeleteModal(true);
  }

  async function handleDeleteAccount() {
    if (isDeletingAccount || !canConfirmDelete) return;
    setIsDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: deleteConfirmText.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(
          data.error || "Could not delete your account right now."
        );
      }
      window.location.assign("/login?account_deleted=1");
    } catch (err) {
      setIsDeletingAccount(false);
      setDeleteError(
        err instanceof Error && err.message.trim().length > 0
          ? err.message
          : "Could not delete your account right now — please try again."
      );
    }
  }

  return (
    <div className="flex flex-col h-full bg-transparent text-ink">
      {/* Top Bar */}
      <header className="h-14 shrink-0 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md px-6 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-[15px] font-semibold text-ink tracking-tight">
            Profile &amp; Account
          </h1>
          <span className="hidden sm:inline-block text-[11px] font-mono text-muted">
            Personal settings &amp; session
          </span>
          {isDirty ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-cobalt">
              <span className="w-1.5 h-1.5 rounded-full bg-cobalt" />
              <span>Unsaved</span>
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDirty ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setForm(savedProfile)}
              className="px-3 py-1.5 text-xs font-medium text-ink-soft hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              Reset
            </button>
          ) : null}

          <button
            type="button"
            disabled={!isDirty || isSaving}
            onClick={handleSave}
            className="px-4 py-1.5 bg-cobalt hover:bg-cobalt-hover disabled:opacity-40 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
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
            className="px-3.5 py-1.5 border border-rule bg-paper hover:border-ink/40 hover:text-ink text-xs font-medium text-ink-soft rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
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

      {/* Open, Un-Boxed Editorial Canvas */}
      <main className="flex-1 overflow-y-auto px-6 sm:px-8 py-7 bg-white/36">
        <div className="max-w-[1440px] mx-auto pb-12">
          {/* Full-Width Editorial Identity Strip */}
          <section className="pb-7 border-b border-rule flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-14 h-14 rounded-full overflow-hidden bg-cobalt text-white text-base font-display font-semibold flex items-center justify-center shrink-0">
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
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display font-semibold tracking-[-0.03em] text-[26px] sm:text-[28px] leading-tight text-ink truncate">
                    {form.displayName || "Account Owner"}
                  </h2>
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-surface text-ink-soft">
                    {planLabel}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                      linkedin.connected
                        ? "text-emerald-700"
                        : "text-amber-700"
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
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                  <span className="font-mono text-muted truncate">{email}</span>
                  {form.headline ? (
                    <>
                      <span className="text-rule" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-ink-soft truncate">
                        {form.headline}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex items-center divide-x divide-rule shrink-0 pt-2 lg:pt-0">
              <div className="pr-6">
                <div className="text-[10px] uppercase tracking-wider text-muted font-mono">
                  Posts
                </div>
                <div className="text-2xl font-semibold text-ink font-mono mt-0.5 tracking-tight">
                  {workspaceSummary.postsCount}
                </div>
              </div>
              <div className="px-6">
                <div className="text-[10px] uppercase tracking-wider text-muted font-mono">
                  Scheduled
                </div>
                <div className="text-2xl font-semibold text-ink font-mono mt-0.5 tracking-tight">
                  {workspaceSummary.scheduledCount}
                </div>
              </div>
              <div className="pl-6">
                <div className="text-[10px] uppercase tracking-wider text-muted font-mono">
                  Published
                </div>
                <div className="text-2xl font-semibold text-ink font-mono mt-0.5 tracking-tight">
                  {workspaceSummary.publishedCount}
                </div>
              </div>
            </div>
          </section>

          {/* Main Editorial Two-Column Layout Separated by a Hairline */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 xl:gap-0 xl:divide-x divide-rule pt-8">
            {/* Primary Column: Basic Details, Preferences, Account Actions */}
            <div className="xl:col-span-8 xl:pr-10 space-y-10">
              {/* Basic Details */}
              <section className="space-y-5">
                <div className="flex items-baseline justify-between gap-3">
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
                    <span className="text-[11px] font-mono text-cobalt shrink-0">
                      Unsaved changes
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                  <div>
                    <label
                      htmlFor="profile-display-name"
                      className="block text-[11px] font-medium text-ink-soft mb-1.5"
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
                      className="clean-input w-full rounded-lg px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-headline"
                      className="block text-[11px] font-medium text-ink-soft mb-1.5"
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
                      className="clean-input w-full rounded-lg px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-location"
                      className="block text-[11px] font-medium text-ink-soft mb-1.5"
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
                      className="clean-input w-full rounded-lg px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-cadence"
                      className="block text-[11px] font-medium text-ink-soft mb-1.5"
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
                      className="clean-input w-full rounded-lg px-3.5 py-2.5 text-sm text-ink"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {CADENCE_SUGGESTIONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({ ...prev, cadence: preset }))
                          }
                          className={`text-[11px] px-2.5 py-0.5 rounded-full border cursor-pointer transition-colors ${
                            form.cadence === preset
                              ? "border-cobalt bg-cobalt text-white"
                              : "border-rule bg-paper text-ink-soft hover:border-cobalt/50 hover:text-cobalt"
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
                    className="block text-[11px] font-medium text-ink-soft mb-1.5"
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
                    className="clean-input w-full rounded-lg px-3.5 py-2.5 text-sm text-ink resize-y min-h-[88px]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  {isDirty ? (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => setForm(savedProfile)}
                      className="px-3.5 py-2 border border-rule text-xs rounded-lg text-ink-soft hover:text-ink hover:border-ink/50 cursor-pointer"
                    >
                      Reset
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={!isDirty || isSaving}
                    onClick={handleSave}
                    className="px-5 py-2 bg-cobalt hover:bg-cobalt-hover disabled:opacity-40 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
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
              <section className="pt-8 border-t border-rule space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Workspace &amp; Preferences
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Scheduling timezone and active creative defaults.
                  </p>
                </div>

                <div className="divide-y divide-rule/70 text-xs">
                  <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                      className="clean-input rounded-lg px-3 py-2 text-xs text-ink bg-paper sm:w-72"
                    >
                      {timezoneOptions.map((tz) => (
                        <option key={tz.iana} value={tz.iana}>
                          {tz.menuLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-4">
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

                  <div className="py-3.5 flex items-center justify-between gap-4">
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

                  <div className="pt-3.5 flex items-center justify-between gap-4">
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

              {/* Session & Danger Zone */}
              <section className="pt-8 border-t border-rule space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Session &amp; Danger Zone
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Manage your current sign-in session or permanently remove
                    your account.
                  </p>
                </div>

                <div className="divide-y divide-rule/70 text-xs">
                  <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-ink">Sign out</div>
                      <div className="text-muted mt-0.5">
                        End your encrypted session on this browser and return to
                        the login screen.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isLoggingOut}
                      onClick={() => void handleLogout()}
                      className="px-4 py-2 border border-rule hover:border-ink text-xs font-medium text-ink rounded-lg transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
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
                        <span>Log out</span>
                      )}
                    </button>
                  </div>

                  <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="max-w-xl">
                      <div className="font-medium text-red-700">
                        Delete account
                      </div>
                      <div className="text-muted mt-0.5 leading-relaxed">
                        Permanently delete your account, workspace, posts, My
                        Brain memory, writing styles, and connected integrations.
                        This action cannot be undone.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={openDeleteModal}
                      className="px-4 py-2 border border-red-200 bg-red-50/70 hover:bg-red-600 hover:border-red-600 hover:text-white text-red-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      Delete account
                    </button>
                  </div>
                </div>
              </section>
            </div>

            {/* Secondary Rail: Connected Accounts, Plan & Usage, Account Metadata */}
            <aside className="xl:col-span-4 xl:pl-10 space-y-8">
              {/* Connected Accounts */}
              <section className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Connected Accounts
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    LinkedIn publishing &amp; analytics sync.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            linkedin.connected
                              ? "bg-emerald-600"
                              : "bg-amber-500"
                          }`}
                        />
                        <span>LinkedIn</span>
                      </div>
                      <div className="text-xs font-mono text-muted truncate mt-1">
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

                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    <a
                      href="/api/linkedin/connect?returnTo=%2Fprofile"
                      className="px-3.5 py-2 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      {linkedin.connected
                        ? "Reconnect LinkedIn →"
                        : "Connect LinkedIn →"}
                    </a>
                    {linkedin.connected ? (
                      <Link
                        href="/analytics"
                        className="text-xs font-medium text-cobalt hover:underline"
                      >
                        Sync analytics →
                      </Link>
                    ) : null}
                  </div>
                </div>
              </section>

              {/* Plan & Monthly Usage */}
              <section className="pt-7 border-t border-rule space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Plan &amp; Usage
                    </h3>
                    <p className="text-xs text-muted mt-0.5">{planLabel}</p>
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-surface text-ink">
                    {usage.plan}
                  </span>
                </div>

                <div className="space-y-3.5 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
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
                    <div className="flex items-center justify-between mb-1.5">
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

                <div className="pt-1 space-y-2">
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
                      className="w-full py-2.5 bg-cobalt hover:bg-cobalt-hover disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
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
                      className="w-full py-2.5 border border-rule bg-white/80 hover:border-ink disabled:opacity-60 text-xs font-medium text-ink rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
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

                  <Link
                    href="/plans"
                    prefetch={false}
                    className="block w-full text-center py-1.5 text-[11.5px] font-medium text-ink-soft hover:text-cobalt transition-colors"
                  >
                    Compare all plans →
                  </Link>
                </div>
              </section>

              {/* Account Metadata & Session */}
              <section className="pt-7 border-t border-rule space-y-3">
                <h3 className="text-sm font-semibold text-ink">
                  Account &amp; Session
                </h3>

                <dl className="divide-y divide-rule/70 text-xs">
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-muted shrink-0">Email</dt>
                    <dd className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-ink truncate">
                        {email}
                      </span>
                      <span className="text-[10px] font-medium text-emerald-700 shrink-0">
                        Verified
                      </span>
                    </dd>
                  </div>

                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-muted shrink-0">Workspace ID</dt>
                    <dd className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-ink-soft truncate max-w-[175px]">
                        {workspaceId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyWorkspaceId()}
                        className="text-[11px] text-cobalt hover:underline cursor-pointer shrink-0 font-medium"
                      >
                        {copiedId ? "Copied ✓" : "Copy"}
                      </button>
                    </dd>
                  </div>

                  <div className="pt-2.5 flex items-center justify-between gap-3">
                    <dt className="text-muted shrink-0">Session</dt>
                    <dd className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      <span>Active encrypted</span>
                    </dd>
                  </div>
                </dl>
              </section>
            </aside>
          </div>
        </div>
      </main>

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal ? (
        <div
          className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            if (!isDeletingAccount) setShowDeleteModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="w-full max-w-md bg-paper border border-rule rounded-2xl shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-red-700">
                Permanent Action
              </div>
              <h2
                id="delete-account-title"
                className="text-lg font-semibold text-ink tracking-tight"
              >
                Delete your BrandToPost account?
              </h2>
              <p className="text-xs text-ink-soft leading-relaxed">
                This will permanently erase your account{" "}
                <span className="font-mono text-ink">{email}</span> and all
                associated workspace data. This cannot be undone.
              </p>
            </div>

            <ul className="text-xs text-ink-soft space-y-1.5 border-y border-rule py-3.5 list-disc pl-4">
              <li>All drafts, scheduled posts, visuals, and analytics history</li>
              <li>My Brain memory, Company Brand DNA, and custom writing voices</li>
              <li>Connected LinkedIn sync, voice sessions, and MCP tokens</li>
              {usage.plan !== "free" ? (
                <li>Your active {planLabel} subscription will be cancelled</li>
              ) : null}
            </ul>

            <div className="space-y-1.5">
              <label
                htmlFor="confirm-delete-input"
                className="block text-xs font-medium text-ink"
              >
                Type <span className="font-mono font-semibold text-red-700">DELETE</span> to confirm
              </label>
              <input
                id="confirm-delete-input"
                type="text"
                autoFocus
                autoComplete="off"
                value={deleteConfirmText}
                disabled={isDeletingAccount}
                onChange={(e) => {
                  setDeleteConfirmText(e.target.value);
                  if (deleteError) setDeleteError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canConfirmDelete) {
                    e.preventDefault();
                    void handleDeleteAccount();
                  }
                }}
                placeholder="DELETE"
                className="clean-input w-full rounded-lg px-3.5 py-2.5 text-sm font-mono text-ink"
              />
            </div>

            {deleteError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {deleteError}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 border border-rule hover:border-ink/50 text-xs font-medium text-ink-soft hover:text-ink rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canConfirmDelete || isDeletingAccount}
                onClick={() => void handleDeleteAccount()}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                {isDeletingAccount ? (
                  <>
                    <CircularProgressSpinner
                      percent={78}
                      size="xs"
                      tone="light"
                    />
                    <span>Deleting account…</span>
                  </>
                ) : (
                  <span>Permanently delete account</span>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 bg-ink text-paper text-xs px-4 py-2.5 rounded-lg shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
