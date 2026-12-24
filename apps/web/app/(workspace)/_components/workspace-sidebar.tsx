"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { CircularProgressSpinner } from "@/app/_components/progress-spinner";
import { APP_VERSION_TAG } from "@/lib/changelog";
import { startStripeUpgradeCheckoutAction } from "../analytics/actions";

export interface WorkspaceSidebarProps {
  displayName: string;
  email?: string;
  linkedinSlug: string;
  linkedinConnected?: boolean;
  avatarUrl: string;
  companyBrandEnabled: boolean;
  swipesCount: number;
  scheduledCount: number;
  plan?: "free" | "pro" | "team";
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed?: number;
  callMinutesLimit?: number;
  mcpConnectionsCount?: number;
  isPlatformAdmin?: boolean;
}

/**
 * Debounced (120ms) left-to-right Cobalt shimmer inside clicked sidebar links
 * while prefetch={false} routes fetch from the server.
 */
function NavLinkPendingOverlay() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={`nav-pending-bar ${pending ? "is-pending" : ""}`}
    />
  );
}

export function WorkspaceSidebar({
  displayName,
  email,
  linkedinSlug,
  linkedinConnected = false,
  avatarUrl,
  companyBrandEnabled,
  swipesCount,
  scheduledCount,
  plan = "pro",
  visualsUsed,
  visualsLimit,
  callMinutesUsed = 18,
  callMinutesLimit = 60,
  mcpConnectionsCount = 0,
  isPlatformAdmin = false,
}: WorkspaceSidebarProps) {
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "ME";
  const safeAvatar =
    avatarUrl && !avatarUrl.includes("pravatar.cc") ? avatarUrl : "";
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarToast, setSidebarToast] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isBillingPending, startBillingTransition] = useTransition();
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Redirect even if fetch throws
    }
    window.location.assign("/login?logged_out=1");
  }

  useEffect(() => {
    if (!menuOpen) return;
    function onDocPointerDown(e: PointerEvent) {
      if (
        dropdownRef.current &&
        e.target instanceof Node &&
        !dropdownRef.current.contains(e.target)
      ) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", onDocPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onDocPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!sidebarToast) return;
    const timer = window.setTimeout(() => setSidebarToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [sidebarToast]);

  const usagePct = Math.min(
    100,
    Math.round((visualsUsed / Math.max(visualsLimit, 1)) * 100)
  );

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <aside className="relative w-[236px] shrink-0 h-full bg-white/52 backdrop-blur-xl border-r border-[#0562EF]/10 flex flex-col justify-between select-none">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Connected Personal LinkedIn Profile (People Only — No Company Pages) */}
        <div
          ref={dropdownRef}
          className="relative h-14 px-3.5 border-b border-[#0562EF]/10 flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex items-center gap-2.5 min-w-0 hover:bg-surface/80 px-1.5 py-1 rounded-lg transition-colors flex-1 text-left"
          >
            <div className="w-7 h-7 rounded-full overflow-hidden bg-ink text-paper text-[11px] font-semibold flex items-center justify-center shrink-0">
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-ink truncate leading-tight">
                {displayName}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-muted leading-tight mt-0.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    linkedinConnected ? "bg-emerald-600" : "bg-amber-500"
                  }`}
                />
                <span className="truncate">
                  {linkedinConnected ? "LinkedIn connected" : "LinkedIn not connected"}
                </span>
              </div>
            </div>
            <svg
              className="w-3.5 h-3.5 text-muted shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="m7 15 5 5 5-5" />
              <path d="m7 9 5-5 5 5" />
            </svg>
          </button>

          {menuOpen && (
            <div className="absolute left-3 top-[52px] w-[236px] bg-white border border-rule rounded-xl shadow-xl py-1.5 z-50">
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                LinkedIn Profile
              </div>
              <div className="px-3 py-2 bg-surface/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {safeAvatar ? (
                    <img
                      src={safeAvatar}
                      alt={displayName}
                      className="w-7 h-7 rounded-full object-cover shrink-0 border border-rule"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-ink text-paper text-[10px] font-semibold flex items-center justify-center shrink-0">
                      {initials}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {displayName}
                    </div>
                    <div className="text-[10.5px] text-muted truncate">
                      {linkedinConnected
                        ? linkedinSlug
                          ? `linkedin.com/in/${linkedinSlug}`
                          : "Connected via bundle.social"
                        : email || "Not connected yet"}
                    </div>
                  </div>
                </div>
                {linkedinConnected ? (
                  <span className="text-xs font-semibold text-ink shrink-0">
                    ✓
                  </span>
                ) : null}
              </div>
              <div className="mt-1 pt-1 border-t border-rule px-2 space-y-0.5">
                <a
                  href={`/api/linkedin/connect?returnTo=${encodeURIComponent(pathname || "/brain")}`}
                  className="block w-full text-left px-2 py-1.5 rounded-lg text-xs font-medium text-cobalt hover:bg-surface/70 transition-colors"
                >
                  {linkedinConnected ? "Reconnect LinkedIn →" : "Connect LinkedIn →"}
                </a>
                <Link
                  href="/profile"
                  prefetch={false}
                  onClick={() => setMenuOpen(false)}
                  className="block w-full text-left px-2 py-1.5 rounded-lg text-xs text-ink-soft hover:text-ink hover:bg-surface/70 transition-colors"
                >
                  Profile &amp; Account →
                </Link>
                <Link
                  href="/brain"
                  prefetch={false}
                  onClick={() => setMenuOpen(false)}
                  className="block w-full text-left px-2 py-1.5 rounded-lg text-xs text-ink-soft hover:text-ink hover:bg-surface/70 transition-colors"
                >
                  Edit My Brain →
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setSidebarToast(
                      "Agency & Team plans let you add additional executive profiles."
                    );
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-lg text-[11px] text-muted hover:text-ink hover:bg-surface/70 transition-colors"
                >
                  + Add teammate
                </button>
              </div>
              <div className="mt-1 pt-1 border-t border-rule px-2">
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => void handleLogout()}
                  className="w-full text-left px-2 py-1.5 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50/80 transition-colors flex items-center gap-2 disabled:opacity-60"
                >
                  {isLoggingOut ? (
                    <CircularProgressSpinner percent={76} size="xs" tone="dark" />
                  ) : null}
                  <span>{isLoggingOut ? "Signing out…" : "Log out"}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Primary Action */}
        <div className="px-3 pt-3 pb-2">
          <Link
            href="/posts?new=1"
            prefetch={false}
            className="w-full py-2 px-3 bg-cobalt hover:bg-cobalt-hover text-white text-[13px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 shadow-xs"
          >
            <svg
              className="w-3.5 h-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
            <span>New post</span>
          </Link>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4">
          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Create
            </div>
            <div className="space-y-0.5">
              <Link
                href="/posts"
                prefetch={false}
                className={`nav-item ${isActive("/posts") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
                <span>Posts</span>
              </Link>
              <Link
                href="/voice"
                prefetch={false}
                className={`nav-item ${isActive("/voice") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
                <span className="flex-1">Calling Assistant</span>
                <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  Opt-in
                </span>
              </Link>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Research &amp; Voice
            </div>
            <div className="space-y-0.5">
              <Link
                href="/inspiration"
                prefetch={false}
                className={`nav-item ${
                  isActive("/inspiration") ? "active" : ""
                }`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
                <span className="flex-1">Inspiration</span>
                <span className="text-[10px] font-mono text-muted">
                  {swipesCount}
                </span>
              </Link>
              <Link
                href="/styles"
                prefetch={false}
                className={`nav-item ${isActive("/styles") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M4 7V4h16v3" />
                  <path d="M9 20h6" />
                  <path d="M12 4v16" />
                </svg>
                <span>Writing Styles</span>
              </Link>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Plan &amp; Ship
            </div>
            <div className="space-y-0.5">
              <Link
                href="/calendar"
                prefetch={false}
                className={`nav-item ${isActive("/calendar") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <rect width="18" height="18" x="3" y="4" rx="2" />
                  <line x1="16" x2="16" y1="2" y2="6" />
                  <line x1="8" x2="8" y1="2" y2="6" />
                  <line x1="3" x2="21" y1="10" y2="10" />
                </svg>
                <span className="flex-1">Calendar</span>
                <span className="text-[10px] font-mono text-muted">
                  {scheduledCount}
                </span>
              </Link>
              <Link
                href="/team"
                prefetch={false}
                className={`nav-item ${isActive("/team") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                <span>Team Posts</span>
              </Link>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Workspace
            </div>
            <div className="space-y-0.5">
              <Link
                href="/brain"
                prefetch={false}
                className={`nav-item ${isActive("/brain") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span>My Brain</span>
              </Link>
              <Link
                href="/company"
                prefetch={false}
                className={`nav-item ${isActive("/company") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
                  <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
                  <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
                </svg>
                <span className="flex-1">Company Brand</span>
                {companyBrandEnabled ? (
                  <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                    On
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-muted bg-surface border border-rule px-1.5 py-0.5 rounded">
                    Optional
                  </span>
                )}
              </Link>
              <Link
                href="/analytics"
                prefetch={false}
                className={`nav-item ${isActive("/analytics") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 20V10" />
                  <path d="M18 20V4" />
                  <path d="M6 20v-4" />
                </svg>
                <span>Analytics &amp; MCP</span>
              </Link>
              <Link
                href="/profile"
                prefetch={false}
                className={`nav-item ${isActive("/profile") ? "active" : ""}`}
              >
                <NavLinkPendingOverlay />
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="10" r="3" />
                  <path d="M7.5 19a5.5 5.5 0 0 1 9 0" />
                </svg>
                <span>Profile</span>
              </Link>
            </div>
          </div>
        </nav>
      </div>

      {/* Sidebar Footer: Clean Usage & Onboarding Link */}
      <div className="p-3 border-t border-[#0562EF]/10 space-y-2.5">
        <div className="bg-white/76 backdrop-blur-md border border-white/85 shadow-[0_2px_10px_-4px_rgba(5,98,239,0.08)] rounded-xl p-2.5 text-[11px]">
          <div className="flex items-center justify-between text-ink font-medium mb-1.5">
            <Link
              href="/plans"
              prefetch={false}
              className="hover:text-cobalt transition-colors"
            >
              {plan === "free"
                ? "Free Starter"
                : plan === "team"
                  ? "Team Workspace"
                  : "Pro Workspace"}
            </Link>
            <span className="font-mono text-[10px] text-muted">
              {visualsUsed}/{visualsLimit} visuals
            </span>
          </div>
          <div className="w-full h-1 bg-surface rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                usagePct >= 100
                  ? "bg-amber-600"
                  : "bg-gradient-to-r from-[#0562EF] via-[#3B82F6] to-[#60A5FA]"
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted">
            <span>
              Calls: {callMinutesUsed}/{callMinutesLimit}m
            </span>
            {plan === "free" && mcpConnectionsCount === 0 ? (
              <span className="font-mono text-[10px] text-muted">
                {Math.max(0, visualsLimit - visualsUsed)} left
              </span>
            ) : (
              <Link
                href="/analytics?tab=mcp"
                prefetch={false}
                className="inline-flex items-center gap-1 hover:text-ink transition-colors"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    mcpConnectionsCount > 0 ? "bg-emerald-600" : "bg-muted/60"
                  }`}
                />
                <span>
                  {mcpConnectionsCount > 0 ? "MCP: Connected" : "MCP: Connect"}
                </span>
              </Link>
            )}
          </div>
          {plan === "free" ? (
            <button
              type="button"
              disabled={isBillingPending}
              data-track="sidebar_upgrade_pro"
              onClick={() => {
                startBillingTransition(async () => {
                  const { checkoutUrl } =
                    await startStripeUpgradeCheckoutAction({ plan: "pro" });
                  window.location.assign(checkoutUrl);
                });
              }}
              className="mt-2.5 w-full py-1.5 px-2.5 rounded-md bg-cobalt hover:bg-cobalt-hover text-white text-[11px] font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isBillingPending ? (
                <>
                  <CircularProgressSpinner percent={78} size="xs" tone="light" />
                  <span>Opening checkout…</span>
                </>
              ) : (
                <span>Upgrade to Pro · $39/mo</span>
              )}
            </button>
          ) : null}
        </div>

        <div className="flex items-center justify-between px-1 text-[11px] text-muted">
          <Link href="/onboarding" prefetch={false} className="hover:text-ink transition-colors">
            ← Onboarding
          </Link>
          {linkedinConnected ? (
            <span className="font-mono text-[10px] text-emerald-700">LinkedIn ✓</span>
          ) : (
            <a
              href={`/api/linkedin/connect?returnTo=${encodeURIComponent(pathname || "/brain")}`}
              className="font-medium text-[10px] text-cobalt hover:underline"
            >
              Connect LinkedIn →
            </a>
          )}
        </div>

        <Link
          href="/changelog"
          className="flex items-center justify-between px-1 pt-2 border-t border-rule/60 text-[10px] text-muted hover:text-cobalt transition-colors"
        >
          <span className="inline-flex items-center gap-1.5 font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-cobalt shrink-0" />
            <span>{APP_VERSION_TAG} · What&apos;s new</span>
          </span>
          <span className="font-medium">Changelog →</span>
        </Link>

        {isPlatformAdmin ? (
          <Link
            href="/admin"
            prefetch={false}
            className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-ink text-paper text-[11px] font-medium hover:bg-cobalt transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Admin Console</span>
            </span>
            <span className="font-mono text-[10px] opacity-85">→</span>
          </Link>
        ) : null}
      </div>

      {sidebarToast && (
        <div className="fixed bottom-5 left-5 z-50 bg-ink text-paper text-xs px-3.5 py-2 rounded-lg shadow-lg border border-ink/80">
          {sidebarToast}
        </div>
      )}
    </aside>
  );
}
