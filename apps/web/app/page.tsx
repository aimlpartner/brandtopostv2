import Link from "next/link";
import { DarkShowcase } from "./_components/landing/dark-showcase";
import { FaqAccordion } from "./_components/landing/faq-accordion";
import { HeroHeadline } from "./_components/landing/hero-headline";
import { HeroShowcase } from "./_components/landing/hero-showcase";
import {
  CreatorStylePanelShowcase,
  InspirationPanelShowcase,
} from "./_components/landing/panels-showcase";
import { Reveal } from "./_components/landing/reveal";
import {
  BrainRewriteDeepDive,
  CaptureDeepDive,
  TeamAndCalendarDeepDive,
} from "./_components/landing/workflow-deep-dives";
import { WorkspaceTour } from "./_components/landing/workspace-tour";

const FRUSTRATIONS: ReadonlyArray<{
  title: string;
  body: string;
}> = [
  {
    title: "Your best stories vanish between calls.",
    body: "Right after a great customer conversation or a hard engineering fix, you know exactly what happened. By Friday afternoon, you’re staring at a blank screen trying to remember why it mattered.",
  },
  {
    title: "Prompting AI makes smart people sound fake.",
    body: "You paste two bullet points into a chat box and get back stiff corporate clichés that make you cringe before you even hit post—so the draft stays in your notes forever.",
  },
  {
    title: "Design tools eat the rest of your evening.",
    body: "Even after you nail the words, picking a template, resizing text boxes in Canva, and trying to get teammates to share the launch takes more time than the work itself.",
  },
];

const OPERATOR_ROLES: ReadonlyArray<{
  role: string;
  outcome: string;
}> = [
  {
    role: "Founders & CEOs",
    outcome:
      "Turn post-call lessons and product decisions into consistent personal posts in two minutes—without ever losing a morning to drafting.",
  },
  {
    role: "Consultants & Advisors",
    outcome:
      "Capture client wins and sharp viewpoints directly from your week so inbound buyers already trust how you think before the first call.",
  },
  {
    role: "Ghostwriters & Agencies",
    outcome:
      "Send executives a zero-login voice link, clone their natural cadence from past posts, and keep every client’s stories strictly separate.",
  },
  {
    role: "Product & GTM Teams",
    outcome:
      "Drop one launch update and hand your founder, CTO, and growth lead distinct personal posts with 1-click review links.",
  },
];

export default function Home() {
  return (
    <div
      className="min-h-screen flex flex-col bg-white text-[#111111]"
      style={{ backgroundColor: "#FFFFFF" }}
    >
      {/* Clean Sticky Header */}
      <header
        className="w-full h-16 bg-white/95 backdrop-blur-md border-b border-neutral-200 sticky top-0 z-30"
        style={{ backgroundColor: "rgba(255,255,255,0.95)" }}
      >
        <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 h-full flex items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={28}
              height={28}
              className="w-7 h-7 object-contain shrink-0"
            />
            <span className="text-[15px] font-semibold tracking-tight text-[#111111]">
              BrandToPost
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-6 text-sm text-neutral-600"
          >
            <a
              href="#workspace"
              className="hover:text-[#111111] transition-colors"
            >
              Workspace
            </a>
            <a
              href="#capture"
              className="hover:text-[#111111] transition-colors"
            >
              Voice
            </a>
            <a
              href="#inspiration"
              className="hover:text-[#111111] transition-colors"
            >
              Inspiration
            </a>
            <a href="#styles" className="hover:text-[#111111] transition-colors">
              Creator Styles
            </a>
            <a
              href="#examples"
              className="hover:text-[#111111] transition-colors"
            >
              Visuals
            </a>
            <a href="#teams" className="hover:text-[#111111] transition-colors">
              Teams
            </a>
            <a href="#faq" className="hover:text-[#111111] transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-4 text-sm font-medium shrink-0">
            <Link
              href="/login"
              className="text-neutral-600 hover:text-[#111111] transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/login"
              className="rounded-full bg-[#111111] hover:bg-[#134E8E] text-white px-4.5 py-2 transition-colors"
            >
              Start free
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 bg-white" style={{ backgroundColor: "#FFFFFF" }}>
        {/* Section 1: Pure-White Single-Viewport Kinetic Hero */}
        <section
          className="bg-white relative overflow-hidden lg:min-h-[calc(100svh-4rem)] lg:flex lg:items-center py-8 sm:py-10 lg:py-6"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5">
              <HeroHeadline />
            </div>

            <div className="lg:col-span-7">
              <HeroShowcase />
            </div>
          </div>
        </section>

        {/* Section 2: The Capture Problem (Compact Pure-White Vector Transition) */}
        <section
          id="why-voice"
          className="py-14 sm:py-20 border-t border-neutral-200 bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            {/* Compact Always-Visible Pure-Vector Knot -> Calm Line SVG */}
            <div className="max-w-md mx-auto mb-5">
              <svg
                aria-hidden="true"
                viewBox="0 0 420 48"
                fill="none"
                className="w-full h-12"
              >
                <defs>
                  <linearGradient
                    id="unspoolGradient"
                    x1="12"
                    y1="24"
                    x2="408"
                    y2="24"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#111111" />
                    <stop offset="55%" stopColor="#111111" />
                    <stop offset="100%" stopColor="#134E8E" />
                  </linearGradient>
                </defs>
                <path
                  d="M14 26 C26 6, 48 6, 46 25 C44 42, 22 40, 28 20 C34 4, 68 8, 66 26 C64 44, 42 40, 52 18 C62 2, 92 10, 92 24 C92 38, 72 40, 78 22 C84 8, 114 12, 122 24 C130 34, 146 24, 166 24 L402 24"
                  stroke="url(#unspoolGradient)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="404" cy="24" r="3.5" fill="#134E8E" />
              </svg>
            </div>

            <Reveal variant="up">
              <h2 className="serif-display text-4xl sm:text-6xl text-[#111111] text-center max-w-3xl mx-auto leading-[1.05] text-balance">
                LinkedIn isn’t a writing problem. It’s a{" "}
                <em className="italic">capture</em> problem.
              </h2>
            </Reveal>

            <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-14">
              {FRUSTRATIONS.map((item, idx) => (
                <Reveal key={item.title} variant="up" delayMs={idx * 110}>
                  <div className="border-t border-neutral-200 pt-5 space-y-2.5">
                    <h3 className="text-base font-semibold text-[#111111]">
                      {item.title}
                    </h3>
                    <p className="text-[15px] leading-relaxed text-neutral-600">
                      {item.body}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Section 3: Interactive Full-App Overview (Auto-Touring) */}
        <section
          id="workspace"
          className="py-20 sm:py-28 border-t border-neutral-200 bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <Reveal variant="up">
              <div className="max-w-2xl space-y-3">
                <h2 className="serif-display text-4xl sm:text-6xl text-[#111111] leading-[1.05] text-balance">
                  Take a tour inside the workspace.
                </h2>
                <p className="text-base sm:text-lg text-neutral-600 leading-relaxed">
                  Everything lives in one calm dashboard. Watch it step through
                  each tab automatically—or hover and click anywhere to explore.
                </p>
              </div>
            </Reveal>

            <div className="mt-12">
              <Reveal variant="scale" delayMs={100}>
                <WorkspaceTour />
              </Reveal>
            </div>
          </div>
        </section>

        {/* Section 4: Deep-Dive 01 — Voice Capture */}
        <section
          id="capture"
          className="py-20 sm:py-28 border-t border-neutral-200 overflow-x-clip bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            <div className="lg:col-span-5">
              <Reveal variant="left">
                <div className="space-y-5">
                  <h2 className="serif-display text-4xl sm:text-5xl text-[#111111] leading-[1.06] text-balance">
                    Talk for two minutes while the idea is still warm—three
                    ways.
                  </h2>
                  <p className="text-base leading-relaxed text-neutral-600">
                    Capture a free voice interview right in your browser after a
                    customer call, schedule a 2-minute US morning phone call on
                    your walk, or send a no-login voice link to a busy founder.
                  </p>
                  <p className="text-base leading-relaxed text-neutral-600">
                    Every session is guided by sharp follow-up questions so your
                    real story, numbers, and point of view come out effortlessly.
                  </p>
                </div>
              </Reveal>
            </div>
            <div className="lg:col-span-7">
              <Reveal variant="right" delayMs={100}>
                <CaptureDeepDive />
              </Reveal>
            </div>
          </div>
        </section>

        {/* Section 5: Deep-Dive 02 — My Brain & Company Weave */}
        <section
          id="brain"
          className="py-20 sm:py-28 border-t border-neutral-200 overflow-x-clip bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            <div className="lg:col-span-7 lg:order-1 order-2">
              <Reveal variant="left" delayMs={100}>
                <BrainRewriteDeepDive />
              </Reveal>
            </div>
            <div className="lg:col-span-5 lg:order-2 order-1">
              <Reveal variant="right">
                <div className="space-y-5">
                  <h2 className="serif-display text-4xl sm:text-5xl text-[#111111] leading-[1.06] text-balance">
                    Remembers your real stories, blocks AI clichés, and weaves in
                    your brand only when you ask.
                  </h2>
                  <p className="text-base leading-relaxed text-neutral-600">
                    BrandToPost learns from your past posts, stores your real
                    wins and beliefs in My Brain, and automatically blocks
                    robotic phrases so you never sound like a prompt.
                  </p>
                  <p className="text-base leading-relaxed text-neutral-600">
                    Keep a post 100% personal, or flip one switch whenever you
                    want your company woven in naturally without turning into a
                    sales pitch.
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Section 6: Dedicated Full-Width Inspiration Panel */}
        <section
          id="inspiration"
          className="py-20 sm:py-28 border-t border-neutral-200 bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <h2 className="serif-display text-4xl sm:text-5xl text-[#111111] leading-[1.06] text-balance">
                  Spot 5× outlier posts in your niche—and remix the structure
                  with your own story.
                </h2>
                <p className="text-base sm:text-lg text-neutral-600 leading-relaxed">
                  Track creators in your space, filter for Outliers, Hidden
                  gems, or Top performers, and see how BrandToPost swaps in your
                  lived Story Vault proof automatically.
                </p>
              </div>
            </Reveal>

            <Reveal variant="scale" delayMs={100}>
              <InspirationPanelShowcase />
            </Reveal>
          </div>
        </section>

        {/* Section 7: Dedicated Full-Width Creator Writing Styles Panel */}
        <section
          id="styles"
          className="py-20 sm:py-28 border-t border-neutral-200 bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <h2 className="serif-display text-4xl sm:text-5xl text-[#111111] leading-[1.06] text-balance">
                  Clone any LinkedIn creator’s pacing in one click—while every
                  fact stays yours.
                </h2>
                <p className="text-base sm:text-lg text-neutral-600 leading-relaxed">
                  Paste any LinkedIn profile URL or pick from 180 pre-cached
                  creators across your niche. BrandToPost extracts their hook
                  cadence, mobile line rhythm, and guardrails—never their
                  facts.
                </p>
              </div>
            </Reveal>

            <Reveal variant="scale" delayMs={100}>
              <CreatorStylePanelShowcase />
            </Reveal>
          </div>
        </section>

        {/* Section 8: Full-Bleed Dark Editorial Visuals Gallery */}
        <section
          id="examples"
          className="bg-[#111111] text-white py-20 sm:py-28"
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <DarkShowcase />
          </div>
        </section>

        {/* Section 9: Team Posts, Smart Scheduling & Analytics */}
        <section
          id="teams"
          className="py-20 sm:py-28 border-b border-neutral-200 bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <h2 className="serif-display text-4xl sm:text-5xl text-[#111111] leading-[1.06] text-balance">
                  Stay consistent all month—solo, with your whole team, or
                  straight from Claude.
                </h2>
                <p className="text-base sm:text-lg text-neutral-600 leading-relaxed">
                  Drop one company milestone to give every teammate a distinct
                  personal draft and no-login review link, schedule posts with
                  automatic first comments, track 30-day outlier winners, or
                  connect Claude, ChatGPT, and Cursor via free Remote MCP.
                </p>
              </div>
            </Reveal>

            <Reveal variant="scale" delayMs={100}>
              <TeamAndCalendarDeepDive />
            </Reveal>
          </div>
        </section>

        {/* Section 10: Built For Every Kind of Operator */}
        <section
          className="py-20 sm:py-24 border-b border-neutral-200 bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <Reveal variant="up">
              <h2 className="serif-display text-3xl sm:text-4xl text-[#111111] max-w-xl leading-[1.08]">
                Built for people who have real things to say.
              </h2>
            </Reveal>
            <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">
              {OPERATOR_ROLES.map((item, idx) => (
                <Reveal key={item.role} variant="up" delayMs={idx * 90}>
                  <div className="border-t border-neutral-200 pt-5 space-y-2">
                    <h3 className="text-sm font-semibold text-[#111111]">
                      {item.role}
                    </h3>
                    <p className="text-sm leading-relaxed text-neutral-600">
                      {item.outcome}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Plain FAQ */}
        <section
          id="faq"
          className="py-20 sm:py-28 border-b border-neutral-200 bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            <div className="lg:col-span-4 space-y-4">
              <Reveal variant="up">
                <div className="space-y-4">
                  <h2 className="serif-display text-3xl sm:text-5xl text-[#111111] leading-[1.06]">
                    Questions, answered plainly.
                  </h2>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    Straight answers on voice notes, personal profiles, and how
                    your posts stay unmistakably yours.
                  </p>
                  <div className="pt-2">
                    <Link
                      href="/login"
                      className="text-sm font-medium text-[#134E8E] hover:underline"
                    >
                      Start writing by voice →
                    </Link>
                  </div>
                </div>
              </Reveal>
            </div>
            <div className="lg:col-span-8">
              <Reveal variant="up" delayMs={100}>
                <FaqAccordion />
              </Reveal>
            </div>
          </div>
        </section>

        {/* Clean Pure-White Closing CTA */}
        <section
          className="py-20 sm:py-28 text-center bg-white"
          style={{ backgroundColor: "#FFFFFF" }}
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <Reveal variant="scale">
              <div>
                <h2 className="serif-display text-4xl sm:text-6xl lg:text-[68px] text-[#111111] leading-[1.03] max-w-3xl mx-auto text-balance">
                  Next time you finish a great call, talk for two minutes.
                </h2>
                <p className="text-base sm:text-lg text-neutral-600 mt-5">
                  We’ll take care of the blank page, the editing, and the
                  visual.
                </p>
                <div className="mt-9">
                  <Link
                    href="/login"
                    className="group inline-flex items-center justify-center gap-2 rounded-full bg-[#111111] hover:bg-[#134E8E] text-white px-8 py-4 text-sm font-medium transition-all shadow-sm"
                  >
                    <span>Start free</span>
                    <span className="inline-block transition-transform duration-200 group-hover:translate-x-1">
                      →
                    </span>
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* Clean Pure-White Wide Footer */}
      <footer
        className="border-t border-neutral-200 py-8 bg-white"
        style={{ backgroundColor: "#FFFFFF" }}
      >
        <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <div className="flex items-center gap-2.5">
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={20}
              height={20}
              className="w-5 h-5 object-contain shrink-0"
            />
            <span>BrandToPost · Turn spoken thoughts into LinkedIn posts.</span>
          </div>
          <div className="flex items-center gap-6">
            <a
              href="#workspace"
              className="hover:text-[#111111] transition-colors"
            >
              Workspace
            </a>
            <a
              href="#capture"
              className="hover:text-[#111111] transition-colors"
            >
              Voice
            </a>
            <a
              href="#inspiration"
              className="hover:text-[#111111] transition-colors"
            >
              Inspiration
            </a>
            <a href="#styles" className="hover:text-[#111111] transition-colors">
              Styles
            </a>
            <a
              href="#examples"
              className="hover:text-[#111111] transition-colors"
            >
              Visuals
            </a>
            <a href="#faq" className="hover:text-[#111111] transition-colors">
              FAQ
            </a>
            <Link
              href="/login"
              className="hover:text-[#111111] transition-colors"
            >
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
