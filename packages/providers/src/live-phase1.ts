import { getEnv, VENDOR_UNIT_COST_MICROS } from "@brandtopost/config";
import {
  AccountAnalyticsDtoSchema,
  ConnectedLinkedInAccountSchema,
  ScrapedPostDtoSchema,
  ScrapedProfileDtoSchema,
  type DomAssetsDto,
  type PublishPdfCmd,
  type PublishPostCmd,
} from "@brandtopost/contracts";
import { recordAiCallMetric } from "@brandtopost/observability";
import { classifyHttpStatus, ProviderError, withTimeoutAndRetry } from "./errors";
import {
  discoverHighValueSiteLinks,
  extractCssAndDomBrandSignals,
  extractSiteMediaCandidates,
  fetchExternalStylesheetsForHtml,
  isCollectionHubPath,
  isSafePublicHttpUrl,
  mergeMultiPageMediaCandidates,
  parseSitemapUrls,
  type CssColorToken,
  type ScreenshotPaletteEntry,
} from "./brand-extract";
import type {
  BrowserRunPort,
  LinkedInScraperPort,
  SocialPublisherPort,
} from "./ports";

export class BundleSocialPublisherAdapter implements SocialPublisherPort {
  private get credentials() {
    const env = getEnv();
    return {
      apiKey: env.BUNDLE_SOCIAL_API_KEY ?? "",
      orgId: env.BUNDLE_SOCIAL_ORG_ID ?? "",
    };
  }

  async createAuthUrl(input: { workspaceId: string; redirectUri: string }) {
    return withTimeoutAndRetry(
      async (signal) => {
        const apiKey = this.credentials.apiKey;
        const teamName = `btp-${input.workspaceId.slice(0, 8)}`;

        // 1. Find existing team for this workspace or create a fresh one
        let teamId = "";
        const listRes = await fetch("https://api.bundle.social/api/v1/team/", {
          headers: { "x-api-key": apiKey },
          signal,
        });
        if (!listRes.ok) {
          const errBody = await listRes.text().catch(() => "");
          throw new ProviderError({
            category: listRes.status === 401 || listRes.status === 403 ? "USER_ACTION_REQUIRED" : "TRANSIENT",
            code: "BUNDLE_SOCIAL_LIST_TEAMS_FAILED",
            message: `bundle.social GET /team failed (${listRes.status}): ${errBody.slice(0, 200)}`,
            retryable: listRes.status >= 500,
          });
        }
        const listJson = (await listRes.json()) as {
          items?: Array<{ id?: string; name?: string }>;
        };
        const existingTeam = listJson.items?.find((t) => t.name === teamName && t.id);
        if (existingTeam?.id) {
          teamId = existingTeam.id;
        } else {
          const createRes = await fetch("https://api.bundle.social/api/v1/team/", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": apiKey,
            },
            body: JSON.stringify({ name: teamName }),
            signal,
          });
          if (!createRes.ok) {
            const errBody = await createRes.text().catch(() => "");
            throw new ProviderError({
              category: createRes.status === 401 || createRes.status === 403 ? "USER_ACTION_REQUIRED" : "PERMANENT",
              code: "BUNDLE_SOCIAL_CREATE_TEAM_FAILED",
              message: `bundle.social POST /team failed (${createRes.status}): ${errBody.slice(0, 200)}`,
              retryable: createRes.status >= 500,
            });
          }
          const createdTeam = (await createRes.json()) as { id?: string };
          if (!createdTeam.id) {
            throw new ProviderError({
              category: "PERMANENT",
              code: "BUNDLE_SOCIAL_INVALID_TEAM_RESPONSE",
              message: "bundle.social POST /team did not return id",
              retryable: false,
            });
          }
          teamId = createdTeam.id;
        }

        // 2. Append teamId to redirectUri and call POST /api/v1/social-account/connect
        //    for direct LinkedIn OAuth (skipping the hosted bundle.social portal intermediate page).
        const sep = input.redirectUri.includes("?") ? "&" : "?";
        const redirectWithTeam = `${input.redirectUri}${sep}teamId=${encodeURIComponent(teamId)}`;

        const connectRes = await fetch(
          "https://api.bundle.social/api/v1/social-account/connect",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": apiKey,
            },
            body: JSON.stringify({
              type: "LINKEDIN",
              teamId,
              redirectUrl: redirectWithTeam,
            }),
            signal,
          }
        );
        if (!connectRes.ok) {
          const errBody = await connectRes.text().catch(() => "");
          throw new ProviderError({
            category: connectRes.status === 401 || connectRes.status === 403 ? "USER_ACTION_REQUIRED" : "PERMANENT",
            code: "BUNDLE_SOCIAL_CONNECT_URL_FAILED",
            message: `bundle.social POST /social-account/connect failed (${connectRes.status}): ${errBody.slice(0, 200)}`,
            retryable: connectRes.status >= 500,
          });
        }
        const json = (await connectRes.json()) as { url?: string };
        if (!json.url) {
          throw new ProviderError({
            category: "PERMANENT",
            code: "BUNDLE_SOCIAL_INVALID_AUTH_RESPONSE",
            message: "bundle.social social-account/connect did not return url",
            retryable: false,
          });
        }
        return { url: json.url, externalTeamId: teamId };
      },
      {
        operationName: "bundle_social_create_auth_url",
        timeoutMs: 12000,
        workspaceId: input.workspaceId,
      }
    );
  }

  async completeAuth(input: { workspaceId: string; externalTeamId: string }) {
    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(
          `https://api.bundle.social/api/v1/team/${encodeURIComponent(input.externalTeamId)}`,
          {
            headers: { "x-api-key": this.credentials.apiKey },
            signal,
          }
        );
        if (!res.ok) {
          throw classifyHttpStatus(res.status, "bundle_social");
        }
        const raw = (await res.json()) as {
          socialAccounts?: Array<{
            id?: string;
            type?: string;
            platform?: string;
            externalId?: string;
            channelId?: string;
            username?: string;
            displayName?: string;
            avatarUrl?: string;
            bio?: string;
            channels?: Array<{
              id?: string;
              name?: string;
              username?: string;
              avatarUrl?: string;
              type?: string;
            }>;
          }>;
        };
        const li = raw.socialAccounts?.find(
          (a) => (a.type ?? a.platform ?? "").toUpperCase() === "LINKEDIN"
        );
        if (!li?.id) {
          throw new ProviderError({
            category: "USER_ACTION_REQUIRED",
            code: "BUNDLE_SOCIAL_NO_LINKEDIN_ACCOUNT",
            message: "No personal LinkedIn profile was connected in bundle.social",
            retryable: false,
          });
        }

        let resolvedChannelId = li.channelId;
        let preferredChannel:
          | {
              id?: string;
              name?: string;
              username?: string;
              avatarUrl?: string;
              type?: string;
            }
          | undefined;

        if (!resolvedChannelId && Array.isArray(li.channels) && li.channels.length > 0) {
          preferredChannel =
            li.channels.find(
              (c) =>
                Boolean(c.id) &&
                !/org|company|organization|page/i.test(
                  `${c.type ?? ""} ${c.id ?? ""}`
                )
            ) ?? li.channels[0];
          if (preferredChannel?.id) {
            resolvedChannelId = preferredChannel.id;
            await fetch(
              "https://api.bundle.social/api/v1/social-account/set-channel",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-api-key": this.credentials.apiKey,
                },
                body: JSON.stringify({
                  type: "LINKEDIN",
                  teamId: input.externalTeamId,
                  channelId: preferredChannel.id,
                }),
                signal,
              }
            ).catch(() => undefined);
          }
        }

        const rawAvatar =
          li.avatarUrl?.trim() || preferredChannel?.avatarUrl?.trim() || "";
        const validAvatar =
          rawAvatar && /^https?:\/\//i.test(rawAvatar) ? rawAvatar : undefined;
        const rawUsername = (
          li.username ??
          preferredChannel?.username ??
          ""
        ).trim();
        const derivedSlug = rawUsername.replace(/^@/, "");
        const resolvedDisplayName =
          (li.displayName ?? preferredChannel?.name ?? "").trim() ||
          "LinkedIn Member";
        return ConnectedLinkedInAccountSchema.parse({
          externalTeamId: input.externalTeamId,
          externalAccountId: li.id,
          linkedinUrn: li.externalId ?? resolvedChannelId,
          linkedinSlug: derivedSlug,
          displayName: resolvedDisplayName,
          headline: li.bio?.trim() || undefined,
          avatarUrl: validAvatar,
        });
      },
      {
        operationName: "bundle_social_complete_auth",
        timeoutMs: 10000,
        workspaceId: input.workspaceId,
      }
    );
  }

  async publishTextOrImage(input: PublishPostCmd, idempotencyKey: string) {
    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch("https://api.bundle.social/api/v1/post", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": this.credentials.apiKey,
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            socialAccountTypes: ["LINKEDIN"],
            socialAccountIds: [input.externalAccountId],
            data: {
              LINKEDIN: {
                text: input.bodyText,
                mediaUrls: input.imageSignedUrl ? [input.imageSignedUrl] : [],
              },
            },
          }),
          signal,
        });
        if (!res.ok) {
          throw classifyHttpStatus(res.status, "bundle_social");
        }
        const json = (await res.json()) as { id: string; url?: string };
        return { externalPostId: json.id, postUrl: json.url };
      },
      {
        operationName: "bundle_social_publish_post",
        timeoutMs: 15000,
      }
    );
  }

  async publishPdfDocument(input: PublishPdfCmd, idempotencyKey: string) {
    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch("https://api.bundle.social/api/v1/post", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": this.credentials.apiKey,
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            socialAccountTypes: ["LINKEDIN"],
            socialAccountIds: [input.externalAccountId],
            data: {
              LINKEDIN: {
                text: input.bodyText,
                documentUrl: input.pdfSignedUrl,
                documentTitle: input.documentTitle,
              },
            },
          }),
          signal,
        });
        if (!res.ok) {
          throw classifyHttpStatus(res.status, "bundle_social");
        }
        const json = (await res.json()) as { id: string; url?: string };
        return { externalPostId: json.id, postUrl: json.url };
      },
      {
        operationName: "bundle_social_publish_pdf",
        timeoutMs: 20000,
      }
    );
  }

  async postFirstComment(
    input: { externalPostId: string; body: string },
    idempotencyKey: string
  ) {
    return withTimeoutAndRetry(
      async (signal) => {
        const res = await fetch(
          `https://api.bundle.social/api/v1/post/${encodeURIComponent(input.externalPostId)}/comment`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": this.credentials.apiKey,
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({ text: input.body }),
            signal,
          }
        );
        if (!res.ok) {
          throw classifyHttpStatus(res.status, "bundle_social");
        }
        const json = (await res.json()) as { id: string };
        return { commentId: json.id };
      },
      {
        operationName: "bundle_social_first_comment",
        timeoutMs: 10000,
      }
    );
  }

  async fetchAccountAnalytics(input: {
    externalAccountId: string;
    externalTeamId?: string;
    days: number;
  }) {
    return withTimeoutAndRetry(
      async (signal) => {
        let teamId = input.externalTeamId?.trim() || "";
        if (!teamId) {
          const listRes = await fetch("https://api.bundle.social/api/v1/team/", {
            headers: { "x-api-key": this.credentials.apiKey },
            signal,
          });
          if (listRes.ok) {
            const listJson = (await listRes.json()) as {
              items?: Array<{ id?: string }>;
            };
            for (const item of listJson.items ?? []) {
              if (!item.id) continue;
              const detRes = await fetch(
                `https://api.bundle.social/api/v1/team/${encodeURIComponent(item.id)}`,
                {
                  headers: { "x-api-key": this.credentials.apiKey },
                  signal,
                }
              );
              if (!detRes.ok) continue;
              const det = (await detRes.json()) as {
                socialAccounts?: Array<{ id?: string }>;
              };
              if (det.socialAccounts?.some((a) => a.id === input.externalAccountId)) {
                teamId = item.id;
                break;
              }
            }
          }
        }

        if (!teamId) {
          throw new ProviderError({
            category: "USER_ACTION_REQUIRED",
            code: "BUNDLE_SOCIAL_TEAM_NOT_FOUND",
            message: "Could not resolve bundle.social team for this LinkedIn account.",
            retryable: false,
          });
        }

        const res = await fetch(
          `https://api.bundle.social/api/v1/analytics/social-account?teamId=${encodeURIComponent(teamId)}&platformType=LINKEDIN`,
          {
            headers: { "x-api-key": this.credentials.apiKey },
            signal,
          }
        );

        if (res.status === 403) {
          const errText = await res.text().catch(() => "");
          throw new ProviderError({
            category: "QUOTA",
            code: "BUNDLE_SOCIAL_ANALYTICS_PLAN_DISABLED",
            message:
              errText.includes("subscription")
                ? "bundle.social analytics API is disabled on the current subscription tier."
                : `bundle.social analytics access forbidden (HTTP 403): ${errText.slice(0, 160)}`,
            retryable: false,
          });
        }

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "bundle_social");
        }

        const raw = (await res.json()) as Record<string, unknown>;
        const directParsed = AccountAnalyticsDtoSchema.safeParse(raw);
        if (directParsed.success) {
          return directParsed.data;
        }

        // Normalize bundle.social social-account analytics items array into AccountAnalyticsDto
        const rawItems = Array.isArray(raw.items)
          ? raw.items
          : Array.isArray(raw.posts)
            ? raw.posts
            : [];
        const todayIso = new Date().toISOString().slice(0, 10);
        const normalizedPosts = rawItems
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
          .map((item, idx) => {
            const rawDate =
              typeof item.snapshotDate === "string"
                ? item.snapshotDate.slice(0, 10)
                : typeof item.createdAt === "string"
                  ? item.createdAt.slice(0, 10)
                  : todayIso;
            const snapshotDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
              ? rawDate
              : todayIso;
            return {
              externalPostId: String(item.externalPostId ?? item.postId ?? item.id ?? `bs_${idx}`),
              snapshotDate,
              impressions: Math.max(0, Math.round(Number(item.impressions ?? item.views ?? 0) || 0)),
              likes: Math.max(0, Math.round(Number(item.likes ?? item.reactions ?? 0) || 0)),
              comments: Math.max(0, Math.round(Number(item.comments ?? 0) || 0)),
              reposts: Math.max(0, Math.round(Number(item.reposts ?? item.shares ?? 0) || 0)),
              profileVisits: Math.max(0, Math.round(Number(item.profileVisits ?? 0) || 0)),
            };
          });

        return AccountAnalyticsDtoSchema.parse({
          externalAccountId: input.externalAccountId,
          days: input.days,
          totalImpressions: normalizedPosts.reduce((s, p) => s + p.impressions, 0),
          totalLikes: normalizedPosts.reduce((s, p) => s + p.likes, 0),
          totalComments: normalizedPosts.reduce((s, p) => s + p.comments, 0),
          totalReposts: normalizedPosts.reduce((s, p) => s + p.reposts, 0),
          posts: normalizedPosts,
        });
      },
      {
        operationName: "bundle_social_analytics",
        timeoutMs: 12000,
        maxRetries: 0,
      }
    );
  }
}

function decodeBasicHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, names: string[]): string | undefined {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const nameMatch = tag.match(/\b(?:name|property)\s*=\s*["']([^"']+)["']/i);
    const key = nameMatch?.[1]?.trim().toLowerCase();
    if (!key || !names.includes(key)) continue;
    const contentMatch = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
    const val = contentMatch?.[1] ? decodeBasicHtmlEntities(contentMatch[1]) : "";
    if (val) return val;
  }
  return undefined;
}

function extractHtmlDomSummary(html: string, pageUrl: string): {
  title: string;
  description?: string;
  readableText: string;
  detectedFonts: string[];
  detectedHexColors: string[];
  logoCandidates: Array<{
    url: string;
    format: "svg" | "png" | "webp" | "unknown";
    altText?: string;
  }>;
  mediaCandidates: Array<{
    url: string;
    altText?: string;
    kind: "photo" | "og_image" | "video_poster" | "background";
    width?: number;
    height?: number;
  }>;
} {
  let hostname = pageUrl;
  try {
    hostname = new URL(pageUrl).hostname.replace(/^www\./i, "");
  } catch {
    // Keep raw URL
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title =
    (titleMatch?.[1] ? decodeBasicHtmlEntities(titleMatch[1]) : "") ||
    extractMetaContent(html, ["og:site_name", "og:title"]) ||
    hostname;

  const description = extractMetaContent(html, [
    "description",
    "og:description",
    "twitter:description",
  ]);

  const basicSignals = extractCssAndDomBrandSignals({
    html,
    pageUrl,
    externalStylesheets: [],
  });

  const logoCandidates: Array<{
    url: string;
    format: "svg" | "png" | "webp" | "unknown";
    altText?: string;
  }> = [];
  const seenLogoUrls = new Set<string>();

  const pushCandidate = (rawSrc: string | undefined, altText?: string) => {
    if (!rawSrc || rawSrc.startsWith("data:")) return;
    try {
      const resolved = new URL(rawSrc, pageUrl).toString();
      if (!/^https?:\/\//i.test(resolved) || seenLogoUrls.has(resolved)) return;
      const lower = resolved.toLowerCase();
      // Skip known partner/client logo showcase strips
      if (/\/(templates|clients|partners|press|customers)\//i.test(lower)) {
        return;
      }
      seenLogoUrls.add(resolved);
      const format: "svg" | "png" | "webp" | "unknown" = lower.includes(".svg")
        ? "svg"
        : lower.includes(".png")
          ? "png"
          : lower.includes(".webp")
            ? "webp"
            : "unknown";
      logoCandidates.push({
        url: resolved,
        format,
        ...(altText ? { altText } : {}),
      });
    } catch {
      // Ignore malformed candidate URL
    }
  };

  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  // 1. Prefer SVG favicons (e.g. /favicon.svg)
  for (const tag of linkTags) {
    if (logoCandidates.length >= 6) break;
    if (!/\brel\s*=\s*["'][^"']*icon[^"']*["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (
      /image\/svg\+xml/i.test(tag) ||
      (hrefMatch?.[1] && /\.svg(\?|$)/i.test(hrefMatch[1]))
    ) {
      pushCandidate(hrefMatch?.[1], `${title} SVG icon`);
    }
  }

  // 2. Next prefer apple-touch-icon high-res PNG brand mark
  for (const tag of linkTags) {
    if (logoCandidates.length >= 6) break;
    if (!/\brel\s*=\s*["'][^"']*apple-touch-icon[^"']*["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    pushCandidate(hrefMatch?.[1], `${title} app icon`);
  }

  // 3. Header/Nav brand logo <img> tags (non-lazy)
  const headerNavHtml = (
    html.match(/<(?:header|nav)\b[\s\S]*?<\/(?:header|nav)>/gi) ?? []
  ).join(" ");
  const headerImgs = headerNavHtml.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of headerImgs) {
    if (logoCandidates.length >= 6) break;
    if (/loading\s*=\s*["']lazy["']/i.test(tag)) continue;
    const srcMatch = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const altMatch = tag.match(/\balt\s*=\s*["']([^"']*)["']/i);
    if (
      /logo|brand|mark/i.test(tag) ||
      /logo|brand/i.test(srcMatch?.[1] ?? "") ||
      headerImgs.length <= 2
    ) {
      pushCandidate(
        srcMatch?.[1],
        altMatch?.[1] ? decodeBasicHtmlEntities(altMatch[1]) : `${title} header logo`
      );
    }
  }

  // 4. Other <link rel="icon"> / shortcut icon
  for (const tag of linkTags) {
    if (logoCandidates.length >= 6) break;
    if (!/\brel\s*=\s*["'][^"']*icon[^"']*["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    pushCandidate(hrefMatch?.[1], "Site icon");
  }

  // 5. Remaining non-lazy brand/logo <img> tags on the page
  const imgTags = html.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of imgTags) {
    if (logoCandidates.length >= 6) break;
    if (/loading\s*=\s*["']lazy["']/i.test(tag)) continue;
    if (!/logo|brand|mark/i.test(tag)) continue;
    const srcMatch = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const altMatch = tag.match(/\balt\s*=\s*["']([^"']*)["']/i);
    pushCandidate(
      srcMatch?.[1],
      altMatch?.[1] ? decodeBasicHtmlEntities(altMatch[1]) : undefined
    );
  }

  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const bodyText = decodeBasicHtmlEntities(stripped).slice(0, 5000);

  const mediaCandidates = extractSiteMediaCandidates({
    html,
    pageUrl,
    excludeUrls: logoCandidates.map((c) => c.url),
    maxItems: 16,
  });

  const readableParts = [
    `# ${title}`,
    description ? `Description: ${description}` : "",
    bodyText,
  ].filter(Boolean);

  return {
    title,
    description,
    readableText: readableParts.join("\n\n").slice(0, 6000),
    detectedFonts: basicSignals.detectedFonts,
    detectedHexColors: basicSignals.detectedHexColors,
    logoCandidates,
    mediaCandidates,
  };
}

async function enrichHtmlDomSummaryWithCssAndPixels(
  html: string,
  pageUrl: string,
  screenshotPng?: Buffer
): Promise<{
  title: string;
  description?: string;
  readableText: string;
  detectedFonts: string[];
  displayFontCandidates: string[];
  bodyFontCandidates: string[];
  fontStylesheetUrls: string[];
  fontFaceCss: string;
  cssColorTokens: CssColorToken[];
  screenshotPalette: ScreenshotPaletteEntry[];
  detectedHexColors: string[];
  logoCandidates: Array<{
    url: string;
    format: "svg" | "png" | "webp" | "unknown";
    altText?: string;
  }>;
  mediaCandidates: Array<{
    url: string;
    altText?: string;
    kind: "photo" | "og_image" | "video_poster" | "background";
    width?: number;
    height?: number;
  }>;
}> {
  const base = extractHtmlDomSummary(html, pageUrl);
  const externalStylesheets = await fetchExternalStylesheetsForHtml(html, pageUrl);
  const rich = extractCssAndDomBrandSignals({
    html,
    pageUrl,
    externalStylesheets,
    screenshotPng,
  });
  return {
    title: base.title,
    description: base.description,
    readableText: base.readableText,
    detectedFonts: rich.detectedFonts,
    displayFontCandidates: rich.displayFontCandidates,
    bodyFontCandidates: rich.bodyFontCandidates,
    fontStylesheetUrls: rich.fontStylesheetUrls,
    fontFaceCss: rich.fontFaceCss,
    cssColorTokens: rich.cssColorTokens,
    screenshotPalette: rich.screenshotPalette,
    detectedHexColors: rich.detectedHexColors,
    logoCandidates: base.logoCandidates,
    mediaCandidates: base.mediaCandidates,
  };
}

async function fetchDirectHtmlSummary(url: string): Promise<{
  title: string;
  description?: string;
  readableText: string;
  detectedFonts: string[];
  displayFontCandidates: string[];
  bodyFontCandidates: string[];
  fontStylesheetUrls: string[];
  fontFaceCss: string;
  cssColorTokens: CssColorToken[];
  screenshotPalette: ScreenshotPaletteEntry[];
  detectedHexColors: string[];
  logoCandidates: Array<{
    url: string;
    format: "svg" | "png" | "webp" | "unknown";
    altText?: string;
  }>;
  mediaCandidates: Array<{
    url: string;
    altText?: string;
    kind: "photo" | "og_image" | "video_poster" | "background";
    width?: number;
    height?: number;
    sourcePageUrl?: string;
  }>;
  rawHtml?: string;
} | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    if (!html || html.length < 40) return null;
    const enriched = await enrichHtmlDomSummaryWithCssAndPixels(html, url);
    return { ...enriched, rawHtml: html };
  } catch {
    return null;
  }
}

async function fetchSafeHtmlDocument(
  rawUrl: string,
  timeoutMs = 5000
): Promise<{ html: string; finalUrl: string } | null> {
  let currentUrl = rawUrl.trim();
  if (!isSafePublicHttpUrl(currentUrl)) return null;

  for (let hop = 0; hop <= 2; hop += 1) {
    try {
      const res = await fetch(currentUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc || hop === 2) return null;
        let nextUrl: string;
        try {
          nextUrl = new URL(loc, currentUrl).toString();
        } catch {
          return null;
        }
        if (!isSafePublicHttpUrl(nextUrl)) return null;
        currentUrl = nextUrl;
        continue;
      }

      if (!res.ok) return null;
      const ct = (res.headers.get("content-type") ?? "").toLowerCase();
      if (ct && !ct.includes("text/html") && !ct.includes("application/xhtml")) {
        return null;
      }
      const html = await res.text();
      if (!html || html.length < 40 || html.length > 1_500_000) {
        return null;
      }
      return { html, finalUrl: currentUrl };
    } catch {
      return null;
    }
  }
  return null;
}

export async function crawlAdditionalHighValuePages(input: {
  rootUrl: string;
  rootHtml: string;
  rootLogoUrls?: string[];
  maxTotalPages: number;
  timeoutBudgetMs?: number;
}): Promise<{
  extraPages: Array<{ url: string; title?: string; markdown: string }>;
  extraMediaCandidates: Array<{
    url: string;
    altText?: string;
    kind: "photo" | "og_image" | "video_poster" | "background";
    width?: number;
    height?: number;
    sourcePageUrl?: string;
  }>;
}> {
  const cappedTotal = Math.max(1, Math.min(input.maxTotalPages, 12));
  if (cappedTotal <= 1 || !input.rootHtml) {
    return { extraPages: [], extraMediaCandidates: [] };
  }

  const deadlineMs = Date.now() + (input.timeoutBudgetMs ?? 16_000);
  const targetExtras = cappedTotal - 1;
  const excludeLogos = new Set(input.rootLogoUrls ?? []);

  let sitemapUrls: string[] = [];
  const initialLinks = discoverHighValueSiteLinks({
    html: input.rootHtml,
    pageUrl: input.rootUrl,
    maxLinks: 24,
  });
  const substantiveCount = initialLinks.filter((l) => l.score > 10).length;

  if (substantiveCount < 3 && Date.now() + 3500 < deadlineMs) {
    try {
      const origin = new URL(input.rootUrl).origin;
      const smUrl = `${origin}/sitemap.xml`;
      if (isSafePublicHttpUrl(smUrl)) {
        const smRes = await fetch(smUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)" },
          signal: AbortSignal.timeout(3000),
        });
        if (smRes.ok) {
          const xml = await smRes.text();
          sitemapUrls = parseSitemapUrls(xml, input.rootUrl).slice(0, 40);
        }
      }
    } catch {
      // ignore sitemap errors
    }
  }

  const hop1Ranked = discoverHighValueSiteLinks({
    html: input.rootHtml,
    pageUrl: input.rootUrl,
    sitemapUrls,
    maxLinks: 20,
  });

  const visitedUrls = new Set<string>([input.rootUrl]);
  const extraPages: Array<{ url: string; title?: string; markdown: string }> = [];
  const mediaLists: Array<
    Array<{
      url: string;
      altText?: string;
      kind: "photo" | "og_image" | "video_poster" | "background";
      width?: number;
      height?: number;
      sourcePageUrl?: string;
    }>
  > = [];
  const hubHtmls: Array<{ html: string; url: string }> = [];

  const fetchBatch = async (urls: string[], perPageTimeoutMs: number) => {
    const concurrency = 4;
    for (
      let i = 0;
      i < urls.length && extraPages.length < targetExtras && Date.now() < deadlineMs;
      i += concurrency
    ) {
      const remaining = targetExtras - extraPages.length;
      const chunk = urls.slice(i, i + Math.min(concurrency, remaining));
      const fetched = await Promise.all(
        chunk.map(async (u) => {
          visitedUrls.add(u);
          const doc = await fetchSafeHtmlDocument(
            u,
            Math.min(perPageTimeoutMs, Math.max(1500, deadlineMs - Date.now()))
          );
          return doc ? { requestedUrl: u, ...doc } : null;
        })
      );

      for (const item of fetched) {
        if (!item) continue;
        visitedUrls.add(item.finalUrl);
        const dom = extractHtmlDomSummary(item.html, item.finalUrl);
        for (const logo of dom.logoCandidates) excludeLogos.add(logo.url);

        const pageMedia = extractSiteMediaCandidates({
          html: item.html,
          pageUrl: item.finalUrl,
          excludeUrls: Array.from(excludeLogos),
          maxItems: 16,
        });
        mediaLists.push(pageMedia);

        if (dom.readableText.trim().length > 0 || pageMedia.length > 0) {
          extraPages.push({
            url: item.finalUrl,
            title: dom.title,
            markdown: dom.readableText,
          });
        }

        try {
          const p = new URL(item.finalUrl);
          if (isCollectionHubPath(p.pathname)) {
            hubHtmls.push({ html: item.html, url: item.finalUrl });
          }
        } catch {
          // ignore
        }
      }
    }
  };

  // Hop 1: Fetch top homepage links (reserving room for Hop 2 project/case-study pages when hubs exist)
  const hop1Urls = hop1Ranked
    .slice(0, Math.min(targetExtras, 6))
    .map((l) => l.url);
  await fetchBatch(hop1Urls, 5000);

  // Hop 2: Drill one level into collection hubs (/work, /projects, /case-studies, /products, etc.)
  if (
    extraPages.length < targetExtras &&
    hubHtmls.length > 0 &&
    deadlineMs - Date.now() > 3500
  ) {
    const hop2ByUrl = new Map<string, number>();
    for (const hub of hubHtmls) {
      const childLinks = discoverHighValueSiteLinks({
        html: hub.html,
        pageUrl: hub.url,
        excludeUrls: Array.from(visitedUrls),
        maxLinks: 12,
      });
      for (const link of childLinks) {
        if (visitedUrls.has(link.url)) continue;
        const prevScore = hop2ByUrl.get(link.url);
        if (prevScore === undefined || link.score > prevScore) {
          hop2ByUrl.set(link.url, link.score);
        }
      }
    }
    const hop2Urls = Array.from(hop2ByUrl.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, targetExtras - extraPages.length)
      .map(([u]) => u);

    if (hop2Urls.length > 0) {
      await fetchBatch(hop2Urls, 4500);
    }
  }

  return {
    extraPages,
    extraMediaCandidates: mergeMultiPageMediaCandidates(mediaLists, 32),
  };
}

export class CloudflareBrowserRunAdapter implements BrowserRunPort {
  private get cfBaseUrl(): string {
    const env = getEnv();
    return `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/browser-rendering`;
  }

  private get cfHeaders(): Record<string, string> {
    const env = getEnv();
    return {
      Authorization: `Bearer ${env.CLOUDFLARE_BROWSER_RUN_API_TOKEN ?? ""}`,
      "Content-Type": "application/json",
    };
  }

  async renderHtmlToPng(
    html: string,
    viewport: { width: number; height: number; deviceScaleFactor: number }
  ): Promise<Buffer> {
    const startedAt = Date.now();
    try {
      const buf = await withTimeoutAndRetry(
        async (signal) => {
          const res = await fetch(`${this.cfBaseUrl}/screenshot`, {
            method: "POST",
            headers: this.cfHeaders,
            body: JSON.stringify({
              html,
              viewport,
              gotoOptions: { waitUntil: "networkidle0" },
            }),
            signal,
          });
          if (!res.ok) {
            throw classifyHttpStatus(res.status, "cloudflare_browser_run");
          }
          const ab = await res.arrayBuffer();
          return Buffer.from(ab);
        },
        {
          operationName: "cf_browser_screenshot_html",
          timeoutMs: 20000,
        }
      );
      recordAiCallMetric({
        task: "cf_browser_render",
        model: "cloudflare-browser-screenshot",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: VENDOR_UNIT_COST_MICROS.cfBrowserRender,
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return buf;
    } catch (err) {
      recordAiCallMetric({
        task: "cf_browser_render",
        model: "cloudflare-browser-screenshot",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "CF_RENDER_ERROR",
      });
      throw err;
    }
  }

  async renderHtmlToPdf(
    html: string,
    pageSize: { widthPx: number; heightPx: number }
  ): Promise<Buffer> {
    const startedAt = Date.now();
    try {
      const buf = await withTimeoutAndRetry(
        async (signal) => {
          const res = await fetch(`${this.cfBaseUrl}/pdf`, {
            method: "POST",
            headers: this.cfHeaders,
            body: JSON.stringify({
              html,
              pdfOptions: {
                width: `${pageSize.widthPx}px`,
                height: `${pageSize.heightPx}px`,
                printBackground: true,
                preferCSSPageSize: true,
              },
              gotoOptions: { waitUntil: "networkidle0" },
            }),
            signal,
          });
          if (!res.ok) {
            throw classifyHttpStatus(res.status, "cloudflare_browser_run");
          }
          const ab = await res.arrayBuffer();
          return Buffer.from(ab);
        },
        {
          operationName: "cf_browser_pdf",
          timeoutMs: 25000,
        }
      );
      recordAiCallMetric({
        task: "cf_browser_render",
        model: "cloudflare-browser-pdf",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: VENDOR_UNIT_COST_MICROS.cfBrowserRender,
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return buf;
    } catch (err) {
      recordAiCallMetric({
        task: "cf_browser_render",
        model: "cloudflare-browser-pdf",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "CF_PDF_ERROR",
      });
      throw err;
    }
  }

  private async crawlViaFirecrawlFallback(
    url: string,
    maxPages: number,
    screenshotPng: Buffer
  ): Promise<{
    pages: Array<{ url: string; title?: string; markdown: string }>;
    screenshotPng: Buffer;
    domAssets: DomAssetsDto;
  }> {
    const env = getEnv();
    if (!env.FIRECRAWL_API_KEY) {
      throw new ProviderError({
        category: "TRANSIENT",
        code: "CRAWL_BLOCKED_NO_FIRECRAWL_KEY",
        message: "Cloudflare /snapshot failed and FIRECRAWL_API_KEY fallback is not configured",
        retryable: false,
      });
    }

    const res = await fetch("https://api.firecrawl.dev/v1/scrape", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.FIRECRAWL_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url,
        formats: ["markdown"],
      }),
    });

    if (!res.ok) {
      throw classifyHttpStatus(res.status, "firecrawl_fallback");
    }

    const [body, directSummary] = await Promise.all([
      res.json() as Promise<{
        data?: { markdown?: string; metadata?: { title?: string; description?: string } };
      }>,
      fetchDirectHtmlSummary(url),
    ]);

    const extra =
      maxPages > 1 && directSummary?.rawHtml
        ? await crawlAdditionalHighValuePages({
            rootUrl: url,
            rootHtml: directSummary.rawHtml,
            rootLogoUrls: directSummary.logoCandidates.map((c) => c.url),
            maxTotalPages: maxPages,
          })
        : { extraPages: [], extraMediaCandidates: [] };

    const mergedMedia = mergeMultiPageMediaCandidates(
      [directSummary?.mediaCandidates ?? [], extra.extraMediaCandidates],
      32
    );

    return {
      pages: [
        {
          url,
          title: directSummary?.title ?? body.data?.metadata?.title,
          markdown: body.data?.markdown || directSummary?.readableText || "",
        },
        ...extra.extraPages,
      ].slice(0, maxPages),
      screenshotPng,
      domAssets: {
        title: directSummary?.title ?? body.data?.metadata?.title ?? url,
        description: directSummary?.description ?? body.data?.metadata?.description,
        detectedFonts: directSummary?.detectedFonts ?? [],
        detectedHexColors: directSummary?.detectedHexColors ?? [],
        logoCandidates: directSummary?.logoCandidates ?? [],
        mediaCandidates: mergedMedia,
        displayFontCandidates: directSummary?.displayFontCandidates ?? [],
        bodyFontCandidates: directSummary?.bodyFontCandidates ?? [],
        fontStylesheetUrls: directSummary?.fontStylesheetUrls ?? [],
        fontFaceCss: directSummary?.fontFaceCss ?? "",
        cssColorTokens: directSummary?.cssColorTokens ?? [],
        screenshotPalette: directSummary?.screenshotPalette ?? [],
      },
    };
  }

  async crawlSite(url: string, maxPages: number) {
    const startedAt = Date.now();
    const emptyPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64"
    );

    try {
      const crawled = await withTimeoutAndRetry(
      async (signal) => {
        // Use single-call /snapshot to fetch BOTH rendered HTML and screenshot in one browser session,
        // avoiding Cloudflare Free-tier burst 429 rate limits caused by parallel /screenshot + /markdown calls.
        const snapshotRes = await fetch(`${this.cfBaseUrl}/snapshot`, {
          method: "POST",
          headers: this.cfHeaders,
          body: JSON.stringify({
            url,
            viewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
            gotoOptions: { waitUntil: "networkidle2" },
          }),
          signal,
        });

        if (snapshotRes.ok) {
          const snapPayload = (await snapshotRes.json()) as {
            result?: { content?: string; screenshot?: string };
          };
          const html = snapPayload.result?.content ?? "";
          const screenshotB64 = snapPayload.result?.screenshot ?? "";
          const screenshotPng =
            screenshotB64.length > 0
              ? Buffer.from(screenshotB64, "base64")
              : emptyPng;
          const summary = await enrichHtmlDomSummaryWithCssAndPixels(
            html,
            url,
            screenshotPng
          );
          const extra =
            maxPages > 1
              ? await crawlAdditionalHighValuePages({
                  rootUrl: url,
                  rootHtml: html,
                  rootLogoUrls: summary.logoCandidates.map((c) => c.url),
                  maxTotalPages: maxPages,
                })
              : { extraPages: [], extraMediaCandidates: [] };

          const mergedMedia = mergeMultiPageMediaCandidates(
            [summary.mediaCandidates, extra.extraMediaCandidates],
            32
          );

          return {
            pages: [
              { url, title: summary.title, markdown: summary.readableText },
              ...extra.extraPages,
            ].slice(0, maxPages),
            screenshotPng,
            domAssets: {
              title: summary.title,
              description: summary.description,
              detectedFonts: summary.detectedFonts,
              detectedHexColors: summary.detectedHexColors,
              logoCandidates: summary.logoCandidates,
              mediaCandidates: mergedMedia,
              displayFontCandidates: summary.displayFontCandidates,
              bodyFontCandidates: summary.bodyFontCandidates,
              fontStylesheetUrls: summary.fontStylesheetUrls,
              fontFaceCss: summary.fontFaceCss,
              cssColorTokens: summary.cssColorTokens,
              screenshotPalette: summary.screenshotPalette,
            },
          };
        }

        // Fallback to single-call /markdown if /snapshot returned an error
        const [markdownRes, directSummary] = await Promise.all([
          fetch(`${this.cfBaseUrl}/markdown`, {
            method: "POST",
            headers: this.cfHeaders,
            body: JSON.stringify({ url }),
            signal,
          }),
          fetchDirectHtmlSummary(url),
        ]);

        if (!markdownRes.ok) {
          throw classifyHttpStatus(markdownRes.status, "cloudflare_crawl");
        }

        const mdPayload = (await markdownRes.json()) as { result?: string };
        const markdown = mdPayload.result || directSummary?.readableText || "";
        const titleFromMd = markdown.match(/title:\s*"([^"]+)"/i)?.[1];
        const descFromMd = markdown.match(/description:\s*"([^"]+)"/i)?.[1];
        const extra =
          maxPages > 1 && directSummary?.rawHtml
            ? await crawlAdditionalHighValuePages({
                rootUrl: url,
                rootHtml: directSummary.rawHtml,
                rootLogoUrls: directSummary.logoCandidates.map((c) => c.url),
                maxTotalPages: maxPages,
              })
            : { extraPages: [], extraMediaCandidates: [] };
        const mergedMedia = mergeMultiPageMediaCandidates(
          [directSummary?.mediaCandidates ?? [], extra.extraMediaCandidates],
          32
        );

        return {
          pages: [
            {
              url,
              title: directSummary?.title ?? titleFromMd,
              markdown,
            },
            ...extra.extraPages,
          ].slice(0, maxPages),
          screenshotPng: emptyPng,
          domAssets: {
            title: directSummary?.title ?? titleFromMd ?? new URL(url).hostname,
            description: directSummary?.description ?? descFromMd,
            detectedFonts: directSummary?.detectedFonts ?? [],
            detectedHexColors: directSummary?.detectedHexColors ?? [],
            logoCandidates: directSummary?.logoCandidates ?? [],
            mediaCandidates: mergedMedia,
            displayFontCandidates: directSummary?.displayFontCandidates ?? [],
            bodyFontCandidates: directSummary?.bodyFontCandidates ?? [],
            fontStylesheetUrls: directSummary?.fontStylesheetUrls ?? [],
            fontFaceCss: directSummary?.fontFaceCss ?? "",
            cssColorTokens: directSummary?.cssColorTokens ?? [],
            screenshotPalette: directSummary?.screenshotPalette ?? [],
          },
        };
      },
      {
        operationName: "cf_browser_crawl_site",
        timeoutMs: 45000,
        maxRetries: 1,
        fallback: () => this.crawlViaFirecrawlFallback(url, maxPages, emptyPng),
      }
    );
      recordAiCallMetric({
        task: "cf_browser_crawl",
        model: "cloudflare-browser-crawl",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: VENDOR_UNIT_COST_MICROS.cfBrowserCrawl,
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return crawled;
    } catch (err) {
      recordAiCallMetric({
        task: "cf_browser_crawl",
        model: "cloudflare-browser-crawl",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "CF_CRAWL_ERROR",
      });
      throw err;
    }
  }
}

export interface RawApifyLinkedInPostItem {
  type?: string;
  images?: string[];
  isActivity?: boolean;
  rootShare?: boolean | Record<string, unknown>;
  resharedPost?: unknown;
  urn?: string;
  url?: string;
  text?: string;
  numLikes?: number;
  numComments?: number;
  numShares?: number;
  postedAtISO?: string;
  author?: {
    firstName?: string;
    lastName?: string;
    occupation?: string;
    publicId?: string;
    picture?: string;
  };
  authorProfileId?: string;
  authorName?: string;
  authorHeadline?: string;
  authorProfilePicture?: string;
  authorProfileUrl?: string;
  authorFollowersCount?: number;
  inputUrl?: string;
}

export function isOriginalCreatorPostItem(
  item: RawApifyLinkedInPostItem,
  expectedSlug: string
): boolean {
  if (!item.text || item.text.trim().length < 20) {
    return false;
  }
  if (item.isActivity === true) {
    return false;
  }
  if (item.rootShare === false || (item.rootShare && typeof item.rootShare === "object")) {
    return false;
  }
  if (item.resharedPost) {
    return false;
  }

  const normalizedExpected = decodeURIComponent(expectedSlug).trim().toLowerCase();
  const rawAuthorSlug = (
    item.author?.publicId ??
    item.authorProfileId ??
    item.authorProfileUrl?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1] ??
    ""
  );
  const normalizedAuthor = decodeURIComponent(rawAuthorSlug).trim().toLowerCase();

  if (normalizedExpected && normalizedAuthor && normalizedAuthor !== normalizedExpected) {
    return false;
  }

  return true;
}

function mapApifyMediaKind(
  rawType?: string,
  images?: string[]
): "none" | "image" | "pdf_carousel" | "video" {
  if (rawType === "document" || rawType === "carousel") return "pdf_carousel";
  if (rawType === "linkedinVideo" || rawType === "video") return "video";
  if (rawType === "image" || (Array.isArray(images) && images.length > 0)) {
    return "image";
  }
  return "none";
}

export class ApifyLinkedInScraperAdapter implements LinkedInScraperPort {
  async scrapeCreatorPosts(linkedinProfileUrl: string, limit: number) {
    const env = getEnv();
    const startedAt = Date.now();
    try {
      const scraped = await withTimeoutAndRetry(
      async (signal) => {
        const actorId = encodeURIComponent(
          env.APIFY_LINKEDIN_POSTS_ACTOR_ID ?? ""
        );
        const endpoint = `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${encodeURIComponent(env.APIFY_API_TOKEN ?? "")}`;
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            urls: [linkedinProfileUrl],
            limitPerSource: limit,
            deepScrape: true,
            fetchDocumentDetails: false,
            numComments: 0,
            numLikes: 0,
          }),
          signal,
        });

        if (!res.ok) {
          throw classifyHttpStatus(res.status, "apify");
        }

        const items = (await res.json()) as RawApifyLinkedInPostItem[];

        const slugMatch = linkedinProfileUrl.match(
          /linkedin\.com\/in\/([^/?#]+)/i
        );
        const slug = decodeURIComponent(
          slugMatch?.[1] ?? "linkedin-creator"
        ).toLowerCase();

        const originalItems = (Array.isArray(items) ? items : []).filter(
          (item) => isOriginalCreatorPostItem(item, slug)
        );
        const first = originalItems[0] ?? items[0];

        const profile = ScrapedProfileDtoSchema.parse({
          linkedinSlug: slug,
          fullName:
            first?.authorName ??
            ([first?.author?.firstName, first?.author?.lastName]
              .filter(Boolean)
              .join(" ") ||
              slug),
          headline: first?.author?.occupation ?? first?.authorHeadline,
          avatarUrl: first?.authorProfilePicture ?? first?.author?.picture,
          followerCount: first?.authorFollowersCount,
        });

        const posts = originalItems
          .slice(0, limit)
          .map((item, index) =>
            ScrapedPostDtoSchema.parse({
              externalPostUrn: item.urn ?? `urn:li:activity:${slug}_${index}`,
              postUrl: item.url,
              bodyText: item.text ?? "",
              mediaKind: mapApifyMediaKind(item.type, item.images),
              likesCount: item.numLikes ?? 0,
              commentsCount: item.numComments ?? 0,
              repostsCount: item.numShares ?? 0,
              postedAtIso: item.postedAtISO ?? new Date().toISOString(),
            })
          );

        return { profile, posts };
      },
      {
        operationName: "apify_scrape_linkedin_posts",
        timeoutMs: 45000,
        maxRetries: 2,
      }
    );
      recordAiCallMetric({
        task: "apify_scrape",
        model: "apify-linkedin-scraper",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: scraped.posts.length,
        costMicros: VENDOR_UNIT_COST_MICROS.apifyScrapeRun,
        latencyMs: Date.now() - startedAt,
        succeeded: true,
        errorCode: null,
      });
      return scraped;
    } catch (err) {
      recordAiCallMetric({
        task: "apify_scrape",
        model: "apify-linkedin-scraper",
        promptVersion: "vendor@v1",
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - startedAt,
        succeeded: false,
        errorCode: err instanceof ProviderError ? err.code : "APIFY_ERROR",
      });
      throw err;
    }
  }
}
