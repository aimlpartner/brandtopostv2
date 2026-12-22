import {
  SkeletonBone,
  SkeletonRegion,
  SkeletonTextLines,
} from "@/app/_components/skeleton";

const ADMIN_NAV_GROUPS = [
  { heading: "Command", items: ["Overview", "Users & Controls"] },
  { heading: "Economics", items: ["Billing & MRR", "AI Tokens & COGS"] },
  { heading: "Intelligence", items: ["Product Analytics", "Engagement & Nudges"] },
  {
    heading: "Operations & Growth",
    items: ["Ops & Incidents", "Waitlist & Growth", "Flags & Audit Log"],
  },
] as const;

function AdminHeaderSkeleton({
  eyebrow,
  title,
  withRangeToggle = false,
}: {
  eyebrow?: string;
  title?: string;
  withRangeToggle?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className="px-6 py-4 border-b border-rule bg-paper/90 flex flex-wrap items-center justify-between gap-4 shrink-0"
    >
      <div className="space-y-1.5 min-w-0">
        {eyebrow ? (
          <div className="text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-cobalt/80">
            {eyebrow}
          </div>
        ) : (
          <SkeletonBone tone="cobalt" className="h-2.5 w-32 rounded-full" />
        )}
        {title ? (
          <div className="font-display text-lg font-semibold text-ink/85 tracking-tight">
            {title}
          </div>
        ) : (
          <SkeletonBone tone="strong" className="h-5 w-48" />
        )}
        <SkeletonBone tone="soft" className="h-3 w-80 max-w-full" />
      </div>
      {withRangeToggle ? (
        <div className="inline-flex items-center gap-1 bg-surface p-1 rounded-lg border border-rule">
          <SkeletonBone tone="soft" className="h-6 w-9 rounded-md" />
          <SkeletonBone tone="strong" className="h-6 w-9 rounded-md" />
          <SkeletonBone tone="soft" className="h-6 w-9 rounded-md" />
        </div>
      ) : (
        <SkeletonBone className="h-8 w-28 rounded-lg" />
      )}
    </div>
  );
}

export function AdminDashboardSkeleton({
  eyebrow,
  title,
  label = "Loading admin analytics",
  withRangeToggle = true,
}: {
  eyebrow?: string;
  title?: string;
  label?: string;
  withRangeToggle?: boolean;
}) {
  return (
    <SkeletonRegion label={label} className="flex-1 pb-12">
      <AdminHeaderSkeleton
        eyebrow={eyebrow}
        title={title}
        withRangeToggle={withRangeToggle}
      />

      <div aria-hidden="true" className="p-6 space-y-6 max-w-7xl">
        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-rule rounded-xl p-4 space-y-2.5"
            >
              <SkeletonBone
                tone="soft"
                delayMs={idx * 55}
                className="h-2.5 w-28"
              />
              <SkeletonBone
                tone="strong"
                delayMs={idx * 55}
                className="h-7 w-24"
              />
              <SkeletonBone
                tone="soft"
                delayMs={idx * 55}
                className="h-2.5 w-[84%]"
              />
            </div>
          ))}
        </div>

        {/* Health / Summary Strip */}
        <div className="bg-white border border-rule rounded-xl p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="space-y-2">
              <SkeletonBone
                tone="soft"
                delayMs={idx * 35}
                className="h-2.5 w-24"
              />
              <SkeletonBone
                tone="strong"
                delayMs={idx * 35}
                className="h-5 w-12"
              />
            </div>
          ))}
        </div>

        {/* Chart + Breakdown Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-rule rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <SkeletonBone tone="strong" className="h-4 w-44" />
              <SkeletonBone tone="soft" className="h-6 w-28 rounded-md" />
            </div>
            <div className="h-44 flex items-end gap-2 pt-4">
              {[38, 56, 44, 72, 60, 86, 68, 92, 74, 62, 78, 66].map(
                (pct, idx) => (
                  <SkeletonBone
                    key={idx}
                    tone={idx === 7 ? "cobalt" : "default"}
                    delayMs={idx * 25}
                    className="flex-1 rounded-t-md rounded-b-none"
                    style={{ height: `${pct}%` }}
                  />
                )
              )}
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-rule rounded-xl p-5 space-y-4">
            <SkeletonBone tone="strong" className="h-4 w-36" />
            <div className="space-y-3">
              {[0, 1, 2, 3, 4].map((row) => (
                <div
                  key={row}
                  className="flex items-center justify-between gap-3"
                >
                  <SkeletonBone
                    tone="soft"
                    delayMs={row * 50}
                    className="h-3 w-32"
                  />
                  <SkeletonBone
                    delayMs={row * 50}
                    className="h-3 w-14"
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

export function AdminDirectorySkeleton({
  eyebrow,
  title,
  label = "Loading directory",
}: {
  eyebrow?: string;
  title?: string;
  label?: string;
}) {
  return (
    <SkeletonRegion label={label} className="flex-1 pb-12">
      <AdminHeaderSkeleton eyebrow={eyebrow} title={title} />

      <div aria-hidden="true" className="p-6 space-y-5 max-w-7xl">
        {/* Search + Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SkeletonBone className="h-9 w-72 max-w-full rounded-lg bg-white border border-rule" />
          <div className="flex items-center gap-2">
            <SkeletonBone tone="soft" className="h-8 w-24 rounded-lg" />
            <SkeletonBone tone="soft" className="h-8 w-24 rounded-lg" />
          </div>
        </div>

        {/* Structured Table Card */}
        <div className="bg-white border border-rule rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-rule bg-sidebar/60 grid grid-cols-12 gap-3">
            <SkeletonBone tone="soft" className="col-span-4 h-2.5 w-24" />
            <SkeletonBone tone="soft" className="col-span-2 h-2.5 w-16" />
            <SkeletonBone tone="soft" className="col-span-2 h-2.5 w-20" />
            <SkeletonBone tone="soft" className="col-span-2 h-2.5 w-16" />
            <SkeletonBone tone="soft" className="col-span-2 h-2.5 w-14 ml-auto" />
          </div>
          <div className="divide-y divide-rule/70">
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <div
                key={row}
                className="px-4 py-3.5 grid grid-cols-12 gap-3 items-center"
              >
                <div className="col-span-4 space-y-1.5">
                  <SkeletonBone
                    tone="strong"
                    delayMs={row * 40}
                    className="h-3.5 w-[72%]"
                  />
                  <SkeletonBone
                    tone="soft"
                    delayMs={row * 40}
                    className="h-2.5 w-[54%]"
                  />
                </div>
                <SkeletonBone
                  delayMs={row * 40}
                  className="col-span-2 h-5 w-16 rounded-full"
                />
                <SkeletonBone
                  tone="soft"
                  delayMs={row * 40}
                  className="col-span-2 h-3 w-20"
                />
                <SkeletonBone
                  tone="soft"
                  delayMs={row * 40}
                  className="col-span-2 h-3 w-16"
                />
                <SkeletonBone
                  tone="soft"
                  delayMs={row * 40}
                  className="col-span-2 h-7 w-16 rounded-md ml-auto"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function AdminDetailSkeleton() {
  return (
    <SkeletonRegion
      label="Loading workspace 360 profile"
      className="flex-1 pb-12"
    >
      <AdminHeaderSkeleton
        eyebrow="Workspace 360°"
        title="Loading workspace profile"
      />
      <div aria-hidden="true" className="p-6 space-y-6 max-w-7xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-rule rounded-xl p-4 space-y-2.5"
            >
              <SkeletonBone
                tone="soft"
                delayMs={idx * 55}
                className="h-2.5 w-24"
              />
              <SkeletonBone
                tone="strong"
                delayMs={idx * 55}
                className="h-7 w-20"
              />
              <SkeletonBone
                tone="soft"
                delayMs={idx * 55}
                className="h-2.5 w-32"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-rule rounded-xl p-5 space-y-4">
            <SkeletonBone tone="strong" className="h-4 w-40" />
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="py-2.5 border-b border-rule/60 last:border-b-0 space-y-1.5"
              >
                <SkeletonBone delayMs={idx * 50} className="h-3.5 w-[78%]" />
                <SkeletonBone
                  tone="soft"
                  delayMs={idx * 50}
                  className="h-2.5 w-40"
                />
              </div>
            ))}
          </div>
          <div className="lg:col-span-5 bg-white border border-rule rounded-xl p-5 space-y-4">
            <SkeletonBone tone="strong" className="h-4 w-36" />
            <SkeletonTextLines
              delayMs={120}
              widths={["w-[92%]", "w-[80%]", "w-[86%]", "w-[68%]"]}
              tone="soft"
            />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

/**
 * Pure Server Component Admin App Shell skeleton (safe across dynamic /admin/users/[workspaceId]).
 */
export function AdminShellSkeleton() {
  return (
    <div className="flex-1 flex min-w-0 h-full overflow-hidden">
      <aside
        aria-hidden="true"
        className="w-[236px] shrink-0 h-full bg-sidebar border-r border-rule flex flex-col justify-between select-none"
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="h-14 px-3.5 border-b border-rule/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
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
            </div>
            <SkeletonBone tone="soft" className="h-4 w-9 rounded shrink-0" />
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
            {ADMIN_NAV_GROUPS.map((group) => (
              <div key={group.heading}>
                <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {group.heading}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((label) => (
                    <div
                      key={label}
                      className="nav-item pointer-events-none opacity-80"
                    >
                      <SkeletonBone
                        tone="soft"
                        className="w-3.5 h-3.5 rounded shrink-0"
                      />
                      <span className="truncate">{label}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-3 border-t border-rule space-y-2">
          <SkeletonBone tone="strong" className="h-3 w-28" />
          <SkeletonBone tone="soft" className="h-2.5 w-36" />
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <AdminDashboardSkeleton
          eyebrow="Control Plane"
          title="Loading Admin Console"
          label="Loading admin control plane"
        />
      </div>
    </div>
  );
}
