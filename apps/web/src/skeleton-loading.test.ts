import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const APP_DIR = path.resolve(__dirname, "../app");

const WORKSPACE_ROUTES = [
  "posts",
  "voice",
  "inspiration",
  "styles",
  "calendar",
  "team",
  "brain",
  "company",
  "analytics",
  "profile",
  "plans",
] as const;

describe("@brandtopost/web skeleton loading architecture", () => {
  it("defines GPU-composited LTR shimmer and prefers-reduced-motion fallback in globals.css", () => {
    const css = fs.readFileSync(path.join(APP_DIR, "globals.css"), "utf8");
    expect(css).toContain("@keyframes b2pSkeletonWave");
    expect(css).toContain("translate3d(-115%, 0, 0)");
    expect(css).toContain("translate3d(115%, 0, 0)");
    expect(css).toContain(".sk-bone::after");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.sk-bone::after/
    );
  });

  it("renders route-aware WorkspaceShellSkeleton instead of plain-text Loading workspace", () => {
    const layoutSrc = fs.readFileSync(
      path.join(APP_DIR, "(workspace)/layout.tsx"),
      "utf8"
    );
    expect(layoutSrc).toContain("WorkspaceShellSkeleton");
    expect(layoutSrc).not.toContain("Loading workspace");
  });

  it("provides a dedicated loading.tsx and structured Suspense skeleton for every workspace route", () => {
    for (const route of WORKSPACE_ROUTES) {
      const loadingPath = path.join(APP_DIR, "(workspace)", route, "loading.tsx");
      const pagePath = path.join(APP_DIR, "(workspace)", route, "page.tsx");

      expect(fs.existsSync(loadingPath), `${route}/loading.tsx`).toBe(true);
      const pageSrc = fs.readFileSync(pagePath, "utf8");
      expect(pageSrc, `${route}/page.tsx`).toContain("PageSkeleton");
      expect(pageSrc, `${route}/page.tsx`).not.toMatch(/Loading\s+\w+…/);
    }
  });

  it("uses accessible ARIA semantics and avoids Tailwind v4 radius collisions in SkeletonBone", () => {
    const src = fs.readFileSync(
      path.join(APP_DIR, "_components/skeleton.tsx"),
      "utf8"
    );
    expect(src).toContain('role="status"');
    expect(src).toContain('aria-busy="true"');
    expect(src).toContain('aria-hidden="true"');
    expect(src).toContain("hasCustomRadius");
  });

  it("replaces plain-text loading fallbacks across admin, onboarding, and public token pages", () => {
    const checkedFiles = [
      "admin/layout.tsx",
      "admin/page.tsx",
      "admin/users/page.tsx",
      "admin/users/[workspaceId]/page.tsx",
      "admin/billing/page.tsx",
      "admin/ai-usage/page.tsx",
      "admin/engagement/page.tsx",
      "admin/growth/page.tsx",
      "admin/operations/page.tsx",
      "admin/product-analytics/page.tsx",
      "admin/settings/page.tsx",
      "onboarding/page.tsx",
      "p/[token]/page.tsx",
      "r/[token]/page.tsx",
      "v/[token]/page.tsx",
    ];

    for (const relPath of checkedFiles) {
      const src = fs.readFileSync(path.join(APP_DIR, relPath), "utf8");
      expect(src, relPath).toContain("Skeleton");
      expect(src, relPath).not.toMatch(/font-mono text-muted">\s*Loading/i);
    }
  });
});
