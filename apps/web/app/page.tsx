import type { Metadata } from "next";
import { ICP_CREATORS_BY_ROLE } from "@brandtopost/core";
import { REAL_ICP_INSPIRATION_POSTS } from "@brandtopost/db";
import Link from "next/link";
import type {
  RealCreatorStyleDto,
  RealFeedPostDto,
} from "./_components/landing/real-feed-data";
import { Reveal } from "./_components/landing/reveal";
import {
  BrainAndBrandDnaSim,
  VoiceCaptureStudioSim,
} from "./_components/landing/sim-brain-and-voice";
import {
  CalendarAndAnalyticsSim,
  TeamPostsStudioSim,
} from "./_components/landing/sim-calendar-and-team";
import {
  FullWorkspaceTourSim,
  HeroWorkspaceSim,
} from "./_components/landing/sim-hero-and-tour";
import {
  InspirationAndRepurposeSim,
  PostsStudioSim,
} from "./_components/landing/sim-repurpose-and-studio";

export const metadata: Metadata = {
  title: "BrandToPost | Your AI Marketing Companion for Consultants & Founders",
  description:
    "Your AI marketing companion for consultants and founders. Build your Brand Brain (usable in Claude via MCP), get daily channel research across X, Facebook and LinkedIn, review festival and news campaign ideas, and approve every post—you stay the boss.",
  keywords: [
    "AI marketing companion",
    "Marketing companion for consultants",
    "Marketing companion for founders",
    "Brand Brain Claude MCP",
    "Daily social channel research",
    "AI campaign suggestions",
    "Approval-first post scheduling",
    "AI calling assistant for marketing",
    "Personal branding for consultants and founders",
  ],
  openGraph: {
    title: "BrandToPost | Your AI Marketing Companion for Consultants & Founders",
    description:
      "Build your Brand Brain (usable in Claude via MCP), let agents research X, Facebook and LinkedIn daily, review timely campaigns, and stay the boss—nothing forced.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "BrandToPost | Your AI Marketing Companion for Consultants & Founders",
    description:
      "A marketing companion, not a daily interview. Build your Brain, get daily channel research, approve timely campaigns, and check in only on your schedule.",
  },
};

/* -------------------------------------------------------------------------- */
/* REAL FAST-FEED & REAL 180-CREATOR CATALOG PROJECTION (SERVER-SIDE)         */
/* -------------------------------------------------------------------------- */

const CURATED_FEED_SLUGS = [
  "retentionadam",
  "marclouvion",
  "spenserskates",
  "parrsam",
  "patrickccampbell",
  "nathanbarry",
  "devinreed",
  "davidcbaker",
  "wadefoster",
] as const;

const CURATED_CREATOR_SLUGS = [
  "justinwelsh",
  "dharmesh",
  "jasonmlemkin",
  "randfishkin",
  "karrisaarinen",
  "rauchg",
] as const;

function buildRealFeedSlice(): ReadonlyArray<RealFeedPostDto> {
  const bySlug = new Map(
    REAL_ICP_INSPIRATION_POSTS.map((p) => [p.creatorSlug, p])
  );
  const picked = CURATED_FEED_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (p): p is (typeof REAL_ICP_INSPIRATION_POSTS)[number] => Boolean(p)
  );
  const source =
    picked.length >= 3 ? picked : REAL_ICP_INSPIRATION_POSTS.slice(0, 9);

  return source.map((post) => {
    const media = post.media;
    if (media?.kind === "candid-photo") {
      return {
        id: post.id,
        creatorSlug: post.creatorSlug,
        author: post.author,
        role: post.role,
        avatar: post.avatar,
        dateLabel: post.dateLabel,
        topic: post.topic,
        outlier: post.outlier,
        likes: post.likes,
        comments: post.comments,
        reposts: post.reposts,
        saved: post.saved,
        preview: post.preview,
        full: post.full,
        mediaKind: "candid-photo",
        mediaImg: media.img,
      };
    }
    return {
      id: post.id,
      creatorSlug: post.creatorSlug,
      author: post.author,
      role: post.role,
      avatar: post.avatar,
      dateLabel: post.dateLabel,
      topic: post.topic,
      outlier: post.outlier,
      likes: post.likes,
      comments: post.comments,
      reposts: post.reposts,
      saved: post.saved,
      preview: post.preview,
      full: post.full,
      mediaKind: "text-only",
    };
  });
}

function buildRealCreatorsSlice(): ReadonlyArray<RealCreatorStyleDto> {
  const allCreators = Object.values(ICP_CREATORS_BY_ROLE).flat();
  const bySlug = new Map(allCreators.map((c) => [c.linkedinSlug, c]));
  const picked = CURATED_CREATOR_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (c): c is (typeof allCreators)[number] => Boolean(c)
  );
  const source = picked.length >= 4 ? picked : allCreators.slice(0, 6);

  return source.map((c) => ({
    id: c.id,
    linkedinSlug: c.linkedinSlug,
    icpRole: c.icpRole,
    name: c.name,
    initials: c.initials,
    avatarBg: c.avatarBg,
    avatarUrl: c.avatarUrl,
    shortTag: c.shortTag,
    headline: c.headline,
    sourceUrl: c.sourceUrl ?? `https://www.linkedin.com/in/${c.linkedinSlug}`,
    postsAnalyzedCount: c.postsAnalyzedCount,
    avgChars: c.avgChars,
    oneLinePct: c.oneLinePct,
    hookMaxChars: c.voiceProfileV6?.mobileFormatting.hookMaxChars ?? 110,
    maxLinesPerParagraph:
      c.voiceProfileV6?.mobileFormatting.maxLinesPerParagraph ?? 2,
    usesNumberedLists:
      c.voiceProfileV6?.mobileFormatting.usesNumberedLists ?? false,
    signatureMoves: c.voiceProfileV6?.signatureMoves ?? [],
    hardRules: c.voiceProfileV6?.hardRules ?? [],
    samplePost: c.samplePost,
  }));
}

const REAL_FEED_SLICE = buildRealFeedSlice();
const REAL_CREATORS_SLICE = buildRealCreatorsSlice();

/* -------------------------------------------------------------------------- */
/* COPY DATA — COMPANION, NOT INTERVIEW POSITIONING                           */
/* -------------------------------------------------------------------------- */

const PROBLEM_MOMENTS: ReadonlyArray<string> = [
  "You know your ICP and your market, but staying visible keeps slipping down the list.",
  "Trends, algorithms and formats shift across X, Facebook and LinkedIn every week.",
  "Relevant industry news and festival moments pass before a campaign is ready.",
  "Generic AI tools force you to re-explain your business from scratch every session.",
  "Rigid routines and forced daily prompts break the moment client work gets busy.",
];

const PAIN_CARDS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "No persistent brand memory",
    body: "Re-explaining your ICP, competitors, voice and industry on every prompt wastes hours and still misses the mark.",
  },
  {
    title: "Blind to shifting channels",
    body: "Trends, algorithms and winning formats change daily across X, Facebook and LinkedIn while you’re running the business.",
  },
  {
    title: "Missed timely moments",
    body: "Festivals, seasonal peaks and breaking industry news come and go without a relevant campaign ready to review.",
  },
  {
    title: "Generic AI output",
    body: "Without real context on your target market and competitors, AI drafts sound polished—and completely interchangeable.",
  },
  {
    title: "Forced, rigid workflows",
    body: "Daily “interviews” and inflexible autoposting tools feel like homework instead of genuine marketing leverage.",
  },
  {
    title: "No calm approval loop",
    body: "Without flexible scheduling and clear sign-off, publishing either stalls completely or goes live without your judgment.",
  },
];

const WORKFLOW_CARDS: ReadonlyArray<{
  num: string;
  title: string;
  lead: string;
  body: string;
  cta: string;
  href: string;
}> = [
  {
    num: "01",
    title: "Build your Brain",
    lead: "Teach your companion once—use it in Claude too.",
    body: "Capture your ICP, competitors, voice, target market and industry in one living Brain—usable right inside BrandToPost and in Claude via MCP.",
    cta: "Explore Brand Brain →",
    href: "#brand-dna",
  },
  {
    num: "02",
    title: "Daily channel research",
    lead: "Agents watch your platforms every day.",
    body: "Research agents monitor X, Facebook, LinkedIn and your industry daily for emerging trends, algorithm shifts and formats that are working now.",
    cta: "Explore channel research →",
    href: "#repurpose",
  },
  {
    num: "03",
    title: "Campaigns & scheduling",
    lead: "Timely ideas, flexible approval-first queue.",
    body: "Get proactive campaign suggestions around festivals and industry news, edit in your voice, and schedule flexibly—only after you approve.",
    cta: "Explore scheduling →",
    href: "#calendar",
  },
  {
    num: "04",
    title: "Calling assistant",
    lead: "A feedback & learning loop on your schedule.",
    body: "Set when your calling assistant checks in, with an optional summary beforehand—so your companion keeps learning without ever forcing a daily interview.",
    cta: "Explore calling assistant →",
    href: "#calling-assistant",
  },
];

const BRAND_DNA_PILLARS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Your ICP",
    body: "The exact clients or buyers you serve, their pains, objections and what earns their trust.",
  },
  {
    title: "Your competitors",
    body: "Who sits beside you in the market, how they talk and what sets your perspective apart.",
  },
  {
    title: "Your voice",
    body: "Your tone, vocabulary, phrasing rhythm and the clichés you never want near your name.",
  },
  {
    title: "Your target market",
    body: "Segments, buyer maturity, positioning angles and the real language your market uses.",
  },
  {
    title: "Your industry",
    body: "Category shifts, recurring debates, seasonal rhythms and context that keeps every take relevant.",
  },
  {
    title: "Your proof & boundaries",
    body: "Real client outcomes, lived lessons and hard guardrails so drafts never invent unsupported claims.",
  },
  {
    title: "Usable in Claude via MCP",
    body: "Plug your Brand Brain directly into Claude through MCP so your marketing memory travels wherever you think.",
  },
];

const REPURPOSE_FORMATS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "LinkedIn formats & algorithms",
    body: "Daily tracking of hooks, pacing, single visual plates and PDF carousels earning reach right now.",
  },
  {
    title: "X trends & sharp takes",
    body: "Spot active industry conversations and turn them into concise points of view in your voice.",
  },
  {
    title: "Facebook & community angles",
    body: "Adapt updates, stories and local or seasonal tie-ins to match how your audience engages there.",
  },
  {
    title: "Format pattern detection",
    body: "See which structures—teardowns, checklists, contrarian notes or carousels—are outperforming baseline reach.",
  },
  {
    title: "News-driven angles",
    body: "Surface relevant industry news early and connect it back to your ICP and positioning.",
  },
  {
    title: "Festival & seasonal campaigns",
    body: "Receive proactive campaign ideas ahead of festivals, milestones and key calendar dates.",
  },
];

const STUDIO_FEATURES: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Brain-powered drafting",
    body: "Every draft uses your ICP, competitors, voice, target market and industry automatically.",
  },
  {
    title: "Timely campaign angles",
    body: "Turn festival moments, industry news and daily research findings into practical, opinion-led or educational posts.",
  },
  {
    title: "Channel-native formats",
    body: "Tailor structure, hook length, visuals and carousels for LinkedIn, X and Facebook.",
  },
  {
    title: "Fast human direction",
    body: "Sharpen an angle, tighten the hook or tweak the tone in seconds without starting from zero.",
  },
  {
    title: "Grounded in real proof",
    body: "Keeps your actual client lessons and positioning connected—zero generic AI fluff.",
  },
  {
    title: "Approval-first always",
    body: "Nothing goes live without your sign-off. You stay the boss of every post.",
  },
];

const CALENDAR_FEATURES: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Festival & news campaigns",
    body: "Proactive campaign suggestions lined up around upcoming festivals, events and timely industry news.",
  },
  {
    title: "Flexible post scheduling",
    body: "Schedule on your rhythm, move slots freely or pause anytime—no rigid cadence is ever forced on you.",
  },
  {
    title: "Explicit user approval",
    body: "Planned slots stay safely inert until you review and approve them to publish.",
  },
  {
    title: "Channel-specific previews",
    body: "Inspect exact formatting, hooks and visuals before anything leaves your workspace.",
  },
  {
    title: "Claude MCP built in",
    body: "Access your Brain, drafts and calendar right inside Claude via MCP whenever you prefer working there.",
  },
  {
    title: "Feedback & learning loop",
    body: "Every edit, approval and scheduled assistant call teaches your companion what resonates with your audience.",
  },
];

const TEAM_FEATURES: ReadonlyArray<string> = [
  "Shared Brand Brain across your ICP, market and competitors.",
  "Individual voice profiles for founders, consultants and partners.",
  "Shared campaign suggestions around news and festivals.",
  "Simple no-login review links for quick sign-off.",
  "Approval-first publishing with zero forced schedules.",
  "Centralized flexible calendar for everyone.",
];

const WHO_CARDS: ReadonlyArray<{
  role: string;
  headline: string;
  body: string;
  cta: string;
}> = [
  {
    role: "Consultants",
    headline: "Stay visible to ideal clients without losing billable hours.",
    body: "Build your Brain around your ICP, competitors and voice, get daily channel research and festival or news campaign ideas, and use your calling assistant on your own schedule.",
    cta: "Join early access for consultants →",
  },
  {
    role: "Founders",
    headline: "The same calm marketing companion while you build the business.",
    body: "Use the exact same journey—build your Brand Brain (usable in Claude via MCP), review daily channel trends and timely campaigns, and approve every post on your terms.",
    cta: "Join early access for founders →",
  },
  {
    role: "Business owners & advisors",
    headline: "Consistent presence without turning marketing into homework.",
    body: "Let research agents track what’s working across X, Facebook and LinkedIn while you steer direction and approve what fits your calendar.",
    cta: "Join early access for owners →",
  },
  {
    role: "Lean teams",
    headline: "Keep multiple voices sharp around one Brand Brain.",
    body: "Coordinate leadership and team perspectives with timely campaign planning, clean review links and full human control.",
    cta: "Join early access for teams →",
  },
];

const COMPARISON_ROWS: ReadonlyArray<{ traditional: string; b2p: string }> = [
  {
    traditional: "Forced daily “interviews” or rigid content chores",
    b2p: "Calling assistant only on your schedule, with optional pre-call summary",
  },
  {
    traditional: "Re-explain your ICP, market and voice on every prompt",
    b2p: "One Brand Brain (ICP, competitors, voice, industry) usable in Claude via MCP",
  },
  {
    traditional: "Guess what formats and topics are working",
    b2p: "Agents research X, Facebook and LinkedIn daily for trends, algorithms and formats",
  },
  {
    traditional: "Miss relevant news and festival moments",
    b2p: "Proactive campaign suggestions around timely news and festivals",
  },
  {
    traditional: "Blank-page panic or risky hands-off autoposting",
    b2p: "Flexible scheduling where every single post waits for your approval",
  },
  {
    traditional: "Static AI prompts that never improve",
    b2p: "Continuous feedback and learning loop that gets sharper with you",
  },
];

const TRUST_COMMITMENTS: ReadonlyArray<string> = [
  "Approve every draft before anything is scheduled or published.",
  "Set your own calling assistant schedule—and pause or skip anytime.",
  "Receive an optional pre-call summary so every check-in stays focused.",
  "Use your Brand Brain directly inside Claude via MCP whenever you want.",
  "Keep drafts grounded in your real ICP, proof and voice—no invented claims.",
  "Stay the boss of every campaign, channel and timing decision.",
];

/* -------------------------------------------------------------------------- */
/* JSON-LD STRUCTURED DATA (SECTION 20)                                       */
/* -------------------------------------------------------------------------- */

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "BrandToPost",
      url: "https://brandtopost.com/",
      logo: "https://brandtopost.com/b2plogo.png",
    },
    {
      "@type": "WebSite",
      name: "BrandToPost",
      url: "https://brandtopost.com/",
    },
    {
      "@type": "SoftwareApplication",
      name: "BrandToPost",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "AI marketing companion for consultants and founders: build a Brand Brain usable in Claude via MCP, get daily channel research across X, Facebook and LinkedIn, review timely festival and news campaigns, and check in with a user-scheduled calling assistant while staying in full control.",
      url: "https://brandtopost.com/",
    },
  ],
};

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#0A0A0A]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />

      {/* Sticky Pure White Header */}
      <header className="sticky top-0 z-30 h-16 w-full bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#0562EF]/15">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3 sm:gap-6">
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={28}
              height={28}
              className="w-7 h-7 object-contain shrink-0 rounded-lg"
            />
            <span className="font-display text-sm sm:text-base font-semibold text-[#0A0A0A]">
              BrandToPost
            </span>
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-4 text-xs sm:text-sm font-medium shrink-0">
            <Link
              href="/login"
              className="text-[#0A0A0A]/70 hover:text-[#0562EF] transition-colors whitespace-nowrap"
            >
              Log in
            </Link>
            <Link
              href="/waitlist"
              className="rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-3.5 sm:px-5 py-2 sm:py-2.5 transition whitespace-nowrap"
            >
              Join early access
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* SECTION 1: HERO (Pure #FFFFFF + Bold #0562EF) */}
        <section className="bg-[#FFFFFF] pt-14 pb-20 sm:pt-20 sm:pb-24">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-3xl">
              <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                YOUR MARKETING COMPANION · YOU STAY THE BOSS
              </p>

              <h1 className="mt-4 font-display font-semibold text-5xl sm:text-7xl lg:text-[76px] leading-[0.98] text-[#0A0A0A] text-balance">
                A marketing companion built for you.{" "}
                <span className="text-[#0562EF]">Nothing forced.</span>
              </h1>

              <p className="mt-5 max-w-xl text-lg sm:text-xl leading-relaxed text-[#0A0A0A]/70">
                Built for consultants and founders. Build a Brand Brain you can
                even use in Claude via MCP, let agents research your channels
                daily, approve timely campaigns, and check in with your calling
                assistant on your own schedule.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  href="/waitlist"
                  className="inline-flex items-center justify-center rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-7 py-3.5 text-sm sm:text-base transition"
                >
                  Join early access →
                </Link>
                <a
                  href="#product-demo"
                  className="inline-flex items-center justify-center rounded-full border border-[#0562EF]/25 hover:border-[#0562EF] text-[#0562EF] font-medium px-7 py-3.5 text-sm sm:text-base transition"
                >
                  See how it works →
                </a>
              </div>
            </div>

            {/* Interactive End-to-End Hero Workspace Simulation */}
          </div>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-12 sm:mt-14">
            <HeroWorkspaceSim />
          </div>
        </section>

        {/* SECTION 2: PROBLEM (Full-Bleed #0562EF + Pure #FFFFFF) */}
        <section className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 space-y-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-6 space-y-4">
                <Reveal variant="up">
                  <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/80">
                    THE MARKETING PROBLEM
                  </p>
                  <h2 className="mt-3 font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                    Marketing shouldn’t feel like a second job—or a daily
                    interview.
                  </h2>
                </Reveal>
              </div>

              <div className="lg:col-span-6 space-y-5">
                <Reveal variant="up" delayMs={80}>
                  <div className="border-l-2 border-[#FFFFFF] pl-5 space-y-2 text-base sm:text-lg text-[#FFFFFF]">
                    {PROBLEM_MOMENTS.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                  <div className="mt-5 space-y-2.5 text-base text-[#FFFFFF]/80 leading-relaxed">
                    <p>
                      You don’t need another tool nagging you with a daily
                      interrogation or pushing a rigid routine. You need a sharp
                      marketing companion that watches your channels, remembers
                      your market, and puts timely ideas in front of you.
                    </p>
                    <p className="font-semibold text-[#FFFFFF]">
                      You stay the boss. Nothing publishes—and no call
                      happens—unless you choose it.
                    </p>
                  </div>
                </Reveal>
              </div>
            </div>

            {/* 6 Pain Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {PAIN_CARDS.map((card, idx) => (
                <Reveal key={card.title} variant="up" delayMs={idx * 60}>
                  <div className="h-full rounded-2xl bg-[#FFFFFF]/10 border border-[#FFFFFF]/20 p-6 space-y-2">
                    <h3 className="font-display font-semibold text-xl text-[#FFFFFF]">
                      {card.title}
                    </h3>
                    <p className="text-sm sm:text-base leading-relaxed text-[#FFFFFF]/80">
                      {card.body}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>

            <Reveal variant="up">
              <p className="font-display font-semibold text-2xl sm:text-3xl leading-snug max-w-3xl text-[#FFFFFF]">
                You don’t need to become a full-time marketer. You need a
                marketing companion that brings the research, drafts and
                campaign ideas—while you call the shots.
              </p>
            </Reveal>
          </div>
        </section>

        {/* SECTION 3: MEET BRANDTOPOST + INTERACTIVE 6-SCREEN PRODUCT DEMO (#FFFFFF) */}
        <section id="product-demo" className="bg-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 space-y-16">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs tracking-[0.12em] font-semibold text-[#0562EF]">
                  Meet BrandToPost
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  One calm journey—for consultants and founders alike.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  Build your Brain once, let agents research your channels every
                  day, review timely campaign ideas around festivals and news,
                  and check in with your calling assistant only on the schedule
                  you set. Nothing is forced.
                </p>
              </div>
            </Reveal>

            {/* 4 Workflow Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {WORKFLOW_CARDS.map((card, idx) => (
                <Reveal key={card.num} variant="up" delayMs={idx * 70}>
                  <div className="h-full rounded-2xl bg-[#FFFFFF] border border-[#0562EF]/20 p-6 flex flex-col justify-between gap-6">
                    <div className="space-y-3">
                      <span className="inline-block rounded-full bg-[#0562EF] text-[#FFFFFF] font-mono text-xs font-semibold px-2.5 py-0.5">
                        {card.num}
                      </span>
                      <h3 className="font-display font-semibold text-2xl text-[#0A0A0A]">
                        {card.title}
                      </h3>
                      <p className="text-sm font-semibold text-[#0A0A0A]">
                        {card.lead}
                      </p>
                      <p className="text-sm leading-relaxed text-[#0A0A0A]/65">
                        {card.body}
                      </p>
                    </div>
                    <a
                      href={card.href}
                      className="text-xs font-semibold text-[#0562EF] hover:underline"
                    >
                      {card.cta}
                    </a>
                  </div>
                </Reveal>
              ))}
            </div>

            {/* Interactive Full Workspace Sidebar Tour */}
          </div>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-14 sm:mt-16">
            <Reveal variant="up" delayMs={80}>
              <FullWorkspaceTourSim
                realFeedPosts={REAL_FEED_SLICE}
                realCreators={REAL_CREATORS_SLICE}
              />
            </Reveal>
          </div>
        </section>

        {/* SECTION 4: BRAND DNA (Pure #FFFFFF) */}
        <section
          id="brand-dna"
          className="bg-[#FFFFFF] py-24 sm:py-32 border-t border-[#0562EF]/15"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                  01 · BUILD YOUR BRAND BRAIN
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  A living Brand Brain—also usable inside Claude via MCP.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  Most AI tools start cold on every prompt. Build your Brand
                  Brain once—your ICP, competitors, voice, target market and
                  industry—and put it to work inside BrandToPost or directly in
                  Claude via MCP.
                </p>
              </div>
            </Reveal>

          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 my-12 sm:my-14">
            <Reveal variant="up" delayMs={80}>
              <BrainAndBrandDnaSim />
            </Reveal>
          </div>

          <div className="max-w-6xl mx-auto px-6">
            {/* 7 Brand DNA Elements */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-2">
              {BRAND_DNA_PILLARS.map((item) => (
                <div
                  key={item.title}
                  className="border-t border-[#0562EF]/20 pt-4 space-y-1.5"
                >
                  <h3 className="font-display font-semibold text-lg text-[#0562EF]">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#0A0A0A]/70">
                    {item.body}
                  </p>
                </div>
              ))}
              <div className="border-t border-[#0562EF]/20 pt-4 flex flex-col justify-between gap-4">
                <p className="text-sm font-semibold text-[#0A0A0A]">
                  Your Brand Brain gets sharper with every campaign and check-in
                  —and stays portable via Claude MCP.
                </p>
                <Link
                  href="/waitlist"
                  className="inline-flex items-center text-sm font-semibold text-[#0562EF] hover:underline"
                >
                  Build your Brand Brain →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: CALLING ASSISTANT (Full-Bleed #0562EF) */}
        <section
          id="calling-assistant"
          className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/80">
                  04 · CALLING ASSISTANT · FEEDBACK &amp; LEARNING LOOP
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  A calling assistant on your schedule—never a forced daily
                  interview.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#FFFFFF]/80">
                  Choose when (or if) your assistant calls, with an optional
                  summary beforehand so you know what’s on the table. Share
                  quick feedback, steer upcoming campaigns, and let your
                  companion learn how you think.
                </p>
              </div>
            </Reveal>

          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 my-12 sm:my-14">
            <Reveal variant="up" delayMs={80}>
              <VoiceCaptureStudioSim />
            </Reveal>
          </div>

          <div className="max-w-6xl mx-auto px-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <p className="text-sm text-[#FFFFFF]/80">
                You set the call cadence, review an optional pre-call summary,
                and approve every post before anything goes out.
              </p>
              <Link
                href="/waitlist"
                className="inline-flex items-center justify-center rounded-full bg-[#FFFFFF] hover:bg-[#FFFFFF]/90 text-[#0562EF] font-semibold px-6 py-3 text-sm transition"
              >
                Meet your companion →
              </Link>
            </div>
          </div>
        </section>

        {/* SECTION 6: DAILY CHANNEL RESEARCH (Pure #FFFFFF) */}
        <section id="repurpose" className="bg-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                  02 · DAILY CHANNEL RESEARCH
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  Agents research your channels daily—so you don’t have to.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  While you work with clients and run your company, agents scan
                  X, Facebook, LinkedIn and your industry every day for emerging
                  trends, algorithm shifts and winning formats.
                </p>
              </div>
            </Reveal>

          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 my-12 sm:my-14">
            <Reveal variant="up" delayMs={80}>
              <InspirationAndRepurposeSim
                realFeedPosts={REAL_FEED_SLICE}
                realCreators={REAL_CREATORS_SLICE}
              />
            </Reveal>
          </div>

          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {REPURPOSE_FORMATS.map((item, idx) => (
                <Reveal key={item.title} variant="up" delayMs={idx * 60}>
                  <div className="h-full rounded-2xl bg-[#FFFFFF] border border-[#0562EF]/20 p-6 space-y-2">
                    <h3 className="font-display font-semibold text-xl text-[#0562EF]">
                      {item.title}
                    </h3>
                    <p className="text-sm sm:text-base leading-relaxed text-[#0A0A0A]/70">
                      {item.body}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 7: CONTENT STUDIO (Pure #FFFFFF) */}
        <section
          id="studio"
          className="bg-[#FFFFFF] py-24 sm:py-32 border-t border-[#0562EF]/15"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                  CREATE WITH CONTEXT
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  Campaigns built from your Brain and live research—ready for
                  your approval.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  A calm workspace where daily channel research, timely festival
                  and news ideas, and your own perspective come together in your
                  voice.
                </p>
              </div>
            </Reveal>

          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 my-12 sm:my-14">
            <Reveal variant="up" delayMs={80}>
              <PostsStudioSim />
            </Reveal>
          </div>

          <div className="max-w-6xl mx-auto px-6 space-y-12">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-8 border-t border-[#0562EF]/15 pt-10">
              {STUDIO_FEATURES.map((feat) => (
                <div key={feat.title} className="space-y-2">
                  <h3 className="font-display font-semibold text-xl text-[#0A0A0A]">
                    {feat.title}
                  </h3>
                  <p className="text-sm sm:text-base leading-relaxed text-[#0A0A0A]/65">
                    {feat.body}
                  </p>
                </div>
              ))}
            </div>

            <div>
              <Link
                href="/waitlist"
                className="inline-flex items-center justify-center rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-6 py-3 text-sm transition"
              >
                Explore the content studio →
              </Link>
            </div>
          </div>
        </section>

        {/* SECTION 8: CAMPAIGNS, FLEXIBLE SCHEDULING & CLAUDE MCP (Full-Bleed #0562EF) */}
        <section
          id="calendar"
          className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/80">
                  03 · CAMPAIGNS, SCHEDULING &amp; CLAUDE MCP
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Timely festival and news campaigns. Flexible scheduling with
                  your approval.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#FFFFFF]/80">
                  Review campaign suggestions around upcoming festivals and
                  industry news, schedule on your own rhythm, or work with your
                  Brand Brain directly inside Claude via MCP. Nothing goes live
                  until you say so.
                </p>
              </div>
            </Reveal>

          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 my-12 sm:my-14">
            <Reveal variant="up" delayMs={80}>
              <CalendarAndAnalyticsSim />
            </Reveal>
          </div>

          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {CALENDAR_FEATURES.map((feat, idx) => (
                <Reveal key={feat.title} variant="up" delayMs={idx * 60}>
                  <div className="h-full rounded-2xl bg-[#FFFFFF]/10 border border-[#FFFFFF]/20 p-6 space-y-2">
                    <h3 className="font-display font-semibold text-xl text-[#FFFFFF]">
                      {feat.title}
                    </h3>
                    <p className="text-sm sm:text-base leading-relaxed text-[#FFFFFF]/80">
                      {feat.body}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 9: TEAM VOICES (Pure #FFFFFF) */}
        <section id="teams" className="bg-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            <div className="lg:col-span-6 space-y-5">
              <Reveal variant="up">
                <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                  YOUR PEOPLE ARE YOUR BRAND
                </p>
                <h2 className="mt-3 font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  One company. Different voices. A consistent story.
                </h2>
                <div className="mt-5 space-y-2 text-base sm:text-lg text-[#0A0A0A]/70 leading-relaxed">
                  <p>
                    Your best brand ambassadors are often the people who know
                    your business best.
                  </p>
                  <p>
                    Your founder has a perspective. Your sales team understands
                    customer problems. Your product team understands what you’re
                    building. BrandToPost helps organize those voices while
                    keeping the company message aligned.
                  </p>
                </div>
              </Reveal>
            </div>

            <div className="lg:col-span-6">
              <Reveal variant="up" delayMs={80}>
                <ul className="border-t border-b border-[#0562EF]/15 divide-y divide-[#0562EF]/15">
                  {TEAM_FEATURES.map((feat) => (
                    <li
                      key={feat}
                      className="py-4 flex items-center gap-3 text-base font-medium text-[#0A0A0A]"
                    >
                      <span
                        aria-hidden="true"
                        className="h-5 w-5 rounded-full bg-[#0562EF] text-[#FFFFFF] text-xs font-bold flex items-center justify-center shrink-0"
                      >
                        ✓
                      </span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6">
                  <Link
                    href="/waitlist"
                    className="inline-flex items-center text-sm font-semibold text-[#0562EF] hover:underline"
                  >
                    Explore team workflows →
                  </Link>
                </div>
              </Reveal>
            </div>
          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-14 sm:mt-16">
            <Reveal variant="up" delayMs={100}>
              <TeamPostsStudioSim />
            </Reveal>
          </div>
        </section>

        {/* SECTION 10: WHO IT IS FOR (Pure #FFFFFF) */}
        <section
          id="who"
          className="bg-[#FFFFFF] py-24 sm:py-32 border-t border-[#0562EF]/15"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-3">
                <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                  BUILT FOR CONSULTANTS &amp; FOUNDERS
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  One marketing companion—built for how consultants and founders
                  actually work.
                </h2>
              </div>
            </Reveal>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {WHO_CARDS.map((card, idx) => (
                <Reveal key={card.role} variant="up" delayMs={idx * 70}>
                  <div className="h-full rounded-2xl bg-[#FFFFFF] border border-[#0562EF]/20 p-7 flex flex-col justify-between gap-6">
                    <div className="space-y-2.5">
                      <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#0562EF]">
                        {card.role}
                      </span>
                      <h3 className="font-display font-semibold text-2xl text-[#0A0A0A]">
                        {card.headline}
                      </h3>
                      <p className="text-sm sm:text-base leading-relaxed text-[#0A0A0A]/65">
                        {card.body}
                      </p>
                    </div>
                    <Link
                      href="/waitlist"
                      className="text-sm font-semibold text-[#0562EF] hover:underline"
                    >
                      {card.cta}
                    </Link>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 11: WHY BRANDTOPOST (Full-Bleed #0562EF) */}
        <section
          id="why"
          className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-3">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/80">
                  COMPANION, NOT INTERVIEW
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Marketing leverage without forced routines—because you stay
                  the boss.
                </h2>
              </div>
            </Reveal>

            <Reveal variant="up" delayMs={80}>
              <div className="rounded-3xl bg-[#FFFFFF] text-[#0A0A0A] overflow-hidden shadow-[0_24px_60px_-24px_rgba(0,0,0,0.28)]">
                <div className="grid grid-cols-2 px-6 py-4 border-b border-[#0562EF]/15 font-mono text-xs uppercase tracking-wider">
                  <span className="text-[#0A0A0A]/50">
                    Rigid tools &amp; generic AI
                  </span>
                  <span className="font-semibold text-[#0562EF]">
                    BrandToPost companion
                  </span>
                </div>
                <div className="divide-y divide-[#0562EF]/12">
                  {COMPARISON_ROWS.map((row) => (
                    <div
                      key={row.traditional}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-6 px-6 py-4 text-sm sm:text-base"
                    >
                      <span className="text-[#0A0A0A]/55">
                        {row.traditional}
                      </span>
                      <span className="font-semibold text-[#0A0A0A]">
                        {row.b2p}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            <Reveal variant="up">
              <p className="font-display font-semibold text-xl sm:text-2xl max-w-3xl text-[#FFFFFF]">
                Your marketing companion handles the daily research, campaign
                suggestions and drafting—you steer the direction and nothing is
                ever forced.
              </p>
            </Reveal>
          </div>
        </section>

        {/* SECTION 12: TRUST AND CONTROL (Pure #FFFFFF) */}
        <section className="bg-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <Reveal variant="up">
                <h2 className="font-display font-semibold text-4xl sm:text-5xl leading-[1] text-balance text-[#0A0A0A]">
                  Your companion does the legwork. You stay the boss.
                </h2>
                <p className="text-base leading-relaxed text-[#0A0A0A]/65">
                  Nothing is forced—not your calling schedule, not your posting
                  rhythm, and never a post published without your approval.
                </p>
              </Reveal>
            </div>

            <div className="lg:col-span-7">
              <Reveal variant="up" delayMs={80}>
                <ul className="border-t border-b border-[#0562EF]/15 divide-y divide-[#0562EF]/15">
                  {TRUST_COMMITMENTS.map((item) => (
                    <li
                      key={item}
                      className="py-4 flex items-center gap-3 text-sm sm:text-base text-[#0A0A0A]/85"
                    >
                      <span
                        aria-hidden="true"
                        className="h-5 w-5 rounded-full bg-[#0562EF] text-[#FFFFFF] text-xs font-bold flex items-center justify-center shrink-0"
                      >
                        ✓
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>
          </div>
        </section>

        {/* SECTION 13: FINAL CTA (Full-Bleed #0562EF) */}
        <section className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32 text-center">
          <div className="max-w-6xl mx-auto px-6">
            <Reveal variant="up">
              <div className="max-w-3xl mx-auto">
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Meet the marketing companion that lets you stay the boss.
                </h2>
                <p className="mt-6 text-base sm:text-lg text-[#FFFFFF]/85 leading-relaxed">
                  Build your Brand Brain once, plug it into Claude via MCP, let
                  agents research your channels daily, and approve timely
                  campaigns on your schedule—nothing forced.
                </p>
                <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
                  <Link
                    href="/waitlist"
                    className="inline-flex items-center justify-center rounded-full bg-[#FFFFFF] hover:bg-[#FFFFFF]/90 text-[#0562EF] font-semibold px-7 py-4 text-sm sm:text-base transition shadow-sm"
                  >
                    Join early access →
                  </Link>
                  <a
                    href="#product-demo"
                    className="inline-flex items-center justify-center rounded-full border border-[#FFFFFF]/35 hover:border-[#FFFFFF] text-[#FFFFFF] font-medium px-7 py-4 text-sm sm:text-base transition"
                  >
                    See how BrandToPost works →
                  </a>
                </div>
                <p className="mt-5 text-xs sm:text-sm text-[#FFFFFF]/75">
                  Built for consultants and founders. You stay in control.
                </p>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* Seamless #0562EF Footer */}
      <footer className="bg-[#0562EF] text-[#FFFFFF]/80 border-t border-[#FFFFFF]/20 py-10">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5">
            <img
              src="/b2plogo-inverse.png"
              alt="BrandToPost logo"
              width={20}
              height={20}
              className="w-5 h-5 object-contain shrink-0 rounded"
            />
            <span>BrandToPost · Your AI marketing companion. You stay the boss.</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#product-demo" className="hover:text-[#FFFFFF] transition-colors">
              Product
            </a>
            <a href="#brand-dna" className="hover:text-[#FFFFFF] transition-colors">
              Brand Brain
            </a>
            <a href="#calling-assistant" className="hover:text-[#FFFFFF] transition-colors">
              Calling Assistant
            </a>
            <a href="#who" className="hover:text-[#FFFFFF] transition-colors">
              Solutions
            </a>
            <Link
              href="/changelog"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Changelog
            </Link>
            <Link
              href="/waitlist"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Waitlist
            </Link>
            <Link
              href="/login"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Log in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
