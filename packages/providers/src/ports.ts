import type { z } from "zod";
import type { JobQueuePort } from "./job-queue";
import type {
  AccountAnalyticsDto,
  ConnectedLinkedInAccount,
  DomAssetsDto,
  ExtractedBrandVisualsDto,
  LogoCandidate,
  PaidPlanTier,
  PlateSaliencyDto,
  PreparedDailyPostContext,
  PublishPdfCmd,
  PublishPostCmd,
  ScrapedPostDto,
  ScrapedProfileDto,
  VisualQcDto,
} from "@brandtopost/contracts";

export type LlmTaskKind =
  | "writer"
  | "style_cloner"
  | "art_director"
  | "team_rewriter"
  | "brain_synthesizer"
  | "starter_posts"
  | "idea_suggestions"
  | "performance_learner";

export interface SocialPublisherPort {
  createAuthUrl(input: {
    workspaceId: string;
    redirectUri: string;
  }): Promise<{ url: string; externalTeamId: string }>;
  completeAuth(input: {
    workspaceId: string;
    externalTeamId: string;
  }): Promise<ConnectedLinkedInAccount>;
  publishTextOrImage(
    input: PublishPostCmd,
    idempotencyKey: string
  ): Promise<{ externalPostId: string; postUrl?: string }>;
  publishPdfDocument(
    input: PublishPdfCmd,
    idempotencyKey: string
  ): Promise<{ externalPostId: string; postUrl?: string }>;
  postFirstComment(
    input: { externalPostId: string; body: string },
    idempotencyKey: string
  ): Promise<{ commentId: string }>;
  fetchAccountAnalytics(input: {
    externalAccountId: string;
    externalTeamId?: string;
    days: number;
  }): Promise<AccountAnalyticsDto>;
}

export interface LlmGatewayPort {
  generateStructured<T>(req: {
    task: LlmTaskKind;
    promptId: string;
    schema: z.ZodType<T, z.ZodTypeDef, unknown>;
    variables: Record<string, unknown>;
    workspaceId: string;
    correlationId: string;
  }): Promise<{
    data: T;
    modelUsed: string;
    promptVersion: string;
    costMicros: number;
  }>;
}

export interface ImagePlatePort {
  generateCleanPlate(input: {
    prompt: string;
    aspectRatio: "4:5" | "1:1";
    correlationId: string;
  }): Promise<{ pngBuffer: Buffer; costMicros: number }>;
}

export interface ComposeBespokeVisualInput {
  format: "single" | "pdf_deck";
  aspectRatio: "4:5" | "1:1";
  topic: string;
  captionExcerpt: string;
  authorSignature?: string;
  brandBlendUsed: boolean;
  brandName?: string;
  hasBrandLogo: boolean;
  palette: {
    primaryHex: string;
    secondaryHex: string;
    paperHex: string;
    inkHex: string;
    extraHexes?: string[];
  };
  fonts: {
    displayFont: string;
    bodyFont: string;
  };
  artMedium?: string;
  artDirectionBrief?: string;
  customArtDirection?: string;
  slides: Array<{
    slideIndex: number;
    kind: "single" | "cover" | "body" | "closer";
    eyebrow?: string;
    headline: string;
    supportingText?: string;
  }>;
  platePngBuffer?: Buffer;
  plateSource?: "ai_generated" | "brand_asset";
  plateAssetLabel?: string;
  avoidRecentCompositions?: string[];
  entropyNonce?: string;
  repairContext?: {
    previousStyleCss: string;
    previousSlidesHtml: string;
    renderedPngBuffer: Buffer;
    qcCritique: string;
  };
}

export interface VisionPort {
  analyzePlateSaliency(pngBuffer: Buffer): Promise<PlateSaliencyDto>;
  composeBespokeVisual(input: ComposeBespokeVisualInput): Promise<{
    styleCss: string;
    slidesHtml: string;
    compositionSummary: string;
    costMicros: number;
  }>;
  auditRenderedVisual(
    pngBuffer: Buffer,
    intendedHeadline: string,
    options?: {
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
  ): Promise<VisualQcDto>;
  extractBrandKitFromSite(input: {
    screenshotPng: Buffer;
    candidateLogos: LogoCandidate[];
    websiteUrl?: string;
    pageTitle?: string;
    pageDescription?: string;
    pageTextSnippet?: string;
    detectedFonts?: string[];
    detectedHexColors?: string[];
    displayFontCandidates?: string[];
    bodyFontCandidates?: string[];
    cssColorTokens?: Array<{ role: string; hex: string; source: string }>;
    screenshotPalette?: Array<{
      hex: string;
      pct: number;
      saturation: number;
      luminance: number;
      isBackgroundLikely?: boolean;
    }>;
  }): Promise<ExtractedBrandVisualsDto>;
}

export interface BrowserRunPort {
  renderHtmlToPng(
    html: string,
    viewport: { width: number; height: number; deviceScaleFactor: number }
  ): Promise<Buffer>;
  renderHtmlToPdf(
    html: string,
    pageSize: { widthPx: number; heightPx: number }
  ): Promise<Buffer>;
  crawlSite(
    url: string,
    maxPages: number
  ): Promise<{
    pages: Array<{ url: string; title?: string; markdown: string }>;
    screenshotPng: Buffer;
    domAssets: DomAssetsDto;
  }>;
}

export interface LinkedInScraperPort {
  scrapeCreatorPosts(
    linkedinProfileUrl: string,
    limit: number
  ): Promise<{ profile: ScrapedProfileDto; posts: ScrapedPostDto[] }>;
}

export interface VoiceAgentPort {
  createWebCallToken(input: {
    workspaceId: string;
    sessionKind: "onboarding" | "studio";
    contextSummary: string;
    founderName?: string;
    questions?: string[];
    sessionId?: string;
    promptId?: string;
    interviewStyle?: "guided_3q" | "freestyle";
  }): Promise<{ roomName: string; participantToken: string; wsUrl: string }>;
  dispatchOutboundUsCall(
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
  ): Promise<{ livekitCallId: string }>;
  dispatchVerificationCall(
    input: {
      phoneE164: string;
      code: string;
      workspaceId?: string;
      founderName?: string;
    },
    idempotencyKey: string
  ): Promise<{ livekitCallId: string }>;
}

export interface AsyncTranscriberPort {
  transcribeAudioUrl(signedAudioUrl: string): Promise<{
    text: string;
    durationSec: number;
    wordsCount: number;
  }>;
}

export interface AuthenticatedSessionUser {
  userId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  workspaceId: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
}

export interface AuthSessionPort {
  createGoogleOAuthUrl(input: {
    redirectTo: string;
  }): Promise<{ url: string; pkceCodeVerifier?: string }>;
  sendMagicLink(
    input: { email: string; redirectTo: string },
    idempotencyKey: string
  ): Promise<{ sent: boolean; previewUrl?: string }>;
  exchangeCodeForSession(input: {
    code: string;
    emailHint?: string;
    pkceCodeVerifier?: string;
  }): Promise<{ sessionToken: string; user: AuthenticatedSessionUser }>;
  verifySessionToken(
    sessionToken: string
  ): Promise<AuthenticatedSessionUser | null>;
  issueSessionTokenForUser(user: AuthenticatedSessionUser): Promise<string>;
  deleteUser(userId: string): Promise<void>;
}

export interface ObjectStoragePort {
  putObject(input: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<{ key: string; sizeBytes: number }>;
  createPresignedUploadUrl(input: {
    key: string;
    contentType: string;
    expiresInSec: number;
  }): Promise<{ uploadUrl: string; key: string }>;
  createPresignedDownloadUrl(input: {
    key: string;
    expiresInSec: number;
  }): Promise<{ downloadUrl: string }>;
  deleteObject(key: string): Promise<void>;
}

export interface TransactionalEmailInput {
  to: string | string[];
  subject: string;
  htmlBody: string;
  textBody?: string;
  replyTo?: string;
  tags?: Array<{ name: string; value: string }>;
}

export interface EmailSenderPort {
  sendTransactionalEmail(
    input: TransactionalEmailInput,
    idempotencyKey: string
  ): Promise<{ messageId: string }>;
}

export interface BillingPort {
  createCheckoutSession(
    input: {
      workspaceId: string;
      ownerEmail: string;
      plan: PaidPlanTier;
      successUrl: string;
      cancelUrl: string;
      stripeCustomerId?: string | null;
    },
    idempotencyKey: string
  ): Promise<{ sessionId: string; checkoutUrl: string }>;
  createCustomerPortalSession(input: {
    workspaceId: string;
    stripeCustomerId: string;
    returnUrl: string;
  }): Promise<{ portalUrl: string }>;
  verifyWebhookSignature(input: {
    rawBody: string;
    signatureHeader: string;
    toleranceSec?: number;
    nowEpochSec?: number;
  }): boolean;
}

export interface ProviderRegistry {
  mode: "fake" | "live";
  socialPublisher: SocialPublisherPort;
  llmGateway: LlmGatewayPort;
  imagePlate: ImagePlatePort;
  vision: VisionPort;
  browserRun: BrowserRunPort;
  linkedInScraper: LinkedInScraperPort;
  voiceAgent: VoiceAgentPort;
  transcriber: AsyncTranscriberPort;
  auth: AuthSessionPort;
  storage: ObjectStoragePort;
  email: EmailSenderPort;
  billing: BillingPort;
  jobQueue: JobQueuePort;
}
