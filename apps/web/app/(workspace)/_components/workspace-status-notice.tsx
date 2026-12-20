"use client";

import { useState } from "react";

export function WorkspaceStatusNotice({
  kind,
  reason,
}: {
  kind: "suspended" | "maintenance";
  reason?: string | null;
}) {
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // proceed to login
    }
    window.location.assign("/login?logged_out=1");
  }

  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-rule rounded-xl p-6 space-y-4">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.12em] text-muted">
          <span
            className={`w-2 h-2 rounded-full ${
              kind === "suspended" ? "bg-red-600" : "bg-amber-500"
            }`}
          />
          <span>
            {kind === "suspended" ? "Workspace Suspended" : "Scheduled Maintenance"}
          </span>
        </div>

        <h1 className="text-lg font-semibold text-ink">
          {kind === "suspended"
            ? "Access to this workspace is currently paused"
            : "BrandToPost is undergoing brief maintenance"}
        </h1>

        <p className="text-sm text-ink-soft leading-relaxed">
          {reason && reason.trim().length > 0
            ? reason
            : kind === "suspended"
              ? "Your workspace was temporarily suspended by an administrator. Reach out to our team if you believe this is a mistake."
              : "We are applying a quick platform update. Your drafts and scheduled LinkedIn posts remain safely queued."}
        </p>

        <div className="pt-3 border-t border-rule flex items-center justify-between gap-3">
          <a
            href="mailto:support@brandtopost.com"
            className="text-xs font-medium text-cobalt hover:underline"
          >
            Contact support@brandtopost.com →
          </a>
          <button
            type="button"
            disabled={loggingOut}
            onClick={() => void handleLogout()}
            className="px-3 py-1.5 rounded-lg border border-rule text-xs font-medium text-ink hover:bg-surface transition-colors disabled:opacity-50"
          >
            {loggingOut ? "Signing out…" : "Log out"}
          </button>
        </div>
      </div>
    </div>
  );
}
