"use client";

import { useEffect, useId, useRef, useState } from "react";

export interface TimePickerPreset {
  label: string;
  time24: string;
}

export interface TimePickerFieldProps {
  value: string;
  onChange: (next24h: string) => void;
  label: string;
  timezoneLabel?: string;
  minHour24?: number;
  maxHour24?: number;
  constraintHint?: string;
  presets?: ReadonlyArray<TimePickerPreset>;
  isModified?: boolean;
  disabled?: boolean;
  className?: string;
}

const HOUR_CHOICES_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const MINUTE_CHOICES_5 = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

function parse24hTime(hhmm: string): { hour24: number; minute: number } {
  const parts = hhmm.split(":").map((part) => Number.parseInt(part, 10));
  const h = Number.isFinite(parts[0]) ? Math.min(23, Math.max(0, parts[0]!)) : 9;
  const m = Number.isFinite(parts[1]) ? Math.min(59, Math.max(0, parts[1]!)) : 0;
  return { hour24: h, minute: m };
}

function format24h(hour24: number, minute: number): string {
  const safeH = Math.min(23, Math.max(0, Math.round(hour24)));
  const safeM = Math.min(59, Math.max(0, Math.round(minute)));
  return `${String(safeH).padStart(2, "0")}:${String(safeM).padStart(2, "0")}`;
}

function to12HourParts(hour24: number, minute: number): {
  hour12: number;
  minuteStr: string;
  period: "AM" | "PM";
  display: string;
} {
  const period: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  const minuteStr = String(minute).padStart(2, "0");
  return {
    hour12,
    minuteStr,
    period,
    display: `${String(hour12).padStart(2, "0")}:${minuteStr} ${period}`,
  };
}

function from12HourTo24(hour12: number, period: "AM" | "PM"): number {
  if (period === "AM") {
    return hour12 === 12 ? 0 : hour12;
  }
  return hour12 === 12 ? 12 : hour12 + 12;
}

function isHourAllowed(
  hour24: number,
  minHour24?: number,
  maxHour24?: number
): boolean {
  if (minHour24 !== undefined && hour24 < minHour24) return false;
  if (maxHour24 !== undefined && hour24 > maxHour24) return false;
  return true;
}

export function TimePickerField({
  value,
  onChange,
  label,
  timezoneLabel,
  minHour24,
  maxHour24,
  constraintHint,
  presets,
  isModified = false,
  disabled = false,
  className = "",
}: TimePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [justPicked, setJustPicked] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const popoverId = useId();

  const { hour24, minute } = parse24hTime(value);
  const parts12 = to12HourParts(hour24, minute);

  const minAllowedTotalMins = (minHour24 ?? 0) * 60;
  const maxAllowedTotalMins = (maxHour24 ?? 23) * 60 + 59;

  const amHasAllowedHour = HOUR_CHOICES_12.some((h12) =>
    isHourAllowed(from12HourTo24(h12, "AM"), minHour24, maxHour24)
  );
  const pmHasAllowedHour = HOUR_CHOICES_12.some((h12) =>
    isHourAllowed(from12HourTo24(h12, "PM"), minHour24, maxHour24)
  );

  const validPresets = (presets ?? []).filter((preset) => {
    const parsed = parse24hTime(preset.time24);
    return isHourAllowed(parsed.hour24, minHour24, maxHour24);
  });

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

  function emitChange(next24h: string) {
    if (next24h === value) return;
    onChange(next24h);
    setJustPicked(true);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setJustPicked(false);
    }, 450);
  }

  function handleToggleOpen() {
    if (disabled) return;
    if (!open && containerRef.current && typeof window !== "undefined") {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 370 && rect.top > spaceBelow);
    }
    setOpen((prev) => !prev);
  }

  function handleSelectPeriod(nextPeriod: "AM" | "PM") {
    if (nextPeriod === "AM" && !amHasAllowedHour) return;
    if (nextPeriod === "PM" && !pmHasAllowedHour) return;

    let candidateHour24 = from12HourTo24(parts12.hour12, nextPeriod);
    if (!isHourAllowed(candidateHour24, minHour24, maxHour24)) {
      const validHoursInPeriod = HOUR_CHOICES_12.map((h12) =>
        from12HourTo24(h12, nextPeriod)
      )
        .filter((h24) => isHourAllowed(h24, minHour24, maxHour24))
        .sort((a, b) => a - b);
      if (validHoursInPeriod.length === 0) return;
      candidateHour24 =
        candidateHour24 < validHoursInPeriod[0]!
          ? validHoursInPeriod[0]!
          : validHoursInPeriod[validHoursInPeriod.length - 1]!;
    }
    emitChange(format24h(candidateHour24, minute));
  }

  function handleSelectHour12(h12: number) {
    const candidateHour24 = from12HourTo24(h12, parts12.period);
    if (!isHourAllowed(candidateHour24, minHour24, maxHour24)) return;
    emitChange(format24h(candidateHour24, minute));
  }

  function handleSelectMinute(nextMinute: number) {
    emitChange(format24h(hour24, nextMinute));
  }

  function handleStepMinutes(delta: number) {
    const currentTotal = hour24 * 60 + minute;
    let nextTotal = currentTotal + delta;
    if (minHour24 !== undefined || maxHour24 !== undefined) {
      nextTotal = Math.min(
        maxAllowedTotalMins,
        Math.max(minAllowedTotalMins, nextTotal)
      );
    } else {
      nextTotal = ((nextTotal % 1440) + 1440) % 1440;
    }
    emitChange(format24h(Math.floor(nextTotal / 60), nextTotal % 60));
  }

  const offFiveMinute = minute % 5 !== 0;

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={`${label}: ${parts12.display}`}
        onClick={handleToggleOpen}
        className={`group h-10 min-w-[164px] w-full px-3.5 rounded-xl border bg-white flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer select-none disabled:opacity-60 disabled:cursor-not-allowed ${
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
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          <span className="font-mono text-[13px] font-semibold tracking-tight text-ink tabular-nums">
            {String(parts12.hour12).padStart(2, "0")}:{parts12.minuteStr}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold tracking-wide transition-colors ${
              open || justPicked
                ? "bg-cobalt text-white"
                : "bg-surface text-cobalt"
            }`}
          >
            {parts12.period}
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
          } w-[308px] max-w-[calc(100vw-2rem)] rounded-2xl border border-rule bg-white shadow-xl p-3.5 z-50 sim-pop-in space-y-3`}
        >
          {/* Live Readout Header */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-rule/80">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-ink truncate">
                {label}
              </div>
              {timezoneLabel && (
                <div className="text-[10px] font-mono text-muted truncate mt-0.5">
                  {timezoneLabel}
                </div>
              )}
            </div>
            <div className="font-mono text-[15px] font-semibold text-cobalt tabular-nums shrink-0 bg-surface px-2.5 py-1 rounded-lg">
              {parts12.display}
            </div>
          </div>

          {/* 1-Tap Quick Presets */}
          {validPresets.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Quick pick
              </div>
              <div className="flex flex-wrap gap-1.5">
                {validPresets.map((preset) => {
                  const active = preset.time24 === value;
                  return (
                    <button
                      key={`${preset.label}-${preset.time24}`}
                      type="button"
                      onClick={() => emitChange(preset.time24)}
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

          {/* Hour Selection + AM/PM Segmented Switcher */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Hour
              </span>
              <div className="inline-flex bg-sidebar p-0.5 rounded-lg border border-rule">
                {(["AM", "PM"] as const).map((periodOpt) => {
                  const active = parts12.period === periodOpt;
                  const periodDisabled =
                    periodOpt === "AM" ? !amHasAllowedHour : !pmHasAllowedHour;
                  return (
                    <button
                      key={periodOpt}
                      type="button"
                      disabled={periodDisabled}
                      onClick={() => handleSelectPeriod(periodOpt)}
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        active
                          ? "bg-cobalt text-white shadow-2xs"
                          : "text-ink-soft hover:text-ink"
                      }`}
                    >
                      {periodOpt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-6 gap-1">
              {HOUR_CHOICES_12.map((h12) => {
                const candidate24 = from12HourTo24(h12, parts12.period);
                const allowed = isHourAllowed(candidate24, minHour24, maxHour24);
                const selected = parts12.hour12 === h12;
                return (
                  <button
                    key={h12}
                    type="button"
                    disabled={!allowed}
                    title={
                      allowed
                        ? `${h12} ${parts12.period}`
                        : (constraintHint ?? "Outside allowed hours")
                    }
                    onClick={() => handleSelectHour12(h12)}
                    className={`h-8 rounded-lg text-xs font-mono tabular-nums transition-colors ${
                      selected
                        ? "bg-cobalt text-white font-semibold shadow-xs"
                        : allowed
                          ? "bg-sidebar/75 hover:bg-surface text-ink cursor-pointer"
                          : "bg-paper text-muted/60 opacity-35 line-through cursor-not-allowed"
                    }`}
                  >
                    {h12}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Minute Selection (5-min Grid + 1-min Fine Stepper) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Minute
                </span>
                {offFiveMinute && (
                  <span className="px-1.5 py-0.5 rounded bg-cobalt/10 text-cobalt font-mono text-[10px] font-semibold tabular-nums">
                    :{parts12.minuteStr}
                  </span>
                )}
              </div>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleStepMinutes(-1)}
                  className="px-2 py-0.5 rounded-md border border-rule bg-white hover:border-cobalt text-[11px] font-mono text-ink transition-colors cursor-pointer"
                  title="Subtract 1 minute"
                >
                  −1m
                </button>
                <button
                  type="button"
                  onClick={() => handleStepMinutes(1)}
                  className="px-2 py-0.5 rounded-md border border-rule bg-white hover:border-cobalt text-[11px] font-mono text-ink transition-colors cursor-pointer"
                  title="Add 1 minute"
                >
                  +1m
                </button>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-1">
              {MINUTE_CHOICES_5.map((m) => {
                const selected = minute === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectMinute(m)}
                    className={`h-7 rounded-lg text-[11.5px] font-mono tabular-nums transition-colors cursor-pointer ${
                      selected
                        ? "bg-cobalt text-white font-semibold shadow-xs"
                        : "bg-sidebar/75 hover:bg-surface text-ink"
                    }`}
                  >
                    :{String(m).padStart(2, "0")}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Bar */}
          <div className="pt-2.5 border-t border-rule/80 flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-muted truncate">
              {constraintHint ?? "Exact local time"}
            </span>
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
