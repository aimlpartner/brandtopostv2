"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function WorkspaceErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[WorkspaceErrorBoundary]", error);
  }, [error]);

  return (
    <div className="flex-1 h-full flex items-center justify-center bg-paper p-8">
      <div className="max-w-md w-full bg-white border border-rule rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
            Action interrupted
          </div>
          <h2 className="text-base font-semibold text-ink">
            Something went wrong while completing that request
          </h2>
          <p className="text-xs text-ink-soft leading-relaxed">
            {error.message?.trim()
              ? error.message
              : "A temporary server or upstream provider error occurred. Your saved workspace data is safe."}
          </p>
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="px-4 py-2 rounded-lg bg-ink hover:bg-cobalt text-paper text-xs font-medium transition-colors cursor-pointer"
          >
            Try again
          </button>
          <Link
            href="/posts"
            className="px-4 py-2 rounded-lg border border-rule bg-paper hover:border-ink text-ink text-xs font-medium transition-colors"
          >
            Back to Posts
          </Link>
        </div>
      </div>
    </div>
  );
}
