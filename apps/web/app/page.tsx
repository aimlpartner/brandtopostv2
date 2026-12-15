import Link from "next/link";
import { DarkShowcase } from "./_components/landing/dark-showcase";
import { FaqAccordion } from "./_components/landing/faq-accordion";
import { HeroHeadline } from "./_components/landing/hero-headline";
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
  accentClass: string;
}> = [
  {
    title: "Your best stories vanish between calls.",
    body: "Right after a great customer conversation or a hard engineering fix, you know exactly what happened. By Friday afternoon, you’re staring at a blank screen trying to remember why it mattered.",
    accentClass: "bg-[#0D9488]",
  },
  {
    title: "Prompting AI makes smart people sound fake.",
    body: "You paste two bullet points into a chat box and get back stiff corporate clichés that make you cringe before you even hit post—so the draft stays in your notes forever.",
    accentClass: "bg-[#F43F5E]",
  },
  {
    title: "Design tools eat the rest of your evening.",
    body: "Even after you nail the words, picking a template, resizing text boxes in Canva, and trying to get teammates to share the launch takes more time than the work itself.",
    accentClass: "bg-[#F59E0B]",
  },
];

const OPERATOR_ROLES: ReadonlyArray<{
  role: string;
  outcome: string;
  dotColor: string;
}> = [
  {
    role: "Founders & CEOs",
    outcome:
      "Turn post-call lessons and product decisions into consistent personal posts in two minutes—without ever losing a morning to drafting.",
    dotColor: "#0D9488",
  },
  {
    role: "Consultants & Advisors",
    outcome:
      "Capture client wins and sharp viewpoints directly from your week so inbound buyers already trust how you think before the first call.",
    dotColor: "#F43F5E",
  },
  {
    role: "Ghostwriters & Agencies",
    outcome:
      "Send executives a zero-login voice link, clone their natural cadence from past posts, and keep every client’s stories strictly separate.",
    dotColor: "#0EA5E9",
  },
  {
    role: "Product & GTM Teams",
    outcome:
      "Drop one launch update and hand your founder, CTO, and growth lead distinct personal posts with 1-click review links.",
    dotColor: "#F59E0B",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col bg-[#EBF4F6] text-[#0F1B24]">
      {/* Multi-Color Luminous Sticky Header */}
      <header className="w-full h-16 sticky top-0 z-30 bg-[#EBF4F6]/88 backdrop-blur-xl border-b border-[#C2D7DC]">
        <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 h-full flex items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={28}
              height={28}
              className="w-7 h-7 object-contain shrink-0 rounded-lg"
            />
            <span className="text-[15px] font-semibold tracking-tight text-[#0F1B24]">
              BrandToPost
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-6 text-sm text-[#374E5C]"
          >
            <a
              href="#workspace"
              className="hover:text-[#0F1B24] transition-colors"
            >
              Workspace
            </a>
            <a
              href="#capture"
              className="hover:text-[#0F1B24] transition-colors"
            >
              Voice
            </a>
            <a
              href="#inspiration"
              className="hover:text-[#0F1B24] transition-colors"
            >
              Inspiration
            </a>
            <a href="#styles" className="hover:text-[#0F1B24] transition-colors">
              Creator Styles
            </a>
            <a
              href="#examples"
              className="hover:text-[#0F1B24] transition-colors"
            >
              Visuals
            </a>
            <a href="#teams" className="hover:text-[#0F1B24] transition-colors">
              Teams
            </a>
            <a href="#faq" className="hover:text-[#0F1B24] transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-4 text-sm font-medium shrink-0">
            <Link
              href="/login"
              className="text-[#374E5C] hover:text-[#0F1B24] transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/login"
              className="rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white px-4.5 py-2 transition-colors shadow-[0_8px_20px_-6px_rgba(13,148,136,0.45)]"
            >
              Start free
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Centered Multi-Color Atmospheric Hero (Zero Purple) */}
        <section className="relative overflow-hidden bg-[#E8F3F5] py-16 sm:py-24 lg:min-h-[calc(100svh-4rem)] lg:flex lg:items-center">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div
              className="absolute -top-36 left-1/2 -translate-x-1/2 w-[820px] h-[520px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(14,165,233,0.16) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute top-1/3 -right-28 w-[560px] h-[480px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(244,63,94,0.13) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute -bottom-32 -left-24 w-[580px] h-[480px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(245,158,11,0.12) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute top-16 left-10 w-[440px] h-[380px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(16,185,129,0.11) 0%, transparent 65%)",
              }}
            />
          </div>

          <div className="relative z-10 max-w-5xl w-full mx-auto px-6 sm:px-10">
            <HeroHeadline />
          </div>
        </section>

        {/* Section 2: The Capture Problem (Tinted Seafoam Studio) */}
        <section
          id="why-voice"
          className="py-16 sm:py-22 border-t border-[#C2D7DC] bg-[#E2F0F0]"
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
                    <stop offset="0%" stopColor="#0F1B24" />
                    <stop offset="42%" stopColor="#0D9488" />
                    <stop offset="76%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#F43F5E" />
                  </linearGradient>
                </defs>
                <path
                  d="M14 26 C26 6, 48 6, 46 25 C44 42, 22 40, 28 20 C34 4, 68 8, 66 26 C64 44, 42 40, 52 18 C62 2, 92 10, 92 24 C92 38, 72 40, 78 22 C84 8, 114 12, 122 24 C130 34, 146 24, 166 24 L402 24"
                  stroke="url(#unspoolGradient)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="404" cy="24" r="3.8" fill="#F43F5E" />
              </svg>
            </div>

            <Reveal variant="up">
              <h2 className="serif-display text-4xl sm:text-6xl text-[#0F1B24] text-center max-w-3xl mx-auto leading-[1.06] text-balance">
                Showing up online isn’t a writing problem. It’s a{" "}
                <em className="italic text-[#0D9488]">capture</em> problem.
              </h2>
            </Reveal>

            <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-7 lg:gap-9">
              {FRUSTRATIONS.map((item, idx) => (
                <Reveal key={item.title} variant="up" delayMs={idx * 110}>
                  <div className="h-full rounded-2xl bg-[#F6FBFB] border border-[#C2D7DC] p-6 space-y-3 shadow-[0_14px_34px_-22px_rgba(15,27,36,0.14)]">
                    <div
                      aria-hidden="true"
                      className={`h-[3px] w-10 rounded-full ${item.accentClass}`}
                    />
                    <h3 className="text-base font-semibold text-[#0F1B24]">
                      {item.title}
                    </h3>
                    <p className="text-[15px] leading-relaxed text-[#374E5C]">
                      {item.body}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Section 3: Interactive Full-App Overview (Deep Ocean-Slate Stage) */}
        <section
          id="workspace"
          className="relative overflow-hidden py-20 sm:py-28 border-t border-white/10 bg-[#0B151E] text-white"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div
              className="absolute top-0 left-1/4 w-[620px] h-[420px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(13,148,136,0.22) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute bottom-0 right-1/6 w-[560px] h-[420px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(244,63,94,0.14) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute top-1/3 right-12 w-[420px] h-[340px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(14,165,233,0.14) 0%, transparent 65%)",
              }}
            />
          </div>

          <div className="relative z-10 max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <Reveal variant="up">
              <div className="max-w-2xl space-y-3">
                <h2 className="serif-display text-4xl sm:text-6xl text-[#F4FAFB] leading-[1.05] text-balance">
                  Take a tour inside the workspace.
                </h2>
                <p className="text-base sm:text-lg text-[#A9C2CE] leading-relaxed">
                  Everything lives in one studio dashboard. Watch it step
                  through each tab automatically—or hover and click anywhere to
                  explore.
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

        {/* Section 4: Deep-Dive 01 — Voice Capture (Sky Mist) */}
        <section
          id="capture"
          className="py-20 sm:py-28 border-t border-[#C2DBE6] overflow-x-clip bg-[#E6F2F7]"
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            <div className="lg:col-span-5">
              <Reveal variant="left">
                <div className="space-y-5">
                  <h2 className="serif-display text-4xl sm:text-5xl text-[#0F1B24] leading-[1.06] text-balance">
                    Talk for two minutes while the idea is still warm—three
                    ways.
                  </h2>
                  <p className="text-base leading-relaxed text-[#374E5C]">
                    Capture a free voice interview right in your browser after a
                    customer call, schedule a 2-minute US morning phone call on
                    your walk, or send a no-login voice link to a busy founder.
                  </p>
                  <p className="text-base leading-relaxed text-[#374E5C]">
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

        {/* Section 5: Deep-Dive 02 — My Brain & Company Weave (Soft Coral-Blush Tint) */}
        <section
          id="brain"
          className="py-20 sm:py-28 border-t border-[#E4CCCA] overflow-x-clip bg-[#F6ECEB]"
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
                  <h2 className="serif-display text-4xl sm:text-5xl text-[#0F1B24] leading-[1.06] text-balance">
                    Remembers your real stories, blocks AI clichés, and weaves in
                    your brand only when you ask.
                  </h2>
                  <p className="text-base leading-relaxed text-[#374E5C]">
                    BrandToPost learns from your past posts, stores your real
                    wins and beliefs in My Brain, and automatically blocks
                    robotic phrases so you never sound like a prompt.
                  </p>
                  <p className="text-base leading-relaxed text-[#374E5C]">
                    Keep a post 100% personal, or flip one switch whenever you
                    want your company woven in naturally without turning into a
                    sales pitch.
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Section 6: Dedicated Full-Width Inspiration Panel (Aqua Mint) */}
        <section
          id="inspiration"
          className="py-20 sm:py-28 border-t border-[#BFDCD3] bg-[#E5F2EE]"
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <h2 className="serif-display text-4xl sm:text-5xl text-[#0F1B24] leading-[1.06] text-balance">
                  Spot 5× outlier posts in your niche—and remix the structure
                  with your own story.
                </h2>
                <p className="text-base sm:text-lg text-[#374E5C] leading-relaxed">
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

        {/* Section 7: Dedicated Full-Width Creator Writing Styles Panel (Sunlight Mint) */}
        <section
          id="styles"
          className="py-20 sm:py-28 border-t border-[#CBDCC7] bg-[#EEF4EC]"
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <h2 className="serif-display text-4xl sm:text-5xl text-[#0F1B24] leading-[1.06] text-balance">
                  Clone any standout creator’s pacing in one click—while every
                  fact stays yours.
                </h2>
                <p className="text-base sm:text-lg text-[#374E5C] leading-relaxed">
                  Paste a creator profile URL or pick from 180 pre-cached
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

        {/* Section 8: Full-Bleed Dark Editorial Visuals Gallery (Deep Ocean-Slate) */}
        <section
          id="examples"
          className="relative overflow-hidden bg-[#091118] text-white py-20 sm:py-28"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div
              className="absolute -top-24 right-1/4 w-[520px] h-[380px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(13,148,136,0.18) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute bottom-0 left-1/5 w-[460px] h-[360px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(244,63,94,0.12) 0%, transparent 65%)",
              }}
            />
          </div>
          <div className="relative z-10 max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <DarkShowcase />
          </div>
        </section>

        {/* Section 9: Team Posts, Smart Scheduling & Analytics (Sky Blue Wash) */}
        <section
          id="teams"
          className="py-20 sm:py-28 border-b border-[#C3DCE5] bg-[#E7F2F6]"
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-4">
                <h2 className="serif-display text-4xl sm:text-5xl text-[#0F1B24] leading-[1.06] text-balance">
                  Stay consistent all month—solo, with your whole team, or
                  straight from Claude.
                </h2>
                <p className="text-base sm:text-lg text-[#374E5C] leading-relaxed">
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

        {/* Section 10: Built For Every Kind of Operator (Seafoam Studio) */}
        <section className="py-20 sm:py-24 border-b border-[#C0DAD4] bg-[#E3F0ED]">
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <Reveal variant="up">
              <h2 className="serif-display text-3xl sm:text-4xl text-[#0F1B24] max-w-xl leading-[1.08]">
                Built for people who have real things to say.
              </h2>
            </Reveal>
            <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-7">
              {OPERATOR_ROLES.map((item, idx) => (
                <Reveal key={item.role} variant="up" delayMs={idx * 90}>
                  <div className="h-full rounded-2xl bg-[#F6FBFB] border border-[#C2D7DC] p-6 space-y-2.5 shadow-[0_14px_34px_-22px_rgba(15,27,36,0.14)]">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.dotColor }}
                      />
                      <h3 className="text-sm font-semibold text-[#0F1B24]">
                        {item.role}
                      </h3>
                    </div>
                    <p className="text-sm leading-relaxed text-[#374E5C]">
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
          className="py-20 sm:py-28 border-b border-[#C2D7DC] bg-[#EBF4F6]"
        >
          <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            <div className="lg:col-span-4 space-y-4">
              <Reveal variant="up">
                <div className="space-y-4">
                  <h2 className="serif-display text-3xl sm:text-5xl text-[#0F1B24] leading-[1.06]">
                    Questions, answered plainly.
                  </h2>
                  <p className="text-sm text-[#374E5C] leading-relaxed">
                    Straight answers on voice notes, personal profiles, and how
                    your posts stay unmistakably yours.
                  </p>
                  <div className="pt-2">
                    <Link
                      href="/login"
                      className="text-sm font-medium text-[#0D9488] hover:underline"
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

        {/* Deep Ocean-Slate Aurora Closing CTA */}
        <section className="relative overflow-hidden py-24 sm:py-32 text-center bg-[#0B151E] text-white">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div
              className="absolute -top-24 left-1/3 w-[580px] h-[420px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(13,148,136,0.24) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute -bottom-24 right-1/4 w-[520px] h-[400px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(244,63,94,0.16) 0%, transparent 65%)",
              }}
            />
            <div
              className="absolute top-1/2 left-10 w-[380px] h-[320px] rounded-full blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(14,165,233,0.15) 0%, transparent 65%)",
              }}
            />
          </div>

          <div className="relative z-10 max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14">
            <Reveal variant="scale">
              <div>
                <h2 className="serif-display text-4xl sm:text-6xl lg:text-[68px] text-[#F4FAFB] leading-[1.03] max-w-3xl mx-auto text-balance">
                  Next time you finish a great call, talk for two minutes.
                </h2>
                <p className="text-base sm:text-lg text-[#A9C2CE] mt-5">
                  We’ll take care of the blank page, the editing, and the
                  visual.
                </p>
                <div className="mt-9">
                  <Link
                    href="/login"
                    className="group inline-flex items-center justify-center gap-2 rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white px-8 py-4 text-sm font-semibold transition-all shadow-[0_16px_38px_-10px_rgba(13,148,136,0.55)]"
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

      {/* Ocean-Slate Footer */}
      <footer className="border-t border-white/10 py-8 bg-[#070E14] text-[#7E9AA8]">
        <div className="max-w-[1380px] w-full mx-auto px-6 sm:px-10 lg:px-14 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={20}
              height={20}
              className="w-5 h-5 object-contain shrink-0 rounded"
            />
            <span>
              BrandToPost · Turn spoken thoughts into posts &amp; visuals that
              sound like you.
            </span>
          </div>
          <div className="flex items-center gap-6">
            <a
              href="#workspace"
              className="hover:text-white transition-colors"
            >
              Workspace
            </a>
            <a
              href="#capture"
              className="hover:text-white transition-colors"
            >
              Voice
            </a>
            <a
              href="#inspiration"
              className="hover:text-white transition-colors"
            >
              Inspiration
            </a>
            <a href="#styles" className="hover:text-white transition-colors">
              Styles
            </a>
            <a
              href="#examples"
              className="hover:text-white transition-colors"
            >
              Visuals
            </a>
            <a href="#faq" className="hover:text-white transition-colors">
              FAQ
            </a>
            <Link
              href="/login"
              className="hover:text-white transition-colors"
            >
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
