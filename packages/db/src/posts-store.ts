import { randomUUID } from "node:crypto";
import type {
  PostSourceKind,
  PostStatus,
  VisualFormat,
  VisualSpec,
  VisualStatus,
} from "@brandtopost/contracts";
import { getOrCreateWorkspaceCoreState } from "./workspace-store";
import {
  isLivePostgresMode,
  markWorkspacePostDeleted,
  scheduleWorkspacePostgresSync,
} from "./postgres-sync";

export type PostComposerType =
  | "story"
  | "contrarian"
  | "howto"
  | "win"
  | "bts";

export interface WorkspacePostRecord {
  id: string;
  workspaceId: string;
  status: PostStatus;
  statusLabel: string;
  sourceKind: PostSourceKind;
  postType: PostComposerType;
  topic: string;
  proof: string;
  voiceStyleId: string;
  voiceName: string;
  brandBlendUsed: boolean;
  bodyText: string;
  firstCommentText: string;
  autoFirstComment: boolean;
  scheduledForIso: string | null;
  visualFormat: VisualFormat;
  visualStatus: VisualStatus;
  visualSpec: VisualSpec | null;
  visualConceptLabel: string;
  customArtDirection: string;
  brandAssetMode?: "none" | "auto" | "selected";
  selectedBrandAssetId?: string | null;
  uploadedMediaDataUrl: string | null;
  finalAssetR2Key: string | null;
  qcScore: number | null;
  calendarDateIso?: string | null;
  calendarTimeLabel?: string;
  calendarHour?: number;
  externalPostId?: string | null;
  publishedUrl?: string | null;
  publishedAtIso?: string | null;
  firstCommentId?: string | null;
  lastPublishError?: string | null;
  version: number;
  createdAtIso: string;
  updatedAtIso: string;
}

const globalPostsStore = globalThis as unknown as {
  __btpWorkspacePostsStore?: Map<string, WorkspacePostRecord[]>;
};

function getPostsMap(): Map<string, WorkspacePostRecord[]> {
  if (!globalPostsStore.__btpWorkspacePostsStore) {
    globalPostsStore.__btpWorkspacePostsStore = new Map<
      string,
      WorkspacePostRecord[]
    >();
  }
  return globalPostsStore.__btpWorkspacePostsStore;
}

function buildSeedPosts(workspaceId: string): WorkspacePostRecord[] {
  if (isLivePostgresMode()) {
    return [];
  }
  const core = getOrCreateWorkspaceCoreState({
    workspaceId,
    ownerUserId: workspaceId,
    fullName: "Arjun Mehta",
  });
  const brandBlend = core.brand.companyBrandEnabled;
  const accentHex = brandBlend ? core.brand.primaryHex : "#134E8E";
  const authorSig = core.brain.displayName;
  const now = new Date();
  const nowIso = now.toISOString();
  const toLocalDateIso = (offsetDays: number): string => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
  };
  const toOffsetUtcIso = (offsetDays: number, hourUtc: number, minUtc: number): string => {
    const dt = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays, hourUtc, minUtc, 0)
    );
    return dt.toISOString();
  };

  const post1Id = randomUUID();
  const post2Id = randomUUID();
  const post3Id = randomUUID();
  const post4Id = randomUUID();
  const post5Id = randomUUID();

  return [
    {
      id: post1Id,
      workspaceId,
      status: "scheduled",
      statusLabel: `Scheduled · ${toLocalDateIso(1)} 09:30`,
      sourceKind: "voice_self",
      postType: "howto",
      topic: "How cutting 5 messy pricing tiers down to 2 lifted conversion +31%",
      proof: "+31% demo-to-paid in 10 days",
      voiceStyleId: "own",
      voiceName: "My own voice",
      brandBlendUsed: brandBlend,
      bodyText:
        "Last week we killed our complicated 5-tier pricing page and replaced it with 2 clean plans.\n\n1. Audited every question prospects asked on pricing calls.\n2. Removed 3 overlapping add-on tiers.\n3. Named each plan after the exact buyer stage.\n\nDemo-to-paid conversion jumped 31% in 10 days.\n\nConfused buyers never ask clarifying questions. They quietly close the tab.",
      firstCommentText: brandBlend
        ? `Try unlimited voice interviews + free MCP here: ${core.brand.websiteUrl}`
        : "",
      autoFirstComment: true,
      scheduledForIso: toOffsetUtcIso(1, 4, 0),
      calendarDateIso: toLocalDateIso(1),
      calendarTimeLabel: "09:30 AM",
      calendarHour: 9,
      visualFormat: "pdf_deck",
      visualStatus: "ready",
      visualConceptLabel: "5-Slide Editorial Vector PDF Deck",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: `workspaces/${workspaceId}/posts/${post1Id}/v1/deck.pdf`,
      qcScore: 9,
      version: 2,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      visualSpec: {
        version: 1,
        aspectRatio: "4:5",
        visualFamily: "matte_text_plate",
        brandBlendUsed: brandBlend,
        palette: {
          paperHex: "#F7F6F2",
          inkHex: "#121210",
          accentHex,
        },
        fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
        authorSignature: authorSig,
        slides: [
          {
            slideIndex: 0,
            kind: "cover",
            eyebrow: "PRICING TEARDOWN",
            headline: "How 2 clean plans beat 5 pricing tiers.",
            supportingText: "+31% demo-to-paid conversion in 10 days.",
            layoutMode: "matte_editorial",
            solvedBox: { origin_x: 0.08, origin_y: 0.34, width: 0.82, height: 0.4 },
            measuredLuminance: brandBlend ? 45 : 245,
            textInkHex: brandBlend ? "#FAF7F2" : "#121210",
            logoCorner: "top_left",
            logoVariant: brandBlend ? "light_svg" : "monogram",
          },
          {
            slideIndex: 1,
            kind: "body",
            eyebrow: "01 · THE FRICTION",
            headline: "Five tiers forced warm buyers to do spreadsheet math.",
            supportingText:
              "Prospects spent half the demo asking which add-on unlocked which feature instead of talking about outcomes.",
            layoutMode: "matte_editorial",
            solvedBox: { origin_x: 0.08, origin_y: 0.28, width: 0.82, height: 0.46 },
            measuredLuminance: 245,
            textInkHex: "#121210",
            logoCorner: "top_left",
            logoVariant: brandBlend ? "dark_svg" : "monogram",
          },
          {
            slideIndex: 2,
            kind: "body",
            eyebrow: "02 · THE SHIFT",
            headline: "We collapsed everything into Solo and Team.",
            supportingText: "+31% demo-to-paid lift within 10 days of shipping.",
            layoutMode: "svg_data",
            solvedBox: { origin_x: 0.08, origin_y: 0.16, width: 0.84, height: 0.62 },
            measuredLuminance: 245,
            textInkHex: "#121210",
            logoCorner: "top_left",
            logoVariant: brandBlend ? "dark_svg" : "monogram",
          },
          {
            slideIndex: 3,
            kind: "body",
            eyebrow: "03 · THE RULE",
            headline: "Name each tier after the buyer's exact stage.",
            supportingText:
              "When a founder recognizes themselves in 3 seconds, pricing stops being an objection.",
            layoutMode: "matte_editorial",
            solvedBox: { origin_x: 0.08, origin_y: 0.28, width: 0.82, height: 0.46 },
            measuredLuminance: 245,
            textInkHex: "#121210",
            logoCorner: "top_left",
            logoVariant: brandBlend ? "dark_svg" : "monogram",
          },
          {
            slideIndex: 4,
            kind: "closer",
            eyebrow: "TAKEAWAY",
            headline: "Confused buyers never ask. They quietly leave.",
            supportingText: brandBlend ? core.brand.brandName : authorSig,
            layoutMode: "matte_editorial",
            solvedBox: { origin_x: 0.08, origin_y: 0.36, width: 0.82, height: 0.36 },
            measuredLuminance: 245,
            textInkHex: "#121210",
            logoCorner: "bottom_right",
            logoVariant: brandBlend ? "dark_svg" : "monogram",
          },
        ],
      },
    },
    {
      id: post2Id,
      workspaceId,
      status: "draft",
      statusLabel: "Draft",
      sourceKind: "guided",
      postType: "contrarian",
      topic: "Everyone tells founders to post daily AI templates",
      proof: "Audited 20 B2B accounts and reach dropped on 17",
      voiceStyleId: "blunt_operator",
      voiceName: "Blunt Operator",
      brandBlendUsed: brandBlend,
      bodyText:
        "Unpopular truth:\n\nDaily AI templates are quietly killing your LinkedIn pipeline.\n\nWe audited 20 B2B founder accounts running them. 17 watched their reach collapse.\n\nLast month a founder ditched templates, recorded a 2-minute raw voice note right after a call, and booked 6 inbound demos in 7 days.\n\nLinkedIn is rarely a writing problem. It is a capture problem.",
      firstCommentText: "",
      autoFirstComment: true,
      scheduledForIso: null,
      calendarDateIso: toLocalDateIso(4),
      calendarTimeLabel: "Idea slot",
      calendarHour: 9,
      visualFormat: "single",
      visualStatus: "ready",
      visualConceptLabel: "Editorial Bottom Paper Band · Still-Life",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: `workspaces/${workspaceId}/posts/${post2Id}/v1/final.png`,
      qcScore: 9,
      version: 1,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      visualSpec: {
        version: 1,
        aspectRatio: "4:5",
        visualFamily: "editorial_still_life",
        brandBlendUsed: brandBlend,
        palette: {
          paperHex: "#F7F6F2",
          inkHex: "#121210",
          accentHex,
        },
        fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
        authorSignature: authorSig,
        slides: [
          {
            slideIndex: 0,
            kind: "single",
            eyebrow: "20-ACCOUNT AUDIT",
            headline: "2 spoken stories beat 30 AI templates.",
            supportingText: "6 inbound demos booked in 7 days.",
            layoutMode: "bottom_paper_band",
            solvedBox: { origin_x: 0.065, origin_y: 0.79, width: 0.76, height: 0.17 },
            measuredLuminance: 247,
            textInkHex: "#121210",
            logoCorner: "bottom_right",
            logoVariant: brandBlend ? "dark_svg" : "monogram",
          },
        ],
      },
    },
    {
      id: post3Id,
      workspaceId,
      status: "planned",
      statusLabel: "Planned · Idea slot",
      sourceKind: "guided",
      postType: "win",
      topic: "How we cut a 4-second search query down to 180ms in 30 lines",
      proof: "4,000ms to 180ms in 1 afternoon",
      voiceStyleId: "own",
      voiceName: "My own voice",
      brandBlendUsed: false,
      bodyText:
        "We almost tripled our server bill to fix a 30-line query bug.\n\n1. Stopped guessing it was a database scaling issue.\n2. Profiled the exact query plan first.\n3. Added 1 composite index and killed 2 redundant joins.\n\nSearch latency dropped from 4,000ms to 180ms in 1 afternoon.\n\nMeasure the actual bottleneck before rewriting the system.",
      firstCommentText: "",
      autoFirstComment: false,
      scheduledForIso: null,
      calendarDateIso: toLocalDateIso(2),
      calendarTimeLabel: "Idea slot",
      calendarHour: 10,
      visualFormat: "single",
      visualStatus: "ready",
      visualConceptLabel: "Programmatic Vector SVG Metric Chart",
      customArtDirection: "",
      uploadedMediaDataUrl: null,
      finalAssetR2Key: `workspaces/${workspaceId}/posts/${post3Id}/v1/final.png`,
      qcScore: 9,
      version: 2,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      visualSpec: {
        version: 1,
        aspectRatio: "4:5",
        visualFamily: "vector_svg_data",
        brandBlendUsed: false,
        palette: {
          paperHex: "#F7F6F2",
          inkHex: "#121210",
          accentHex: "#134E8E",
        },
        fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
        authorSignature: authorSig,
        slides: [
          {
            slideIndex: 0,
            kind: "single",
            eyebrow: "ENGINEERING LOG",
            headline: "4,000ms down to 180ms in 30 lines.",
            supportingText: "1 composite index · 0 infrastructure upgrades",
            layoutMode: "svg_data",
            solvedBox: { origin_x: 0.07, origin_y: 0.1, width: 0.86, height: 0.7 },
            measuredLuminance: 245,
            textInkHex: "#121210",
              logoCorner: "top_right",
              logoVariant: "monogram",
            },
          ],
        },
      },
      {
        id: post4Id,
        workspaceId,
        status: "scheduled",
        statusLabel: `Scheduled · ${toLocalDateIso(3)} 10:00`,
        sourceKind: "guided",
        postType: "bts",
        topic: "BrandToPost Launch + Free Remote MCP Server for Claude & ChatGPT",
        proof: "Unlimited web voice interviews + 4:5 vector visuals",
        voiceStyleId: "own",
        voiceName: "My own voice",
        brandBlendUsed: brandBlend,
        bodyText:
          "Why we included a free remote MCP server on our $0 starter plan:\n\n1. Founders already brainstorm inside Claude and ChatGPT all day.\n2. Copy-pasting generic drafts into LinkedIn ruins your real voice.\n3. Connecting My Brain + safe Planned calendar slots keeps you in control.\n\nAI should draft in your voice, never publish behind your back.",
        firstCommentText: brandBlend
          ? `Connect Claude or ChatGPT free: ${core.brand.websiteUrl}`
          : "",
        autoFirstComment: true,
        scheduledForIso: toOffsetUtcIso(3, 4, 30),
        calendarDateIso: toLocalDateIso(3),
        calendarTimeLabel: "10:00 AM",
        calendarHour: 10,
        visualFormat: "pdf_deck",
        visualStatus: "ready",
        visualConceptLabel: "3-Slide Editorial Vector PDF Deck",
        customArtDirection: "",
        uploadedMediaDataUrl: null,
        finalAssetR2Key: `workspaces/${workspaceId}/posts/${post4Id}/v1/deck.pdf`,
        qcScore: 9,
        version: 2,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        visualSpec: {
          version: 1,
          aspectRatio: "4:5",
          visualFamily: "matte_text_plate",
          brandBlendUsed: brandBlend,
          palette: {
            paperHex: "#F7F6F2",
            inkHex: "#121210",
            accentHex,
          },
          fonts: { displayFont: "Instrument Serif", bodyFont: "Inter" },
          authorSignature: authorSig,
          slides: [
            {
              slideIndex: 0,
              kind: "cover",
              eyebrow: "BEHIND THE BUILD",
              headline: "Why we made our Claude & ChatGPT MCP server free.",
              supportingText: "Real voice + safe inert Planned slots.",
              layoutMode: "matte_editorial",
              solvedBox: { origin_x: 0.08, origin_y: 0.32, width: 0.82, height: 0.42 },
              measuredLuminance: 245,
              textInkHex: "#121210",
              logoCorner: "top_left",
              logoVariant: brandBlend ? "dark_svg" : "monogram",
            },
          ],
        },
      },
      {
        id: post5Id,
        workspaceId,
        status: "published",
        statusLabel: "Published · 24,810 views",
        sourceKind: "voice_self",
        postType: "story",
        topic: "A 2-minute voice rant booked 6 inbound demos in 7 days",
        proof: "24,810 impressions · 64 comments · 6 demos",
        voiceStyleId: "own",
        voiceName: "My own voice",
        brandBlendUsed: brandBlend,
        bodyText:
          "A 2-minute raw voice rant booked 6 inbound demos in 7 days.\n\nZero prompt engineering.\nZero em dashes.\nZero engagement pods.\n\nJust one honest customer story captured 30 seconds after hanging up the call.\n\nBuyers can smell polished AI brochures in 2 seconds. Speak plainly and ship the real lesson.",
        firstCommentText: "",
        autoFirstComment: true,
        scheduledForIso: toOffsetUtcIso(-2, 4, 0),
        calendarDateIso: toLocalDateIso(-2),
        calendarTimeLabel: "09:30 AM",
        calendarHour: 9,
        externalPostId: "li_post_demo_01",
        publishedUrl: "https://www.linkedin.com/feed/update/urn:li:share:demo01",
        publishedAtIso: toOffsetUtcIso(-2, 4, 0),
        visualFormat: "none",
        visualStatus: "none",
        visualSpec: null,
        visualConceptLabel: "Text-only post",
        customArtDirection: "",
        uploadedMediaDataUrl: null,
        finalAssetR2Key: null,
        qcScore: null,
        version: 3,
        createdAtIso: toOffsetUtcIso(-3, 4, 0),
        updatedAtIso: toOffsetUtcIso(-2, 4, 0),
      },
    ];
  }

export function getOrCreateWorkspacePosts(
  workspaceId: string
): WorkspacePostRecord[] {
  const map = getPostsMap();
  const existing = map.get(workspaceId);
  if (existing) {
    return structuredClone(existing);
  }
  const seeded = buildSeedPosts(workspaceId);
  map.set(workspaceId, seeded);
  return structuredClone(seeded);
}

export function prependWorkspacePost(
  workspaceId: string,
  post: WorkspacePostRecord
): WorkspacePostRecord[] {
  const current = getOrCreateWorkspacePosts(workspaceId);
  const next = [structuredClone(post), ...current];
  getPostsMap().set(workspaceId, next);
  scheduleWorkspacePostgresSync(workspaceId);
  return structuredClone(next);
}

export function updateWorkspacePostById(
  workspaceId: string,
  postId: string,
  mutator: (draft: WorkspacePostRecord) => void
): WorkspacePostRecord | null {
  const current = getOrCreateWorkspacePosts(workspaceId);
  const idx = current.findIndex((p) => p.id === postId);
  const found = idx >= 0 ? current[idx] : undefined;
  if (!found || idx < 0) {
    return null;
  }

  const clone = structuredClone(found);
  mutator(clone);
  clone.updatedAtIso = new Date().toISOString();
  current[idx] = clone;
  getPostsMap().set(workspaceId, current);
  scheduleWorkspacePostgresSync(workspaceId);
  return structuredClone(clone);
}

export function deleteWorkspacePostById(
  workspaceId: string,
  postId: string
): WorkspacePostRecord[] {
  const current = getOrCreateWorkspacePosts(workspaceId);
  const filtered = current.filter((p) => p.id !== postId);
  getPostsMap().set(workspaceId, filtered);
  markWorkspacePostDeleted(workspaceId, postId);
  scheduleWorkspacePostgresSync(workspaceId);
  return structuredClone(filtered);
}

export function listAllWorkspacePostsAcrossStore(): WorkspacePostRecord[] {
  const out: WorkspacePostRecord[] = [];
  for (const posts of getPostsMap().values()) {
    for (const post of posts) {
      out.push(structuredClone(post));
    }
  }
  return out;
}

export function findWorkspacePostAcrossStore(
  predicate: (post: WorkspacePostRecord) => boolean
): WorkspacePostRecord | null {
  for (const posts of getPostsMap().values()) {
    for (const post of posts) {
      if (predicate(post)) {
        return structuredClone(post);
      }
    }
  }
  return null;
}
