"use client";

import type { ReactNode } from "react";

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="px-6 py-5 border-b border-rule bg-paper/80 backdrop-blur-sm flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
          {eyebrow}
        </div>
        <h1 className="text-xl font-semibold text-ink tracking-tight mt-0.5">
          {title}
        </h1>
        {description ? (
          <p className="text-xs text-ink-soft mt-1">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function AdminKpiCard({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "neutral" | "positive" | "warn" | "danger";
}) {
  const toneClass =
    tone === "positive"
      ? "text-emerald-700"
      : tone === "warn"
        ? "text-amber-700"
        : tone === "danger"
          ? "text-red-700"
          : "text-ink";

  return (
    <div className="bg-white border border-rule rounded-xl p-4">
      <div className="text-[10.5px] font-mono uppercase tracking-[0.1em] text-muted">
        {label}
      </div>
      <div className={`text-2xl font-semibold font-mono mt-1.5 ${toneClass}`}>
        {value}
      </div>
      {sub ? <div className="text-[11px] text-muted mt-1">{sub}</div> : null}
    </div>
  );
}

export function AdminBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "cobalt" | "emerald" | "amber" | "red";
}) {
  const styles = {
    neutral: "bg-surface/80 text-ink-soft border-rule",
    cobalt: "bg-blue-50 text-cobalt border-blue-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-800 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
  }[tone];

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-mono ${styles}`}
    >
      {children}
    </span>
  );
}

export function AdminMiniBarChart({
  data,
  valueFormatter,
  emptyLabel = "No activity recorded in this window yet.",
}: {
  data: Array<{ label: string; value: number; secondary?: string }>;
  valueFormatter: (v: number) => string;
  emptyLabel?: string;
}) {
  const maxVal = Math.max(0, ...data.map((d) => d.value));

  if (data.length === 0 || maxVal === 0) {
    return (
      <div className="h-36 flex items-center justify-center text-xs font-mono text-muted border border-dashed border-rule rounded-lg">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="h-36 flex items-end gap-1.5 pt-4">
        {data.map((point) => {
          const pct = Math.max(4, Math.round((point.value / maxVal) * 100));
          return (
            <div
              key={point.label}
              className="flex-1 flex flex-col items-center justify-end h-full group relative"
              title={`${point.label}: ${valueFormatter(point.value)}${point.secondary ? ` (${point.secondary})` : ""}`}
            >
              <div
                className="w-full rounded-t bg-cobalt/85 group-hover:bg-cobalt transition-colors min-w-[6px]"
                style={{ height: `${pct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] font-mono text-muted">
        <span>{data[0]?.label}</span>
        <span>Peak: {valueFormatter(maxVal)}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function formatUsd(amount: number, digits = 2): string {
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
