import {
  SkeletonBone,
  SkeletonLinkedInCard,
  SkeletonRegion,
  SkeletonTextLines,
} from "@/app/_components/skeleton";

/**
 * Matches OnboardingFlow: sticky h-12 top bar (BrandToPost + progress bar) +
 * centered focused step stage.
 */
export function OnboardingPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading onboarding workspace"
      className="min-h-screen flex flex-col justify-between bg-paper text-ink"
    >
      <header
        aria-hidden="true"
        className="w-full border-b border-[#0562EF]/15 bg-paper/95 sticky top-0 z-30"
      >
        <div className="max-w-6xl mx-auto px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/b2plogo.png"
              alt=""
              width={24}
              height={24}
              className="w-6 h-6 object-contain shrink-0"
            />
            <span className="font-display text-sm font-semibold text-ink">
              BrandToPost
            </span>
            <SkeletonBone
              tone="cobalt"
              className="hidden sm:block h-5 w-24 rounded-full"
            />
          </div>

          <div className="flex items-center flex-1 max-w-xs mx-4">
            <SkeletonBone
              tone="cobalt"
              className="w-full h-1.5 rounded-full"
            />
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <SkeletonBone tone="soft" className="h-3.5 w-10" />
            <SkeletonBone tone="soft" className="h-3.5 w-14" />
          </div>
        </div>
      </header>

      <main
        aria-hidden="true"
        className="flex-1 flex items-center justify-center px-6 py-12"
      >
        <div className="w-full max-w-3xl space-y-8">
          <div className="space-y-3 text-center flex flex-col items-center">
            <SkeletonBone tone="cobalt" className="h-3 w-36 rounded-full" />
            <SkeletonBone tone="strong" className="h-9 w-[74%] max-w-md" />
            <SkeletonBone tone="soft" className="h-3.5 w-[64%] max-w-sm" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-rule rounded-xl p-5 space-y-2.5"
              >
                <SkeletonBone
                  tone="strong"
                  delayMs={idx * 60}
                  className="h-4 w-[62%]"
                />
                <SkeletonTextLines
                  delayMs={idx * 60}
                  widths={["w-[92%]", "w-[74%]"]}
                  lineHeightClass="h-2.5"
                  tone="soft"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-center pt-2">
            <SkeletonBone
              tone="cobalt"
              delayMs={180}
              className="h-11 w-48 rounded-xl"
            />
          </div>
        </div>
      </main>
    </SkeletonRegion>
  );
}

/**
 * Matches /p/[token] CallPreviewCardClient & /r/[token] TeamReviewCardClient.
 */
export function PublicPostPreviewSkeleton({
  eyebrow,
  label,
}: {
  eyebrow: string;
  label: string;
}) {
  return (
    <SkeletonRegion
      label={label}
      className="min-h-screen bg-paper text-ink flex items-center justify-center px-5 py-10"
    >
      <div aria-hidden="true" className="w-full max-w-xl space-y-5">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-rule">
          <div className="space-y-2 flex-1">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-cobalt">
              {eyebrow}
            </div>
            <SkeletonBone tone="strong" className="h-8 w-[76%]" />
            <SkeletonBone tone="soft" className="h-3 w-44" />
          </div>
          <SkeletonBone
            tone="cobalt"
            className="h-6 w-24 rounded-full shrink-0"
          />
        </div>

        <SkeletonLinkedInCard withMedia mediaAspectClass="aspect-[4/3]" />

        <div className="flex items-center justify-between gap-3 pt-1">
          <SkeletonBone tone="soft" className="h-10 w-48 rounded-xl" />
          <SkeletonBone
            tone="cobalt"
            delayMs={120}
            className="h-10 w-36 rounded-xl"
          />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/**
 * Matches /v/[token] ExecVoiceRecorder mobile-friendly voice prompt stage.
 */
export function PublicVoicePromptSkeleton() {
  return (
    <SkeletonRegion
      label="Loading voice prompt"
      className="min-h-screen bg-paper text-ink flex items-center justify-center px-5 py-10"
    >
      <div
        aria-hidden="true"
        className="w-full max-w-md bg-white border border-rule rounded-2xl p-6 sm:p-7 space-y-6"
      >
        <div className="space-y-2 text-center flex flex-col items-center">
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-cobalt">
            BrandToPost Voice Prompt
          </div>
          <SkeletonBone tone="strong" className="h-7 w-56" />
          <SkeletonBone tone="soft" className="h-3 w-64" />
        </div>

        <div className="space-y-2.5 py-4 border-y border-rule">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="flex items-start gap-2.5">
              <SkeletonBone
                tone="cobalt"
                delayMs={idx * 65}
                className="w-5 h-5 rounded-full shrink-0"
              />
              <SkeletonBone
                delayMs={idx * 65}
                className="h-3.5 flex-1 mt-0.5"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-col items-center gap-4 pt-2">
          <SkeletonBone
            tone="cobalt"
            delayMs={160}
            className="w-20 h-20 rounded-full"
          />
          <SkeletonBone tone="soft" className="h-3 w-40" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
