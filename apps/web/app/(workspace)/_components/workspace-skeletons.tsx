import {
  SkeletonBone,
  SkeletonLinkedInCard,
  SkeletonRegion,
  SkeletonTextLines,
} from "@/app/_components/skeleton";

/**
 * Shared frosted-glass page header matching every workspace studio (`h-14 px-7`).
 */
function WorkspaceHeaderSkeleton({
  title,
  leftSlot,
  rightSlot,
}: {
  title?: string;
  leftSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
}) {
  return (
    <header
      aria-hidden="true"
      className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between gap-4 shrink-0"
    >
      <div className="flex items-center gap-4 min-w-0">
        {title ? (
          <span className="font-display text-[15px] font-semibold text-ink/85 tracking-tight shrink-0">
            {title}
          </span>
        ) : (
          <SkeletonBone tone="strong" className="h-4 w-28" />
        )}
        {leftSlot}
      </div>
      <div className="flex items-center gap-2.5 shrink-0">{rightSlot}</div>
    </header>
  );
}

/* ============================================================================
 * 1. POSTS STUDIO (/posts)
 * Matches: h-14 header + open full-width composer + 3-col LinkedIn feed grid
 * ========================================================================== */
export function PostsPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading posts workspace"
      className="flex flex-col h-full overflow-hidden relative bg-transparent"
    >
      <WorkspaceHeaderSkeleton
        title="Posts"
        leftSlot={
          <div className="hidden sm:flex items-center gap-4">
            <SkeletonBone tone="cobalt" className="h-3.5 w-14 rounded-full" />
            <SkeletonBone tone="soft" className="h-3.5 w-11" />
            <SkeletonBone tone="soft" className="h-3.5 w-14" />
            <SkeletonBone tone="soft" className="h-3.5 w-16" />
          </div>
        }
        rightSlot={
          <SkeletonBone tone="cobalt" className="h-3.5 w-28 rounded-full" />
        }
      />

      <div className="flex-1 overflow-y-auto px-7 py-6 bg-white/24">
        <div className="w-full max-w-[1440px] mx-auto space-y-7">
          {/* Open full-width composer blueprint */}
          <div className="pb-6 border-b border-rule space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <SkeletonBone tone="strong" className="h-4 w-16" />
                <div className="inline-flex items-center gap-1 bg-white/60 p-1 rounded-lg border border-[#0562EF]/12">
                  <SkeletonBone tone="cobalt" className="h-6 w-20 rounded-md" />
                  <SkeletonBone tone="soft" className="h-6 w-24 rounded-md" />
                </div>
              </div>
              <div className="hidden md:flex items-center gap-1.5">
                <SkeletonBone tone="soft" className="h-3 w-20 mr-1" />
                <SkeletonBone
                  delayMs={40}
                  className="h-6 w-28 rounded-full"
                />
                <SkeletonBone
                  delayMs={90}
                  className="h-6 w-32 rounded-full"
                />
                <SkeletonBone
                  delayMs={140}
                  className="h-6 w-24 rounded-full"
                />
              </div>
            </div>

            {/* 12-col Guided AI form strip */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
              <div className="lg:col-span-2 space-y-1.5">
                <SkeletonBone tone="soft" className="h-2.5 w-16" />
                <SkeletonBone className="h-10 w-full rounded-lg bg-white/80 border border-rule/80" />
              </div>
              <div className="lg:col-span-5 space-y-1.5">
                <SkeletonBone tone="soft" className="h-2.5 w-28" />
                <SkeletonBone
                  delayMs={50}
                  className="h-10 w-full rounded-lg bg-white/80 border border-rule/80"
                />
              </div>
              <div className="lg:col-span-3 space-y-1.5">
                <SkeletonBone tone="soft" className="h-2.5 w-36" />
                <SkeletonBone
                  delayMs={100}
                  className="h-10 w-full rounded-lg bg-white/80 border border-rule/80"
                />
              </div>
              <div className="lg:col-span-2">
                <SkeletonBone
                  tone="cobalt"
                  delayMs={150}
                  className="h-10 w-full rounded-lg"
                />
              </div>
            </div>

            {/* Controls strip: Voice + Visual */}
            <div className="flex flex-wrap items-center gap-6 pt-1">
              <div className="flex items-center gap-2">
                <SkeletonBone tone="soft" className="h-3 w-10" />
                <SkeletonBone className="w-5 h-5 rounded-full" />
                <SkeletonBone className="h-3.5 w-24" />
              </div>
              <div className="flex items-center gap-2">
                <SkeletonBone tone="soft" className="h-3 w-12" />
                <SkeletonBone className="h-3.5 w-32" />
              </div>
            </div>
          </div>

          {/* 3-Column LinkedIn Mobile Posts Grid */}
          <div className="space-y-4">
            <SkeletonBone tone="soft" className="h-3 w-80 max-w-full" />
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-start">
              <SkeletonLinkedInCard withStudioChrome staggerIndex={0} />
              <SkeletonLinkedInCard withStudioChrome staggerIndex={1} />
              <SkeletonLinkedInCard withStudioChrome staggerIndex={2} />
            </div>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 2. CALLING ASSISTANT (/voice)
 * Matches: h-14 header + 276px left recordings rail + editorial canvas
 * ========================================================================== */
export function VoicePageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading calling assistant"
      className="flex flex-col h-full overflow-hidden bg-transparent"
    >
      <WorkspaceHeaderSkeleton
        title="Calling Assistant"
        leftSlot={
          <div className="hidden sm:inline-flex items-center gap-1 bg-white/60 p-1 rounded-lg border border-[#0562EF]/12">
            <SkeletonBone tone="cobalt" className="h-6 w-28 rounded-md" />
            <SkeletonBone tone="soft" className="h-6 w-28 rounded-md" />
            <SkeletonBone tone="soft" className="h-6 w-28 rounded-md" />
          </div>
        }
        rightSlot={
          <SkeletonBone
            tone="soft"
            className="hidden lg:block h-3.5 w-40 rounded-full"
          />
        }
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Rail (276px) */}
        <aside
          aria-hidden="true"
          className="hidden md:flex w-[276px] shrink-0 border-r border-[#0562EF]/10 bg-white/44 backdrop-blur-md p-4 flex-col justify-between"
        >
          <div className="space-y-4">
            <SkeletonBone className="h-9 w-full rounded-lg" />
            <div className="py-3 px-2 border-y border-rule/80 space-y-1.5">
              <SkeletonBone tone="strong" className="h-3.5 w-36" />
              <SkeletonBone tone="soft" className="h-2.5 w-44" />
            </div>
            <div className="space-y-2.5 pt-1">
              <SkeletonBone tone="soft" className="h-2.5 w-32 ml-2" />
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="px-2.5 py-2 space-y-1.5">
                  <SkeletonBone
                    delayMs={idx * 55}
                    className="h-3.5 w-[82%]"
                  />
                  <div className="flex justify-between">
                    <SkeletonBone
                      tone="soft"
                      delayMs={idx * 55}
                      className="h-2.5 w-24"
                    />
                    <SkeletonBone
                      tone="soft"
                      delayMs={idx * 55}
                      className="h-2.5 w-10"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-rule space-y-2">
            <SkeletonBone tone="soft" className="h-2.5 w-20" />
            <SkeletonBone tone="soft" className="h-2.5 w-[88%]" />
            <SkeletonBone tone="soft" className="h-2.5 w-[82%]" />
            <SkeletonBone tone="soft" className="h-2.5 w-[76%]" />
          </div>
        </aside>

        {/* Right Editorial Canvas */}
        <div className="flex-1 overflow-y-auto px-8 sm:px-10 py-8 bg-white/28">
          <div className="max-w-4xl space-y-8">
            <div className="pb-6 border-b border-rule space-y-3">
              <SkeletonBone tone="cobalt" className="h-3 w-56 rounded-full" />
              <SkeletonBone tone="strong" className="h-9 w-[72%] max-w-lg" />
              <SkeletonTextLines
                widths={["w-[82%]", "w-[62%]"]}
                lineHeightClass="h-3"
                tone="soft"
              />
            </div>

            <div className="space-y-3">
              <SkeletonBone tone="soft" className="h-3 w-52" />
              <div className="divide-y divide-rule/80 border-y border-rule">
                {[0, 1, 2, 3].map((rowIdx) => (
                  <div
                    key={rowIdx}
                    className="py-4 px-2 flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 flex-1">
                      <SkeletonBone
                        delayMs={rowIdx * 65}
                        className="w-4 h-4 rounded-full mt-0.5 shrink-0"
                      />
                      <div className="space-y-2 flex-1">
                        <SkeletonBone
                          tone="strong"
                          delayMs={rowIdx * 65}
                          className="h-3.5 w-60 max-w-full"
                        />
                        <SkeletonBone
                          tone="soft"
                          delayMs={rowIdx * 65}
                          className="h-3 w-[78%]"
                        />
                      </div>
                    </div>
                    <SkeletonBone
                      tone="soft"
                      delayMs={rowIdx * 65}
                      className="h-3 w-12 shrink-0"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <SkeletonBone
                tone="cobalt"
                delayMs={180}
                className="h-10 w-44 rounded-lg"
              />
              <SkeletonBone
                tone="soft"
                delayMs={220}
                className="h-10 w-36 rounded-lg"
              />
            </div>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 3. INSPIRATION / OUTLIER FEED (/inspiration)
 * Matches: filter header + 3-lane masonry LinkedIn cards
 * ========================================================================== */
export function InspirationPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading inspiration feed"
      className="flex flex-col h-full overflow-hidden bg-transparent"
    >
      <header
        aria-hidden="true"
        className="px-7 py-3.5 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 shrink-0"
      >
        <div className="flex items-center gap-3">
          <span className="font-display text-[15px] font-semibold text-ink/85">
            Inspiration
          </span>
          <div className="hidden sm:flex items-center gap-1.5">
            <SkeletonBone tone="cobalt" className="h-6 w-20 rounded-full" />
            <SkeletonBone tone="soft" className="h-6 w-24 rounded-full" />
            <SkeletonBone tone="soft" className="h-6 w-20 rounded-full" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SkeletonBone className="h-8 w-44 rounded-lg" />
          <SkeletonBone tone="cobalt" className="h-8 w-28 rounded-lg" />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-7 py-6 bg-white/24">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
          {[0, 1, 2].map((colIdx) => (
            <div key={colIdx} className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <SkeletonLinkedInCard
                  staggerIndex={colIdx}
                  mediaAspectClass={
                    colIdx === 1 ? "aspect-[16/10]" : "aspect-[4/5]"
                  }
                />
                <div className="px-2.5 py-2 rounded-lg bg-white/75 border border-rule/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <SkeletonBone
                      delayMs={colIdx * 90}
                      className="h-5 w-12 rounded-full"
                    />
                    <SkeletonBone
                      tone="soft"
                      delayMs={colIdx * 90}
                      className="h-3 w-24"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <SkeletonBone
                      tone="soft"
                      delayMs={colIdx * 90}
                      className="h-6 w-14 rounded-lg"
                    />
                    <SkeletonBone
                      tone="cobalt"
                      delayMs={colIdx * 90}
                      className="h-6 w-16 rounded-lg"
                    />
                  </div>
                </div>
              </div>
              <SkeletonLinkedInCard
                staggerIndex={colIdx}
                withMedia={colIdx === 1}
                mediaAspectClass="aspect-[4/3]"
              />
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 4. WRITING STYLES (/styles)
 * Matches: h-14 header + full-width clone strip + 232px rail + spec canvas
 * ========================================================================== */
export function StylesPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading writing styles"
      className="flex flex-col h-full overflow-hidden relative bg-transparent"
    >
      <WorkspaceHeaderSkeleton
        title="Writing Styles"
        leftSlot={
          <SkeletonBone
            tone="soft"
            className="hidden sm:block h-3 w-64 rounded"
          />
        }
        rightSlot={<SkeletonBone tone="soft" className="h-3.5 w-36" />}
      />

      {/* Balanced clone strip + 180 creator library launcher */}
      <div
        aria-hidden="true"
        className="px-7 py-4 border-b border-[#0562EF]/10 bg-white/44 backdrop-blur-sm shrink-0"
      >
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
          <div className="xl:col-span-8 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <SkeletonBone tone="strong" className="h-3.5 w-60" />
              <SkeletonBone tone="soft" className="hidden sm:block h-3 w-48" />
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <SkeletonBone className="h-10 flex-1 rounded-xl bg-white/80 border border-rule/80" />
              <SkeletonBone
                tone="cobalt"
                delayMs={70}
                className="h-10 w-44 rounded-xl shrink-0"
              />
            </div>
          </div>
          <div className="xl:col-span-4 xl:pl-4 xl:border-l xl:border-[#0562EF]/12">
            <SkeletonBone
              tone="soft"
              delayMs={120}
              className="h-[62px] w-full rounded-xl bg-white/80 border border-rule/80"
            />
          </div>
        </div>
      </div>

      {/* 2-pane rail + editorial spec canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside
          aria-hidden="true"
          className="hidden md:flex w-[252px] shrink-0 border-r border-[#0562EF]/10 bg-white/44 backdrop-blur-md p-4 flex-col justify-between"
        >
          <div className="space-y-3">
            <SkeletonBone tone="soft" className="h-2.5 w-24 ml-1" />
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="flex items-center gap-2.5 p-2">
                <SkeletonBone
                  delayMs={idx * 50}
                  className="w-8 h-8 rounded-full shrink-0"
                />
                <div className="flex-1 space-y-1.5">
                  <SkeletonBone
                    tone={idx === 0 ? "strong" : "default"}
                    delayMs={idx * 50}
                    className="h-3 w-[74%]"
                  />
                  <SkeletonBone
                    tone="soft"
                    delayMs={idx * 50}
                    className="h-2.5 w-[56%]"
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="pt-4 border-t border-rule space-y-2">
            <SkeletonBone tone="soft" className="h-2.5 w-full" />
            <SkeletonBone tone="soft" className="h-2.5 w-4/5" />
          </div>
        </aside>

        <div className="flex-1 overflow-y-auto px-9 py-8 bg-white/28">
          <div className="max-w-4xl space-y-8">
            {/* Hero Identity Header */}
            <div className="pb-6 border-b border-rule flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <SkeletonBone className="w-14 h-14 rounded-full shrink-0" />
                <div className="space-y-2">
                  <SkeletonBone tone="strong" className="h-7 w-52" />
                  <SkeletonBone tone="soft" className="h-3 w-64" />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <SkeletonBone className="h-8 w-24 rounded-full" />
                <SkeletonBone className="h-8 w-28 rounded-full" />
                <SkeletonBone
                  tone="cobalt"
                  delayMs={100}
                  className="h-8 w-36 rounded-full"
                />
              </div>
            </div>

            {/* 4 quantitative stats */}
            <div className="pb-6 border-b border-rule grid grid-cols-2 sm:grid-cols-4 gap-6">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="space-y-2">
                  <SkeletonBone
                    tone="soft"
                    delayMs={idx * 60}
                    className="h-2.5 w-24"
                  />
                  <SkeletonBone
                    tone="strong"
                    delayMs={idx * 60}
                    className="h-5 w-20"
                  />
                </div>
              ))}
            </div>

            {/* 3-col rule patterns */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="space-y-3">
                  <SkeletonBone
                    tone="strong"
                    delayMs={idx * 80}
                    className="h-3.5 w-32"
                  />
                  <SkeletonTextLines
                    delayMs={idx * 80}
                    widths={["w-[92%]", "w-[80%]", "w-[88%]", "w-[66%]"]}
                    tone="soft"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 5. CALENDAR (/calendar)
 * Matches: double-row glass control bar + 7-column frosted month grid
 * ========================================================================== */
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SAMPLE_EVENT_CELLS = new Set([2, 4, 8, 10, 12, 16, 18, 22, 24, 29, 31]);

export function CalendarPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading content calendar"
      className="flex flex-col h-full overflow-hidden bg-transparent"
    >
      <div
        aria-hidden="true"
        className="px-6 pt-3.5 pb-3 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md shrink-0 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="font-display text-[16px] font-semibold text-ink/85 tracking-tight">
              Calendar
            </span>
            <SkeletonBone
              tone="soft"
              className="hidden md:block h-3 w-72 rounded"
            />
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBone className="w-7 h-7 rounded-full" />
            <SkeletonBone className="h-7 w-16 rounded-full" />
            <SkeletonBone className="w-7 h-7 rounded-full" />
            <SkeletonBone tone="strong" className="h-7 w-32 rounded-lg ml-1" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 bg-white/60 p-1 rounded-lg border border-[#0562EF]/12">
            <SkeletonBone tone="cobalt" className="h-6 w-16 rounded-md" />
            <SkeletonBone tone="soft" className="h-6 w-14 rounded-md" />
            <SkeletonBone tone="soft" className="h-6 w-14 rounded-md" />
            <SkeletonBone tone="soft" className="h-6 w-16 rounded-md" />
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBone tone="soft" className="h-7 w-28 rounded-lg" />
            <SkeletonBone tone="cobalt" className="h-7 w-24 rounded-lg" />
          </div>
        </div>
      </div>

      {/* 7-column frosted month sheet */}
      <div
        aria-hidden="true"
        className="flex-1 min-h-0 p-5 flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 bg-white/62 backdrop-blur-md border border-white/85 shadow-[0_8px_32px_-16px_rgba(5,98,239,0.14)] rounded-2xl overflow-hidden flex flex-col">
          {/* Static weekday header row */}
          <div className="grid grid-cols-7 border-b border-[#0562EF]/10 bg-white/55 shrink-0">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day}
                className="px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted"
              >
                {day}
              </div>
            ))}
          </div>

          {/* 5 × 7 calendar cells */}
          <div className="flex-1 min-h-0 grid grid-cols-7 grid-rows-5 divide-x divide-y divide-[#0562EF]/8">
            {Array.from({ length: 35 }).map((_, idx) => {
              const col = idx % 7;
              const row = Math.floor(idx / 7);
              const delayMs = (col + row) * 28;
              const hasPill = SAMPLE_EVENT_CELLS.has(idx);
              return (
                <div key={idx} className="p-2.5 flex flex-col gap-2 min-h-0">
                  <SkeletonBone
                    tone="soft"
                    delayMs={delayMs}
                    className="h-3 w-5 rounded"
                  />
                  {hasPill ? (
                    <SkeletonBone
                      tone={idx % 3 === 0 ? "cobalt" : "default"}
                      delayMs={delayMs}
                      className="h-6 w-[88%] rounded-md"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 6. TEAM POSTS (/team)
 * Matches: h-14 header + master update composer + 3-col team drafts grid
 * ========================================================================== */
export function TeamPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading team posts"
      className="flex flex-col h-full overflow-hidden bg-transparent"
    >
      <WorkspaceHeaderSkeleton
        title="Team Posts"
        leftSlot={
          <SkeletonBone
            tone="soft"
            className="hidden sm:block h-3 w-80 rounded"
          />
        }
        rightSlot={<SkeletonBone className="h-8 w-28 rounded-lg" />}
      />

      <div className="flex-1 overflow-y-auto px-7 py-6 bg-white/26">
        <div className="max-w-[1440px] mx-auto space-y-8">
          <div className="pb-7 border-b border-rule space-y-4">
            <div className="flex items-center justify-between">
              <SkeletonBone tone="strong" className="h-4 w-64" />
              <div className="hidden sm:flex items-center gap-3">
                <SkeletonBone tone="soft" className="h-3 w-20" />
                <SkeletonBone tone="soft" className="h-3 w-20" />
                <SkeletonBone tone="soft" className="h-3 w-20" />
              </div>
            </div>
            <SkeletonBone className="h-24 w-full rounded-xl bg-white/80 border border-rule/80" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {[0, 1, 2].map((idx) => (
                  <SkeletonBone
                    key={idx}
                    delayMs={idx * 60}
                    className="h-8 w-32 rounded-full"
                  />
                ))}
              </div>
              <SkeletonBone
                tone="cobalt"
                delayMs={150}
                className="h-9 w-40 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-7 items-start">
            <SkeletonLinkedInCard withMedia={false} staggerIndex={0} />
            <SkeletonLinkedInCard withMedia={false} staggerIndex={1} />
            <SkeletonLinkedInCard withMedia={false} staggerIndex={2} />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 7. MY BRAIN (/brain) & 8. COMPANY BRAND DNA (/company)
 * Matches: h-14 header + 232px chapter rail + editorial canvas
 * ========================================================================== */
function ChapterStudioSkeleton({
  title,
  label,
  chapterCount,
  isSquareAvatar = false,
}: {
  title: string;
  label: string;
  chapterCount: number;
  isSquareAvatar?: boolean;
}) {
  return (
    <SkeletonRegion
      label={label}
      className="flex flex-col h-full overflow-hidden relative bg-transparent"
    >
      <WorkspaceHeaderSkeleton
        title={title}
        leftSlot={
          <SkeletonBone
            tone="soft"
            className="hidden sm:block h-3 w-64 rounded"
          />
        }
        rightSlot={
          <>
            <SkeletonBone className="h-8 w-28 rounded-lg" />
            <SkeletonBone tone="cobalt" className="h-8 w-32 rounded-lg" />
          </>
        }
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Inner Chapter Rail (232px) */}
        <aside
          aria-hidden="true"
          className="hidden md:flex w-[232px] shrink-0 border-r border-[#0562EF]/10 bg-white/44 backdrop-blur-md p-4 flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 pb-3.5 border-b border-rule">
              <SkeletonBone
                className={`w-9 h-9 shrink-0 ${
                  isSquareAvatar ? "rounded-lg" : "rounded-full"
                }`}
              />
              <div className="flex-1 space-y-1.5">
                <SkeletonBone tone="strong" className="h-3.5 w-[76%]" />
                <SkeletonBone tone="soft" className="h-2.5 w-[54%]" />
              </div>
            </div>

            <div className="space-y-1.5">
              {Array.from({ length: chapterCount }).map((_, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg ${
                    idx === 0 ? "bg-white/80 border border-[#0562EF]/15" : ""
                  }`}
                >
                  <SkeletonBone
                    tone={idx === 0 ? "cobalt" : "soft"}
                    delayMs={idx * 40}
                    className="w-4 h-3 rounded"
                  />
                  <SkeletonBone
                    tone={idx === 0 ? "strong" : "default"}
                    delayMs={idx * 40}
                    className="h-3 flex-1"
                    style={{ maxWidth: `${64 + ((idx * 13) % 28)}%` }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-rule space-y-2">
            <SkeletonBone tone="soft" className="h-2.5 w-28" />
            <SkeletonBone tone="cobalt" className="h-1.5 w-full rounded-full" />
          </div>
        </aside>

        {/* Right Editorial Canvas */}
        <div className="flex-1 overflow-y-auto px-8 py-7 bg-white/28">
          <div className="max-w-4xl space-y-8">
            {/* Identity Header */}
            <div className="pb-6 border-b border-rule flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <SkeletonBone
                  className={`w-14 h-14 shrink-0 ${
                    isSquareAvatar ? "rounded-xl" : "rounded-full"
                  }`}
                />
                <div className="space-y-2">
                  <SkeletonBone tone="strong" className="h-6 w-52" />
                  <SkeletonBone tone="soft" className="h-3 w-72 max-w-full" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                <SkeletonBone tone="soft" className="h-3 w-24" />
                <SkeletonBone tone="soft" className="h-3 w-24" />
                <SkeletonBone tone="soft" className="h-3 w-20" />
                <SkeletonBone tone="soft" className="h-3 w-20" />
              </div>
            </div>

            {/* 2-Column Editorial Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="space-y-2">
                  <SkeletonBone
                    tone="soft"
                    delayMs={idx * 65}
                    className="h-3 w-28"
                  />
                  <SkeletonBone
                    delayMs={idx * 65}
                    className="h-10 w-full rounded-lg bg-white/80 border border-rule/80"
                  />
                </div>
              ))}
            </div>

            {/* Narrative / DNA Textarea Section */}
            <div className="pt-6 border-t border-rule grid grid-cols-1 md:grid-cols-2 gap-8">
              {[0, 1].map((idx) => (
                <div key={idx} className="space-y-2.5">
                  <SkeletonBone
                    tone="strong"
                    delayMs={180 + idx * 70}
                    className="h-3.5 w-36"
                  />
                  <SkeletonBone
                    tone="soft"
                    delayMs={180 + idx * 70}
                    className="h-28 w-full rounded-xl bg-white/75 border border-rule/80"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function BrainPageSkeleton() {
  return (
    <ChapterStudioSkeleton
      title="My Brain"
      label="Loading My Brain"
      chapterCount={8}
    />
  );
}

export function CompanyPageSkeleton() {
  return (
    <ChapterStudioSkeleton
      title="Company Brand DNA"
      label="Loading Company Brand DNA"
      chapterCount={7}
      isSquareAvatar
    />
  );
}

/* ============================================================================
 * 9. ANALYTICS & MCP (/analytics)
 * Matches: h-14 header + 4-KPI strip + 8/4 reach chart + post metrics rows
 * ========================================================================== */
const BAR_HEIGHTS = [34, 52, 44, 68, 56, 84, 62, 92, 74, 58, 80, 66];

export function AnalyticsPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading LinkedIn analytics"
      className="flex flex-col h-full overflow-hidden bg-transparent"
    >
      <WorkspaceHeaderSkeleton
        title="Analytics & MCP"
        leftSlot={
          <div className="hidden sm:inline-flex items-center gap-1 bg-white/60 p-1 rounded-lg border border-[#0562EF]/12">
            <SkeletonBone tone="cobalt" className="h-6 w-28 rounded-md" />
            <SkeletonBone tone="soft" className="h-6 w-36 rounded-md" />
          </div>
        }
        rightSlot={
          <>
            <SkeletonBone tone="soft" className="h-7 w-28 rounded-lg" />
            <SkeletonBone className="h-8 w-28 rounded-lg" />
          </>
        }
      />

      <div className="flex-1 overflow-y-auto px-8 py-7 bg-white/28">
        <div className="max-w-[1440px] mx-auto space-y-8">
          {/* 4 KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x divide-rule pb-7 border-b border-rule">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`${idx > 0 ? "lg:pl-7" : ""} ${
                  idx < 3 ? "lg:pr-7" : ""
                } space-y-2.5`}
              >
                <SkeletonBone
                  tone="soft"
                  delayMs={idx * 65}
                  className="h-3 w-28"
                />
                <SkeletonBone
                  tone="strong"
                  delayMs={idx * 65}
                  className="h-8 w-24"
                />
                <SkeletonBone
                  tone="soft"
                  delayMs={idx * 65}
                  className="h-3 w-36"
                />
              </div>
            ))}
          </div>

          {/* 8/4 Reach Bar Chart + Insights */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b border-rule">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-end justify-between">
                <div className="space-y-1.5">
                  <SkeletonBone tone="strong" className="h-3.5 w-36" />
                  <SkeletonBone tone="soft" className="h-3 w-72 max-w-full" />
                </div>
                <SkeletonBone tone="soft" className="h-3 w-24" />
              </div>

              <div className="h-48 pt-6 flex items-end gap-2.5 border-b border-rule pb-2">
                {BAR_HEIGHTS.map((pct, idx) => (
                  <div
                    key={idx}
                    className="flex-1 h-full flex flex-col items-center justify-end gap-2"
                  >
                    <SkeletonBone
                      tone={idx === 7 ? "cobalt" : "default"}
                      delayMs={idx * 30}
                      className="w-full max-w-[44px] rounded-t-md rounded-b-none"
                      style={{ height: `${pct}%` }}
                    />
                    <SkeletonBone
                      tone="soft"
                      delayMs={idx * 30}
                      className="h-2.5 w-6"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 lg:border-l lg:border-rule lg:pl-8 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <SkeletonBone tone="strong" className="h-3.5 w-32" />
                <SkeletonTextLines
                  delayMs={120}
                  widths={["w-[92%]", "w-[84%]", "w-[70%]"]}
                  tone="soft"
                />
              </div>
              <div className="space-y-2.5 pt-4 border-t border-rule">
                <SkeletonBone tone="soft" className="h-3 w-full" />
                <SkeletonBone tone="soft" className="h-3 w-5/6" />
                <SkeletonBone
                  tone="cobalt"
                  delayMs={180}
                  className="h-9 w-full rounded-lg mt-2"
                />
              </div>
            </div>
          </div>

          {/* Post Performance Rows */}
          <div className="divide-y divide-rule/80">
            {[0, 1, 2, 3].map((rowIdx) => (
              <div
                key={rowIdx}
                className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
              >
                <div className="sm:col-span-6 space-y-1.5">
                  <SkeletonBone
                    tone="strong"
                    delayMs={rowIdx * 60}
                    className="h-3.5 w-[78%]"
                  />
                  <SkeletonBone
                    tone="soft"
                    delayMs={rowIdx * 60}
                    className="h-2.5 w-40"
                  />
                </div>
                <SkeletonBone
                  delayMs={rowIdx * 60}
                  className="sm:col-span-2 h-4 w-16"
                />
                <SkeletonBone
                  tone="soft"
                  delayMs={rowIdx * 60}
                  className="sm:col-span-2 h-4 w-14"
                />
                <SkeletonBone
                  tone="soft"
                  delayMs={rowIdx * 60}
                  className="sm:col-span-2 h-4 w-20 sm:ml-auto"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 10. PROFILE & ACCOUNT (/profile)
 * Matches: h-14 header + editorial identity strip + 12-col split
 * ========================================================================== */
export function ProfilePageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading profile settings"
      className="flex flex-col h-full bg-transparent text-ink"
    >
      <WorkspaceHeaderSkeleton
        title="Profile & Account"
        leftSlot={
          <SkeletonBone
            tone="soft"
            className="hidden sm:block h-3 w-36 rounded"
          />
        }
        rightSlot={
          <>
            <SkeletonBone tone="cobalt" className="h-8 w-28 rounded-lg" />
            <SkeletonBone className="h-8 w-20 rounded-lg" />
          </>
        }
      />

      <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-7 bg-white/36">
        <div className="max-w-[1440px] mx-auto pb-12">
          {/* Identity Strip */}
          <div className="pb-7 border-b border-rule flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <SkeletonBone className="w-14 h-14 rounded-full shrink-0" />
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <SkeletonBone tone="strong" className="h-7 w-48" />
                  <SkeletonBone className="h-5 w-16 rounded-md" />
                </div>
                <SkeletonBone tone="soft" className="h-3 w-64" />
              </div>
            </div>
            <div className="flex items-center gap-6">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="space-y-1.5">
                  <SkeletonBone
                    tone="soft"
                    delayMs={idx * 55}
                    className="h-2.5 w-16"
                  />
                  <SkeletonBone
                    tone="strong"
                    delayMs={idx * 55}
                    className="h-5 w-12"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 12-Col Form & Summary Split */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 pt-8">
            <div className="xl:col-span-7 space-y-6">
              <SkeletonBone tone="strong" className="h-4 w-36" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="space-y-2">
                    <SkeletonBone
                      tone="soft"
                      delayMs={idx * 60}
                      className="h-3 w-24"
                    />
                    <SkeletonBone
                      delayMs={idx * 60}
                      className="h-10 w-full rounded-lg bg-white/80 border border-rule/80"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <SkeletonBone tone="soft" className="h-3 w-20" />
                <SkeletonBone className="h-24 w-full rounded-lg bg-white/80 border border-rule/80" />
              </div>
            </div>

            <div className="xl:col-span-5 xl:border-l xl:border-rule xl:pl-10 space-y-6">
              <SkeletonBone tone="strong" className="h-4 w-40" />
              <SkeletonBone
                tone="soft"
                delayMs={120}
                className="h-28 w-full rounded-xl bg-white/75 border border-rule/80"
              />
              <SkeletonBone
                tone="soft"
                delayMs={180}
                className="h-36 w-full rounded-xl bg-white/75 border border-rule/80"
              />
            </div>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/* ============================================================================
 * 11. PLANS & BILLING (/plans)
 * Matches: h-14 header + max-w-[1100px] glass pricing card with 3 tier columns
 * ========================================================================== */
export function PlansPageSkeleton() {
  return (
    <SkeletonRegion
      label="Loading plans and billing"
      className="flex flex-col h-full overflow-hidden bg-transparent"
    >
      <WorkspaceHeaderSkeleton
        title="Plans & Billing"
        leftSlot={
          <SkeletonBone
            tone="soft"
            className="hidden sm:block h-3 w-64 rounded"
          />
        }
        rightSlot={<SkeletonBone tone="soft" className="h-3.5 w-32" />}
      />

      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 sm:py-8">
        <div className="max-w-[1100px] mx-auto rounded-[22px] bg-white/78 backdrop-blur-xl border border-white/90 shadow-[0_24px_64px_-28px_rgba(5,98,239,0.18),0_0_0_1px_rgba(5,98,239,0.08)] p-6 sm:p-8 space-y-7">
          <div className="space-y-2.5 max-w-xl">
            <SkeletonBone tone="cobalt" className="h-3 w-28 rounded-full" />
            <SkeletonBone tone="strong" className="h-7 w-72" />
            <SkeletonBone tone="soft" className="h-3.5 w-96 max-w-full" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[0, 1, 2].map((tierIdx) => (
              <div
                key={tierIdx}
                className={`rounded-2xl p-5 border space-y-5 ${
                  tierIdx === 1
                    ? "bg-surface/55 border-[#0562EF]/25"
                    : "bg-white/80 border-rule"
                }`}
              >
                <div className="space-y-2">
                  <SkeletonBone
                    tone={tierIdx === 1 ? "cobalt" : "strong"}
                    delayMs={tierIdx * 90}
                    className="h-4 w-24"
                  />
                  <SkeletonBone
                    tone="strong"
                    delayMs={tierIdx * 90}
                    className="h-9 w-28"
                  />
                  <SkeletonBone
                    tone="soft"
                    delayMs={tierIdx * 90}
                    className="h-3 w-40"
                  />
                </div>
                <SkeletonBone
                  tone={tierIdx === 1 ? "cobalt" : "default"}
                  delayMs={tierIdx * 90}
                  className="h-9 w-full rounded-lg"
                />
                <SkeletonTextLines
                  delayMs={tierIdx * 90}
                  widths={["w-[88%]", "w-[78%]", "w-[84%]", "w-[72%]", "w-[80%]"]}
                  tone="soft"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}
