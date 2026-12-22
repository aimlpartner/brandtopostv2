"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SkeletonBone } from "@/app/_components/skeleton";
import {
  AnalyticsPageSkeleton,
  BrainPageSkeleton,
  CalendarPageSkeleton,
  CompanyPageSkeleton,
  InspirationPageSkeleton,
  PlansPageSkeleton,
  PostsPageSkeleton,
  ProfilePageSkeleton,
  StylesPageSkeleton,
  TeamPageSkeleton,
  VoicePageSkeleton,
} from "./workspace-skeletons";

interface NavItemSkeletonDef {
  href: string;
  label: string;
  hasBadge?: boolean;
  icon: ReactNode;
}

interface NavGroupSkeletonDef {
  heading: string;
  items: readonly NavItemSkeletonDef[];
}

const SIDEBAR_GROUPS: readonly NavGroupSkeletonDef[] = [
  {
    heading: "Create",
    items: [
      {
        href: "/posts",
        label: "Posts",
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        ),
      },
      {
        href: "/voice",
        label: "Calling Assistant",
        hasBadge: true,
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
          </svg>
        ),
      },
    ],
  },
  {
    heading: "Research & Voice",
    items: [
      {
        href: "/inspiration",
        label: "Inspiration",
        hasBadge: true,
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M3 3v18h18" />
            <path d="m19 9-5 5-4-4-3 3" />
          </svg>
        ),
      },
      {
        href: "/styles",
        label: "Writing Styles",
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M4 7V4h16v3" />
            <path d="M9 20h6" />
            <path d="M12 4v16" />
          </svg>
        ),
      },
    ],
  },
  {
    heading: "Plan & Ship",
    items: [
      {
        href: "/calendar",
        label: "Calendar",
        hasBadge: true,
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <rect width="18" height="18" x="3" y="4" rx="2" />
            <line x1="16" x2="16" y1="2" y2="6" />
            <line x1="8" x2="8" y1="2" y2="6" />
            <line x1="3" x2="21" y1="10" y2="10" />
          </svg>
        ),
      },
      {
        href: "/team",
        label: "Team Posts",
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        ),
      },
    ],
  },
  {
    heading: "Workspace",
    items: [
      {
        href: "/brain",
        label: "My Brain",
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        ),
      },
      {
        href: "/company",
        label: "Company Brand",
        hasBadge: true,
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
            <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
            <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
          </svg>
        ),
      },
      {
        href: "/analytics",
        label: "Analytics & MCP",
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M12 20V10" />
            <path d="M18 20V4" />
            <path d="M6 20v-4" />
          </svg>
        ),
      },
      {
        href: "/profile",
        label: "Profile",
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="10" r="3" />
            <path d="M7.5 19a5.5 5.5 0 0 1 9 0" />
          </svg>
        ),
      },
    ],
  },
];

function RouteMatchedCanvasSkeleton({ pathname }: { pathname: string }) {
  if (pathname.startsWith("/voice")) return <VoicePageSkeleton />;
  if (pathname.startsWith("/inspiration")) return <InspirationPageSkeleton />;
  if (pathname.startsWith("/styles")) return <StylesPageSkeleton />;
  if (pathname.startsWith("/calendar")) return <CalendarPageSkeleton />;
  if (pathname.startsWith("/team")) return <TeamPageSkeleton />;
  if (pathname.startsWith("/brain")) return <BrainPageSkeleton />;
  if (pathname.startsWith("/company")) return <CompanyPageSkeleton />;
  if (pathname.startsWith("/analytics")) return <AnalyticsPageSkeleton />;
  if (pathname.startsWith("/profile")) return <ProfilePageSkeleton />;
  if (pathname.startsWith("/plans")) return <PlansPageSkeleton />;
  return <PostsPageSkeleton />;
}

/**
 * Full-screen App Shell + route-matched skeleton shown while WorkspaceLayout
 * resolves session & workspace metadata.
 *
 * Follows NN/g & Luke Wroblewski App Shell guidance:
 * - Renders known static frosted-glass navigation chrome immediately
 * - Skeletonizes only dynamic user-specific slots (profile, counts, usage)
 * - Mirrors the exact target route's layout geometry to keep CLS near zero
 */
export function WorkspaceShellSkeleton() {
  const pathname = usePathname() || "/posts";

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="relative z-10 flex-1 flex min-w-0 h-full overflow-hidden">
      {/* Static Frosted-Glass Sidebar Chrome + Dynamic Data Skeletons */}
      <aside
        aria-hidden="true"
        className="relative w-[236px] shrink-0 h-full bg-white/52 backdrop-blur-xl border-r border-[#0562EF]/10 flex flex-col justify-between select-none"
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* User Profile Header Slot (dynamic) */}
          <div className="h-14 px-3.5 border-b border-[#0562EF]/10 flex items-center gap-2.5">
            <SkeletonBone className="w-7 h-7 rounded-full shrink-0" />
            <div className="flex-1 min-w-0 space-y-1.5">
              <SkeletonBone tone="strong" className="h-3 w-[74%]" />
              <SkeletonBone tone="soft" className="h-2.5 w-[58%]" />
            </div>
          </div>

          {/* Primary Action Button (known static CTA geometry) */}
          <div className="px-3 pt-3 pb-2">
            <div className="w-full py-2 px-3 bg-cobalt text-white text-[13px] font-semibold rounded-lg flex items-center justify-center gap-2 shadow-xs">
              <svg
                className="w-3.5 h-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
              <span>New post</span>
            </div>
          </div>

          {/* Known Navigation Groups with Exact Icons & Active Route Anchor */}
          <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.heading}>
                <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {group.heading}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = isActive(item.href);
                    return (
                      <div
                        key={item.href}
                        className={`nav-item pointer-events-none ${
                          active ? "active" : ""
                        }`}
                      >
                        {item.icon}
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.hasBadge ? (
                          <SkeletonBone
                            tone="soft"
                            className="h-3.5 w-7 rounded shrink-0"
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Usage Glass Card (dynamic plan & quotas) */}
        <div className="p-3 border-t border-[#0562EF]/10 space-y-2.5">
          <div className="bg-white/76 backdrop-blur-md border border-white/85 shadow-[0_2px_10px_-4px_rgba(5,98,239,0.08)] rounded-xl p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <SkeletonBone tone="strong" className="h-3 w-24" />
              <SkeletonBone tone="soft" className="h-2.5 w-14" />
            </div>
            <SkeletonBone
              tone="cobalt"
              delayMs={80}
              className="h-1 w-full rounded-full"
            />
            <div className="flex items-center justify-between gap-2">
              <SkeletonBone tone="soft" className="h-2.5 w-16" />
              <SkeletonBone tone="soft" className="h-2.5 w-14" />
            </div>
          </div>

          <div className="flex items-center justify-between px-1">
            <SkeletonBone tone="soft" className="h-2.5 w-16" />
            <SkeletonBone tone="soft" className="h-2.5 w-16" />
          </div>
          <div className="flex items-center justify-between px-1 pt-2 border-t border-rule/60">
            <SkeletonBone tone="soft" className="h-2.5 w-24" />
            <SkeletonBone tone="soft" className="h-2.5 w-14" />
          </div>
        </div>
      </aside>

      {/* Main Content Area — Route-Matched Canvas Skeleton */}
      <div className="relative flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <RouteMatchedCanvasSkeleton pathname={pathname} />
      </div>
    </div>
  );
}
