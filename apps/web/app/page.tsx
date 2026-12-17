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
  title: "BrandToPost | Turn Your Ideas Into Content That Sounds Like You",
  description:
    "Turn your expertise, voice notes and everyday ideas into consistent brand-aware content. Create, repurpose and plan content with BrandToPost.",
  keywords: [
    "AI content creation platform",
    "AI social media content creator",
    "Brand voice AI tool",
    "Content creation for founders",
    "Personal branding content tool",
    "Voice note to social media post",
    "Content repurposing tool",
    "Social media content planning",
    "AI content for small businesses",
  ],
  openGraph: {
    title: "BrandToPost | Turn Your Ideas Into Content That Sounds Like You",
    description:
      "Turn everyday thoughts, expertise and conversations into content that sounds like you—and helps the right people discover your business.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "BrandToPost | Turn Your Ideas Into Content That Sounds Like You",
    description:
      "Your ideas. Your voice. Your brand. Capture an idea, turn it into something useful, and keep your brand showing up consistently.",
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
/* COPY DATA — SECTION 4 OF BRANDTOPOST IMPLEMENTATION BRIEF                  */
/* -------------------------------------------------------------------------- */

const PROBLEM_MOMENTS: ReadonlyArray<string> = [
  "You explain something to a customer.",
  "You share a useful insight in a meeting.",
  "You answer a question that comes up every week.",
  "You learn something from a project.",
  "You have an opinion about your industry.",
];

const PAIN_CARDS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "The blank-page problem",
    body: "You know your business, but you don’t know what to post today.",
  },
  {
    title: "The time problem",
    body: "Writing, editing, designing and publishing take longer than expected.",
  },
  {
    title: "The generic AI problem",
    body: "AI gives you polished content, but it doesn’t sound like you.",
  },
  {
    title: "The consistency problem",
    body: "You post regularly for a few days, get busy and disappear.",
  },
  {
    title: "The distribution problem",
    body: "Your team has valuable expertise, but nobody consistently shares it.",
  },
  {
    title: "The brand problem",
    body: "Different posts sound like different people. Your message gets diluted.",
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
    title: "Capture",
    lead: "Your ideas can start anywhere.",
    body: "Record a voice note, type a thought, share a link or upload an image or document.",
    cta: "Explore idea capture →",
    href: "#voice-to-content",
  },
  {
    num: "02",
    title: "Understand",
    lead: "Give your brand a memory.",
    body: "BrandToPost uses your audience, positioning, products, examples, opinions and writing preferences to guide the content.",
    cta: "Explore Brand DNA →",
    href: "#brand-dna",
  },
  {
    num: "03",
    title: "Create",
    lead: "Turn one idea into useful content.",
    body: "Develop posts, captions, content outlines and channel-specific versions based on your source material.",
    cta: "Explore the content studio →",
    href: "#studio",
  },
  {
    num: "04",
    title: "Review and distribute",
    lead: "Stay in control of your content.",
    body: "Edit, approve, plan and publish using the available channel integrations.",
    cta: "Explore distribution →",
    href: "#calendar",
  },
];

const BRAND_DNA_PILLARS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Your story",
    body: "Your background, experience, mission and reason for doing what you do.",
  },
  {
    title: "Your audience",
    body: "The people you serve, their challenges, questions, motivations and buying decisions.",
  },
  {
    title: "Your positioning",
    body: "What you offer, what makes you different and why someone should choose you.",
  },
  {
    title: "Your voice",
    body: "Your vocabulary, tone, writing style, examples and communication preferences.",
  },
  {
    title: "Your knowledge",
    body: "Ideas, insights, lessons, opinions, customer questions and expertise.",
  },
  {
    title: "Your proof",
    body: "Real customer stories, results, case studies, facts and supporting sources.",
  },
  {
    title: "Your boundaries",
    body: "Things you don’t want to say, claims you cannot support, phrases to avoid and topics that need review.",
  },
];

const REPURPOSE_FORMATS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "LinkedIn post",
    body: "A personal perspective or practical business lesson.",
  },
  {
    title: "Instagram caption",
    body: "A shorter, more visual version of the same idea.",
  },
  {
    title: "Carousel outline",
    body: "A structured sequence of slides, each with one useful point.",
  },
  {
    title: "Email newsletter",
    body: "A deeper explanation for your subscribers.",
  },
  {
    title: "Short-form video script",
    body: "A conversational script that makes the idea easier to explain on camera.",
  },
  {
    title: "Blog outline",
    body: "A more detailed educational resource.",
  },
];

const STUDIO_FEATURES: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Brand-aware writing",
    body: "Drafts use your brand information, audience and communication preferences.",
  },
  {
    title: "Content angles",
    body: "Explore different ways to communicate an idea: educational, personal, practical, opinion-led or promotional.",
  },
  {
    title: "Channel-native formats",
    body: "Adapt the structure, length and tone for the destination.",
  },
  {
    title: "Editing and refinement",
    body: "Ask for a clearer introduction, a stronger argument, more natural wording or a shorter version.",
  },
  {
    title: "Source awareness",
    body: "Keep the original idea and supporting evidence connected to the generated draft.",
  },
  {
    title: "Human approval",
    body: "Review and edit before publishing.",
  },
];

const CALENDAR_FEATURES: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Visual content calendar",
    body: "See drafts, approved posts, scheduled posts and published content in one view.",
  },
  {
    title: "Channel-specific previews",
    body: "Review how content will appear on the selected channel.",
  },
  {
    title: "Publishing workflow",
    body: "Keep content moving through clear stages.",
  },
  {
    title: "Campaign planning",
    body: "Organize posts around launches, events, services, announcements and business initiatives.",
  },
  {
    title: "Team approvals",
    body: "Give the right people a chance to review before publishing.",
  },
  {
    title: "Performance insights",
    body: "Understand which content attracts attention and which topics lead to meaningful conversations.",
  },
];

const TEAM_FEATURES: ReadonlyArray<string> = [
  "Company Brand DNA.",
  "Individual voice profiles.",
  "Shared idea library.",
  "Content collaboration.",
  "Review and approval workflows.",
  "Centralized content calendar.",
];

const WHO_CARDS: ReadonlyArray<{
  role: string;
  headline: string;
  body: string;
  cta: string;
}> = [
  {
    role: "Founders",
    headline: "Build a brand people associate with your expertise.",
    body: "Turn lessons, decisions, customer insights and your point of view into founder-led content.",
    cta: "Join early access for founders →",
  },
  {
    role: "Consultants",
    headline: "Make your expertise easier to discover.",
    body: "Explain your approach, demonstrate your knowledge and stay visible to potential clients.",
    cta: "Join early access for consultants →",
  },
  {
    role: "Small businesses",
    headline: "Stay visible while you run the business.",
    body: "Turn services, customer questions, business updates and real experiences into useful content.",
    cta: "Join early access for small businesses →",
  },
  {
    role: "Marketing teams",
    headline: "Make content creation easier to manage.",
    body: "Keep brand context, content ideas, collaboration and publishing organized.",
    cta: "Join early access for teams →",
  },
];

const COMPARISON_ROWS: ReadonlyArray<{ traditional: string; b2p: string }> = [
  {
    traditional: "Start with a blank page",
    b2p: "Start with a real idea",
  },
  {
    traditional: "Explain your brand repeatedly",
    b2p: "Reuse brand context",
  },
  {
    traditional: "Write from scratch",
    b2p: "Develop your expertise into a draft",
  },
  {
    traditional: "Manually adapt every format",
    b2p: "Create channel-specific versions",
  },
  {
    traditional: "Lose track of ideas",
    b2p: "Keep ideas organized",
  },
  {
    traditional: "Struggle with consistency",
    b2p: "Build a repeatable routine",
  },
  {
    traditional: "Guess what works",
    b2p: "Learn from available performance data",
  },
];

const TRUST_COMMITMENTS: ReadonlyArray<string> = [
  "Review every draft.",
  "Edit before publishing.",
  "Keep your original ideas and source material.",
  "Correct the voice when something doesn’t sound right.",
  "Avoid unsupported claims and invented customer stories.",
  "Control where and when content is published.",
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
        "AI-powered brand voice, content creation and distribution platform helping founders and businesses turn real ideas and expertise into consistent content.",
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

          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-6 text-sm text-[#0A0A0A]/70"
          >
            <a
              href="#product-demo"
              className="hover:text-[#0562EF] transition-colors"
            >
              Product
            </a>
            <a
              href="#brand-dna"
              className="hover:text-[#0562EF] transition-colors"
            >
              Brand DNA
            </a>
            <a
              href="#repurpose"
              className="hover:text-[#0562EF] transition-colors"
            >
              Repurposing
            </a>
            <a
              href="#calendar"
              className="hover:text-[#0562EF] transition-colors"
            >
              Calendar
            </a>
            <a href="#who" className="hover:text-[#0562EF] transition-colors">
              Solutions
            </a>
            <a href="#why" className="hover:text-[#0562EF] transition-colors">
              Why BrandToPost
            </a>
          </nav>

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
        <section className="bg-[#FFFFFF] pt-16 pb-20 sm:pt-24 sm:pb-28">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-4xl">
              <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                YOUR IDEAS. YOUR VOICE. YOUR BRAND.
              </p>

              <h1 className="mt-5 font-display font-semibold text-5xl sm:text-7xl lg:text-[80px] leading-[0.96] text-[#0A0A0A] text-balance">
                You have something worth saying.{" "}
                <span className="text-[#0562EF]">Let’s get it out there.</span>
              </h1>

              <p className="mt-6 max-w-2xl text-lg sm:text-2xl leading-snug font-medium text-[#0A0A0A]/80">
                Turn everyday thoughts, expertise and conversations into content
                that sounds like you—and helps the right people discover your
                business.
              </p>

              <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#0A0A0A]/65">
                You don’t need another blank content calendar or generic AI
                post. Capture an idea by voice, text, link or image. BrandToPost
                helps turn it into useful, brand-aware content you can review,
                refine and share.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <Link
                  href="/waitlist"
                  className="inline-flex items-center justify-center rounded-full bg-[#0562EF] hover:bg-[#0452C9] text-[#FFFFFF] font-semibold px-7 py-4 text-sm sm:text-base transition"
                >
                  Join early access →
                </Link>
                <a
                  href="#product-demo"
                  className="inline-flex items-center justify-center rounded-full border border-[#0562EF]/25 hover:border-[#0562EF] text-[#0562EF] font-medium px-7 py-4 text-sm sm:text-base transition"
                >
                  See how it works →
                </a>
              </div>

              <p className="mt-4 text-xs sm:text-sm text-[#0A0A0A]/55">
                No writing skills required. No complicated setup. You stay in
                control of what gets published.
              </p>
            </div>

            {/* Interactive End-to-End Hero Workspace Simulation */}
          </div>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-14 sm:mt-16">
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
                    THE CONTENT PROBLEM
                  </p>
                  <h2 className="mt-3 font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                    Your best content is already happening. You’re just not
                    capturing it.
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
                      These moments contain the ideas your audience wants to
                      hear. But by the end of the day, they are buried in
                      conversations, voice notes, documents and your memory.
                    </p>
                    <p className="font-semibold text-[#FFFFFF]">
                      Tomorrow, you open LinkedIn or Instagram and start from a
                      blank screen again.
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
                You don’t need to become a content creator. You need a better
                system for turning what you already know into content.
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
                  From “I should post this” to “It’s ready.”
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  BrandToPost gives your ideas a place to go and a way to become
                  content. Capture what you know. Keep your brand context.
                  Create content that sounds like you. Review it. Share it.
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
                  YOUR BRAND, UNDERSTOOD
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  Not another AI writer. A memory of what makes your brand, your
                  brand.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  Most AI tools start with a prompt. You explain your business,
                  describe your audience and try to get the tone right every
                  time. Your Brand DNA becomes the foundation for the content
                  you create.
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
                  Your voice should get stronger with every interaction—not
                  reset with every prompt.
                </p>
                <Link
                  href="/waitlist"
                  className="inline-flex items-center text-sm font-semibold text-[#0562EF] hover:underline"
                >
                  Build your Brand DNA →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: VOICE-TO-CONTENT DEMONSTRATION (Full-Bleed #0562EF) */}
        <section
          id="voice-to-content"
          className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/80">
                  START WITH A THOUGHT
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Talk it out. BrandToPost helps you turn it into something
                  worth sharing.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#FFFFFF]/80">
                  You don’t need to write a perfect brief. Start with a rough
                  thought, a quick voice note, a customer question or an
                  observation from your day.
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
                Illustrative draft preview — edit or approve every word before
                it leaves your workspace.
              </p>
              <Link
                href="/waitlist"
                className="inline-flex items-center justify-center rounded-full bg-[#FFFFFF] hover:bg-[#FFFFFF]/90 text-[#0562EF] font-semibold px-6 py-3 text-sm transition"
              >
                Try the content studio →
              </Link>
            </div>
          </div>
        </section>

        {/* SECTION 6: CONTENT REPURPOSING (Pure #FFFFFF) */}
        <section id="repurpose" className="bg-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                  ONE IDEA. MORE WAYS TO SHARE IT.
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  Stop creating from scratch for every channel.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  A useful idea should not disappear after one post. Develop it
                  into different formats for different audiences and channels—
                  adapted thoughtfully, not mechanically copied.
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
                  Your ideas deserve more than generic AI output.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#0A0A0A]/65">
                  A content workspace built around your business, your voice and
                  the ideas you want to share.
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

        {/* SECTION 8: CONTENT CALENDAR & DISTRIBUTION (Full-Bleed #0562EF) */}
        <section
          id="calendar"
          className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32"
        >
          <div className="max-w-6xl mx-auto px-6 space-y-14">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/80">
                  CONSISTENCY WITHOUT THE CHAOS
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Know what you’re sharing, where it’s going and what’s next.
                </h2>
                <p className="text-base sm:text-lg leading-relaxed text-[#FFFFFF]/80">
                  A good idea is only the beginning. Organize drafts, plan
                  upcoming content and keep track of what needs review, approval
                  and publishing.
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
                  MADE FOR PEOPLE WITH SOMETHING TO SAY
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  Built for people with a business to grow—not a content team to
                  manage.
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
                  A BETTER WAY TO WORK
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Less time fighting with content. More time building your
                  business.
                </h2>
              </div>
            </Reveal>

            <Reveal variant="up" delayMs={80}>
              <div className="rounded-3xl bg-[#FFFFFF] text-[#0A0A0A] overflow-hidden shadow-[0_24px_60px_-24px_rgba(0,0,0,0.28)]">
                <div className="grid grid-cols-2 px-6 py-4 border-b border-[#0562EF]/15 font-mono text-xs uppercase tracking-wider">
                  <span className="text-[#0A0A0A]/50">
                    Traditional workflow
                  </span>
                  <span className="font-semibold text-[#0562EF]">
                    BrandToPost workflow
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
                AI should make it easier to communicate what makes you
                valuable—not make your business sound like everybody else’s.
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
                  AI does the heavy lifting. You make the call.
                </h2>
                <p className="text-base leading-relaxed text-[#0A0A0A]/65">
                  Your expertise is the source. Your judgment is the quality
                  check. Your approval is what makes the content yours.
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
                  Your next customer could be reading your next post.
                </h2>
                <p className="mt-6 text-base sm:text-lg text-[#FFFFFF]/85 leading-relaxed">
                  Don’t let your best ideas stay in your head, your camera roll
                  or your meeting notes. Capture what you know. Make your
                  expertise visible. Build a brand people remember.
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
                  Start with one idea. See what it can become.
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
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={20}
              height={20}
              className="w-5 h-5 object-contain shrink-0 rounded"
            />
            <span>BrandToPost · Your ideas. Your voice. Your brand.</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#product-demo" className="hover:text-[#FFFFFF] transition-colors">
              Product
            </a>
            <a href="#brand-dna" className="hover:text-[#FFFFFF] transition-colors">
              Brand DNA
            </a>
            <a href="#who" className="hover:text-[#FFFFFF] transition-colors">
              Solutions
            </a>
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
