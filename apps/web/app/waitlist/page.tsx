import Link from "next/link";
import { Reveal } from "../_components/landing/reveal";
import { WaitlistHeroShowcase } from "./_components/hero-showcase";
import { WaitlistForm } from "./_components/waitlist-form";

const EVERYDAY_MOMENTS: ReadonlyArray<string> = [
  "Trends, algorithms and formats shift across X, Facebook and LinkedIn every week.",
  "Festivals and relevant industry news pass before a campaign is ready.",
  "Generic AI tools forget your ICP, competitors and voice every time you open a new chat.",
  "Rigid daily “interviews” and forced routines break the moment client work gets busy.",
];

const PROBLEM_BULLETS: ReadonlyArray<string> = [
  "You know your market, but don’t have hours to track every platform’s algorithm and trends.",
  "AI generates posts, but without your Brand Brain they sound generic and off-positioning.",
  "Forced daily content routines feel like homework—so consistency collapses.",
  "You want a smart companion bringing timely campaigns, while you keep final approval.",
];

const WHAT_WE_ARE_BUILDING: ReadonlyArray<{
  num: string;
  title: string;
  body: string;
}> = [
  {
    num: "01",
    title: "Build your Brand Brain",
    body: "Capture your ICP, competitors, voice, target market and industry once—usable inside BrandToPost and directly in Claude via MCP.",
  },
  {
    num: "02",
    title: "Daily channel research",
    body: "Agents monitor X, Facebook, LinkedIn and your industry every day for emerging trends, algorithm shifts and winning formats.",
  },
  {
    num: "03",
    title: "Timely campaigns & flexible approval",
    body: "Review proactive campaign suggestions around festivals and news, and schedule flexibly—every post waits for your approval.",
  },
  {
    num: "04",
    title: "Calling assistant on your schedule",
    body: "Set your own check-in cadence with an optional pre-call summary—a calm feedback and learning loop, never a forced daily interview.",
  },
];

const WHO_SHOULD_JOIN: ReadonlyArray<{
  role: string;
  body: string;
}> = [
  {
    role: "Consultants",
    body: "Stay visible to ideal clients with daily channel research, timely campaigns and a companion that learns your voice without eating billable hours.",
  },
  {
    role: "Founders",
    body: "Run the exact same companion journey while building your company—with your Brand Brain usable in Claude via MCP and full approval on every post.",
  },
  {
    role: "Business owners & advisors",
    body: "Keep your business showing up around real industry news and festivals without turning marketing into a rigid chore.",
  },
  {
    role: "Lean marketing teams",
    body: "Align brand context, channel research, flexible scheduling and approvals in one calm workspace.",
  },
];

const WHY_JOIN_EARLY: ReadonlyArray<string> = [
  "Get early access as features become available.",
  "Help shape your marketing companion through direct feedback.",
  "Connect your Brand Brain to Claude via MCP from day one.",
  "Tell us which channels and workflows matter most to your business.",
  "Get access to early-user pricing, if offered.",
];

const FAQ_ITEMS: ReadonlyArray<{
  question: string;
  answer: string;
}> = [
  {
    question: "What is BrandToPost?",
    answer:
      "BrandToPost is an AI marketing companion built for consultants and founders. You build a Brand Brain (usable in Claude via MCP), agents research X, Facebook and LinkedIn daily for trends and formats, you review campaign suggestions around festivals and news, and a user-scheduled calling assistant acts as your feedback and learning loop.",
  },
  {
    question: "Who is BrandToPost for?",
    answer:
      "BrandToPost is built for consultants and founders—both follow the same calm companion journey—as well as business owners and lean teams who want consistent visibility without forced daily routines.",
  },
  {
    question: "Does BrandToPost force a daily interview or auto-post without asking?",
    answer:
      "Never. You stay the boss and nothing is forced. You set your own calling assistant schedule (with an optional summary before the call), and every post or campaign waits for your explicit approval before scheduling.",
  },
  {
    question: "Can I use my Brand Brain in Claude?",
    answer:
      "Yes. Your Brand Brain—covering your ICP, competitors, voice, target market and industry—connects directly to Claude via MCP.",
  },
];

const FAQ_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.answer,
    },
  })),
};

export default function WaitlistPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#0A0A0A]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_JSON_LD) }}
      />

      {/* Pure White Header with #0562EF Accent */}
      <header className="sticky top-0 z-30 h-16 w-full bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#0562EF]/15">
        <div className="max-w-6xl mx-auto px-6 h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2 shrink-0"
            >
              <img
                src="/b2plogo.png"
                alt="BrandToPost logo"
                width={28}
                height={28}
                className="w-7 h-7 object-contain shrink-0 rounded-lg"
              />
              <span className="font-display text-base font-semibold text-[#0A0A0A]">
                BrandToPost
              </span>
            </Link>
          </div>

          <Link
            href="/"
            className="text-xs sm:text-sm font-medium text-[#0A0A0A]/70 hover:text-[#0562EF] transition-colors whitespace-nowrap shrink-0"
          >
            ← Back to site
          </Link>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. Hero Section — Pure #FFFFFF + Bold #0562EF */}
        <section className="bg-[#FFFFFF] pt-14 pb-20 sm:pt-20 sm:pb-28">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-4xl mx-auto text-center">
              <p className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#0562EF]">
                FOR CONSULTANTS &amp; FOUNDERS · YOU STAY THE BOSS
              </p>

              <h1 className="mt-5 font-display font-semibold text-4xl sm:text-6xl lg:text-[64px] leading-[1] text-[#0A0A0A] text-balance">
                Your AI marketing companion.{" "}
                <span className="text-[#0562EF]">Nothing forced.</span>
              </h1>

              <p className="mt-6 max-w-2xl mx-auto text-base sm:text-xl leading-relaxed text-[#0A0A0A]/65 text-balance">
                Build a Brand Brain you can use in Claude via MCP, let agents
                research your channels daily, approve timely festival and news
                campaigns, and check in with your calling assistant only on your
                schedule.
              </p>

              {/* Signup Block */}
              <div className="mt-9 max-w-lg mx-auto">
                <WaitlistForm
                  variant="light"
                  leadInTitle="Get early access to BrandToPost"
                  leadInBody="Meet the marketing companion built for consultants and founders—where you always stay the boss."
                  buttonLabel="Join the waitlist →"
                  helperText="Free to join. No credit card. No spam."
                />
              </div>

              {/* Three Pillars */}
              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-xs uppercase tracking-wider text-[#0A0A0A]/60">
                <span>Your Brand Brain</span>
                <span aria-hidden="true" className="text-[#0562EF]">
                  ·
                </span>
                <span>Daily channel research</span>
                <span aria-hidden="true" className="text-[#0562EF]">
                  ·
                </span>
                <span>You stay the boss</span>
              </div>
            </div>

            {/* Split #0562EF | Pure #FFFFFF Product Preview */}
            <div className="mt-16 sm:mt-20 max-w-4xl mx-auto">
              <WaitlistHeroShowcase />
            </div>
          </div>
        </section>

        {/* 2. The Problem Section — Full-Bleed #0562EF + Pure #FFFFFF */}
        <section className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6">
            <Reveal variant="up">
              <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] max-w-3xl text-balance text-[#FFFFFF]">
                Marketing shouldn’t feel like a second job—or a daily interview.
              </h2>
            </Reveal>

            <div className="mt-14 sm:mt-16 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
              {/* Left Narrative */}
              <Reveal variant="up" className="lg:col-span-6">
                <div className="space-y-6">
                  <div className="border-l-2 border-[#FFFFFF] pl-5 space-y-2.5 text-base sm:text-lg text-[#FFFFFF]">
                    {EVERYDAY_MOMENTS.map((moment) => (
                      <p key={moment}>{moment}</p>
                    ))}
                  </div>

                  <div className="space-y-3 text-base sm:text-lg leading-relaxed text-[#FFFFFF]/80">
                    <p>
                      You don’t need a tool forcing daily prompts or guessing
                      without context.
                    </p>
                    <p>
                      You need a marketing companion that knows your ICP and
                      competitors, watches your channels daily, and brings
                      ready-to-approve campaigns to you.
                    </p>
                    <p className="text-[#FFFFFF] font-semibold">
                      You stay the boss—nothing is ever forced.
                    </p>
                  </div>
                </div>
              </Reveal>

              {/* Right Bullets */}
              <Reveal variant="up" delayMs={90} className="lg:col-span-6">
                <div className="space-y-6">
                  <ul className="border-t border-b border-[#FFFFFF]/25 divide-y divide-[#FFFFFF]/20">
                    {PROBLEM_BULLETS.map((bullet) => (
                      <li
                        key={bullet}
                        className="py-4 flex items-start gap-3.5 text-sm sm:text-base text-[#FFFFFF]/90"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 rounded-full bg-[#FFFFFF] shrink-0"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>

                  <p className="font-display font-semibold text-xl sm:text-2xl text-[#FFFFFF]">
                    BrandToPost is being built to close that gap.
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 3. What We're Building — Pure #FFFFFF + #0562EF Accents */}
        <section className="bg-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-3">
                <p className="font-mono text-xs uppercase tracking-wider font-semibold text-[#0562EF]">
                  What we’re building
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  A marketing companion—not another daily interview or generic
                  AI writer.
                </h2>
              </div>
            </Reveal>

            <div className="mt-14 grid grid-cols-1 md:grid-cols-2 gap-6">
              {WHAT_WE_ARE_BUILDING.map((item, idx) => (
                <Reveal key={item.num} variant="up" delayMs={idx * 70}>
                  <div className="h-full rounded-2xl bg-[#FFFFFF] border border-[#0562EF]/20 p-7 sm:p-8 space-y-3 shadow-[0_12px_32px_-24px_rgba(5,98,239,0.25)]">
                    <span className="inline-block rounded-full bg-[#0562EF] text-[#FFFFFF] font-mono text-xs font-semibold px-2.5 py-0.5">
                      {item.num}
                    </span>
                    <h3 className="font-display font-semibold text-2xl text-[#0A0A0A]">
                      {item.title}
                    </h3>
                    <p className="text-sm sm:text-base leading-relaxed text-[#0A0A0A]/65">
                      {item.body}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Who Should Join? — Pure #FFFFFF */}
        <section className="bg-[#FFFFFF] py-24 sm:py-32 border-t border-[#0562EF]/15">
          <div className="max-w-6xl mx-auto px-6">
            <Reveal variant="up">
              <div className="max-w-3xl space-y-3">
                <p className="font-mono text-xs uppercase tracking-wider font-semibold text-[#0562EF]">
                  Who should join?
                </p>
                <h2 className="font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#0A0A0A]">
                  Built for consultants and founders who want leverage—and stay
                  the boss.
                </h2>
              </div>
            </Reveal>

            <div className="mt-14 border-t border-[#0562EF]/15 divide-y divide-[#0562EF]/15">
              {WHO_SHOULD_JOIN.map((item, idx) => (
                <Reveal key={item.role} variant="up" delayMs={idx * 60}>
                  <div className="py-6 sm:py-7 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-8 items-baseline">
                    <h3 className="md:col-span-4 font-display font-semibold text-xl sm:text-2xl text-[#0562EF]">
                      {item.role}
                    </h3>
                    <p className="md:col-span-8 text-sm sm:text-base leading-relaxed text-[#0A0A0A]/70">
                      {item.body}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Why Join Early? — Full-Bleed #0562EF + Pure #FFFFFF */}
        <section className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            <div className="lg:col-span-5 space-y-6">
              <Reveal variant="up">
                <div className="space-y-4">
                  <p className="font-mono text-xs uppercase tracking-wider text-[#FFFFFF]/80">
                    Why join early?
                  </p>
                  <h2 className="font-display font-semibold text-4xl sm:text-5xl leading-[1] text-balance text-[#FFFFFF]">
                    Help shape a better way to create and distribute content.
                  </h2>
                  <p className="text-base leading-relaxed text-[#FFFFFF]/80">
                    We’re inviting a small group of early users to help us build
                    BrandToPost around real workflows and real business needs.
                  </p>
                </div>
              </Reveal>

              <Reveal variant="up" delayMs={90}>
                <p className="pt-2 text-sm leading-relaxed text-[#FFFFFF]/70">
                  No hype. No promises of overnight growth. Just a better way to
                  turn what you know into something worth sharing.
                </p>
              </Reveal>
            </div>

            <div className="lg:col-span-7">
              <Reveal variant="up" delayMs={80}>
                <ul className="border-t border-b border-[#FFFFFF]/25 divide-y divide-[#FFFFFF]/20">
                  {WHY_JOIN_EARLY.map((benefit) => (
                    <li
                      key={benefit}
                      className="py-5 flex items-center gap-3.5 text-sm sm:text-base text-[#FFFFFF]"
                    >
                      <span
                        aria-hidden="true"
                        className="h-5 w-5 rounded-full bg-[#FFFFFF] text-[#0562EF] text-xs font-bold flex items-center justify-center shrink-0"
                      >
                        ✓
                      </span>
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>
          </div>
        </section>

        {/* FAQ (SEO & AEO) — Pure #FFFFFF */}
        <section id="faq" className="bg-[#FFFFFF] py-24 sm:py-32">
          <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5">
              <Reveal variant="up">
                <div className="space-y-3">
                  <p className="font-mono text-xs uppercase tracking-wider font-semibold text-[#0562EF]">
                    FAQ
                  </p>
                  <h2 className="font-display font-semibold text-4xl sm:text-5xl leading-[1] text-balance text-[#0A0A0A]">
                    Questions, answered plainly.
                  </h2>
                </div>
              </Reveal>
            </div>

            <div className="lg:col-span-7 border-t border-[#0562EF]/15 divide-y divide-[#0562EF]/15">
              {FAQ_ITEMS.map((item, idx) => (
                <Reveal key={item.question} variant="up" delayMs={idx * 60}>
                  <div className="py-6 space-y-2">
                    <h3 className="font-display font-semibold text-xl sm:text-2xl text-[#0A0A0A]">
                      {item.question}
                    </h3>
                    <p className="text-sm sm:text-base leading-relaxed text-[#0A0A0A]/70">
                      {item.answer}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Final CTA — Full-Bleed #0562EF + Pure #FFFFFF */}
        <section className="bg-[#0562EF] text-[#FFFFFF] py-24 sm:py-32 text-center">
          <div className="max-w-6xl mx-auto px-6">
            <Reveal variant="up">
              <div className="max-w-3xl mx-auto">
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#FFFFFF]/85">
                  EARLY ACCESS IS OPEN
                </p>

                <h2 className="mt-5 font-display font-semibold text-4xl sm:text-6xl leading-[1] text-balance text-[#FFFFFF]">
                  Meet the marketing companion that works on your terms.
                </h2>

                <p className="mt-5 max-w-xl mx-auto text-base sm:text-lg text-[#FFFFFF]/85 leading-relaxed">
                  Build your Brand Brain once, plug it into Claude via MCP, let
                  agents watch your channels daily, and approve timely campaigns
                  whenever you’re ready.
                </p>

                <div className="mt-10 max-w-lg mx-auto">
                  <WaitlistForm
                    variant="blue"
                    leadInTitle="Join the BrandToPost waitlist"
                    leadInBody="Be part of the first group shaping the product."
                    buttonLabel="Get early access →"
                    helperText="Free to join · Unsubscribe anytime"
                  />
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* Seamless #0562EF + Pure #FFFFFF Footer */}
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
            <Link
              href="/"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Home
            </Link>
            <a href="#faq" className="hover:text-[#FFFFFF] transition-colors">
              FAQ
            </a>
            <Link
              href="/changelog"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Changelog
            </Link>
            <Link
              href="/login"
              className="hover:text-[#FFFFFF] transition-colors"
            >
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
