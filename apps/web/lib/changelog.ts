/**
 * BrandToPost Changelog & App Versioning — Single Source of Truth
 *
 * How to publish a new release drop:
 * 1. Choose the next Semantic Version (`MAJOR.MINOR.PATCH`):
 *    - MAJOR (`2.0.0`): breaking changes or major platform overhauls
 *    - MINOR (`1.1.0`): new features or workflow capabilities
 *    - PATCH (`1.0.1`): bug fixes, polish, and performance improvements
 * 2. Prepend a new `ChangelogRelease` entry at the top of `CHANGELOG_RELEASES`.
 *    `LATEST_RELEASE`, `APP_VERSION`, `APP_VERSION_TAG`, `/changelog`,
 *    `/changelog/rss.xml`, and the workspace sidebar badge all update automatically.
 * 3. Bump `"version"` in `package.json` and `apps/web/package.json` to match.
 * 4. Mirror the release notes in the repo-root `CHANGELOG.md`.
 * 5. Run `pnpm --filter @brandtopost/web test` to verify version lockstep.
 */

export type ChangelogCategory =
  | "added"
  | "improved"
  | "fixed"
  | "announcement";

export type ChangelogArea =
  | "Voice Capture"
  | "Brand DNA"
  | "Content Studio"
  | "Inspiration & Styles"
  | "Calendar & Publishing"
  | "Team & Approvals"
  | "Analytics & MCP"
  | "Platform";

export type ChangelogChannel = "launch" | "major" | "minor" | "patch";

export interface ChangelogChange {
  readonly id: string;
  readonly category: ChangelogCategory;
  readonly area: ChangelogArea;
  readonly title: string;
  readonly description: string;
  readonly highlights?: ReadonlyArray<string>;
}

export interface ChangelogRelease {
  readonly version: string;
  readonly tag: string;
  readonly slug: string;
  readonly date: string;
  readonly displayDate: string;
  readonly channel: ChangelogChannel;
  readonly title: string;
  readonly summary: string;
  readonly heroHighlights: ReadonlyArray<{
    readonly label: string;
    readonly value: string;
  }>;
  readonly changes: ReadonlyArray<ChangelogChange>;
}

export interface ChangelogCategoryMeta {
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export const CHANGELOG_CATEGORY_ORDER: ReadonlyArray<ChangelogCategory> = [
  "added",
  "improved",
  "fixed",
  "announcement",
];

export const CHANGELOG_CATEGORY_META: Readonly<
  Record<ChangelogCategory, ChangelogCategoryMeta>
> = {
  added: {
    label: "New",
    shortLabel: "New",
    description: "New capabilities and workflows added to BrandToPost.",
  },
  improved: {
    label: "Improved",
    shortLabel: "Improved",
    description: "Refinements to speed, quality, ergonomics, and UX.",
  },
  fixed: {
    label: "Fixed",
    shortLabel: "Fixed",
    description: "Bug fixes and reliability improvements.",
  },
  announcement: {
    label: "Milestone",
    shortLabel: "Milestone",
    description: "Major product launches and versioning milestones.",
  },
};

export const CHANGELOG_CHANNEL_LABELS: Readonly<
  Record<ChangelogChannel, string>
> = {
  launch: "Launch Release",
  major: "Major Release",
  minor: "Feature Drop",
  patch: "Patch Update",
};

export const CHANGELOG_RELEASES: ReadonlyArray<ChangelogRelease> = [
  {
    version: "1.0.0",
    tag: "v1.0.0",
    slug: "v1-0-0",
    date: "2026-12-19",
    displayDate: "December 19, 2026",
    channel: "launch",
    title: "The First Drop: Welcome to BrandToPost",
    summary:
      "Introducing BrandToPost v1.0.0 — a complete brand-aware content workspace for founders, consultants, and lean teams. Capture real ideas by voice or note, preserve your Brand DNA, draft LinkedIn posts with visual carousels, coordinate team voices, and ship consistently without starting from a blank page.",
    heroHighlights: [
      { label: "Workspace Studios", value: "10" },
      { label: "Creator Style Profiles", value: "180+" },
      { label: "Release Track", value: "SemVer v1.0.0" },
    ],
    changes: [
      {
        id: "v1-0-0-public-versioning",
        category: "announcement",
        area: "Platform",
        title: "Public Changelog & Semantic Versioning Begins",
        description:
          "We are launching our public release log and official v1.0.0 Semantic Versioning track. Every new feature drop, workflow refinement, and fix ships here so you can follow product velocity at a glance.",
        highlights: [
          "Searchable, filterable release timeline with shareable version permalinks.",
          "Live RSS feed at /changelog/rss.xml for release notifications.",
          "Current app version surfaced right inside the workspace sidebar.",
        ],
      },
      {
        id: "v1-0-0-voice-capture",
        category: "added",
        area: "Voice Capture",
        title: "Voice Capture & Conversational Daily Calls",
        description:
          "Record freestyle thoughts or answer guided interview prompts—customer call stories, contrarian opinions, weekly wins, or 2-minute rambles—and take conversational LiveKit voice calls with prepared post context and full-call transcription.",
        highlights: [
          "Four structured voice interview modes plus zero-script freestyle capture.",
          "Daily conversational phone calls backed by LiveKit voice agents and full transcription.",
          "Direct handoff from raw voice notes into brand-aware post drafts.",
        ],
      },
      {
        id: "v1-0-0-brand-dna",
        category: "added",
        area: "Brand DNA",
        title: "My Brain & Company Brand DNA Studio",
        description:
          "Build a persistent memory of your voice—your story, audience, positioning, tone, proof, and boundaries—paired with optional Company Brand guidelines so every draft sounds unmistakably like you without re-prompting.",
        highlights: [
          "Personal Brain profile storing expertise, opinions, audience context, and voice rules.",
          "Optional Company Brand studio for shared messaging, logos, and brand assets.",
        ],
      },
      {
        id: "v1-0-0-posts-studio",
        category: "added",
        area: "Content Studio",
        title: "Brand-Aware Posts Studio & Visual Post Assembly",
        description:
          "Draft, refine, and format LinkedIn posts with mobile fold previews, single visual plates, and multi-slide PDF carousels while keeping your original source ideas connected and human approval in control.",
        highlights: [
          "Live LinkedIn mobile preview checking hook length above the fold.",
          "Text-only posts, single visual plates, and swipeable multi-slide PDF decks.",
          "Every draft stays editable and requires human review before publishing.",
        ],
      },
      {
        id: "v1-0-0-inspiration-styles",
        category: "added",
        area: "Inspiration & Styles",
        title: "Inspiration Feed, Custom Creator Tracking & Writing Style Cloning",
        description:
          "Browse real high-performing creator posts, track any LinkedIn creator by URL to pull their latest posts into your feed, and pick from 180+ pre-analyzed creator blueprints or fetch any LinkedIn profile on demand to clone their writing style—hook rhythm, paragraph cadence, formatting rules, and signature moves—adapted to your own voice.",
        highlights: [
          "Curated ICP creator post feed with custom topics, swipe-file saves, and outlier signals.",
          "Track up to 30 custom LinkedIn creators by profile URL to fetch their posts with daily outlier sync.",
          "180+ pre-compiled creator style blueprints, plus on-demand writing style fetching and cloning from any LinkedIn profile URL.",
        ],
      },
      {
        id: "v1-0-0-calendar-publishing",
        category: "added",
        area: "Calendar & Publishing",
        title: "Visual Content Calendar & LinkedIn Publishing",
        description:
          "Organize drafts, approved posts, scheduled queues, and published posts in one timezone-aware calendar with LinkedIn account connection and shareable preview and review links.",
        highlights: [
          "Timezone-aware scheduling queue with clear status stages.",
          "Shareable public preview and review links for async feedback before publishing.",
        ],
      },
      {
        id: "v1-0-0-team-voices",
        category: "added",
        area: "Team & Approvals",
        title: "Team Posts & Multi-Voice Collaboration",
        description:
          "Coordinate founder, product, and go-to-market voices under one aligned company story with individual voice profiles, shared idea libraries, and clear review-before-publish workflows.",
      },
      {
        id: "v1-0-0-analytics-mcp",
        category: "added",
        area: "Analytics & MCP",
        title: "Format Performance Analytics & OAuth 2.1 MCP Server",
        description:
          "Compare performance across text posts, single visuals, and multi-slide PDFs, track monthly visual and call quotas, and connect external AI clients directly to your workspace over our OAuth 2.1 Model Context Protocol (/mcp) endpoint.",
      },
      {
        id: "v1-0-0-onboarding-auth",
        category: "added",
        area: "Platform",
        title: "Guided Onboarding, Early-Access Waitlist & Passwordless Auth",
        description:
          "Streamlined onboarding to capture your Brand DNA from day one, passwordless email Magic Link and Google sign-in, interactive workspace simulations on the landing page, and an early-access waitlist.",
      },
    ],
  },
];

export const LATEST_RELEASE: ChangelogRelease = CHANGELOG_RELEASES[0]!;
export const APP_VERSION: string = LATEST_RELEASE.version;
export const APP_VERSION_TAG: string = LATEST_RELEASE.tag;

export function getReleaseBySlug(slug: string): ChangelogRelease | undefined {
  return CHANGELOG_RELEASES.find((release) => release.slug === slug);
}

export function filterReleaseChanges(
  release: ChangelogRelease,
  category: ChangelogCategory | "all",
  query: string
): ReadonlyArray<ChangelogChange> {
  const normalizedQuery = query.trim().toLowerCase();

  return release.changes.filter((change) => {
    if (category !== "all" && change.category !== category) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      change.title,
      change.description,
      change.area,
      CHANGELOG_CATEGORY_META[change.category].label,
      ...(change.highlights ?? []),
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

export function getCategoryCounts(
  releases: ReadonlyArray<ChangelogRelease>
): Record<ChangelogCategory | "all", number> {
  const counts: Record<ChangelogCategory | "all", number> = {
    all: 0,
    added: 0,
    improved: 0,
    fixed: 0,
    announcement: 0,
  };

  for (const release of releases) {
    for (const change of release.changes) {
      counts.all += 1;
      counts[change.category] += 1;
    }
  }

  return counts;
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildChangelogRssXml(siteOrigin: string): string {
  const normalizedOrigin = siteOrigin.replace(/\/+$/, "");
  const channelLink = `${normalizedOrigin}/changelog`;
  const selfLink = `${normalizedOrigin}/changelog/rss.xml`;
  const lastBuildDate = new Date(`${LATEST_RELEASE.date}T00:00:00Z`).toUTCString();

  const itemsXml = CHANGELOG_RELEASES.map((release) => {
    const itemUrl = `${channelLink}#${release.slug}`;
    const pubDate = new Date(`${release.date}T00:00:00Z`).toUTCString();
    const bulletSummary = release.changes
      .map(
        (change) =>
          `[${CHANGELOG_CATEGORY_META[change.category].label}] ${change.title}: ${change.description}`
      )
      .join(" | ");
    const fullDescription = `${release.summary} — ${bulletSummary}`;

    return [
      "    <item>",
      `      <title>${escapeXml(`${release.tag} — ${release.title}`)}</title>`,
      `      <link>${escapeXml(itemUrl)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(itemUrl)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <description>${escapeXml(fullDescription)}</description>`,
      "    </item>",
    ].join("\n");
  }).join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>BrandToPost Changelog</title>",
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <atom:link href="${escapeXml(selfLink)}" rel="self" type="application/rss+xml" />`,
    "    <description>Product releases, new features, improvements, and fixes shipped to BrandToPost.</description>",
    "    <language>en-us</language>",
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    itemsXml,
    "  </channel>",
    "</rss>",
  ].join("\n");
}
