# Changelog

All notable changes to **BrandToPost** are documented in this file and published live at `/changelog` (with an RSS feed at `/changelog/rss.xml`).

This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (`MAJOR.MINOR.PATCH`) and follows the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

## How to publish a new release drop

1. Pick the next SemVer version (`MAJOR.MINOR.PATCH`):
   - **MAJOR** (`2.0.0`): Breaking changes or major platform overhauls.
   - **MINOR** (`1.1.0`): New user-facing features or workflow capabilities.
   - **PATCH** (`1.0.1`): Bug fixes, polish, and performance improvements.
2. Bump `"version"` in both `package.json` and `apps/web/package.json`.
3. Prepend a new `ChangelogRelease` entry at the top of `CHANGELOG_RELEASES` in `apps/web/lib/changelog.ts`.
4. Mirror the release notes below in this `CHANGELOG.md`.
5. Run `pnpm --filter @brandtopost/web test` — the changelog test suite verifies that `package.json`, `apps/web/package.json`, and `apps/web/lib/changelog.ts` stay in lockstep.

---

## [1.0.0] - 2026-12-19

### Milestone
- **Public Changelog & Semantic Versioning Begins**: Launched BrandToPost's public release log and `v1.0.0` versioning track so users can follow every feature drop, improvement, and fix as the product evolves.

### Added
- **Voice Capture & Conversational Daily Calls**: Record freestyle thoughts or guided interview prompts (customer call stories, contrarian opinions, weekly wins, or 2-minute rambles), plus conversational LiveKit voice calls with prepared post context and full-call transcription.
- **My Brain & Company Brand DNA Studio**: Persistent personal voice memory (story, audience, positioning, tone, proof, boundaries) paired with optional Company Brand settings (logos, brand assets, shared messaging) applied automatically across drafts.
- **Brand-Aware Posts Studio & Visual Post Assembly**: Draft, refine, and format LinkedIn posts with mobile fold previews, single visual plates, and multi-slide PDF carousels while keeping original source ideas attached and human review in control.
- **Inspiration Feed, Custom Creator Tracking & Writing Style Cloning**: Browse real high-performing creator posts, track up to 30 custom LinkedIn creators by URL to fetch their latest posts into your feed with daily outlier sync, and pick from 180+ pre-analyzed creator blueprints or fetch any LinkedIn profile on demand to clone their writing style—hook rhythm, paragraph cadence, formatting rules, and signature moves—adapted to your own voice.
- **Visual Content Calendar & LinkedIn Publishing**: Plan drafts, approved posts, scheduled queues, and published posts in a timezone-aware calendar with LinkedIn connection and shareable preview/review links.
- **Team Posts & Multi-Voice Collaboration**: Coordinate founder, product, and GTM voices under one aligned company narrative with individual voice profiles, shared ideas, and review-before-publish approvals.
- **Format Performance Analytics & OAuth 2.1 MCP Server**: Compare performance across text, single visuals, and multi-slide PDFs, monitor monthly workspace quotas, and connect external AI clients over our OAuth 2.1 Model Context Protocol (`/mcp`) endpoint.
- **Guided Onboarding, Early-Access Waitlist & Passwordless Auth**: Fast Brand DNA onboarding, Magic Link and Google sign-in, interactive workspace simulations on the landing page, and an early-access waitlist.
