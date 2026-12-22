import type { CSSProperties, ReactNode } from "react";

export type SkeletonTone = "default" | "soft" | "strong" | "cobalt" | "dark";

const TONE_CLASS: Record<SkeletonTone, string> = {
  default: "sk-bone",
  soft: "sk-bone sk-bone-soft",
  strong: "sk-bone sk-bone-strong",
  cobalt: "sk-bone sk-bone-cobalt",
  dark: "sk-bone sk-bone-dark",
};

export interface SkeletonBoneProps {
  className?: string;
  tone?: SkeletonTone;
  /** Optional reading-order shimmer delay in ms (kept small, 0–360ms). */
  delayMs?: number;
  style?: CSSProperties;
}

/**
 * Single GPU-composited shimmer placeholder bone.
 * Always aria-hidden; wrap groups in <SkeletonRegion> for screen readers.
 */
export function SkeletonBone({
  className = "",
  tone = "default",
  delayMs,
  style,
}: SkeletonBoneProps) {
  const mergedStyle: CSSProperties | undefined =
    delayMs !== undefined || style
      ? ({
          ...style,
          ...(delayMs !== undefined
            ? { ["--sk-delay" as string]: `${delayMs}ms` }
            : {}),
        } as CSSProperties)
      : undefined;

  const hasCustomRadius = /\brounded(?:-[a-z0-9[\]/.%-]+)?\b/.test(className);

  return (
    <div
      aria-hidden="true"
      className={`${TONE_CLASS[tone]} ${hasCustomRadius ? "" : "rounded-md"} ${className}`}
      style={mergedStyle}
    />
  );
}

export interface SkeletonTextLinesProps {
  /** Natural asymmetric line width classes (e.g. ["w-[92%]", "w-[84%]", "w-[62%]"]). */
  widths?: readonly string[];
  lineHeightClass?: string;
  gapClass?: string;
  tone?: SkeletonTone;
  delayMs?: number;
  className?: string;
}

const DEFAULT_LINE_WIDTHS = ["w-[94%]", "w-[86%]", "w-[64%]"] as const;

export function SkeletonTextLines({
  widths = DEFAULT_LINE_WIDTHS,
  lineHeightClass = "h-3",
  gapClass = "space-y-2",
  tone = "default",
  delayMs,
  className = "",
}: SkeletonTextLinesProps) {
  return (
    <div aria-hidden="true" className={`${gapClass} ${className}`}>
      {widths.map((w, idx) => (
        <SkeletonBone
          key={`${w}-${idx}`}
          tone={tone}
          delayMs={delayMs}
          className={`${lineHeightClass} ${w}`}
        />
      ))}
    </div>
  );
}

export interface SkeletonRegionProps {
  label: string;
  children: ReactNode;
  className?: string;
  /** Optional entrance delay in ms to suppress sub-threshold flicker. */
  appearDelayMs?: number;
}

/**
 * Accessible live region wrapping a skeleton screen or section.
 * Announces loading state once to screen readers while hiding decorative bones.
 */
export function SkeletonRegion({
  label,
  children,
  className = "",
  appearDelayMs,
}: SkeletonRegionProps) {
  const style: CSSProperties | undefined =
    appearDelayMs !== undefined
      ? ({ ["--sk-appear-delay" as string]: `${appearDelayMs}ms` } as CSSProperties)
      : undefined;

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      className={`sk-region ${className}`}
      style={style}
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export interface SkeletonLinkedInCardProps {
  /** Whether to show a 4:5 visual frame matching LinkedIn media posts. */
  withMedia?: boolean;
  /** Whether to show the subtle meta row above and action strip below the card. */
  withStudioChrome?: boolean;
  /** Optional stagger index (0, 1, 2) for coherent left-to-right card wave. */
  staggerIndex?: number;
  /** Aspect ratio class for media slot (default matches 4:5 rendered visuals). */
  mediaAspectClass?: string;
}

/**
 * Pixel-matched skeleton for <LinkedInPostCard> (zero CLS when posts hydrate).
 */
export function SkeletonLinkedInCard({
  withMedia = true,
  withStudioChrome = false,
  staggerIndex = 0,
  mediaAspectClass = "aspect-[4/5]",
}: SkeletonLinkedInCardProps) {
  const delayMs = staggerIndex * 90;

  const card = (
    <div
      aria-hidden="true"
      className="bg-white/95 border border-[#E0DFDC] rounded-[8px] shadow-[0_0_0_1px_rgba(0,0,0,0.03),0_2px_4px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col"
    >
      {/* Author header — matches px-4 pt-3 pb-2 + w-12 h-12 avatar */}
      <div className="px-4 pt-3 pb-2 flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <SkeletonBone
            delayMs={delayMs}
            className="w-12 h-12 rounded-full shrink-0"
          />
          <div className="flex-1 min-w-0 pt-1 space-y-1.5">
            <SkeletonBone
              tone="strong"
              delayMs={delayMs}
              className="h-3.5 w-[56%] rounded"
            />
            <SkeletonBone
              tone="soft"
              delayMs={delayMs}
              className="h-2.5 w-[82%] rounded"
            />
            <SkeletonBone
              tone="soft"
              delayMs={delayMs}
              className="h-2 w-[26%] rounded"
            />
          </div>
        </div>
        <SkeletonBone
          tone="soft"
          delayMs={delayMs}
          className="w-5 h-5 rounded-full shrink-0 mt-0.5"
        />
      </div>

      {/* Post body copy — natural asymmetric line rhythm */}
      <div className="px-4 pb-3 pt-1">
        <SkeletonTextLines
          delayMs={delayMs}
          widths={["w-[95%]", "w-[88%]", "w-[72%]"]}
          lineHeightClass="h-3"
          gapClass="space-y-2"
        />
      </div>

      {/* 4:5 Art-directed visual placeholder */}
      {withMedia ? (
        <div className="border-y border-black/[0.06]">
          <SkeletonBone
            tone="soft"
            delayMs={delayMs}
            className={`w-full ${mediaAspectClass} rounded-none`}
          />
        </div>
      ) : null}

      {/* Engagement count strip */}
      <div className="px-4 py-2.5 border-b border-black/[0.05] flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <SkeletonBone
            tone="soft"
            delayMs={delayMs}
            className="w-4 h-4 rounded-full"
          />
          <SkeletonBone
            tone="soft"
            delayMs={delayMs}
            className="h-2.5 w-20 rounded"
          />
        </div>
        <SkeletonBone
          tone="soft"
          delayMs={delayMs}
          className="h-2.5 w-16 rounded"
        />
      </div>

      {/* LinkedIn 4-action bar */}
      <div className="px-4 py-2.5 grid grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((actionIdx) => (
          <SkeletonBone
            key={actionIdx}
            tone="soft"
            delayMs={delayMs}
            className="h-4 rounded mx-auto w-[72%]"
          />
        ))}
      </div>
    </div>
  );

  if (!withStudioChrome) {
    return card;
  }

  return (
    <div aria-hidden="true" className="flex flex-col gap-2">
      {/* Meta row above card */}
      <div className="px-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <SkeletonBone delayMs={delayMs} className="w-2 h-2 rounded-full" />
          <SkeletonBone delayMs={delayMs} className="h-3 w-24 rounded" />
        </div>
        <SkeletonBone
          tone="soft"
          delayMs={delayMs}
          className="h-3 w-20 rounded"
        />
      </div>

      {card}

      {/* Visual controls tray */}
      <div className="px-2.5 py-2 rounded-lg bg-white/70 border border-rule/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <SkeletonBone tone="soft" delayMs={delayMs} className="h-3 w-16" />
          <SkeletonBone tone="soft" delayMs={delayMs} className="h-3 w-20" />
          <SkeletonBone tone="soft" delayMs={delayMs} className="h-3 w-12" />
        </div>
        <SkeletonBone tone="soft" delayMs={delayMs} className="h-3 w-10" />
      </div>

      {/* Edit copy / Schedule row */}
      <div className="px-1 pt-0.5 flex items-center justify-between gap-2">
        <SkeletonBone tone="soft" delayMs={delayMs} className="h-3.5 w-14" />
        <SkeletonBone
          tone="cobalt"
          delayMs={delayMs}
          className="h-7 w-20 rounded-lg"
        />
      </div>
    </div>
  );
}
