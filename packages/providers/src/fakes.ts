import { createHash } from "node:crypto";
import {
  estimateGeminiTokenCostMicros,
  GEMINI_MODELS,
  getEnv,
  VENDOR_UNIT_COST_MICROS,
} from "@brandtopost/config";
import {
  UsPhoneE164Schema,
  type PaidPlanTier,
  type PreparedDailyPostContext,
} from "@brandtopost/contracts";
import { recordAiCallMetric } from "@brandtopost/observability";
import type { z } from "zod";
import { ProviderError } from "./errors";
import { FakeJobQueueAdapter } from "./job-queue";
import { verifyStripeWebhookSignatureHeader } from "./live-phase6";
import type {
  AsyncTranscriberPort,
  AuthenticatedSessionUser,
  AuthSessionPort,
  BillingPort,
  BrowserRunPort,
  ComposeBespokeVisualInput,
  EmailSenderPort,
  ImagePlatePort,
  LinkedInScraperPort,
  LlmGatewayPort,
  LlmTaskKind,
  ObjectStoragePort,
  ProviderRegistry,
  SocialPublisherPort,
  VisionPort,
  VoiceAgentPort,
} from "./ports";

// Valid 1x1 transparent PNG bytes
const VALID_1X1_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

// Valid minimal PDF 1.4 header/trailer bytes
const VALID_MINIMAL_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 1080 1350]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  "utf-8"
);

function deterministicUuid(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export class FakeSocialPublisherAdapter implements SocialPublisherPort {
  private readonly publishedByIdempotency = new Map<
    string,
    { externalPostId: string; postUrl: string }
  >();
  private readonly commentsByIdempotency = new Map<
    string,
    { commentId: string }
  >();
  public publishCallCount = 0;

  async createAuthUrl(input: { workspaceId: string; redirectUri: string }) {
    const externalTeamId = `fake_team_${input.workspaceId.slice(0, 8)}`;
    const url = `${input.redirectUri}?teamId=${encodeURIComponent(externalTeamId)}&mode=fake`;
    return { url, externalTeamId };
  }

  async completeAuth(input: { workspaceId: string; externalTeamId: string }) {
    return {
      externalTeamId: input.externalTeamId,
      externalAccountId: `bs_acc_${input.workspaceId.slice(0, 8)}`,
      linkedinUrn: `urn:li:person:${input.workspaceId.slice(0, 8)}`,
      linkedinSlug: "arjunmehta",
      displayName: "Arjun Mehta",
      headline: "Founder @ BrandToPost",
      avatarUrl: "https://i.pravatar.cc/120?img=68",
    };
  }

  async publishTextOrImage(
    input: { externalAccountId: string; bodyText: string; imageSignedUrl?: string },
    idempotencyKey: string
  ) {
    const existing = this.publishedByIdempotency.get(idempotencyKey);
    if (existing) return existing;

    this.publishCallCount += 1;
    const hash = createHash("sha256")
      .update(`${idempotencyKey}:${input.externalAccountId}`)
      .digest("hex")
      .slice(0, 12);
    const created = {
      externalPostId: `li_post_${hash}`,
      postUrl: `https://www.linkedin.com/feed/update/urn:li:share:${hash}`,
    };
    this.publishedByIdempotency.set(idempotencyKey, created);
    return created;
  }

  async publishPdfDocument(
    input: {
      externalAccountId: string;
      bodyText: string;
      pdfSignedUrl: string;
      documentTitle: string;
    },
    idempotencyKey: string
  ) {
    return this.publishTextOrImage(
      {
        externalAccountId: input.externalAccountId,
        bodyText: input.bodyText,
        imageSignedUrl: input.pdfSignedUrl,
      },
      idempotencyKey
    );
  }

  async postFirstComment(
    input: { externalPostId: string; body: string },
    idempotencyKey: string
  ) {
    const existing = this.commentsByIdempotency.get(idempotencyKey);
    if (existing) return existing;

    const hash = createHash("sha256")
      .update(`${idempotencyKey}:${input.externalPostId}:${input.body}`)
      .digest("hex")
      .slice(0, 10);
    const created = { commentId: `li_comment_${hash}` };
    this.commentsByIdempotency.set(idempotencyKey, created);
    return created;
  }

  async fetchAccountAnalytics(input: { externalAccountId: string; days: number }) {
    return {
      externalAccountId: input.externalAccountId,
      days: input.days,
      totalImpressions: 18420,
      totalLikes: 412,
      totalComments: 89,
      totalReposts: 27,
      posts: [
        {
          externalPostId: "li_post_demo_01",
          snapshotDate: "2026-12-01",
          impressions: 9400,
          likes: 215,
          comments: 48,
          reposts: 15,
          profileVisits: 64,
        },
      ],
    };
  }
}

export class FakeLlmGatewayAdapter implements LlmGatewayPort {
  private buildDefaultPayload(
    task: LlmTaskKind,
    variables: Record<string, unknown>
  ): unknown {
    const topic =
      typeof variables.topic === "string" && variables.topic.trim().length > 0
        ? variables.topic.trim().replace(/\.$/, "")
        : "Why we simplified 5 pricing tiers down to 2";
    const proof =
      typeof variables.proof === "string" && variables.proof.trim().length > 0
        ? variables.proof.trim().replace(/\.$/, "")
        : "We cut the friction in 14 days and enterprise replies rose 31%";
    const postType =
      typeof variables.postType === "string" ? variables.postType : "story";
    const brandBlend = Boolean(variables.brandBlend);
    const brandName =
      typeof variables.brandName === "string" && variables.brandName.trim()
        ? variables.brandName.trim()
        : "BrandToPost";
    const brandWebsiteUrl =
      typeof variables.brandWebsiteUrl === "string" &&
      variables.brandWebsiteUrl.trim()
        ? variables.brandWebsiteUrl.trim()
        : null;

    switch (task) {
      case "team_rewriter": {
        const roleLow =
          typeof variables.roleTitle === "string"
            ? variables.roleTitle.toLowerCase()
            : "";
        const variantIdx =
          typeof variables.rewriteVariant === "number"
            ? variables.rewriteVariant
            : 0;
        let blocks: string[];
        if (
          roleLow.includes("cto") ||
          roleLow.includes("eng") ||
          roleLow.includes("tech")
        ) {
          blocks =
            variantIdx % 2 === 1
              ? [
                  "One technical lesson from shipping this sprint:",
                  `${topic}.`,
                  "We cut brittle moving parts so every render and webhook stays deterministic under load.",
                  "Happy to walk through the architecture if your engineering team is tackling a similar problem.",
                ]
              : [
                  "Building this behind the scenes taught our engineering team a lot:",
                  `${topic}.`,
                  "We focused on stripping complexity instead of adding flashy layers nobody asked for.",
                  "Happy to share technical details if you are building something similar.",
                ];
        } else if (
          roleLow.includes("growth") ||
          roleLow.includes("market") ||
          roleLow.includes("sales")
        ) {
          blocks =
            variantIdx % 2 === 1
              ? [
                  "What prospects kept asking us on calls all quarter:",
                  `${topic}.`,
                  "Removing extra logins and manual copy-pasting turned weekly consistency from a chore into a 2-minute habit.",
                ]
              : [
                  "A quick update from our growth side that teams kept asking us for:",
                  `${topic}.`,
                  "Seeing real operators use this without extra friction has been the best part of the quarter.",
                  "Drop a note if you want to see how teams run it.",
                ];
        } else {
          blocks =
            variantIdx % 2 === 1
              ? [
                  "One thing I noticed while building this with customers:",
                  `${topic}.`,
                  "Simple tools win when they respect busy people's time and protect their real voice.",
                ]
              : [
                  "We built this because operators drop gold on calls and freeze on blank docs:",
                  `${topic}.`,
                  "Grateful to everyone who gave blunt feedback along the way.",
                ];
        }
        const hook = (blocks[0] ?? topic).slice(0, 180);
        return {
          hook,
          bodyBlocks: blocks,
          fullBodyText: blocks.join("\n\n"),
          extractedUrls: brandWebsiteUrl ? [brandWebsiteUrl] : [],
          suggestedFirstComment: brandWebsiteUrl
            ? `Full details here: ${brandWebsiteUrl}`
            : null,
          suggestedVisualFormat: "single",
          antiSlopClean: true,
        };
      }
      case "writer": {
        let blocks: string[];
        let suggestedVisualFormat: "single" | "pdf_deck" = "single";
        const inspRaw =
          variables.layer4Inspiration &&
          typeof variables.layer4Inspiration === "object"
            ? (variables.layer4Inspiration as {
                referenceAuthor?: string;
                referenceFullPost?: string;
                usePostFormat?: boolean;
                userCustomTopic?: string | null;
              })
            : null;

        if (inspRaw && inspRaw.usePostFormat) {
          const refLines = (inspRaw.referenceFullPost ?? "")
            .split(/\n\s*\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          const focusSubject =
            inspRaw.userCustomTopic?.trim() ||
            (brandBlend && brandName
              ? `narrowing creative focus at ${brandName}`
              : topic);
          blocks = [
            `Here is a hard lesson we learned around ${focusSubject}.`,
            refLines.length >= 3
              ? "Chasing every shiny request feels productive until you measure what actually compounds."
              : `${topic}.`,
            "1. Get ruthless about who you actually serve.\n2. Solve the core problem instead of every loud request.\n3. Double down where your craft creates real leverage.",
            "Clarity beats volume every single quarter.",
          ];
        } else if (postType === "contrarian") {
          blocks = [
            "Unpopular truth:",
            `${topic}.`,
            `${proof}.`,
            "Most teams copy safe templates instead of testing what actually earns buyer trust.",
          ];
        } else if (postType === "howto") {
          suggestedVisualFormat = "pdf_deck";
          blocks = [
            `${topic}:`,
            "1. Start from one concrete bottleneck you observed this week.",
            `2. ${proof}.`,
            "3. Cut warm-up intros, emojis, and filler words before publishing.",
            "Simple repeatable loops beat willpower every single week.",
          ];
        } else if (postType === "win") {
          blocks = [
            "Real result from this week:",
            `${topic}.`,
            `The outcome: ${proof}.`,
            "Small focused fixes consistently outperform complicated overhauls.",
          ];
        } else if (postType === "bts") {
          blocks = [
            "Behind the scenes on something we rarely share publicly:",
            `${topic}.`,
            `${proof}.`,
            "Honest process notes spark sharper conversations than polished announcements.",
          ];
        } else {
          blocks = [
            "Something clicked for me this week.",
            `${topic}.`,
            `${proof}.`,
            "Sharing the real unpolished lesson beats waiting for a perfect post every time.",
          ];
        }

        if (brandBlend) {
          blocks.push(
            `That exact capture gap is why we built ${brandName} around 2-minute spoken stories and clean 4:5 visuals.`
          );
        }

        if (postType !== "howto") {
          const perfRaw = variables.performanceInsights;
          if (perfRaw && typeof perfRaw === "object") {
            const bestFmt = (perfRaw as { bestVisualFormat?: unknown })
              .bestVisualFormat;
            if (bestFmt === "pdf_deck" || bestFmt === "single") {
              suggestedVisualFormat = bestFmt;
            }
          }
        }

        const hook = (blocks[0] ?? topic).slice(0, 180);
        const fullBodyText = blocks.join("\n\n");
        return {
          hook,
          bodyBlocks: blocks,
          fullBodyText,
          extractedUrls: brandBlend && brandWebsiteUrl ? [brandWebsiteUrl] : [],
          suggestedFirstComment:
            brandBlend && brandWebsiteUrl
              ? `Try unlimited voice interviews + free MCP here: ${brandWebsiteUrl}`
              : null,
          suggestedVisualFormat,
          antiSlopClean: true,
        };
      }
      case "style_cloner":
        return {
          version: 6,
          vibeLabel: "Blunt & Grounded Operator",
          mobileFormatting: {
            targetCharsPerLine: 50,
            maxLinesPerParagraph: 2,
            hookMaxChars: 160,
            usesNumberedLists: true,
          },
          signatureMoves: [
            "Opens with a concrete event or metric",
            "1-2 line paragraphs tuned for 50ch mobile fold",
          ],
          hardRules: ["Zero em dashes", "Zero hashtag spam"],
          antiSlopClean: true,
        };
      case "art_director": {
        const format =
          variables.visualFormat === "pdf_deck" ? "pdf_deck" : "single";
        const rawBrandPal =
          variables.brandPalette && typeof variables.brandPalette === "object"
            ? (variables.brandPalette as Record<string, unknown>)
            : null;
        const rawBrandFonts =
          variables.brandFonts && typeof variables.brandFonts === "object"
            ? (variables.brandFonts as Record<string, unknown>)
            : null;
        const accentHex =
          brandBlend &&
          typeof rawBrandPal?.primaryHex === "string" &&
          /^#[0-9A-Fa-f]{6}$/.test(rawBrandPal.primaryHex)
            ? rawBrandPal.primaryHex
            : typeof variables.accentHex === "string" &&
                /^#[0-9A-Fa-f]{6}$/.test(variables.accentHex)
              ? variables.accentHex
              : brandBlend
                ? "#134E8E"
                : "#264653";
        const secondaryHex =
          brandBlend &&
          typeof rawBrandPal?.secondaryHex === "string" &&
          /^#[0-9A-Fa-f]{6}$/.test(rawBrandPal.secondaryHex)
            ? rawBrandPal.secondaryHex
            : accentHex;
        const paperHex =
          brandBlend &&
          typeof rawBrandPal?.paperHex === "string" &&
          /^#[0-9A-Fa-f]{6}$/.test(rawBrandPal.paperHex)
            ? rawBrandPal.paperHex
            : "#F7F6F2";
        const inkHex =
          brandBlend &&
          typeof rawBrandPal?.inkHex === "string" &&
          /^#[0-9A-Fa-f]{6}$/.test(rawBrandPal.inkHex)
            ? rawBrandPal.inkHex
            : "#121210";
        const displayFont =
          brandBlend &&
          typeof rawBrandFonts?.displayFont === "string" &&
          rawBrandFonts.displayFont.trim()
            ? rawBrandFonts.displayFont.trim()
            : brandBlend
              ? "Instrument Serif"
              : "Fraunces";
        const bodyFont =
          brandBlend &&
          typeof rawBrandFonts?.bodyFont === "string" &&
          rawBrandFonts.bodyFont.trim()
            ? rawBrandFonts.bodyFont.trim()
            : brandBlend
              ? "Inter"
              : "DM Sans";
        const customDirection =
          typeof variables.customArtDirection === "string"
            ? variables.customArtDirection.trim()
            : "";
        const combinedSignal = `${topic} ${proof} ${customDirection}`.toLowerCase();

        const visualFamily = /\b(sketch|whiteboard|napkin|ink)\b/.test(
          combinedSignal
        )
          ? "ink_sketch"
          : /\b(\d+%|\d+ms|\d+x|demos|tiers|conversion|latency|chart)\b/.test(
                combinedSignal
              )
            ? "vector_svg_data"
            : format === "pdf_deck"
              ? "matte_text_plate"
              : "editorial_still_life";
        const needsAiPlate =
          variables.preferAiPlate === true ||
          visualFamily === "editorial_still_life" ||
          visualFamily === "ink_sketch";
        const artMedium =
          visualFamily === "ink_sketch"
            ? "Hand-drawn Editorial Ink"
            : visualFamily === "vector_svg_data"
              ? "Bespoke Vector Diagram"
              : "Tactile Editorial Study";

        const headlineShort =
          topic.split(/\s+/).slice(0, 7).join(" ").slice(0, 52) ||
          "2 plans beat 5 tiers.";

        if (format === "pdf_deck") {
          return {
            version: 1,
            aspectRatio: "4:5",
            visualFamily,
            brandBlendUsed: brandBlend,
            palette: {
              paperHex,
              inkHex,
              accentHex,
              secondaryHex,
            },
            fonts: {
              displayFont,
              bodyFont,
            },
            authorSignature: "",
            artMedium,
            compositionSummary: `Multi-slide bespoke narrative for "${headlineShort}"`,
            needsAiPlate: false,
            slides: [
              {
                slideIndex: 0,
                kind: "cover",
                eyebrow: "OPERATOR BREAKDOWN",
                headline: `${headlineShort}.`,
                supportingText: proof.slice(0, 72),
                layoutMode: "matte_editorial",
                solvedBox: {
                  origin_x: 0.08,
                  origin_y: 0.34,
                  width: 0.82,
                  height: 0.4,
                },
                measuredLuminance: brandBlend ? 45 : 245,
                textInkHex: brandBlend ? "#FAF7F2" : "#121210",
                logoCorner: "top_left",
                logoVariant: brandBlend ? "light_svg" : "none",
              },
              {
                slideIndex: 1,
                kind: "body",
                eyebrow: "01 · THE BOTTLENECK",
                headline: "Buyers spot recycled AI hooks in 2 seconds.",
                supportingText:
                  "Generic daily templates flatten your perspective into polite corporate noise that decision-makers scroll past immediately.",
                layoutMode: "matte_editorial",
                solvedBox: {
                  origin_x: 0.08,
                  origin_y: 0.28,
                  width: 0.82,
                  height: 0.46,
                },
                measuredLuminance: 245,
                textInkHex: "#121210",
                logoCorner: "top_left",
                logoVariant: brandBlend ? "dark_svg" : "none",
              },
              {
                slideIndex: 2,
                kind: "body",
                eyebrow: "02 · THE EVIDENCE",
                headline: "Measure the real shift with plain digits.",
                supportingText: `${proof}. Grounded operator numbers outperform vague claims every week.`,
                layoutMode: "svg_data",
                solvedBox: {
                  origin_x: 0.08,
                  origin_y: 0.16,
                  width: 0.84,
                  height: 0.62,
                },
                measuredLuminance: 245,
                textInkHex: "#121210",
                logoCorner: "top_left",
                logoVariant: brandBlend ? "dark_svg" : "none",
              },
              {
                slideIndex: 3,
                kind: "body",
                eyebrow: "03 · MOBILE RHYTHM",
                headline: "Keep paragraphs under 2 mobile lines.",
                supportingText:
                  "Wrap cleanly at 50 characters per line, cut warm-up intros, and move external links to the first comment.",
                layoutMode: "matte_editorial",
                solvedBox: {
                  origin_x: 0.08,
                  origin_y: 0.28,
                  width: 0.82,
                  height: 0.46,
                },
                measuredLuminance: 245,
                textInkHex: "#121210",
                logoCorner: "top_left",
                logoVariant: brandBlend ? "dark_svg" : "none",
              },
              {
                slideIndex: 4,
                kind: "closer",
                eyebrow: "TAKEAWAY",
                headline: "Two honest stories beat 30 templates.",
                supportingText: brandBlend
                  ? brandName
                  : "Keep every insight concrete and grounded.",
                layoutMode: "matte_editorial",
                solvedBox: {
                  origin_x: 0.08,
                  origin_y: 0.36,
                  width: 0.82,
                  height: 0.36,
                },
                measuredLuminance: 245,
                textInkHex: "#121210",
                logoCorner: "bottom_right",
                logoVariant: brandBlend ? "dark_svg" : "none",
              },
            ],
          };
        }

        const singleLayoutMode =
          visualFamily === "vector_svg_data" ? "svg_data" : "continuous_overlay";

        return {
          version: 1,
          aspectRatio: "4:5",
          visualFamily,
          brandBlendUsed: brandBlend,
          palette: {
            paperHex,
            inkHex,
            accentHex,
            secondaryHex,
          },
          fonts: {
            displayFont,
            bodyFont,
          },
          authorSignature: "",
          artMedium,
          compositionSummary: `Asymmetric editorial composition for "${headlineShort}"`,
          needsAiPlate,
          slides: [
            {
              slideIndex: 0,
              kind: "single",
              eyebrow: customDirection
                ? customDirection.slice(0, 36).toUpperCase()
                : visualFamily.replace(/_/g, " ").toUpperCase(),
              headline: `${headlineShort}.`,
              supportingText: proof.slice(0, 80),
              layoutMode: singleLayoutMode,
              cleanPlatePrompt:
                customDirection ||
                "Architectural concrete gallery wall lit by sharp diagonal afternoon sun, calm minimalist limestone floor",
              solvedBox: {
                origin_x: 0.08,
                origin_y: 0.62,
                width: 0.54,
                height: 0.26,
              },
              measuredLuminance: 244,
              textInkHex: "#121210",
              logoCorner: "top_left",
              logoVariant: brandBlend ? "dark_svg" : "none",
            },
          ],
        };
      }
      case "brain_synthesizer":
        return {
          overview: "B2B LinkedIn content engine grounded in real founder stories.",
          visualKitNotes: "Warm editorial paper with deep cobalt accents.",
          offers: "Voice-to-Post, Native-grade 4:5 visuals, and exact-minute publishing.",
          icp: "Founders, operators, and executive ghostwriters.",
          proofStats: "6 demos booked from a 2-minute voice note.",
          battlecards: "Zero generic AI slop; 100% vector typography.",
          lexicon: "Direct, numerical, zero corporate jargon.",
        };
      case "starter_posts": {
        const brand =
          typeof variables.brandName === "string" && variables.brandName.trim()
            ? variables.brandName.trim()
            : "Our team";
        const offer =
          typeof variables.offerSummary === "string" && variables.offerSummary.trim()
            ? variables.offerSummary.trim()
            : `${brand} helps operators ship focused work faster.`;
        return {
          quotePost: {
            lines: [
              `What most buyers miss about ${brand}:`,
              offer,
              "Real proof beats polished pitch decks every single week.",
            ],
            quoteHeadline: `${brand}: proof from real work beats generic pitch decks.`,
          },
          comparisonPost: {
            lines: [
              `Here is the difference we see every week with ${brand}:`,
              offer,
              "Teams switch when speed meets verified trust.",
            ],
            compLeftTitle: "Status Quo",
            compLeftStat: "Slow manual outreach & unverified referrals",
            compRightTitle: brand,
            compRightStat: "Direct, verified execution from day one",
          },
          carouselPost: {
            lines: [
              `How ${brand} approaches the workflow end to end:`,
              "Save this 5-slide breakdown for your team.",
            ],
            slides: [
              `01 · How ${brand} works in practice`,
              "02 · Replace guesswork with verified proof",
              "03 · Keep every handoff clear & measurable",
              "04 · Ship repeatable outcomes weekly",
              `05 · Learn more with ${brand}`,
            ],
          },
        };
      }
      case "idea_suggestions": {
        const brand =
          typeof variables.brandName === "string" && variables.brandName.trim()
            ? variables.brandName.trim()
            : "";
        const offer =
          typeof variables.brandOneLiner === "string" &&
          variables.brandOneLiner.trim()
            ? variables.brandOneLiner.trim()
            : "";
        const voice =
          typeof variables.voiceStyleName === "string" &&
          variables.voiceStyleName.trim()
            ? variables.voiceStyleName.trim()
            : "your voice";
        const subject = brand || "our work";
        return {
          ideas: [
            {
              label: brand ? `Inside ${brand}` : "Real lesson this week",
              type: "story",
              topic: offer
                ? `What building ${brand} taught us: ${offer.slice(0, 140)}`
                : `A real lesson from this week's work shared in ${voice}`,
              proof: "",
            },
            {
              label: brand ? `Why ${brand} exists` : "Contrarian industry take",
              type: "contrarian",
              topic: `The broken status quo we keep seeing across ${subject} and what works better instead`,
              proof: "",
            },
            {
              label: "How we actually do it",
              type: "howto",
              topic: `A practical 3-step breakdown of how we approach ${subject} without wasted motion`,
              proof: "",
            },
            {
              label: "Behind the build",
              type: "bts",
              topic: `One honest behind-the-scenes trade-off we made recently while working on ${subject}`,
              proof: "",
            },
          ],
        };
      }
      case "performance_learner": {
        const topPosts = Array.isArray(variables.topPosts)
          ? (variables.topPosts as Array<{
              hook?: string;
              format?: string;
              outlier?: number;
            }>)
          : [];
        const lowPosts = Array.isArray(variables.lowPosts)
          ? (variables.lowPosts as Array<{ hook?: string; format?: string }>)
          : [];
        const bestFormatLabel =
          typeof variables.bestFormatLabel === "string" &&
          variables.bestFormatLabel.trim().length > 0
            ? variables.bestFormatLabel.trim()
            : topPosts[0]?.format || "Single Visual";
        const bestMult =
          typeof variables.bestFormatMultiplier === "number" &&
          variables.bestFormatMultiplier > 1
            ? `${variables.bestFormatMultiplier.toFixed(1)}x`
            : "top";

        const topHasDigits = topPosts.some(
          (p) => typeof p.hook === "string" && /\d/.test(p.hook)
        );
        const winningHookPatterns = [
          topHasDigits
            ? "Lead line 1 with a concrete number or measurable before/after outcome under 60 chars"
            : "Open directly inside a real work moment or sharp takeaway with zero warm-up",
          `Pair concrete operator stories with ${bestFormatLabel} framing when explaining a system`,
        ];
        const underperformingPatterns =
          lowPosts.length > 0
            ? [
                `Avoid broad or abstract ${lowPosts[0]?.format?.toLowerCase() ?? "text-only"} hooks without a specific outcome`,
              ]
            : [];
        const resonantTopics = topPosts
          .slice(0, 3)
          .map((p) =>
            (p.hook ?? "")
              .replace(/[^\w\s-]/g, "")
              .trim()
              .slice(0, 72)
          )
          .filter((t) => t.length >= 4);
        return {
          winningHookPatterns,
          underperformingPatterns,
          resonantTopics:
            resonantTopics.length > 0
              ? resonantTopics
              : ["Concrete operator lessons & real outcomes"],
          summaryTakeaway: `${bestFormatLabel} posts with specific opening proof drive ${bestMult} performance across your recent LinkedIn history.`,
        };
      }
    }
  }

  async generateStructured<T>(req: {
    task: LlmTaskKind;
    promptId: string;
    schema: z.ZodType<T, z.ZodTypeDef, unknown>;
    variables: Record<string, unknown>;
    workspaceId: string;
    correlationId: string;
  }) {
    const candidate =
      "mockResponse" in req.variables
        ? req.variables.mockResponse
        : this.buildDefaultPayload(req.task, req.variables);

    const parsed = req.schema.parse(candidate);
    const modelUsed = `${GEMINI_MODELS.writerPrimary}:fake`;
    const inputTokens = Math.max(120, Math.round(JSON.stringify(req.variables).length / 4));
    const outputTokens = Math.max(80, Math.round(JSON.stringify(parsed).length / 4));
    const estimatedMicros = estimateGeminiTokenCostMicros(
      GEMINI_MODELS.writerPrimary,
      inputTokens,
      outputTokens
    );
    recordAiCallMetric({
      workspaceId: req.workspaceId,
      correlationId: req.correlationId,
      task: req.task,
      model: modelUsed,
      promptVersion: `${req.promptId}@v1`,
      inputTokens,
      outputTokens,
      costMicros: estimatedMicros,
      latencyMs: 180,
      succeeded: true,
      errorCode: null,
    });
    return {
      data: parsed,
      modelUsed,
      promptVersion: `${req.promptId}@v1`,
      costMicros: 0,
    };
  }
}

export class FakeImagePlateAdapter implements ImagePlatePort {
  async generateCleanPlate(input: {
    prompt: string;
    aspectRatio: "4:5" | "1:1";
    correlationId: string;
  }) {
    recordAiCallMetric({
      correlationId: input.correlationId,
      task: "image_plate",
      model: `${GEMINI_MODELS.imagePlate}:fake`,
      promptVersion: "image-plate@v1",
      inputTokens: Math.max(40, Math.round(input.prompt.length / 4)),
      outputTokens: 0,
      costMicros: VENDOR_UNIT_COST_MICROS.geminiImagePlate,
      latencyMs: 420,
      succeeded: true,
      errorCode: null,
    });
    return {
      pngBuffer: Buffer.from(VALID_1X1_PNG),
      costMicros: 0,
    };
  }
}

export class FakeVisionAdapter implements VisionPort {
  async analyzePlateSaliency(_pngBuffer: Buffer) {
    recordAiCallMetric({
      task: "vision_saliency",
      model: `${GEMINI_MODELS.visionSaliency}:fake`,
      promptVersion: "vision-saliency@v1",
      inputTokens: 280,
      outputTokens: 90,
      costMicros: estimateGeminiTokenCostMicros(GEMINI_MODELS.visionSaliency, 280, 90),
      latencyMs: 110,
      succeeded: true,
      errorCode: null,
    });
    return {
      subject_box: { x_min: 0.42, y_min: 0.08, x_max: 0.9, y_max: 0.56 },
      free_space_box: {
        origin_x: 0.08,
        origin_y: 0.62,
        width: 0.54,
        height: 0.26,
      },
      leading_line_y: 0.62,
      best_logo_corner: "top_left" as const,
      plate_crowded: false,
    };
  }

  async composeBespokeVisual(input: ComposeBespokeVisualInput) {
    const hasPlate = Boolean(input.platePngBuffer);
    const total = input.slides.length;
    const styleCss = `
      .slide { background: var(--brand-paper); color: var(--brand-ink); font-family: var(--font-body); }
      .bespoke-wrap { position: relative; width: 100%; height: 100%; padding: 64px; display: flex; flex-direction: column; justify-content: space-between; z-index: 2; }
      .bespoke-plate { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.28; z-index: 0; }
      .bespoke-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
      .bespoke-eyebrow { font-size: 15px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: var(--brand-primary); }
      .bespoke-title { font-family: var(--font-display); font-size: 64px; line-height: 1.05; color: var(--brand-ink); text-wrap: balance; }
      .bespoke-sub { font-size: 26px; line-height: 1.42; color: var(--brand-ink); opacity: 0.85; margin-top: 20px; }
      .bespoke-foot { display: flex; align-items: center; justify-content: space-between; border-top: 1px solid var(--brand-primary); padding-top: 20px; font-size: 18px; }
      .bespoke-logo { height: 42px; width: auto; max-width: 160px; object-fit: contain; }
    `.trim();

    const slidesHtml = input.slides
      .map((s, idx) => {
        const plateTag =
          hasPlate && idx === 0
            ? `<img class="bespoke-plate" src="{{PLATE_0}}" alt="" />`
            : "";
        const logoTag =
          input.brandBlendUsed && input.hasBrandLogo
            ? `<img class="bespoke-logo" src="{{BRAND_LOGO}}" alt="${input.brandName ?? "Brand"}" />`
            : "";
        const pager =
          total > 1
            ? `<span>${String(idx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}</span>`
            : "";
        const footHtml =
          input.brandBlendUsed && (input.brandName || logoTag)
            ? `<div class="bespoke-foot">
              <span>${input.brandName ?? ""}</span>
              ${logoTag}
            </div>`
            : "";
        return `<section class="slide">
          ${plateTag}
          <div class="bespoke-wrap">
            <div class="bespoke-head">
              <span class="bespoke-eyebrow">${s.eyebrow ?? input.artMedium ?? "Editorial Note"}</span>
              ${pager}
            </div>
            <div>
              <h1 class="bespoke-title">${s.headline}</h1>
              ${s.supportingText ? `<p class="bespoke-sub">${s.supportingText}</p>` : ""}
            </div>
            ${footHtml}
          </div>
        </section>`;
      })
      .join("\n");

    const tag = input.entropyNonce ? ` [${input.entropyNonce}]` : "";
    recordAiCallMetric({
      task: "compose_bespoke",
      model: "gemini-3-flash-preview:fake",
      promptVersion: "compose-bespoke@v1",
      inputTokens: 1150,
      outputTokens: 640,
      costMicros: estimateGeminiTokenCostMicros("gemini-3-flash-preview", 1150, 640),
      latencyMs: 260,
      succeeded: true,
      errorCode: null,
    });
    return {
      styleCss,
      slidesHtml,
      compositionSummary: `Bespoke ${input.artMedium ?? "editorial"} layout for "${input.topic.slice(0, 60)}"${tag}`,
      costMicros: 0,
    };
  }

  async auditRenderedVisual(
    _pngBuffer: Buffer,
    _intendedHeadline: string,
    _options?: {
      brandBlendUsed?: boolean;
      expectedPalette?: {
        primaryHex: string;
        secondaryHex?: string;
        paperHex: string;
        inkHex: string;
      };
      expectedFonts?: {
        displayFont: string;
        bodyFont: string;
      };
    }
  ) {
    recordAiCallMetric({
      task: "vision_qc",
      model: `${GEMINI_MODELS.visionQc}:fake`,
      promptVersion: "vision-qc@v1",
      inputTokens: 420,
      outputTokens: 95,
      costMicros: estimateGeminiTokenCostMicros(GEMINI_MODELS.visionQc, 420, 95),
      latencyMs: 140,
      succeeded: true,
      errorCode: null,
    });
    return {
      face_or_subject_overlap: false,
      logo_collision: false,
      text_clipped_or_overflowing: false,
      mobile_readability_pass: true,
      whitespace_cleanliness_score: 9,
      fix_action: "none" as const,
      critique: "Clean editorial hierarchy.",
    };
  }

  async extractBrandKitFromSite(input: {
    screenshotPng: Buffer;
    candidateLogos: Array<{ url: string; format: "svg" | "png" | "webp" | "unknown"; altText?: string }>;
  }) {
    return {
      primaryHex: "#134E8E",
      paperHex: "#F7F6F2",
      inkHex: "#121210",
      accentHex: "#134E8E",
      displayFont: "Instrument Serif",
      bodyFont: "Inter",
      selectedLogoUrl: input.candidateLogos[0]?.url ?? null,
      coreOfferSummary:
        "Turn 2-minute voice notes and real founder stories into LinkedIn posts and vector carousels.",
    };
  }
}

export class FakeBrowserRunAdapter implements BrowserRunPort {
  async renderHtmlToPng(
    _html: string,
    _viewport: { width: number; height: number; deviceScaleFactor: number }
  ) {
    return Buffer.from(VALID_1X1_PNG);
  }

  async renderHtmlToPdf(
    _html: string,
    _pageSize: { widthPx: number; heightPx: number }
  ) {
    return Buffer.from(VALID_MINIMAL_PDF);
  }

  async crawlSite(url: string, maxPages: number) {
    return {
      pages: Array.from({ length: Math.min(maxPages, 3) }, (_, idx) => ({
        url: idx === 0 ? url : `${url.replace(/\/$/, "")}/page-${idx}`,
        markdown: `# BrandToPost Page ${idx + 1}\n\nVoice-first LinkedIn publishing for founders.`,
      })),
      screenshotPng: Buffer.from(VALID_1X1_PNG),
      domAssets: {
        title: "BrandToPost",
        description: "Voice-first LinkedIn content engine",
        detectedFonts: ["Instrument Serif", "Inter"],
        detectedHexColors: ["#134E8E", "#F7F6F2", "#121210"],
        logoCandidates: [
          {
            url: `${url.replace(/\/$/, "")}/logo.svg`,
            format: "svg" as const,
            altText: "Brand Logo",
          },
        ],
        mediaCandidates: [
          {
            url: `${url.replace(/\/$/, "")}/images/hero-showcase.jpg`,
            altText: "Product showcase hero",
            kind: "photo" as const,
            width: 1200,
            height: 800,
          },
          {
            url: `${url.replace(/\/$/, "")}/images/studio-team.jpg`,
            altText: "Team workspace scene",
            kind: "photo" as const,
            width: 1200,
            height: 900,
          },
        ],
      },
    };
  }
}

export class FakeLinkedInScraperAdapter implements LinkedInScraperPort {
  async scrapeCreatorPosts(linkedinProfileUrl: string, limit: number) {
    const slugMatch = linkedinProfileUrl.match(/linkedin\.com\/in\/([^/?#]+)/i);
    const slug = (slugMatch?.[1] ?? "arjunmehta").toLowerCase();
    const count = Math.min(Math.max(limit, 1), 5);

    return {
      profile: {
        linkedinSlug: slug,
        fullName: slug === "arjunmehta" ? "Arjun Mehta" : `Creator (${slug})`,
        headline: "Building B2B software in public",
        avatarUrl: "https://i.pravatar.cc/120?img=68",
        followerCount: 14200,
      },
      posts: Array.from({ length: count }, (_, idx) => ({
        externalPostUrn: `urn:li:activity:${slug}_${idx + 1}`,
        postUrl: `https://www.linkedin.com/posts/${slug}_post-${idx + 1}`,
        bodyText: `Lesson ${idx + 1}: Talk to 5 customers before writing a single line of roadmap doc.`,
        mediaKind: "image" as const,
        likesCount: 140 + idx * 35,
        commentsCount: 24 + idx * 6,
        repostsCount: 5 + idx,
        postedAtIso: new Date(
          Date.now() - idx * 86_400_000
        ).toISOString(),
      })),
    };
  }
}

export class FakeVoiceAgentAdapter implements VoiceAgentPort {
  private readonly callsByIdempotency = new Map<
    string,
    { livekitCallId: string }
  >();

  async createWebCallToken(input: {
    workspaceId: string;
    sessionKind: "onboarding" | "studio";
    contextSummary: string;
    founderName?: string;
    questions?: string[];
    sessionId?: string;
    promptId?: string;
    interviewStyle?: "guided_3q" | "freestyle";
  }) {
    const roomName = `btp_${input.sessionKind}_${input.workspaceId.slice(0, 8)}`;
    return {
      roomName,
      participantToken: `fake_lk_tok_${Buffer.from(roomName).toString("hex")}`,
      wsUrl: "wss://fake.livekit.local",
    };
  }

  async dispatchOutboundUsCall(
    input: {
      phoneE164: string;
      callAttemptId: string;
      contextSummary: string;
      workspaceId?: string;
      founderName?: string;
      mode?: "daily_phone_call" | "phone_verification";
      verificationCode?: string;
      preparedPost?: PreparedDailyPostContext;
    },
    idempotencyKey: string
  ) {
    const phoneCheck = UsPhoneE164Schema.safeParse(input.phoneE164);
    if (!phoneCheck.success) {
      throw new ProviderError({
        category: "PERMANENT",
        code: "NON_US_PHONE_BLOCKED",
        message: "Outbound AI calls are restricted to US +1 E.164 numbers",
        retryable: false,
      });
    }

    const existing = this.callsByIdempotency.get(idempotencyKey);
    if (existing) return existing;

    const created = {
      livekitCallId: `lk_call_${createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 12)}`,
    };
    this.callsByIdempotency.set(idempotencyKey, created);
    return created;
  }

  async dispatchVerificationCall(
    input: {
      phoneE164: string;
      code: string;
      workspaceId?: string;
      founderName?: string;
    },
    idempotencyKey: string
  ) {
    return this.dispatchOutboundUsCall(
      {
        phoneE164: input.phoneE164,
        callAttemptId: deterministicUuid(idempotencyKey),
        contextSummary: `Verification code ${input.code}`,
      },
      idempotencyKey
    );
  }
}

export class FakeAsyncTranscriberAdapter implements AsyncTranscriberPort {
  async transcribeAudioUrl(signedAudioUrl: string) {
    const text =
      "Last Thursday we simplified our onboarding from 9 screens to 8 and completion jumped from 41 percent to 68 percent in 72 hours.";
    return {
      text: `${text} [source:${signedAudioUrl.slice(-12)}]`,
      durationSec: 94,
      wordsCount: text.split(/\s+/).length + 1,
    };
  }
}

export class FakeAuthSessionAdapter implements AuthSessionPort {
  private readonly sessions = new Map<string, AuthenticatedSessionUser>();
  private readonly magicLinksByIdempotency = new Map<
    string,
    { sent: boolean; previewUrl: string }
  >();

  async createGoogleOAuthUrl(input: { redirectTo: string }) {
    const separator = input.redirectTo.includes("?") ? "&" : "?";
    return {
      url: `${input.redirectTo}${separator}code=fake_google_oauth_code`,
    };
  }

  async sendMagicLink(
    input: { email: string; redirectTo: string },
    idempotencyKey: string
  ) {
    const existing = this.magicLinksByIdempotency.get(idempotencyKey);
    if (existing) return existing;

    const separator = input.redirectTo.includes("?") ? "&" : "?";
    const created = {
      sent: true,
      previewUrl: `${input.redirectTo}${separator}code=fake_magic_${encodeURIComponent(input.email)}`,
    };
    this.magicLinksByIdempotency.set(idempotencyKey, created);
    return created;
  }

  async exchangeCodeForSession(input: { code: string; emailHint?: string }) {
    if (!input.code || input.code.trim().length === 0) {
      throw new ProviderError({
        category: "USER_ACTION_REQUIRED",
        code: "INVALID_OAUTH_CODE",
        message: "Missing OAuth or Magic Link code",
        retryable: false,
      });
    }

    const decodedEmail = input.code.startsWith("fake_magic_")
      ? decodeURIComponent(input.code.replace("fake_magic_", ""))
      : (input.emailHint ?? "arjun@brandtopost.com");

    const userId = deterministicUuid(`user:${decodedEmail}`);
    const workspaceId = deterministicUuid(`workspace:${decodedEmail}`);

    const user: AuthenticatedSessionUser = {
      userId,
      email: decodedEmail,
      fullName: "Arjun Mehta",
      avatarUrl: "https://i.pravatar.cc/120?img=68",
      workspaceId,
      onboardingCompleted: false,
      onboardingStep: 1,
    };

    const payloadBase64 = Buffer.from(JSON.stringify(user), "utf-8").toString(
      "base64url"
    );
    const sessionToken = `btp_fake_sess.${payloadBase64}`;
    this.sessions.set(sessionToken, user);
    return { sessionToken, user };
  }

  async verifySessionToken(sessionToken: string) {
    const inMemory = this.sessions.get(sessionToken);
    if (inMemory) return inMemory;

    if (!sessionToken.startsWith("btp_fake_sess.")) {
      return null;
    }

    try {
      const rawJson = Buffer.from(
        sessionToken.slice("btp_fake_sess.".length),
        "base64url"
      ).toString("utf-8");
      const parsed = JSON.parse(rawJson) as AuthenticatedSessionUser;
      if (!parsed.userId || !parsed.workspaceId || !parsed.email) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async issueSessionTokenForUser(
    user: AuthenticatedSessionUser
  ): Promise<string> {
    const payloadBase64 = Buffer.from(JSON.stringify(user), "utf-8").toString(
      "base64url"
    );
    const sessionToken = `btp_fake_sess.${payloadBase64}`;
    this.sessions.set(sessionToken, user);
    return sessionToken;
  }

  async deleteUser(userId: string): Promise<void> {
    for (const [token, sessionUser] of this.sessions.entries()) {
      if (sessionUser.userId === userId) {
        this.sessions.delete(token);
      }
    }
  }
}

export class FakeObjectStorageAdapter implements ObjectStoragePort {
  private readonly objects = new Map<
    string,
    { body: Buffer; contentType: string }
  >();

  async putObject(input: { key: string; body: Buffer; contentType: string }) {
    this.objects.set(input.key, {
      body: Buffer.from(input.body),
      contentType: input.contentType,
    });
    return { key: input.key, sizeBytes: input.body.byteLength };
  }

  async createPresignedUploadUrl(input: {
    key: string;
    contentType: string;
    expiresInSec: number;
  }) {
    return {
      uploadUrl: `http://localhost:3000/api/fake-r2/upload?key=${encodeURIComponent(input.key)}&exp=${input.expiresInSec}`,
      key: input.key,
    };
  }

  async createPresignedDownloadUrl(input: {
    key: string;
    expiresInSec: number;
  }) {
    return {
      downloadUrl: `http://localhost:3000/api/fake-r2/download?key=${encodeURIComponent(input.key)}&exp=${input.expiresInSec}`,
    };
  }

  async deleteObject(key: string) {
    this.objects.delete(key);
  }
}

export class FakeEmailSenderAdapter implements EmailSenderPort {
  private readonly sentByIdempotency = new Map<string, { messageId: string }>();
  public readonly sentEmails: Array<{
    idempotencyKey: string;
    messageId: string;
    to: string[];
    subject: string;
    htmlBody: string;
    textBody?: string;
    replyTo?: string;
    tags?: Array<{ name: string; value: string }>;
  }> = [];

  async sendTransactionalEmail(
    input: {
      to: string | string[];
      subject: string;
      htmlBody: string;
      textBody?: string;
      replyTo?: string;
      tags?: Array<{ name: string; value: string }>;
    },
    idempotencyKey: string
  ) {
    const existing = this.sentByIdempotency.get(idempotencyKey);
    if (existing) return existing;

    const created = {
      messageId: `fake_email_${createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 12)}`,
    };
    this.sentByIdempotency.set(idempotencyKey, created);
    this.sentEmails.push({
      idempotencyKey,
      messageId: created.messageId,
      to: Array.isArray(input.to) ? input.to : [input.to],
      subject: input.subject,
      htmlBody: input.htmlBody,
      textBody: input.textBody,
      replyTo: input.replyTo,
      tags: input.tags,
    });
    return created;
  }
}

export class FakeBillingAdapter implements BillingPort {
  private readonly sessionsByIdempotency = new Map<
    string,
    { sessionId: string; checkoutUrl: string }
  >();
  public checkoutCallCount = 0;

  async createCheckoutSession(
    input: {
      workspaceId: string;
      ownerEmail: string;
      plan: PaidPlanTier;
      successUrl: string;
      cancelUrl: string;
      stripeCustomerId?: string | null;
    },
    idempotencyKey: string
  ) {
    const existing = this.sessionsByIdempotency.get(idempotencyKey);
    if (existing) return existing;

    this.checkoutCallCount += 1;
    const hash = createHash("sha256")
      .update(`${idempotencyKey}:${input.workspaceId}:${input.plan}`)
      .digest("hex")
      .slice(0, 14);
    const sessionId = `cs_test_${hash}`;
    const separator = input.successUrl.includes("?") ? "&" : "?";
    const checkoutUrl = `${input.successUrl}${separator}fake_stripe_checkout=1&plan=${encodeURIComponent(
      input.plan
    )}&session_id=${encodeURIComponent(sessionId)}`;

    const created = { sessionId, checkoutUrl };
    this.sessionsByIdempotency.set(idempotencyKey, created);
    return created;
  }

  async createCustomerPortalSession(input: {
    workspaceId: string;
    stripeCustomerId: string;
    returnUrl: string;
  }) {
    const separator = input.returnUrl.includes("?") ? "&" : "?";
    return {
      portalUrl: `${input.returnUrl}${separator}fake_stripe_portal=1&customer=${encodeURIComponent(
        input.stripeCustomerId
      )}`,
    };
  }

  verifyWebhookSignature(input: {
    rawBody: string;
    signatureHeader: string;
    toleranceSec?: number;
    nowEpochSec?: number;
  }): boolean {
    const secret =
      getEnv().STRIPE_WEBHOOK_SECRET ?? "whsec_fake_phase6_default";
    return verifyStripeWebhookSignatureHeader({
      rawBody: input.rawBody,
      signatureHeader: input.signatureHeader,
      webhookSecret: secret,
      toleranceSec: input.toleranceSec,
      nowEpochSec: input.nowEpochSec,
    });
  }
}

export function createFakeProviderRegistry(): ProviderRegistry {
  return {
    mode: "fake",
    socialPublisher: new FakeSocialPublisherAdapter(),
    llmGateway: new FakeLlmGatewayAdapter(),
    imagePlate: new FakeImagePlateAdapter(),
    vision: new FakeVisionAdapter(),
    browserRun: new FakeBrowserRunAdapter(),
    linkedInScraper: new FakeLinkedInScraperAdapter(),
    voiceAgent: new FakeVoiceAgentAdapter(),
    transcriber: new FakeAsyncTranscriberAdapter(),
    auth: new FakeAuthSessionAdapter(),
    storage: new FakeObjectStorageAdapter(),
    email: new FakeEmailSenderAdapter(),
    billing: new FakeBillingAdapter(),
    jobQueue: new FakeJobQueueAdapter(),
  };
}
