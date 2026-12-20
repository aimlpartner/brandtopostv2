import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GET as getChangelogRss } from "../app/changelog/rss.xml/route";
import {
  APP_VERSION,
  APP_VERSION_TAG,
  CHANGELOG_RELEASES,
  LATEST_RELEASE,
  buildChangelogRssXml,
  escapeXml,
  filterReleaseChanges,
  getCategoryCounts,
  getReleaseBySlug,
} from "../lib/changelog";

const SEMVER_REGEX = /^\d+\.\d+\.\d+$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

describe("@brandtopost/web changelog & app versioning", () => {
  it("defines valid SemVer releases starting with the v1.0.0 launch drop", () => {
    expect(CHANGELOG_RELEASES.length).toBeGreaterThanOrEqual(1);
    expect(LATEST_RELEASE.version).toBe("1.0.0");
    expect(LATEST_RELEASE.tag).toBe("v1.0.0");
    expect(LATEST_RELEASE.date).toBe("2026-12-19");
    expect(APP_VERSION).toBe(LATEST_RELEASE.version);
    expect(APP_VERSION_TAG).toBe(LATEST_RELEASE.tag);

    const seenVersions = new Set<string>();
    const seenSlugs = new Set<string>();
    const seenChangeIds = new Set<string>();

    for (const release of CHANGELOG_RELEASES) {
      expect(release.version).toMatch(SEMVER_REGEX);
      expect(release.tag).toBe(`v${release.version}`);
      expect(release.date).toMatch(ISO_DATE_REGEX);
      expect(seenVersions.has(release.version)).toBe(false);
      expect(seenSlugs.has(release.slug)).toBe(false);
      seenVersions.add(release.version);
      seenSlugs.add(release.slug);
      expect(getReleaseBySlug(release.slug)).toBe(release);
      expect(release.changes.length).toBeGreaterThan(0);

      for (const change of release.changes) {
        expect(seenChangeIds.has(change.id)).toBe(false);
        seenChangeIds.add(change.id);
      }
    }
  });

  it("keeps APP_VERSION in lockstep with root and web package.json versions", () => {
    const webPkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8")
    ) as { version: string };
    const rootPkg = JSON.parse(
      readFileSync(new URL("../../../package.json", import.meta.url), "utf8")
    ) as { version: string };

    expect(webPkg.version).toBe(APP_VERSION);
    expect(rootPkg.version).toBe(APP_VERSION);
  });

  it("filters changes by category and case-insensitive search across fields", () => {
    const allChanges = filterReleaseChanges(LATEST_RELEASE, "all", "");
    expect(allChanges.length).toBe(LATEST_RELEASE.changes.length);

    const announcements = filterReleaseChanges(
      LATEST_RELEASE,
      "announcement",
      ""
    );
    expect(announcements.length).toBe(1);
    expect(announcements[0]?.id).toBe("v1-0-0-public-versioning");

    const fixed = filterReleaseChanges(LATEST_RELEASE, "fixed", "");
    expect(fixed.length).toBe(0);

    // Matches area & description case-insensitively
    const mcpMatches = filterReleaseChanges(LATEST_RELEASE, "all", "oAuTh 2.1");
    expect(mcpMatches.map((c) => c.id)).toEqual(["v1-0-0-analytics-mcp"]);

    // Matches inside highlights
    const highlightMatches = filterReleaseChanges(
      LATEST_RELEASE,
      "added",
      "multi-slide PDF decks"
    );
    expect(highlightMatches.map((c) => c.id)).toEqual(["v1-0-0-posts-studio"]);
  });

  it("tallies category counts accurately across releases", () => {
    const counts = getCategoryCounts(CHANGELOG_RELEASES);
    const totalExpected = CHANGELOG_RELEASES.reduce(
      (sum, r) => sum + r.changes.length,
      0
    );

    expect(counts.all).toBe(totalExpected);
    expect(
      counts.added + counts.improved + counts.fixed + counts.announcement
    ).toBe(counts.all);
    expect(counts.added).toBeGreaterThanOrEqual(1);
    expect(counts.announcement).toBeGreaterThanOrEqual(1);
  });

  it("builds valid escaped RSS 2.0 XML and serves it from /changelog/rss.xml", async () => {
    expect(escapeXml(`A & B <tag> "quote" 'single'`)).toBe(
      "A &amp; B &lt;tag&gt; &quot;quote&quot; &apos;single&apos;"
    );

    const xml = buildChangelogRssXml("https://brandtopost.com/");
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain("<title>BrandToPost Changelog</title>");
    expect(xml).toContain("https://brandtopost.com/changelog#v1-0-0");
    expect(xml).toContain("v1.0.0 — The First Drop: Welcome to BrandToPost");

    const response = getChangelogRss();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain(
      "application/rss+xml"
    );
    const body = await response.text();
    expect(body).toContain("<rss version=\"2.0\"");
    expect(body).toContain("#v1-0-0");
  });
});
