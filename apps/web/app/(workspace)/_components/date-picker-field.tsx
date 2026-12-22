"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface DatePickerFieldProps {
  value: string;
  onChange: (nextIso: string) => void;
  label: string;
  minDateIso?: string;
  maxDateIso?: string;
  constraintHint?: string;
  isModified?: boolean;
  disabled?: boolean;
  className?: string;
}

const WEEKDAY_HEADERS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

const MONTH_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAY_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function getLocalTodayIso(): string {
  const now = new Date();
  return formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatIsoDate(
  year: number,
  monthIndex: number,
  day: number
): string {
  const d = new Date(year, monthIndex, day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDaysToIso(iso: string, deltaDays: number): string {
  const { year, monthIndex, day } = parseIsoDateParts(iso);
  return formatIsoDate(year, monthIndex, day + deltaDays);
}

function parseIsoDateParts(iso: string): {
  year: number;
  monthIndex: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (match) {
    const year = Number.parseInt(match[1]!, 10);
    const month = Number.parseInt(match[2]!, 10);
    const day = Number.parseInt(match[3]!, 10);
    if (
      Number.isFinite(year) &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31
    ) {
      const normalized = new Date(year, month - 1, day);
      return {
        year: normalized.getFullYear(),
        monthIndex: normalized.getMonth(),
        day: normalized.getDate(),
      };
    }
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    monthIndex: now.getMonth(),
    day: now.getDate(),
  };
}

function isDateAllowed(
  iso: string,
  minDateIso?: string,
  maxDateIso?: string
): boolean {
  if (minDateIso && iso < minDateIso) return false;
  if (maxDateIso && iso > maxDateIso) return false;
  return true;
}

function diffDaysIso(targetIso: string, baseIso: string): number {
  const a = parseIsoDateParts(targetIso);
  const b = parseIsoDateParts(baseIso);
  const utcA = Date.UTC(a.year, a.monthIndex, a.day);
  const utcB = Date.UTC(b.year, b.monthIndex, b.day);
  return Math.round((utcA - utcB) / 86_400_000);
}

function getNextMondayIso(todayIso: string): string {
  const { year, monthIndex, day } = parseIsoDateParts(todayIso);
  const dow = new Date(year, monthIndex, day).getDay(); // 0=Sun..6=Sat
  const daysUntilMon = dow === 0 ? 1 : 8 - dow;
  return formatIsoDate(year, monthIndex, day + daysUntilMon);
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDayDow = new Date(year, monthIndex, 1).getDay();
  const cells: CalendarCell[] = [];
  for (let idx = 0; idx < 42; idx++) {
    const dayOffset = idx - firstDayDow + 1;
    const d = new Date(year, monthIndex, dayOffset);
    cells.push({
      iso: formatIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
      day: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
    });
  }
  return cells;
}

export function DatePickerField({
  value,
  onChange,
  label,
  minDateIso,
  maxDateIso,
  constraintHint,
  isModified = false,
  disabled = false,
  className = "",
}: DatePickerFieldProps) {
  const todayIso = getLocalTodayIso();
  const selectedParts = parseIsoDateParts(value || todayIso);
  const normalizedValue = formatIsoDate(
    selectedParts.year,
    selectedParts.monthIndex,
    selectedParts.day
  );

  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [justPicked, setJustPicked] = useState(false);
  const [viewYear, setViewYear] = useState(selectedParts.year);
  const [viewMonth, setViewMonth] = useState(selectedParts.monthIndex);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const popoverId = useId();

  useEffect(() => {
    setViewYear(selectedParts.year);
    setViewMonth(selectedParts.monthIndex);
  }, [selectedParts.year, selectedParts.monthIndex]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target;
      if (
        containerRef.current &&
        target instanceof Node &&
        containerRef.current.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const selectedDateObj = new Date(
    selectedParts.year,
    selectedParts.monthIndex,
    selectedParts.day
  );
  const selectedDow = selectedDateObj.getDay();
  const compactDisplay = `${MONTH_SHORT[selectedParts.monthIndex]} ${selectedParts.day}, ${selectedParts.year}`;
  const fullDisplay = `${WEEKDAY_FULL[selectedDow]}, ${MONTH_SHORT[selectedParts.monthIndex]} ${selectedParts.day}, ${selectedParts.year}`;

  const deltaFromToday = diffDaysIso(normalizedValue, todayIso);
  const relativeBadge =
    deltaFromToday === 0
      ? "Today"
      : deltaFromToday === 1
        ? "Tmrw"
        : deltaFromToday > 1 && deltaFromToday <= 14
          ? `+${deltaFromToday}d`
          : deltaFromToday < 0
            ? "Past"
            : WEEKDAY_SHORT[selectedDow]!;

  const quickPresets = useMemo(() => {
    const tomorrowIso = addDaysToIso(todayIso, 1);
    const nextMonIso = getNextMondayIso(todayIso);
    const plusSevenIso = addDaysToIso(todayIso, 7);
    const candidates = [
      { label: "Today", iso: todayIso },
      { label: "Tomorrow", iso: tomorrowIso },
      { label: "Next Mon", iso: nextMonIso },
      { label: "+7 days", iso: plusSevenIso },
    ];
    const seen = new Set<string>();
    return candidates.filter((item) => {
      if (seen.has(item.iso)) return false;
      seen.add(item.iso);
      return isDateAllowed(item.iso, minDateIso, maxDateIso);
    });
  }, [todayIso, minDateIso, maxDateIso]);

  const prevMonthLastDayIso = formatIsoDate(viewYear, viewMonth, 0);
  const canGoPrevMonth = !minDateIso || prevMonthLastDayIso >= minDateIso;
  const nextMonthFirstDayIso = formatIsoDate(viewYear, viewMonth + 1, 1);
  const canGoNextMonth = !maxDateIso || nextMonthFirstDayIso <= maxDateIso;

  function emitChange(nextIso: string, closePopover = true) {
    if (!isDateAllowed(nextIso, minDateIso, maxDateIso)) return;
    const parts = parseIsoDateParts(nextIso);
    setViewYear(parts.year);
    setViewMonth(parts.monthIndex);
    if (nextIso !== value) {
      onChange(nextIso);
      setJustPicked(true);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        setJustPicked(false);
      }, 450);
    }
    if (closePopover) {
      setOpen(false);
    }
  }

  function handleToggleOpen() {
    if (disabled) return;
    if (!open && containerRef.current && typeof window !== "undefined") {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 390 && rect.top > spaceBelow);
      setViewYear(selectedParts.year);
      setViewMonth(selectedParts.monthIndex);
    }
    setOpen((prev) => !prev);
  }

  function handleStepMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={`${label}: ${fullDisplay}`}
        onClick={handleToggleOpen}
        className={`group h-10 min-w-[164px] w-full px-3.5 rounded-xl border bg-white flex items-center justify-between gap-2 text-left transition-all cursor-pointer select-none disabled:opacity-60 disabled:cursor-not-allowed ${
          open
            ? "border-cobalt ring-3 ring-cobalt/15 shadow-sm"
            : justPicked
              ? "border-cobalt bg-surface/45 ring-2 ring-cobalt/20"
              : isModified
                ? "border-cobalt/50 bg-surface/25 hover:border-cobalt"
                : "border-rule hover:border-cobalt/60 hover:bg-surface/30"
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <svg
            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
              open || justPicked || isModified
                ? "text-cobalt"
                : "text-ink-soft group-hover:text-cobalt"
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect width="18" height="18" x="3" y="4" rx="2" />
            <line x1="16" x2="16" y1="2" y2="6" />
            <line x1="8" x2="8" y1="2" y2="6" />
            <line x1="3" x2="21" y1="10" y2="10" />
          </svg>
          <span className="font-mono text-[12.5px] font-semibold tracking-tight text-ink tabular-nums truncate">
            {compactDisplay}
          </span>
          <span
            suppressHydrationWarning
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold tracking-wide shrink-0 transition-colors ${
              deltaFromToday < 0
                ? "bg-amber-50 text-amber-700"
                : open || justPicked
                  ? "bg-cobalt text-white"
                  : "bg-surface text-cobalt"
            }`}
          >
            {relativeBadge}
          </span>
        </span>
        <svg
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-cobalt" : "text-muted group-hover:text-ink"
          }`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={label}
          className={`absolute left-0 ${
            openUpward ? "bottom-full mb-2" : "top-full mt-1.5"
          } w-[312px] max-w-[calc(100vw-2rem)] rounded-2xl border border-rule bg-white shadow-xl p-3.5 z-50 sim-pop-in space-y-3`}
        >
          {/* Live Readout Header */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-rule/80">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-ink truncate">
                {label}
              </div>
              <div className="text-[10.5px] font-mono text-muted truncate mt-0.5">
                {fullDisplay}
              </div>
            </div>
            <div
              className={`font-mono text-[11px] font-semibold shrink-0 px-2 py-1 rounded-lg ${
                deltaFromToday < 0
                  ? "bg-amber-50 text-amber-700"
                  : "bg-surface text-cobalt"
              }`}
            >
              {relativeBadge}
            </div>
          </div>

          {/* 1-Tap Quick Presets */}
          {quickPresets.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Quick pick
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickPresets.map((preset) => {
                  const active = preset.iso === normalizedValue;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => emitChange(preset.iso, true)}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-mono transition-colors cursor-pointer ${
                        active
                          ? "bg-cobalt text-white border-cobalt font-semibold shadow-2xs"
                          : "bg-sidebar/70 text-ink border-rule hover:border-cobalt/50 hover:bg-surface"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Month Navigation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={!canGoPrevMonth}
                onClick={() => handleStepMonth(-1)}
                aria-label="Previous month"
                className="w-7 h-7 rounded-lg border border-rule bg-white hover:border-cobalt hover:text-cobalt text-ink-soft flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>

              <div className="text-xs font-semibold text-ink tracking-tight">
                {MONTH_FULL[viewMonth]} {viewYear}
              </div>

              <button
                type="button"
                disabled={!canGoNextMonth}
                onClick={() => handleStepMonth(1)}
                aria-label="Next month"
                className="w-7 h-7 rounded-lg border border-rule bg-white hover:border-cobalt hover:text-cobalt text-ink-soft flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <svg
                  className="w-3.5 h-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAY_HEADERS.map((wd) => (
                <div
                  key={wd}
                  className="text-[10px] font-semibold uppercase tracking-wider text-muted py-0.5"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* 6x7 Day Grid */}
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell) => {
                const allowed = isDateAllowed(cell.iso, minDateIso, maxDateIso);
                const selected = cell.iso === normalizedValue;
                const isToday = cell.iso === todayIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={!allowed}
                    onClick={() => emitChange(cell.iso, true)}
                    title={
                      allowed
                        ? cell.iso
                        : (constraintHint ?? "Date outside allowed range")
                    }
                    className={`h-8 rounded-lg text-[11.5px] font-mono tabular-nums transition-colors relative ${
                      selected
                        ? "bg-cobalt text-white font-semibold shadow-xs cursor-pointer"
                        : !allowed
                          ? "bg-paper text-muted/45 opacity-35 line-through cursor-not-allowed"
                          : isToday
                            ? "bg-surface/80 text-cobalt font-semibold ring-1 ring-cobalt/40 hover:bg-surface cursor-pointer"
                            : cell.inCurrentMonth
                              ? "bg-sidebar/75 hover:bg-surface text-ink cursor-pointer"
                              : "bg-transparent hover:bg-surface/60 text-muted/65 cursor-pointer"
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Bar */}
          <div className="pt-2.5 border-t border-rule/80 flex items-center justify-between gap-2">
            {isDateAllowed(todayIso, minDateIso, maxDateIso) ? (
              <button
                type="button"
                onClick={() => emitChange(todayIso, true)}
                className="text-[11px] font-medium text-cobalt hover:underline cursor-pointer"
              >
                Jump to today
              </button>
            ) : (
              <span className="text-[10.5px] text-muted truncate">
                {constraintHint ?? "Select a future date"}
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1 rounded-lg bg-ink hover:bg-cobalt text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
