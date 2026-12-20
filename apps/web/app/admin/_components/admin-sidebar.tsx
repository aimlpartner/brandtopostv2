"use client";

import type { PlatformRole } from "@brandtopost/contracts";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { stopPostHogRecordingIfActive } from "@/lib/posthog-client";

export interface AdminSidebarProps {
  adminEmail: string;
  adminName: string;
  role: PlatformRole;
  mode: "fake" | "live";
}

export function AdminSidebar({
  adminEmail,
  adminName,
  role,
  mode,
}: AdminSidebarProps) {
  const pathname = usePathname();
  useEffect(() => {
    stopPostHogRecordingIfActive();
  }, [pathname]);
  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <aside className="w-[236px] shrink-0 h-full bg-sidebar border-r border-rule flex flex-col justify-between select-none">
      <div className="flex flex-col min-h-0 flex-1">
        <div className="h-14 px-3.5 border-b border-rule/80 flex items-center justify-between gap-2">
          <Link href="/admin" prefetch={false} className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-ink text-paper text-[11px] font-mono font-semibold flex items-center justify-center shrink-0">
              AD
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-ink truncate leading-tight">
                BrandToPost Admin
              </div>
              <div className="text-[10px] font-mono text-muted leading-tight mt-0.5 uppercase">
                Control Plane
              </div>
            </div>
          </Link>
          <span
            className={`text-[9.5px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0 ${
              mode === "live"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-700 border-amber-200"
            }`}
          >
            {mode}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Command
            </div>
            <div className="space-y-0.5">
              <Link
                href="/admin"
                prefetch={false}
                className={`nav-item ${isActive("/admin") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <rect x="3" y="3" width="7" height="9" rx="1" />
                  <rect x="14" y="3" width="7" height="5" rx="1" />
                  <rect x="14" y="12" width="7" height="9" rx="1" />
                  <rect x="3" y="16" width="7" height="5" rx="1" />
                </svg>
                <span>Overview</span>
              </Link>
              <Link
                href="/admin/users"
                prefetch={false}
                className={`nav-item ${isActive("/admin/users") ? "active" : ""}`}
              >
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
                <span>Users &amp; Controls</span>
              </Link>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Economics
            </div>
            <div className="space-y-0.5">
              <Link
                href="/admin/billing"
                prefetch={false}
                className={`nav-item ${isActive("/admin/billing") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <rect width="20" height="14" x="2" y="5" rx="2" />
                  <line x1="2" x2="22" y1="10" y2="10" />
                </svg>
                <span>Billing &amp; MRR</span>
              </Link>
              <Link
                href="/admin/ai-usage"
                prefetch={false}
                className={`nav-item ${isActive("/admin/ai-usage") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 2v4" />
                  <path d="M12 18v4" />
                  <path d="m4.93 4.93 2.83 2.83" />
                  <path d="m16.24 16.24 2.83 2.83" />
                  <path d="M2 12h4" />
                  <path d="M18 12h4" />
                  <path d="m4.93 19.07 2.83-2.83" />
                  <path d="m16.24 7.76 2.83-2.83" />
                </svg>
                <span>AI Tokens &amp; COGS</span>
              </Link>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Intelligence
            </div>
            <div className="space-y-0.5">
              <Link
                href="/admin/product-analytics"
                prefetch={false}
                className={`nav-item ${isActive("/admin/product-analytics") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M18 20V10" />
                  <path d="M12 20V4" />
                  <path d="M6 20v-6" />
                </svg>
                <span>Product Analytics</span>
              </Link>
              <Link
                href="/admin/engagement"
                prefetch={false}
                className={`nav-item ${isActive("/admin/engagement") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                  <path d="M19 3v4" />
                  <path d="M21 5h-4" />
                </svg>
                <span>Engagement &amp; Nudges</span>
              </Link>
            </div>
          </div>

          <div>
            <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Operations &amp; Growth
            </div>
            <div className="space-y-0.5">
              <Link
                href="/admin/operations"
                prefetch={false}
                className={`nav-item ${isActive("/admin/operations") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
                <span>Ops &amp; Incidents</span>
              </Link>
              <Link
                href="/admin/growth"
                prefetch={false}
                className={`nav-item ${isActive("/admin/growth") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M3 3v18h18" />
                  <path d="m19 9-5 5-4-4-3 3" />
                </svg>
                <span>Waitlist &amp; Growth</span>
              </Link>
              <Link
                href="/admin/settings"
                prefetch={false}
                className={`nav-item ${isActive("/admin/settings") ? "active" : ""}`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
                <span>Flags &amp; Audit Log</span>
              </Link>
            </div>
          </div>
        </nav>
      </div>

      <div className="p-3 border-t border-rule/80 space-y-2.5">
        <div className="bg-white border border-rule rounded-lg p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink truncate">
              {adminName}
            </span>
            <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 rounded bg-surface text-cobalt border border-rule shrink-0">
              {role}
            </span>
          </div>
          <div className="text-[10.5px] text-muted truncate mt-0.5">
            {adminEmail}
          </div>
        </div>

        <Link
          href="/posts"
          prefetch={false}
          className="flex items-center justify-between px-2 py-1.5 rounded-lg border border-rule bg-white text-xs font-medium text-ink-soft hover:text-ink hover:bg-surface/70 transition-colors"
        >
          <span>← Back to Workspace</span>
        </Link>
      </div>
    </aside>
  );
}
