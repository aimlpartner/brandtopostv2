"use client";

import { useEffect, useState } from "react";
import { SimProgressBar } from "./sim-progress-bar";

type TourViewKey =
  | "voice"
  | "posts"
  | "inspiration"
  | "styles"
  | "calendar"
  | "team"
  | "brain";

type VoiceSubMode = "self" | "call" | "link";
type InspFilterKey = "all" | "outliers" | "gems" | "top";
type StyleCreatorKey = "own" | "sahil" | "hormozi" | "katelyn";
type BrainTabKey = "stories" | "guardrails" | "brand";

const NAV_GROUPS: ReadonlyArray<{
  heading: string;
  items: ReadonlyArray<{
    key: TourViewKey;
    label: string;
    badge?: string;
    badgeTone?: "green" | "mono";
  }>;
}> = [
  {
    heading: "Create",
    items: [
      { key: "posts", label: "Posts" },
      {
        key: "voice",
        label: "Voice Capture",
        badge: "Free",
        badgeTone: "green",
      },
    ],
  },
  {
    heading: "Research & Voice",
    items: [
      {
        key: "inspiration",
        label: "Inspiration",
        badge: "24",
        badgeTone: "mono",
      },
      { key: "styles", label: "Writing Styles" },
    ],
  },
  {
    heading: "Plan & Ship",
    items: [
      { key: "calendar", label: "Calendar", badge: "4", badgeTone: "mono" },
      { key: "team", label: "Team Posts" },
    ],
  },
  {
    heading: "Workspace",
    items: [{ key: "brain", label: "My Brain" }],
  },
];

const MOBILE_TABS: ReadonlyArray<{ key: TourViewKey; label: string }> = [
  { key: "voice", label: "Voice Capture" },
  { key: "posts", label: "Posts" },
  { key: "inspiration", label: "Inspiration" },
  { key: "styles", label: "Writing Styles" },
  { key: "calendar", label: "Calendar" },
  { key: "team", label: "Team Posts" },
  { key: "brain", label: "My Brain" },
];

const VOICE_TOPICS: ReadonlyArray<{ title: string; subtitle: string }> = [
  {
    title: "Something that happened on a customer or team call",
    subtitle: "Best for authentic founder stories & buyer trust",
  },
  {
    title: "A strong opinion most people in my industry get wrong",
    subtitle: "Best for contrarian takes that spark real debate",
  },
  {
    title: "A real win, mistake, or fix from this week",
    subtitle: "Best for practical breakdowns & swipeable carousels",
  },
];

const CALL_DAYS: ReadonlyArray<{ id: string; short: string; name: string }> = [
  { id: "mon", short: "M", name: "Monday" },
  { id: "tue", short: "T", name: "Tuesday" },
  { id: "wed", short: "W", name: "Wednesday" },
  { id: "thu", short: "T", name: "Thursday" },
  { id: "fri", short: "F", name: "Friday" },
];

const INSP_POSTS: ReadonlyArray<{
  id: string;
  author: string;
  role: string;
  badge: string;
  category: Exclude<InspFilterKey, "all">;
  hook: string;
  metrics: string;
}> = [
  {
    id: "i1",
    author: "Elena Verna",
    role: "Growth Advisor",
    badge: "4.2× outlier",
    category: "outliers",
    hook: "Most B2B teams don’t have a distribution problem. They have a product story nobody can repeat in one sentence.",
    metrics: "1,420 reactions · 186 comments",
  },
  {
    id: "i2",
    author: "Samira Khan",
    role: "Engineering Leader",
    badge: "3.1× outlier",
    category: "gems",
    hook: "We deleted four onboarding steps last Tuesday. Activation didn’t dip—it jumped 24% in 72 hours.",
    metrics: "612 reactions · 74 comments",
  },
  {
    id: "i3",
    author: "Devon Brooks",
    role: "Founder · B2B SaaS",
    badge: "2.7× outlier",
    category: "top",
    hook: "Stop asking founders to open a blank doc on Friday afternoon. Capture the 90-second voice note right after the call.",
    metrics: "930 reactions · 112 comments",
  },
];

const CREATOR_STYLES: Record<
  StyleCreatorKey,
  {
    label: string;
    tag: string;
    hookPattern: string;
    rhythm: string;
    sampleOpening: string;
  }
> = {
  own: {
    label: "My own voice",
    tag: "Trained on your 42 posts",
    hookPattern: "Mid-story opening · specific number in line 2",
    rhythm: "1–2 line conversational blocks · zero corporate jargon",
    sampleOpening:
      "A founder showed me 14 ChatGPT drafts sitting untouched in his folder.\nEvery single one sounded like a press release.",
  },
  sahil: {
    label: "Sahil Bloom",
    tag: "Cloned structure",
    hookPattern: "Bold contrast statement + numbered takeaway",
    rhythm: "Crisp declarative lines · clear visual list spacing",
    sampleOpening:
      "The highest-leverage founders I know don’t write faster.\nThey capture better—and here is the 2-minute habit behind it:",
  },
  hormozi: {
    label: "Alex Hormozi",
    tag: "Cloned structure",
    hookPattern: "Blunt observation + immediate real-world proof",
    rhythm: "Punchy short sentences · zero fluff · high conviction",
    sampleOpening:
      "If your posts sound like AI, nobody trusts them.\nTalk for 90 seconds after a sales call instead. Watch what happens.",
  },
  katelyn: {
    label: "Katelyn Bourgoin",
    tag: "Cloned structure",
    hookPattern: "Buyer psychology insight + real example",
    rhythm: "Story hook -> buyer lesson -> actionable takeaway",
    sampleOpening:
      "Why do prospects ignore polished company posts but DM founders after a messy honest story?\nIt comes down to one shift:",
  },
};

const TEAM_DRAFTS: ReadonlyArray<{
  id: string;
  initials: string;
  name: string;
  role: string;
  angle: string;
  body: string;
  link: string;
}> = [
  {
    id: "t-arjun",
    initials: "AM",
    name: "Arjun Mehta",
    role: "Founder",
    angle: "Why we built it",
    body: "Founders shouldn’t spend Tuesday nights nudging text boxes in Canva. We built post-first visuals that design themselves once the words are right.",
    link: "https://brandtopost.com/r/arjun-launch",
  },
  {
    id: "t-samira",
    initials: "SK",
    name: "Samira Khan",
    role: "CTO",
    angle: "Engineering trade-off",
    body: "Most AI carousels break on typography. Here is why we render crisp vector PDF decks directly from the finished post instead of baked JPEGs.",
    link: "https://brandtopost.com/r/samira-launch",
  },
  {
    id: "t-devon",
    initials: "DL",
    name: "Devon Brooks",
    role: "Head of Growth",
    angle: "Result",
    body: "Our swipeable PDF posts get 2.4× more saves than plain link posts—without anyone on the team touching a design template.",
    link: "https://brandtopost.com/r/devon-launch",
  },
];

const NEXT_TOUR_VIEW: Record<TourViewKey, TourViewKey> = {
  voice: "posts",
  posts: "inspiration",
  inspiration: "styles",
  styles: "calendar",
  calendar: "team",
  team: "brain",
  brain: "voice",
};

export function WorkspaceTour() {
  const [activeView, setActiveView] = useState<TourViewKey>("voice");
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [simTick, setSimTick] = useState<number>(0);
  const [voiceSubMode, setVoiceSubMode] = useState<VoiceSubMode>("self");
  const [selectedTopicIdx, setSelectedTopicIdx] = useState<number>(0);
  const [callDays, setCallDays] = useState<Record<string, boolean>>({
    mon: true,
    tue: false,
    wed: true,
    thu: false,
    fri: true,
  });
  const [mentionBrandInPosts, setMentionBrandInPosts] = useState<boolean>(true);
  const [inspFilter, setInspFilter] = useState<InspFilterKey>("all");
  const [styleKey, setStyleKey] = useState<StyleCreatorKey>("own");
  const [brainTab, setBrainTab] = useState<BrainTabKey>("stories");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setTimeout(() => {
      setActiveView((prev) => NEXT_TOUR_VIEW[prev]);
      setSimTick((t) => t + 1);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [activeView, isPaused]);

  function selectView(view: TourViewKey) {
    setActiveView(view);
    setSimTick((t) => t + 1);
  }

  const visibleInspPosts =
    inspFilter === "all"
      ? INSP_POSTS
      : INSP_POSTS.filter((p) => p.category === inspFilter);

  const activeStyle = CREATOR_STYLES[styleKey];

  async function copyReviewLink(id: string, url: string) {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Ignore clipboard failures in restricted environments
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 2000);
  }

  return (
    <div
      className="max-w-[1340px] mx-auto rounded-2xl border border-neutral-200 bg-white shadow-[0_32px_90px_-34px_rgba(15,23,42,0.14)] overflow-hidden text-left"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Mobile Horizontal View Switcher */}
      <div className="flex md:hidden items-center gap-1.5 overflow-x-auto p-3 border-b border-neutral-200 bg-neutral-50">
        {MOBILE_TABS.map((tab) => {
          const isActive = tab.key === activeView;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => selectView(tab.key)}
              className={`relative overflow-hidden px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                isActive
                  ? "bg-white text-[#111111] border border-neutral-200 shadow-2xs"
                  : "text-neutral-600 hover:text-[#111111]"
              }`}
            >
              <span>{tab.label}</span>
              {isActive ? (
                <SimProgressBar
                  durationMs={4500}
                  paused={isPaused}
                  cycleKey={`mob-${activeView}-${simTick}`}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="flex min-h-[540px]">
        {/* Authentic Left App Sidebar */}
        <aside className="hidden md:flex w-[228px] shrink-0 bg-neutral-50 border-r border-neutral-200 flex-col justify-between p-3 select-none">
          <div className="space-y-3">
            {/* Profile Row */}
            <div className="flex items-center gap-2.5 px-2 py-1.5 border-b border-neutral-200 pb-3">
              <div className="w-7 h-7 rounded-full bg-[#111111] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                AM
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[#111111] truncate leading-tight">
                  Arjun Mehta
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 leading-tight mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                  <span className="truncate">LinkedIn connected</span>
                </div>
              </div>
            </div>

            {/* + New Post CTA */}
            <button
              type="button"
              onClick={() => selectView("posts")}
              className="w-full py-2 px-3 bg-[#111111] hover:bg-[#134E8E] text-white text-[13px] font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5"
            >
              <span>+</span>
              <span>New post</span>
            </button>

            {/* Grouped Navigation */}
            <nav aria-label="Workspace views" className="space-y-3.5 pt-1">
              {NAV_GROUPS.map((group) => (
                <div key={group.heading}>
                  <div className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
                    {group.heading}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const isActive = activeView === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => selectView(item.key)}
                          className={`relative overflow-hidden flex items-center gap-2 w-full rounded-lg text-[13px] font-medium text-left transition-colors ${
                            isActive
                              ? "bg-white text-[#111111] border border-neutral-200 shadow-2xs px-2.5 py-1.5"
                              : "text-neutral-600 hover:bg-neutral-100 hover:text-[#111111] px-2.5 py-1.5"
                          }`}
                        >
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.badge ? (
                            item.badgeTone === "green" ? (
                              <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                {item.badge}
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono text-neutral-500">
                                {item.badge}
                              </span>
                            )
                          ) : null}
                          {isActive ? (
                            <SimProgressBar
                              durationMs={4500}
                              paused={isPaused}
                              cycleKey={`nav-${activeView}-${simTick}`}
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>

          {/* Bottom Workspace Status */}
          <div className="bg-white border border-neutral-200 rounded-lg p-2.5 text-[11px] space-y-1.5">
            <div className="flex items-center justify-between text-[#111111] font-medium">
              <span>Pro Workspace</span>
              <span className="font-mono text-[10px] text-neutral-500">
                14/20 visuals
              </span>
            </div>
            <div className="w-full h-1 bg-neutral-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#111111] rounded-full w-[70%]" />
            </div>
            <div className="flex items-center justify-between text-[10px] text-neutral-500">
              <span>Voice: Unlimited</span>
              <span>MCP: Connected</span>
            </div>
          </div>
        </aside>

        {/* Right Interactive Studio Canvas */}
        <div className="flex-1 bg-white flex flex-col min-w-0">
          <div
            key={activeView}
            className="landing-card-swap flex-1 flex flex-col"
          >
            {/* 1. VOICE CAPTURE */}
            {activeView === "voice" ? (
              <div className="flex-1 flex flex-col">
                <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[15px] font-semibold text-[#111111]">
                      Voice Capture
                    </span>
                    <div className="inline-flex bg-neutral-100 p-0.5 rounded-lg border border-neutral-200">
                      <button
                        type="button"
                        onClick={() => setVoiceSubMode("self")}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                          voiceSubMode === "self"
                            ? "bg-[#111111] text-white"
                            : "text-neutral-600 hover:text-[#111111]"
                        }`}
                      >
                        Record Yourself
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoiceSubMode("call")}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                          voiceSubMode === "call"
                            ? "bg-[#111111] text-white"
                            : "text-neutral-600 hover:text-[#111111]"
                        }`}
                      >
                        Daily AI Phone Call
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoiceSubMode("link")}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                          voiceSubMode === "link"
                            ? "bg-[#111111] text-white"
                            : "text-neutral-600 hover:text-[#111111]"
                        }`}
                      >
                        Send Link to Someone Else
                      </button>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-emerald-700">
                    Unlimited · Free on all plans
                  </span>
                </div>

                <div className="p-6 sm:p-8 flex-1">
                  {voiceSubMode === "self" ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                      <div className="lg:col-span-7 space-y-5">
                        <div>
                          <h3 className="serif-display text-3xl text-[#111111]">
                            Don’t stare at a blank page. Just talk.
                          </h3>
                          <p className="text-xs sm:text-sm text-neutral-600 mt-1">
                            Pick a prompt below and talk for 2 minutes. Our
                            interviewer asks 3 follow-ups so your real story
                            comes out naturally.
                          </p>
                        </div>

                        <div className="divide-y divide-neutral-200 border-y border-neutral-200">
                          {VOICE_TOPICS.map((t, idx) => {
                            const selected = idx === selectedTopicIdx;
                            return (
                              <button
                                key={t.title}
                                type="button"
                                onClick={() => setSelectedTopicIdx(idx)}
                                className={`w-full text-left py-3 px-2.5 flex items-center justify-between gap-3 transition-colors ${
                                  selected
                                    ? "bg-neutral-50"
                                    : "bg-white hover:bg-neutral-50/70"
                                }`}
                              >
                                <div>
                                  <div className="text-xs sm:text-[13px] font-medium text-[#111111]">
                                    {t.title}
                                  </div>
                                  <div className="text-[11px] text-neutral-500 mt-0.5">
                                    {t.subtitle}
                                  </div>
                                </div>
                                <span
                                  className={`text-xs font-medium shrink-0 ${
                                    selected
                                      ? "text-[#134E8E]"
                                      : "text-neutral-500"
                                  }`}
                                >
                                  {selected ? "Selected ✓" : "Pick"}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => selectView("posts")}
                          className="px-5 py-2.5 rounded-full bg-[#111111] hover:bg-[#134E8E] text-white text-xs font-semibold transition-colors"
                        >
                          See generated drafts in Posts →
                        </button>
                      </div>

                      <div className="lg:col-span-5 rounded-xl bg-neutral-50 border border-neutral-200 p-5 space-y-3">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-700">
                          ✓ Transcribed &amp; Filler-Free
                        </div>
                        <div className="text-sm font-semibold text-[#111111]">
                          3 ready LinkedIn angles extracted
                        </div>
                        <div className="divide-y divide-neutral-200 text-xs">
                          <div className="py-2.5">
                            <span className="font-semibold text-[#134E8E]">
                              Story:
                            </span>{" "}
                            14 untouched AI drafts vs. 2 lived call notes
                          </div>
                          <div className="py-2.5">
                            <span className="font-semibold text-[#134E8E]">
                              Contrarian:
                            </span>{" "}
                            LinkedIn is a capture problem, not a writing problem
                          </div>
                          <div className="py-2.5">
                            <span className="font-semibold text-[#134E8E]">
                              How-to:
                            </span>{" "}
                            How to turn a 90s call rant into 6 inbound demos
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : voiceSubMode === "call" ? (
                    <div className="max-w-2xl space-y-5">
                      <div>
                        <h3 className="text-base font-semibold text-[#111111]">
                          Daily AI Phone Call (US +1)
                        </h3>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          We call your phone for 2 minutes, draft your post, and
                          send a 15-minute email preview before publishing.
                        </p>
                      </div>

                      <div className="divide-y divide-neutral-200 border-y border-neutral-200 text-xs">
                        <div className="py-3.5 flex items-center justify-between gap-4">
                          <span className="font-medium text-[#111111]">
                            Phone number
                          </span>
                          <span className="font-mono text-emerald-700">
                            +1 (415) 555-0148 · Verified ✓
                          </span>
                        </div>
                        <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <span className="font-medium text-[#111111]">
                            Call schedule · 08:15 AM
                          </span>
                          <div className="flex items-center gap-1.5">
                            {CALL_DAYS.map((day) => {
                              const on = Boolean(callDays[day.id]);
                              return (
                                <button
                                  key={day.id}
                                  type="button"
                                  aria-label={`Toggle ${day.name}`}
                                  onClick={() =>
                                    setCallDays((prev) => ({
                                      ...prev,
                                      [day.id]: !prev[day.id],
                                    }))
                                  }
                                  className={`w-7 h-7 rounded-full text-[11px] font-medium border transition-colors ${
                                    on
                                      ? "bg-[#111111] text-white border-[#111111]"
                                      : "bg-white text-neutral-600 border-neutral-200"
                                  }`}
                                >
                                  {day.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="py-3.5 flex items-center justify-between gap-4">
                          <span className="font-medium text-[#111111]">
                            If I miss the call
                          </span>
                          <span className="text-neutral-600">
                            Call again in 30 minutes (no spam)
                          </span>
                        </div>
                        <div className="py-3.5 flex items-center justify-between gap-4">
                          <span className="font-medium text-[#111111]">
                            Before publishing
                          </span>
                          <span className="text-[#134E8E] font-medium">
                            15-minute email preview with cancel link
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                      <div className="lg:col-span-7 space-y-4">
                        <h3 className="serif-display text-3xl text-[#111111]">
                          Collect a 2-minute voice note from a busy exec.
                        </h3>
                        <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                          Send one private link—no login required. They tap
                          record on their phone, answer 2 quick prompts, and
                          their clean draft lands right in your workspace.
                        </p>
                        <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-4 space-y-2 text-xs">
                          <div className="font-semibold text-[#111111]">
                            Interviewing: Rohan (CTO)
                          </div>
                          <div className="text-neutral-600">
                            1. What was the trickiest scaling bottleneck we
                            fixed this sprint?
                            <br />
                            2. What advice would you give another CTO hitting
                            that wall?
                          </div>
                        </div>
                      </div>

                      <div className="lg:col-span-5">
                        <div className="mx-auto max-w-[260px] rounded-[26px] border-[5px] border-[#111111] bg-white p-4 shadow-sm space-y-3">
                          <div className="w-10 h-1 rounded-full bg-neutral-200 mx-auto" />
                          <div className="text-[10px] font-mono uppercase tracking-wider text-[#134E8E]">
                            No-login voice link
                          </div>
                          <div className="text-xs font-semibold text-[#111111]">
                            Hi Rohan (CTO),
                          </div>
                          <p className="text-[11px] text-neutral-600 leading-relaxed">
                            Arjun asked for a quick 2-minute voice answer.
                          </p>
                          <div className="py-2.5 border-y border-neutral-200 text-[11px] text-[#111111] leading-relaxed">
                            1. Trickiest scaling bottleneck fixed this sprint?
                          </div>
                          <div className="w-full py-2 rounded-full bg-[#111111] text-white text-[11px] font-semibold text-center">
                            Tap to Record Answer
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* 2. POSTS COMPOSER & PREVIEW */}
            {activeView === "posts" ? (
              <div className="flex-1 flex flex-col">
                <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <span className="text-[15px] font-semibold text-[#111111]">
                      Posts
                    </span>
                    <span className="text-xs text-neutral-500">
                      Guided (AI) · Mobile Fold Linter · Post-First Visuals
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#111111] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mentionBrandInPosts}
                      onChange={(e) => setMentionBrandInPosts(e.target.checked)}
                      className="accent-[#111111]"
                    />
                    <span>Mention BrandToPost</span>
                  </label>
                </div>

                <div className="p-6 space-y-6">
                  <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center text-xs">
                    <div className="sm:col-span-3">
                      <div className="text-[10px] text-neutral-500 mb-0.5">
                        Post type
                      </div>
                      <div className="font-medium text-[#111111]">
                        Story / Lesson
                      </div>
                    </div>
                    <div className="sm:col-span-5">
                      <div className="text-[10px] text-neutral-500 mb-0.5">
                        Captured topic
                      </div>
                      <div className="font-medium text-[#111111] truncate">
                        Why 90-second voice notes beat 14 untouched AI drafts
                      </div>
                    </div>
                    <div className="sm:col-span-4 flex items-center justify-between sm:justify-end gap-3">
                      <span className="text-neutral-500">
                        Voice: My own voice
                      </span>
                      <span className="px-3 py-1.5 rounded-lg bg-[#111111] text-white font-medium">
                        Generated ✓
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Preview Card A */}
                    <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-full bg-[#111111] text-white text-[10px] font-semibold flex items-center justify-center">
                            AM
                          </span>
                          <span className="text-xs font-semibold text-[#111111]">
                            Arjun Mehta
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-[#134E8E]">
                          4:5 Editorial Plate
                        </span>
                      </div>
                      <p className="text-xs text-[#111111] leading-relaxed">
                        A founder showed me 14 ChatGPT drafts sitting untouched.
                        We switched him to a 90s voice note after calls—and he
                        booked 6 demos in 7 days.
                        {mentionBrandInPosts ? (
                          <span className="text-[#134E8E]">
                            {" "}
                            (Built with BrandToPost.)
                          </span>
                        ) : null}
                      </p>
                      <div className="relative h-40 rounded-lg overflow-hidden border border-neutral-200">
                        <img
                          src="/landing/still-life-stone.jpg"
                          alt="Editorial still-life visual"
                          className="w-full h-full object-cover object-bottom"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-br from-white/85 via-white/30 to-transparent"
                        />
                        <div className="absolute inset-0 p-4">
                          <div className="serif-display text-xl text-[#111111] leading-tight max-w-[65%]">
                            14 AI drafts vs. 2 call stories.
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Preview Card B */}
                    <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-full bg-[#111111] text-white text-[10px] font-semibold flex items-center justify-center">
                            AM
                          </span>
                          <span className="text-xs font-semibold text-[#111111]">
                            Arjun Mehta
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-neutral-600">
                          Multi-Slide PDF · 5 slides
                        </span>
                      </div>
                      <p className="text-xs text-[#111111] leading-relaxed">
                        4 things we learned after cutting three vague pricing
                        tiers down to one clear offer—and seeing upgrades climb
                        31%.
                      </p>
                      <div className="relative h-40 rounded-lg overflow-hidden border border-neutral-200">
                        <img
                          src="/landing/still-life-dark-notebook.jpg"
                          alt="Dark notebook carousel cover"
                          className="w-full h-full object-cover object-bottom"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-br from-[#111111]/85 via-[#111111]/35 to-transparent"
                        />
                        <div className="absolute inset-0 p-4">
                          <div className="serif-display text-xl text-white leading-tight max-w-[70%]">
                            4 lessons from simplifying pricing
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 3. INSPIRATION */}
            {activeView === "inspiration" ? (
              <div className="flex-1 flex flex-col">
                <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[15px] font-semibold text-[#111111]">
                    Inspiration · Breakout Posts
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {(
                      [
                        { key: "all", label: "All (3)" },
                        { key: "outliers", label: "Outliers" },
                        { key: "gems", label: "Hidden gems" },
                        { key: "top", label: "Top performers" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setInspFilter(f.key)}
                        className={`px-3 py-1 rounded-full border transition-colors ${
                          inspFilter === f.key
                            ? "bg-[#111111] text-white border-[#111111]"
                            : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
                  {visibleInspPosts.map((post) => (
                    <div
                      key={post.id}
                      className="bg-white border border-neutral-200 rounded-xl p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-[#111111]">
                              {post.author}
                            </div>
                            <div className="text-[10.5px] text-neutral-500">
                              {post.role}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-[#134E8E] bg-[#134E8E]/8 px-2 py-0.5 rounded-full">
                            {post.badge}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-neutral-600">
                          “{post.hook}”
                        </p>
                      </div>

                      <div className="pt-3 border-t border-neutral-200 space-y-2.5">
                        <div className="text-[10.5px] text-neutral-500">
                          {post.metrics}
                        </div>
                        <button
                          type="button"
                          onClick={() => selectView("posts")}
                          className="w-full py-1.5 rounded-lg border border-neutral-200 hover:border-[#111111] text-xs font-medium text-[#111111] transition-colors"
                        >
                          Remix structure in Posts →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 4. WRITING STYLES */}
            {activeView === "styles" ? (
              <div className="flex-1 flex flex-col">
                <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[15px] font-semibold text-[#111111]">
                    Writing Styles · Clone Any Creator
                  </span>
                  <span className="text-xs text-neutral-500">
                    Structure only — facts always stay 100% yours
                  </span>
                </div>

                <div className="p-6 space-y-6">
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      Object.keys(CREATOR_STYLES) as Array<StyleCreatorKey>
                    ).map((key) => {
                      const entry = CREATOR_STYLES[key];
                      const active = styleKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStyleKey(key)}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                            active
                              ? "bg-[#111111] text-white border-[#111111]"
                              : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                          }`}
                        >
                          {entry.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5">
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-neutral-200">
                      <div className="text-base font-semibold text-[#111111]">
                        {activeStyle.label}
                      </div>
                      <span className="text-xs font-mono text-[#134E8E]">
                        {activeStyle.tag}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                          Opening Hook Pattern
                        </div>
                        <div className="text-sm text-[#111111] font-medium">
                          {activeStyle.hookPattern}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                          Mobile Line Rhythm
                        </div>
                        <div className="text-sm text-[#111111] font-medium">
                          {activeStyle.rhythm}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-4 space-y-1.5">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                        Sample Opening
                      </div>
                      <p className="text-sm text-[#111111] whitespace-pre-line leading-relaxed">
                        {activeStyle.sampleOpening}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 5. CALENDAR */}
            {activeView === "calendar" ? (
              <div className="flex-1 flex flex-col">
                <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[15px] font-semibold text-[#111111]">
                    Calendar · Week Overview
                  </span>
                  <span className="text-xs text-[#134E8E] font-medium">
                    Auto 1st comment (+60s) active
                  </span>
                </div>

                <div className="p-6 grid grid-cols-1 sm:grid-cols-5 gap-3 flex-1">
                  {[
                    {
                      day: "Mon",
                      time: "8:15 AM",
                      title: "Morning AI Call",
                      status: "Voice captured",
                    },
                    {
                      day: "Tue",
                      time: "9:00 AM",
                      title: "14 AI drafts vs. 2 call stories",
                      status: "Scheduled ✓",
                    },
                    {
                      day: "Wed",
                      time: "8:15 AM",
                      title: "Morning AI Call",
                      status: "Queued",
                    },
                    {
                      day: "Thu",
                      time: "9:00 AM",
                      title: "Team Launch (3 voices)",
                      status: "3 links ready",
                    },
                    {
                      day: "Fri",
                      time: "10:00 AM",
                      title: "Pricing cut breakdown PDF",
                      status: "Planned slot",
                    },
                  ].map((slot) => (
                    <div
                      key={slot.day}
                      className="bg-white border border-neutral-200 rounded-xl p-3.5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#111111]">
                            {slot.day}
                          </span>
                          <span className="font-mono text-neutral-500">
                            {slot.time}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[#111111] leading-snug">
                          {slot.title}
                        </div>
                      </div>
                      <span className="text-[10.5px] font-medium text-[#134E8E]">
                        {slot.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 6. TEAM POSTS */}
            {activeView === "team" ? (
              <div className="flex-1 flex flex-col">
                <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[15px] font-semibold text-[#111111]">
                    Team Posts · One Update, Everyone’s Own Voice
                  </span>
                  <span className="text-xs text-neutral-500">
                    No-login review links
                  </span>
                </div>

                <div className="p-6 space-y-5">
                  <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 text-xs text-neutral-600">
                    <span className="font-semibold text-[#111111] mr-2">
                      Company milestone:
                    </span>
                    “We just shipped post-first editorial visuals and searchable
                    PDF carousels.”
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {TEAM_DRAFTS.map((draft) => (
                      <div
                        key={draft.id}
                        className="bg-white border border-neutral-200 rounded-xl p-4 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-full bg-[#111111] text-white text-[10px] font-semibold flex items-center justify-center">
                                {draft.initials}
                              </span>
                              <div>
                                <div className="text-xs font-semibold text-[#111111]">
                                  {draft.name}
                                </div>
                                <div className="text-[10px] text-neutral-500">
                                  {draft.role}
                                </div>
                              </div>
                            </div>
                            <span className="text-[10px] font-medium text-[#134E8E]">
                              {draft.angle}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-neutral-600">
                            {draft.body}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void copyReviewLink(draft.id, draft.link)}
                          className="w-full py-1.5 rounded-lg border border-neutral-200 hover:border-[#111111] text-xs font-medium text-[#111111] transition-colors"
                        >
                          {copiedId === draft.id
                            ? "Copied review link ✓"
                            : "Copy review link"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {/* 7. MY BRAIN */}
            {activeView === "brain" ? (
              <div className="flex-1 flex flex-col">
                <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[15px] font-semibold text-[#111111]">
                    My Brain · 7 Personal Chapters
                  </span>
                  <div className="flex items-center gap-1.5 text-xs">
                    {(
                      [
                        { key: "stories", label: "Identity & Story Vault" },
                        { key: "guardrails", label: "Hard Guardrails" },
                        { key: "brand", label: "Company Brand DNA" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setBrainTab(t.key)}
                        className={`px-3 py-1 rounded-full border transition-colors ${
                          brainTab === t.key
                            ? "bg-[#111111] text-white border-[#111111]"
                            : "bg-white text-neutral-600 border-neutral-200"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-6">
                  {brainTab === "stories" ? (
                    <div className="bg-white border border-neutral-200 rounded-xl divide-y divide-neutral-200">
                      <div className="p-4 space-y-1">
                        <div className="text-xs font-semibold text-[#134E8E]">
                          Real Win · 6 demos from 2 voice notes
                        </div>
                        <p className="text-xs text-neutral-600 leading-relaxed">
                          Switched a founder with 14 untouched ChatGPT drafts to
                          90s post-call voice notes. Booked 6 demos in 7 days.
                        </p>
                      </div>
                      <div className="p-4 space-y-1">
                        <div className="text-xs font-semibold text-[#134E8E]">
                          Mistake · Almost rebuilt the whole homepage
                        </div>
                        <p className="text-xs text-neutral-600 leading-relaxed">
                          Rewrote 4 sections around real call objections instead
                          of a 3-month redesign—demo bookings rose 38%.
                        </p>
                      </div>
                    </div>
                  ) : brainTab === "guardrails" ? (
                    <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3">
                      <div className="text-xs font-semibold text-[#111111]">
                        Automatically banned from every draft
                      </div>
                      <div className="flex flex-wrap gap-3 text-sm text-neutral-500 line-through">
                        <span>“In today’s fast-paced world”</span>
                        <span>“Let’s delve into”</span>
                        <span>“Game-changer”</span>
                        <span>“Here’s the harsh truth”</span>
                      </div>
                      <p className="text-xs text-neutral-600">
                        Plus strict zero-fabrication rules: never invents stats
                        or stories you haven’t shared.
                      </p>
                    </div>
                  ) : (
                    <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#111111]">
                          Optional Company Brand DNA
                        </span>
                        <span className="text-[11px] text-emerald-700 font-medium">
                          Toggle per post
                        </span>
                      </div>
                      <p className="text-xs text-neutral-600 leading-relaxed">
                        Stores your product one-liner, palette, fonts, and logo
                        mark—only woven in when you check “Mention Brand” on a
                        post.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
