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
  | "idea_suggestions";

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

export interface VisionPort {
  analyzePlateSaliency(pngBuffer: Buffer): Promise<PlateSaliencyDto>;
  auditRenderedVisual(
    pngBuffer: Buffer,
    intendedHeadline: string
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
    pages: Array<{ url: string; markdown: string }>;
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
  }): Promise<{ roomName: string; participantToken: string; wsUrl: string }>;
  dispatchOutboundUsCall(
    input: {
      phoneE164: string;
      callAttemptId: string;
      contextSummary: string;
    },
    idempotencyKey: string
  ): Promise<{ livekitCallId: string }>;
  dispatchVerificationCall(
    input: { phoneE164: string; code: string },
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

export interface EmailSenderPort {
  sendTransactionalEmail(
    input: {
      to: string;
      subject: string;
      htmlBody: string;
    },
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
