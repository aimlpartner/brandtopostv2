import type { IcpRole } from "@brandtopost/contracts";

export type CreatorStyleMode = "own" | "contrarian" | "tactical" | "storyteller";

export type VisualThemeMood =
  | "Bold Brand Color"
  | "Light Editorial Paper"
  | "Dark Minimal Obsidian";

export interface VibeOption {
  title: string;
  quote: string;
}

export interface KickoffInterviewTemplate {
  q1: string;
  a1: string;
  q2: string;
  a2: string;
  pills1: [string, string];
  pills2: [string, string];
}

export type StarterPostTemplate =
  | {
      tag: string;
      visualType: "quote_card";
      quoteHeadline: string;
      lines: string[];
    }
  | {
      tag: string;
      visualType: "comparison_card";
      compLeftTitle: string;
      compLeftStat: string;
      compRightTitle: string;
      compRightStat: string;
      lines: string[];
    };

export interface IcpOnboardingConfig {
  badge: string;
  label: string;
  defaultWebsite: boolean;
  sitePlaceholder: string;
  step4Heading: string;
  step4Sub: string;
  yesTitle: string;
  yesSub: string;
  goalsWebsite: string[];
  goalsPersonal: string[];
  vibes: VibeOption[];
  peeves: string[];
  interview: KickoffInterviewTemplate;
  postsWebsite: [StarterPostTemplate, StarterPostTemplate];
  postsPersonal: [StarterPostTemplate, StarterPostTemplate];
  carouselHook: string;
  carouselSlides: string[];
}

export interface CuratedCreatorVoice {
  id: string;
  name: string;
  initials: string;
  avatarBg: string;
  avatarUrl: string;
  shortTag: string;
  styleMode: CreatorStyleMode;
  niche: string;
  isCustomCloned?: boolean;
  sourceUrl?: string;
}

export const ICP_CATALOG: Record<IcpRole, IcpOnboardingConfig> = {
  founder: {
    badge: "Founder Mode",
    label: "Founder / Business Owner",
    defaultWebsite: true,
    sitePlaceholder: "https://brandtopost.com",
    step4Heading: "Are you promoting a company or product too?",
    step4Sub:
      "If yes, we scan your site in the background while you pick your tone and share one story.",
    yesTitle: "Yes — scan my company site",
    yesSub: "Grab colors, logo & product offer automatically",
    goalsWebsite: [
      "Signups & users for my product",
      "Inbound customers in my DMs",
      "Be the #1 voice in my category",
      "Attract A-player engineers & hires",
      "Get on investors’ & partners’ radar",
      "Turn my team into a growth channel",
    ],
    goalsPersonal: [
      "Build personal authority in my industry",
      "Attract high-level founder & exec DMs",
      "Share honest behind-the-scenes lessons",
      "Get invited to podcasts & stages",
      "Create long-term career leverage",
      "Network with top builders & peers",
    ],
    vibes: [
      {
        title: "Blunt & No-BS",
        quote: "“Skip the intro. Here’s what actually happened.”",
      },
      {
        title: "Contrarian Challenger",
        quote: "“Everyone in our industry preaches X. They’re wrong.”",
      },
      {
        title: "Transparent Builder",
        quote: "“Here’s what we shipped, what broke, and real numbers.”",
      },
      {
        title: "Tactical Playbook",
        quote: "“Steal the exact 4-step system we used.”",
      },
      {
        title: "Story-First Human",
        quote: "“Last Tuesday a customer told me something painful...”",
      },
      {
        title: "Sharp & Witty",
        quote: "“Dry humor, honest observations, zero corporate stiffs.”",
      },
    ],
    peeves: [
      "✕ AI words (“Delve”, “Thrilled”, “Tapestry”)",
      "✕ Emojis on every line",
      "✕ Fake humble-brags",
      "✕ Cringe motivational quotes",
      "✕ Pushy sales pitches",
      "✕ Wall-of-text paragraphs",
      "✕ Spammy #hashtags",
    ],
    interview: {
      q1: "Tell me out loud—what’s one popular advice in your space that you completely disagree with right now?",
      a1: "“Everyone tells founders to post daily AI templates, but buyers spot robotic copy in two seconds.”",
      q2: "Love that take. Give me one quick real story or number from your own work that proves it?",
      a2: "“Last month a founder recorded a 2-minute voice rant right after a call and booked 6 inbound demos that week.”",
      pills1: [
        "“Everyone preaches daily AI templates—it kills buyer trust.”",
        "“Founders chase vanity likes instead of posts that convert buyers.”",
      ],
      pills2: [
        "“A 2-min voice rant after a call booked 6 demos.”",
        "“Tested 20 accounts: honest stories got 4x more replies.”",
      ],
    },
    postsWebsite: [
      {
        tag: "01 · Contrarian Take + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“Buyers smell generic AI copy in 2 seconds. Two real spoken stories beat 30 templates.”",
        lines: [
          "Everyone tells founders to post daily AI templates.",
          "We tested it with 20 founders. Reach did not grow. It dropped.",
          "Two honest stories pulled from real work beat 30 templates every time.",
        ],
      },
      {
        tag: "02 · Product Story + Comparison Graphic",
        visualType: "comparison_card",
        compLeftTitle: "Blank Prompt Box",
        compLeftStat: "45 min editing robotic fluff",
        compRightTitle: "2-Min Voice Rant",
        compRightStat: "6 inbound demos in 7 days",
        lines: [
          "Last month a founder recorded a 2-minute voice rant right after a call.",
          "Zero polish. Zero hashtags.",
          "It booked 6 inbound demos that week. That is why we built BrandToPost around talking first.",
        ],
      },
    ],
    postsPersonal: [
      {
        tag: "01 · Industry Hot Take + Quote Card",
        visualType: "quote_card",
        quoteHeadline: "“Quality beats daily frequency on LinkedIn by 10x.”",
        lines: [
          "Everyone tells builders to post every single morning.",
          "Quality beats frequency on LinkedIn by 10x.",
          "Two honest stories pulled from real work build more trust than 30 safe templates.",
        ],
      },
      {
        tag: "02 · Operator Story + Comparison Card",
        visualType: "comparison_card",
        compLeftTitle: "Polished PR Post",
        compLeftStat: "12 likes, 0 real DMs",
        compRightTitle: "2-Min Call Lesson",
        compRightStat: "4x replies from peers",
        lines: [
          "The best post I ever shared came from a messy 2-minute voice note right after a tough call.",
          "People do not follow polished logos. They follow real operators thinking out loud.",
        ],
      },
    ],
    carouselHook:
      "How to turn one 2-minute voice note into a week of LinkedIn authority (swipe through the 5-step system):",
    carouselSlides: [
      "Why 2 spoken stories beat 30 AI templates.",
      "Step 1: Record a 2-min voice note right after a real call.",
      "Step 2: Strip the filler words, keep your sharp opinions.",
      "Step 3: Pair every post with a clean brand visual.",
      "Recap: Talk first. Never start from a blank box.",
    ],
  },
  freelancer: {
    badge: "Freelancer Mode",
    label: "Freelancer / Consultant",
    defaultWebsite: true,
    sitePlaceholder: "https://yourportfolio.com",
    step4Heading: "Do you have a portfolio or service site to scan?",
    step4Sub:
      "We can scan your portfolio for services & brand colors while you pick your tone.",
    yesTitle: "Yes — scan my portfolio site",
    yesSub: "Pull services, client proof & brand colors",
    goalsWebsite: [
      "Get qualified client leads in my DMs",
      "Charge higher rates with authority",
      "Turn client wins into subtle case studies",
      "Stay booked out without cold pitching",
      "Attract long-term retainer clients",
      "Become the go-to specialist in my niche",
    ],
    goalsPersonal: [
      "Get qualified client leads in my DMs",
      "Charge higher rates with authority",
      "Share behind-the-scenes client lessons",
      "Stay top-of-mind with past buyers",
      "Attract warm referrals effortlessly",
      "Stop relying on cold outreach",
    ],
    vibes: [
      {
        title: "Client-Win Storyteller",
        quote: "“Here’s how we fixed a client’s bottleneck in 14 days.”",
      },
      {
        title: "Blunt & No-BS",
        quote: "“Skip the fluff. Here’s why most retainers fail.”",
      },
      {
        title: "Tactical Specialist",
        quote: "“Steal the exact audit checklist I use on day one.”",
      },
      {
        title: "Transparent Consultant",
        quote: "“A weird project mistake that cost me $4K—and the fix.”",
      },
      {
        title: "Contrarian Expert",
        quote: "“Why I tell 50% of leads NOT to hire me yet.”",
      },
      {
        title: "Proof-Backed Authority",
        quote: "“Before/after numbers from a recent engagement.”",
      },
    ],
    peeves: [
      '✕ Sleazy "DM me READY" pitches',
      "✕ Fake income screenshots",
      "✕ AI words (“Delve”, “Thrilled”)",
      "✕ Emojis on every line",
      "✕ Humble-brag client stories",
      "✕ Wall-of-text paragraphs",
      "✕ Spammy #hashtags",
    ],
    interview: {
      q1: "Tell me out loud—what is the #1 expensive mistake clients keep making right before they hire someone like you?",
      a1: "“Most companies waste 3 months rebuilding their whole homepage before fixing their offer clarity.”",
      q2: "Smart angle. Give me one quick before-and-after win you delivered without naming the client?",
      a2: "“We rewrote just 4 sections for a B2B SaaS client last month and their demo conversions jumped 38% in 2 weeks.”",
      pills1: [
        "“Clients obsess over redesigns before fixing offer clarity.”",
        "“Most teams hire too late after burning budget on ads.”",
      ],
      pills2: [
        "“Rewrote 4 sections and lifted demo conversion 38% in 14 days.”",
        "“Cut a client’s onboarding time in half in one weekend.”",
      ],
    },
    postsWebsite: [
      {
        tag: "01 · Client Mistake + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“Don’t spend 3 months redesigning your site when your offer clarity is broken.”",
        lines: [
          "Most B2B teams waste 3 months redesigning their site before fixing offer clarity.",
          "We rewrote just 4 sections around buyer pain instead. Demo bookings jumped 38% in two weeks.",
        ],
      },
      {
        tag: "02 · Case Study + Before/After Visual",
        visualType: "comparison_card",
        compLeftTitle: "Full 90-Day Redesign",
        compLeftStat: "$25K spent · same conversion",
        compRightTitle: "4-Section Offer Fix",
        compRightStat: "+38% demo bookings in 14d",
        lines: [
          "You rarely have a traffic problem. You have a trust gap on page one.",
          "When buyers see real proof instead of vague promises, sales calls stop feeling like interviews.",
        ],
      },
    ],
    postsPersonal: [
      {
        tag: "01 · Consultant Truth + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“90% of a consulting breakthrough happens by cutting what is broken in hour one.”",
        lines: [
          "Most teams hire a specialist expecting complicated new tactics.",
          "90% of the win happens in the first hour by cutting what is broken. Clarity beats complexity.",
        ],
      },
      {
        tag: "02 · Inbound Proof + Comparison Visual",
        visualType: "comparison_card",
        compLeftTitle: "100 Cold DMs Sent",
        compLeftStat: "1 awkward price-shopper call",
        compRightTitle: "2 Problem Breakdowns",
        compRightStat: "3 warm inbound retainers",
        lines: [
          "The best client DMs I get never start from cold outreach.",
          "They start when a buyer reads two honest breakdowns of problems you actually solved.",
        ],
      },
    ],
    carouselHook:
      "The 5-point audit we used to lift a client’s demo conversions by 38% in 14 days:",
    carouselSlides: [
      "5 fixes that lifted client demos by 38% in 14 days.",
      "Fix 1: Replace vague slogans with the #1 buyer pain.",
      "Fix 2: Put real proof above the fold.",
      "Fix 3: Cut form fields from 9 down to 3.",
      "Want this audit for your page? DM me.",
    ],
  },
  ghostwriter: {
    badge: "Ghostwriter Mode",
    label: "Ghostwriter / Agency",
    defaultWebsite: true,
    sitePlaceholder: "https://yourwritingagency.com",
    step4Heading: "Do you have an agency site or portfolio to scan?",
    step4Sub:
      "Pull your agency positioning & brand look—or skip for a clean personal ghostwriter profile.",
    yesTitle: "Yes — scan my agency site",
    yesSub: "Extract agency offers, proof & brand kit",
    goalsWebsite: [
      "Land new $3k–$10k/mo ghostwriting clients",
      "Capture busy CEO ideas via 2-min voice links",
      "Write in 10 client voices without sounding samey",
      "Send fast no-login review links for approvals",
      "Prove client ROI with clean analytics",
      "Scale agency output without losing quality",
    ],
    goalsPersonal: [
      "Land high-paying ghostwriting retainers",
      "Show behind-the-scenes writing teardowns",
      "Attract founder clients directly in DMs",
      "Build credibility without exposing NDA clients",
      "Turn quick client calls into 5+ weekly posts",
      "Become known as the anti-AI-slop writer",
    ],
    vibes: [
      {
        title: "Sharp Hook Craftsperson",
        quote: "“Every line earns the next line. Zero wasted words.”",
      },
      {
        title: "Voice Chameleon",
        quote: "“Sounds 100% like my client talking at dinner.”",
      },
      {
        title: "Anti-Slop Purist",
        quote: "“If it reads like ChatGPT wrote it, scrap it.”",
      },
      {
        title: "Teardown Strategist",
        quote: "“Why this 8-line founder post drove 19 inbound leads.”",
      },
      {
        title: "Confident Operator",
        quote: "“Running an editorial engine for busy CEOs.”",
      },
      {
        title: "Contrarian Writer",
        quote: "“Long hooks are fine when the tension is real.”",
      },
    ],
    peeves: [
      "✕ Generic ChatGPT voice",
      "✕ Emojis as bullet points",
      "✕ Forced bro-etry line breaks",
      "✕ Fake NDA case studies",
      "✕ Empty hook-bait with zero value",
      "✕ Long corporate intros",
      "✕ Spammy #hashtags",
    ],
    interview: {
      q1: "Tell me out loud—what is the #1 reason founders burn out when they try to write their own LinkedIn posts?",
      a1: "“Founders have 10 great stories a week on sales calls, yet freeze the second they open a blank doc.”",
      q2: "So true. What is your #1 trick for making a client’s post sound like THEM instead of an agency template?",
      a2: "“I jump on a 5-minute voice call and keep their exact messy slang and strong opinions intact.”",
      pills1: [
        "“Founders talk brilliantly on calls, then freeze on blank docs.”",
        "“Agencies fail when every client starts sounding identical.”",
      ],
      pills2: [
        "“A 5-minute client voice note gives me 4 posts with real slang.”",
        "“I build a strict Not-For list of words each client never uses.”",
      ],
    },
    postsWebsite: [
      {
        tag: "01 · Ghostwriting Truth + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“Founders drop gold on sales calls all day—then freeze the second they open a blank doc.”",
        lines: [
          "Founders drop brilliant insights on sales calls every single day.",
          "Then they open a blank LinkedIn box and write stiff corporate mush.",
          "The bottleneck is never thinking. It is capturing their real voice before it disappears.",
        ],
      },
      {
        tag: "02 · Agency System + Comparison Visual",
        visualType: "comparison_card",
        compLeftTitle: "Old Agency Onboarding",
        compLeftStat: "40-page questionnaire CEO ignores",
        compRightTitle: "2-Min No-Login Voice Link",
        compRightStat: "5 authentic posts in 10 minutes",
        lines: [
          "How we pull a full week of LinkedIn posts from a CEO who hates writing:",
          "Text a 2-minute interview link. Grab two unscripted opinions. Keep their exact phrasing intact.",
        ],
      },
    ],
    postsPersonal: [
      {
        tag: "01 · Craft Teardown + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“Bad ghostwriting makes 10 founders sound like the same copywriter.”",
        lines: [
          "The easiest way to spot bad ghostwriting on LinkedIn:",
          "Every client on the agency roster uses the exact same cadence and transition words.",
          "Real authority keeps the founder’s sharpest edges intact.",
        ],
      },
      {
        tag: "02 · Voice vs Prompts + Comparison Card",
        visualType: "comparison_card",
        compLeftTitle: "ChatGPT Prompting",
        compLeftStat: "Generic hooks & robotic tone",
        compRightTitle: "5-Min Voice Interview",
        compRightStat: "96% match to founder’s real slang",
        lines: [
          "Prompts do not create great founder content. Conversations do.",
          "Ask three smart follow-up questions out loud and the best hook reveals itself in seconds.",
        ],
      },
    ],
    carouselHook:
      "How to pull 5 high-converting founder posts from one 5-minute voice interview:",
    carouselSlides: [
      "How to write 5 founder posts from one 5-min call.",
      "Question 1: What did a customer ask you on a call this week?",
      "Question 2: What industry advice do you disagree with?",
      "Rule: Keep their exact spoken verbs and contractions.",
      "Result: Zero revision rounds from busy CEOs.",
    ],
  },
  job_aspirant: {
    badge: "Career / Job Seeker",
    label: "Job Aspirant / Career Growth",
    defaultWebsite: false,
    sitePlaceholder: "https://yourportfolio.dev",
    step4Heading:
      "Do you have a personal portfolio or GitHub site to scan?",
    step4Sub:
      "Most job seekers keep this as Pure Personal Brand—no company website needed.",
    yesTitle: "Yes — scan my portfolio site",
    yesSub: "Pull my projects, bio & accent color automatically",
    goalsWebsite: [
      "Get recruiters & hiring managers in my DMs",
      "Show public proof of my projects & skills",
      "Stand out from 500 generic resume applicants",
      "Connect with team leads at dream companies",
      "Build a known name before I even apply",
      "Document what I build & learn publicly",
    ],
    goalsPersonal: [
      "Get recruiters & hiring managers in my DMs",
      "Show public proof of my projects & skills",
      "Stand out from 500 generic resume applicants",
      "Connect with team leads at dream companies",
      "Build a known name before I even apply",
      "Document what I build & learn publicly",
    ],
    vibes: [
      {
        title: "Proof-of-Work Builder",
        quote: "“Here’s what I built this weekend and what broke.”",
      },
      {
        title: "Curious Learner",
        quote: "“I spent 4 hours debugging X—here is the clean fix.”",
      },
      {
        title: "Clear & Practical",
        quote: "“No buzzwords. Just how I approached the problem.”",
      },
      {
        title: "Thoughtful Breakdown",
        quote: "“I tore down how Stripe handles Y—here’s my take.”",
      },
      {
        title: "Humble & Hungry",
        quote: "“Early lesson I learned the hard way on a real project.”",
      },
      {
        title: "Direct Problem-Solver",
        quote: "“Here is how I cut API load time by 40% in 1 afternoon.”",
      },
    ],
    peeves: [
      '✕ Desperate "Please help me find a job" posts',
      '✕ Cringe "I’m humbled & honored to announce"',
      "✕ Fake guru career advice",
      "✕ AI buzzwords (“Delve”, “Thrilled”)",
      "✕ Emojis on every line",
      "✕ Generic ChatGPT definitions",
      "✕ Spammy #hashtags",
    ],
    interview: {
      q1: "Tell me out loud—what is one tricky problem you solved, built, or debugged recently that a 1-page resume completely fails to show?",
      a1: "“Last week I rebuilt a slow search flow from scratch and cut page wait times from 4 seconds to 200 milliseconds.”",
      q2: "That is real proof. What was the hardest part you figured out along the way that other engineers or peers would respect?",
      a2: "“Everyone assumed it was a database problem, but caching the query shape saved 90% of the work in 30 lines of code.”",
      pills1: [
        "“Rebuilt a slow feature and cut load time from 4s to 200ms.”",
        "“Tore down a product onboarding flow and redesigned 3 fixes.”",
      ],
      pills2: [
        "“Solved the bottleneck in 30 lines instead of a full rewrite.”",
        "“Documented every trade-off so hiring leads see how I think.”",
      ],
    },
    postsWebsite: [
      {
        tag: "01 · Proof-of-Work + Metric Card",
        visualType: "quote_card",
        quoteHeadline:
          "“A resume says fast learner. Cutting a 4s query down to 200ms proves it in 10 seconds.”",
        lines: [
          'A resume says "strong problem solver." Show the work instead.',
          "Last week I tackled a search flow taking 4 seconds per query.",
          "Fixing the query shape cut it to 200ms in 30 lines.",
        ],
      },
      {
        tag: "02 · Engineering Trade-Off + Comparison Visual",
        visualType: "comparison_card",
        compLeftTitle: "Before Optimization",
        compLeftStat: "4,000ms load · redundant DB hits",
        compRightTitle: "After 30-Line Cache Fix",
        compRightStat: "200ms load · 95% fewer queries",
        lines: [
          "Applying cold puts you in a pile of 500 identical PDFs.",
          "Publishing two honest breakdowns of problems you solved this week puts you directly in front of the hiring team.",
        ],
      },
    ],
    postsPersonal: [
      {
        tag: "01 · Proof-of-Work + Quote Visual",
        visualType: "quote_card",
        quoteHeadline:
          "“A resume says fast learner. Showing real work proves it in 10 seconds.”",
        lines: [
          'A resume says "fast learner." Showing real work proves it in 10 seconds.',
          "Last week I debugged a workflow stuck at 4 seconds per request.",
          "Fixing how data was cached dropped it to 200ms in 30 lines.",
        ],
      },
      {
        tag: "02 · Build Breakdown + Before/After Graphic",
        visualType: "comparison_card",
        compLeftTitle: "500 Cold Resume PDFs",
        compLeftStat: "0 context on how you solve problems",
        compRightTitle: "Public Project Teardown",
        compRightStat: "4s → 200ms architecture proof",
        lines: [
          "Applying cold puts you in a pile of 500 identical PDFs.",
          "Publishing two honest breakdowns of problems you solved this week puts you directly in front of the hiring team.",
        ],
      },
    ],
    carouselHook:
      "How I cut query wait time from 4 seconds down to 200ms in 30 lines of code (full breakdown):",
    carouselSlides: [
      "How I cut wait time from 4s to 200ms (in 3 steps).",
      "The Bug: Every keystroke triggered a full join query.",
      "Wrong Guess: We almost spent a week indexing tables.",
      "The Fix: Normalized & cached the query shape in 30 lines.",
      "Takeaway: Measure the bottleneck before rewriting.",
    ],
  },
  influencer: {
    badge: "Creator Mode",
    label: "LinkedIn Influencer / Creator",
    defaultWebsite: false,
    sitePlaceholder: "https://yournewsletter.com",
    step4Heading:
      "Do you have a newsletter, hub, or creator site to scan?",
    step4Sub:
      "Most creators go Pure Personal Brand—tap left only if you want us to match your newsletter/brand site.",
    yesTitle: "Yes — scan my creator / newsletter site",
    yesSub: "Pull newsletter offer & signature visual theme",
    goalsWebsite: [
      "Grow followers & breakout viral reach",
      "Drive subscribers to my newsletter / site",
      "Land brand sponsorships & partnerships",
      "Become the #1 curator in my niche",
      "Spark high-signal daily discussions",
      "Turn attention into digital product sales",
    ],
    goalsPersonal: [
      "Grow followers & breakout viral reach",
      "Land brand sponsorships & partnerships",
      "Become the #1 recognized voice in my niche",
      "Build a loyal daily comment community",
      "Keep posting consistently without burnout",
      "Never sound recycled or repetitive",
    ],
    vibes: [
      {
        title: "High-Signal Curator",
        quote: "“I studied 50 launches this week—here are the 3 patterns.”",
      },
      {
        title: "Punchy & Scroll-Stopping",
        quote: "“One sharp hook. Zero wasted syllables.”",
      },
      {
        title: "Polarizing Contrarian",
        quote: "“Unpopular opinion that is about to age very well:”",
      },
      {
        title: "Visual Breakdown Pro",
        quote: "“Save this 5-slide cheat sheet before it gets buried.”",
      },
      {
        title: "Relatable Human",
        quote: "“Honest creator reality nobody posts on Tuesday.”",
      },
      {
        title: "Deep-Dive Analyst",
        quote: "“Full numbers & teardown from a breakout company.”",
      },
    ],
    peeves: [
      '✕ Engagement-bait ("Comment YES")',
      "✕ Copy-pasted viral templates",
      "✕ AI words (“Delve”, “Tapestry”)",
      "✕ Cringe motivational quotes",
      "✕ Overused emoji bullet lists",
      "✕ Generic surface-level tips",
      "✕ Spammy #hashtags",
    ],
    interview: {
      q1: "Tell me out loud—what is one spicy trend or bad habit exploding in your niche right now that your audience secretly hates?",
      a1: "“Everyone is chasing empty carousels and engagement-bait templates instead of sharing one original observation.”",
      q2: "Dead on. What is one pattern or real number you noticed recently that backs up your point?",
      a2: "“Smaller accounts with 2,000 followers are beating 100K-follower accounts whenever they share a specific personal breakdown.”",
      pills1: [
        "“Copy-paste viral templates are killing originality on LinkedIn.”",
        "“Empty engagement bait destroys your actual buyer trust.”",
      ],
      pills2: [
        "“Small niche creators are outperforming 100K celebrity accounts.”",
        "“One specific personal teardown drives 5x more saves than tips.”",
      ],
    },
    postsWebsite: [
      {
        tag: "01 · Creator Take + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“Copy-paste viral templates are the fastest way to get scrolled past in 2026.”",
        lines: [
          "Copy-paste templates used to guarantee LinkedIn reach.",
          "In 2026 they are the fastest way to get scrolled past.",
          "Readers save posts built from real observation and a point of view they have not seen ten times today.",
        ],
      },
      {
        tag: "02 · Algorithm Shift + Comparison Graphic",
        visualType: "comparison_card",
        compLeftTitle: "100K Recycled Account",
        compLeftStat: "0.4x baseline · audience fatigue",
        compRightTitle: "2K Niche Practitioner",
        compRightStat: "4.5x breakout · bookmarked by buyers",
        lines: [
          "Notice who is winning feeds right now:",
          "Small niche practitioners sharing specific teardowns readers actually bookmark.",
        ],
      },
    ],
    postsPersonal: [
      {
        tag: "01 · Creator Contrarian + Quote Visual",
        visualType: "quote_card",
        quoteHeadline:
          "“Give the actual playbook away inside the post instead of begging for comments.”",
        lines: [
          "Engagement bait gets cheap impressions and expensive audience fatigue.",
          "Give the actual playbook away right inside the post and watch who follows for real.",
        ],
      },
      {
        tag: "02 · Feed Pattern + Comparison Graphic",
        visualType: "comparison_card",
        compLeftTitle: "Generic Tips Thread",
        compLeftStat: "Scrolled past in 1.2 seconds",
        compRightTitle: "Real Numbers Teardown",
        compRightStat: "5x saves & profile clicks",
        lines: [
          "Small 2,000-follower practitioners are quietly outperforming massive accounts this quarter.",
          "Specificity beats follower count every time.",
        ],
      },
    ],
    carouselHook:
      "I studied 50 breakout LinkedIn posts this month. Here is why 2,000-follower creators are beating 100K accounts:",
    carouselSlides: [
      "Why small niche creators beat 100K accounts right now.",
      "Shift 1: Feeds reward save-time over cheap comments.",
      "Shift 2: Readers spot recycled AI hooks instantly.",
      "Shift 3: One real teardown beats 10 generic tips.",
      "Follow for weekly high-signal breakdowns.",
    ],
  },
  executive: {
    badge: "Executive Mode",
    label: "Executive / Operator",
    defaultWebsite: false,
    sitePlaceholder: "https://yourcompany.com",
    step4Heading:
      "Are you tying posts to your company brand, or keeping it personal?",
    step4Sub:
      "Most executives focus on personal leadership voice first—or scan their company site to match brand guidelines.",
    yesTitle: "Match my company brand",
    yesSub: "Pull approved company colors, tone & positioning",
    goalsWebsite: [
      "Elevate my company & leadership reputation",
      "Attract senior talent to my organization",
      "Share industry perspective without sounding PR-scripted",
      "Turn 2-minute calls into executive posts",
      "Support strategic partnerships & enterprise deals",
      "Lead company-wide employee advocacy",
    ],
    goalsPersonal: [
      "Build long-term executive authority",
      "Share battle-tested leadership & hiring lessons",
      "Attract board, advisory & speaking invites",
      "Stay visible without living inside LinkedIn",
      "Turn quick voice memos into sharp essays",
      "Never sound like a corporate press release",
    ],
    vibes: [
      {
        title: "Calm Operator Authority",
        quote: "“Battle-tested lessons from scaling teams and systems.”",
      },
      {
        title: "Direct & Candid",
        quote: "“Skip the PR polish. Here’s how the decision actually felt.”",
      },
      {
        title: "Strategic Contrarian",
        quote: "“Why conventional enterprise wisdom misses the shift.”",
      },
      {
        title: "Talent & Culture Magnet",
        quote: "“What we look for in A-players—and why.”",
      },
      {
        title: "Concise Memos",
        quote: "“Three sharp observations from Q3 planning.”",
      },
      {
        title: "Data & Execution Focus",
        quote: "“Clear trade-offs, real metrics, zero fluff.”",
      },
    ],
    peeves: [
      "✕ Stiff corporate PR-speak",
      "✕ AI words (“Delve”, “Tapestry”)",
      "✕ Overuse of emojis",
      "✕ Cringe leadership platitudes",
      "✕ Long rambling essays",
      "✕ Fake humility",
      "✕ Spammy #hashtags",
    ],
    interview: {
      q1: "Tell me out loud—what is one hard leadership or scaling lesson you learned this year that most execs stay quiet about?",
      a1: "“Hiring for polished resumes over high ownership slowed our best team down for two straight quarters.”",
      q2: "Strong insight. What changed the day you fixed it?",
      a2: "“We cut two layers of status meetings and gave three builders direct ownership—shipping speed doubled in 30 days.”",
      pills1: [
        "“Status meetings were silently killing our best builders’ momentum.”",
        "“Polished resumes fooled us more times than scrappy track records.”",
      ],
      pills2: [
        "“Cut two meeting layers and doubled shipping speed in 30 days.”",
        "“Gave 3 engineers direct ownership and watched velocity jump.”",
      ],
    },
    postsWebsite: [
      {
        tag: "01 · Leadership Memo + Quote Visual",
        visualType: "quote_card",
        quoteHeadline:
          "“More status meetings rarely create alignment. They signal unclear ownership.”",
        lines: [
          "More status meetings rarely create better execution.",
          "Last quarter we cut two layers of weekly syncs and gave three builders direct ownership. Shipping speed doubled in 30 days.",
        ],
      },
      {
        tag: "02 · Operating Shift + Comparison Card",
        visualType: "comparison_card",
        compLeftTitle: "4 Hours of Weekly Syncs",
        compLeftStat: "Diffused accountability · slow ships",
        compRightTitle: "Single-Owner Outcomes",
        compRightStat: "2x shipping velocity in 30 days",
        lines: [
          "High performers do not want micromanagement or corporate theater.",
          "Give them clear outcomes, short feedback loops, and room to ship.",
        ],
      },
    ],
    postsPersonal: [
      {
        tag: "01 · Candid Executive Note + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“Credentials open doors. Unscripted ownership is what actually ships results.”",
        lines: [
          "Hiring purely for shiny resumes slowed us down for two quarters.",
          "The turnaround came when we started indexing on unscripted ownership instead.",
        ],
      },
      {
        tag: "02 · Operator Rhythm + Comparison Card",
        visualType: "comparison_card",
        compLeftTitle: "Committee Consensus",
        compLeftStat: "6 weeks to approve a test",
        compRightTitle: "Direct Builder Ownership",
        compRightStat: "Shipped & measured in 48 hours",
        lines: [
          "If an entire department needs 4 hours of syncs to stay aligned, the problem is not communication.",
          "The problem is fuzzy decision ownership.",
        ],
      },
    ],
    carouselHook:
      "How cutting two layers of status meetings doubled our engineering shipping speed in 30 days:",
    carouselSlides: [
      "How cutting 2 meeting layers doubled shipping speed.",
      "Symptom: Builders spent 11 hrs/week updating slides.",
      "Change 1: Replaced status calls with 5-line written memos.",
      "Change 2: Assigned one directly responsible owner per goal.",
      "Result: 2x release cadence and happier senior talent.",
    ],
  },
  custom: {
    badge: "Custom Mode",
    label: "Independent Creator",
    defaultWebsite: false,
    sitePlaceholder: "https://yoursite.com",
    step4Heading:
      "Do you have a website to scan for brand colors & info?",
    step4Sub:
      "We can grab your colors and bio from a site, or keep it purely personal.",
    yesTitle: "Yes — scan my website",
    yesSub: "Grab colors, logo & context automatically",
    goalsWebsite: [
      "Build authority in my specific niche",
      "Attract inbound opportunities & DMs",
      "Showcase my work clearly without hype",
      "Grow a loyal audience of peers",
      "Turn spoken thoughts into quick posts",
      "Publish consistently with zero stress",
    ],
    goalsPersonal: [
      "Build authority in my specific niche",
      "Attract inbound opportunities & DMs",
      "Share honest lessons from my work",
      "Grow a genuine network of peers",
      "Turn quick voice notes into clean posts",
      "Avoid sounding like generic AI",
    ],
    vibes: [
      { title: "Blunt & Direct", quote: "“Clear thoughts with zero filler.”" },
      {
        title: "Story-First Human",
        quote: "“Real moments turned into sharp lessons.”",
      },
      {
        title: "Contrarian Thinker",
        quote: "“Questioning default industry habits.”",
      },
      {
        title: "Tactical Guide",
        quote: "“Actionable steps people actually bookmark.”",
      },
      {
        title: "Warm & Authentic",
        quote: "“Honest reflections over morning coffee.”",
      },
      {
        title: "Data & Proof Driven",
        quote: "“Letting real outcomes speak.”",
      },
    ],
    peeves: [
      "✕ AI words (“Delve”, “Thrilled”)",
      "✕ Emojis on every line",
      "✕ Cringe motivational quotes",
      "✕ Humble-brags",
      "✕ Long paragraphs",
      "✕ Pushy sales pitches",
      "✕ Spammy #hashtags",
    ],
    interview: {
      q1: "Tell me out loud—what is one strong opinion or hard lesson from your work that more people need to hear?",
      a1: "“People complicate LinkedIn with 12-step frameworks when sharing one honest lesson from your day beats all of them.”",
      q2: "Love that. Can you give me one quick real example from your own week?",
      a2: "“Just yesterday a messy 2-minute reflection sparked better conversations than posts I spent two hours editing.”",
      pills1: [
        "“Sharing one honest lesson beats complicated content frameworks.”",
        "“Most people hate writing because they try to sound too formal.”",
      ],
      pills2: [
        "“A 2-minute unscripted thought sparked my best replies this week.”",
        "“Dropped perfectionism and finally stayed consistent.”",
      ],
    },
    postsWebsite: [
      {
        tag: "01 · Core Perspective + Quote Visual",
        visualType: "quote_card",
        quoteHeadline:
          "“One honest observation from your actual week beats twenty safe AI posts.”",
        lines: [
          "Most people overcomplicate building on LinkedIn.",
          "One honest observation from your actual week beats twenty safe AI posts.",
        ],
      },
      {
        tag: "02 · Real Work + Comparison Visual",
        visualType: "comparison_card",
        compLeftTitle: "2 Hours Over-Editing",
        compLeftStat: "Sounds stiff & formal",
        compRightTitle: "2-Min Spoken Thought",
        compRightStat: "Sounds unmistakably human",
        lines: [
          "A messy 2-minute spoken thought often resonates deeper than something polished for two hours.",
          "Real voice beats fake perfection.",
        ],
      },
    ],
    postsPersonal: [
      {
        tag: "01 · Core Perspective + Quote Card",
        visualType: "quote_card",
        quoteHeadline:
          "“Write the exact way you talk to a smart colleague over coffee.”",
        lines: [
          "Most people quit LinkedIn because they force themselves to sound overly formal.",
          "Write the exact way you talk to a smart colleague over coffee.",
        ],
      },
      {
        tag: "02 · Honest Lesson + Comparison Card",
        visualType: "comparison_card",
        compLeftTitle: "Staring at Blank Screen",
        compLeftStat: "0 posts published this month",
        compRightTitle: "Talking Out Loud for 2m",
        compRightStat: "3 finished posts + visuals ready",
        lines: [
          "A 2-minute real story from this week will outperform two hours of staring at a blank doc.",
        ],
      },
    ],
    carouselHook:
      "Why talking out loud for 2 minutes beats staring at a blank LinkedIn box:",
    carouselSlides: [
      "Why talking beats staring at a blank LinkedIn doc.",
      "1. When you type, you self-edit into boring corporate speak.",
      "2. When you talk, you naturally use real examples.",
      "3. Pair your spoken take with a clean visual card.",
      "Simple consistency wins.",
    ],
  },
};

export const CREATOR_STYLE_BY_ICP: Record<IcpRole, CuratedCreatorVoice[]> = {
  founder: [
    {
      id: "adam_robinson",
      name: "Adam Robinson",
      initials: "AR",
      avatarBg: "#134E8E",
      avatarUrl: "https://i.pravatar.cc/120?img=11",
      shortTag: "Blunt founder",
      styleMode: "contrarian",
      niche: "founder blunt bootstrap saas",
    },
    {
      id: "justin_welsh",
      name: "Justin Welsh",
      initials: "JW",
      avatarBg: "#18181B",
      avatarUrl: "https://i.pravatar.cc/120?img=12",
      shortTag: "Short systems",
      styleMode: "tactical",
      niche: "founder creator systems solopreneur",
    },
    {
      id: "lara_acosta",
      name: "Lara Acosta",
      initials: "LA",
      avatarBg: "#7C2D12",
      avatarUrl: "https://i.pravatar.cc/120?img=32",
      shortTag: "Story-first",
      styleMode: "storyteller",
      niche: "founder ghostwriter creator storytelling",
    },
    {
      id: "greg_isenberg",
      name: "Greg Isenberg",
      initials: "GI",
      avatarBg: "#1B4332",
      avatarUrl: "https://i.pravatar.cc/120?img=14",
      shortTag: "Idea builder",
      styleMode: "tactical",
      niche: "founder startups community ideas",
    },
  ],
  freelancer: [
    {
      id: "matt_barker",
      name: "Matt Barker",
      initials: "MB",
      avatarBg: "#134E8E",
      avatarUrl: "https://i.pravatar.cc/120?img=15",
      shortTag: "Client stories",
      styleMode: "storyteller",
      niche: "freelancer copywriting client stories",
    },
    {
      id: "jasmin_alic",
      name: "Jasmin Alić",
      initials: "JA",
      avatarBg: "#1B4332",
      avatarUrl: "https://i.pravatar.cc/120?img=33",
      shortTag: "Tight audits",
      styleMode: "tactical",
      niche: "freelancer copy audits linkedin",
    },
    {
      id: "chris_do",
      name: "Chris Do",
      initials: "CD",
      avatarBg: "#18181B",
      avatarUrl: "https://i.pravatar.cc/120?img=52",
      shortTag: "Bold reframes",
      styleMode: "contrarian",
      niche: "freelancer pricing design consulting",
    },
    {
      id: "dakota_r_fl",
      name: "Dakota Robertson",
      initials: "DR",
      avatarBg: "#7C2D12",
      avatarUrl: "https://i.pravatar.cc/120?img=53",
      shortTag: "Clean copy",
      styleMode: "tactical",
      niche: "freelancer ghostwriter clean copy",
    },
  ],
  ghostwriter: [
    {
      id: "lara_acosta_gw",
      name: "Lara Acosta",
      initials: "LA",
      avatarBg: "#7C2D12",
      avatarUrl: "https://i.pravatar.cc/120?img=32",
      shortTag: "Hook craft",
      styleMode: "storyteller",
      niche: "ghostwriter hooks storytelling",
    },
    {
      id: "dakota_robertson",
      name: "Dakota Robertson",
      initials: "DR",
      avatarBg: "#134E8E",
      avatarUrl: "https://i.pravatar.cc/120?img=53",
      shortTag: "Copy teardowns",
      styleMode: "tactical",
      niche: "ghostwriter copywriting teardowns",
    },
    {
      id: "luke_matthews",
      name: "Luke Matthews",
      initials: "LM",
      avatarBg: "#18181B",
      avatarUrl: "https://i.pravatar.cc/120?img=59",
      shortTag: "Raw & real",
      styleMode: "contrarian",
      niche: "ghostwriter agency raw",
    },
    {
      id: "kieran_drew",
      name: "Kieran Drew",
      initials: "KD",
      avatarBg: "#1B4332",
      avatarUrl: "https://i.pravatar.cc/120?img=60",
      shortTag: "Punchy essays",
      styleMode: "storyteller",
      niche: "ghostwriter essays storytelling",
    },
  ],
  job_aspirant: [
    {
      id: "alex_xu",
      name: "Alex Xu",
      initials: "AX",
      avatarBg: "#134E8E",
      avatarUrl: "https://i.pravatar.cc/120?img=51",
      shortTag: "Visual systems",
      styleMode: "tactical",
      niche: "job_aspirant engineering architecture systems",
    },
    {
      id: "gergely_orosz",
      name: "Gergely Orosz",
      initials: "GO",
      avatarBg: "#18181B",
      avatarUrl: "https://i.pravatar.cc/120?img=54",
      shortTag: "Zero-hype tech",
      styleMode: "contrarian",
      niche: "job_aspirant tech engineering career",
    },
    {
      id: "lenny_rachitsky",
      name: "Lenny Rachitsky",
      initials: "LR",
      avatarBg: "#1B4332",
      avatarUrl: "https://i.pravatar.cc/120?img=56",
      shortTag: "Clear lessons",
      styleMode: "storyteller",
      niche: "job_aspirant product career growth",
    },
    {
      id: "swyx_dev",
      name: "Shawn Wang",
      initials: "SW",
      avatarBg: "#7C2D12",
      avatarUrl: "https://i.pravatar.cc/120?img=57",
      shortTag: "Builder notes",
      styleMode: "tactical",
      niche: "job_aspirant ai builder learn in public",
    },
  ],
  influencer: [
    {
      id: "justin_welsh_cr",
      name: "Justin Welsh",
      initials: "JW",
      avatarBg: "#18181B",
      avatarUrl: "https://i.pravatar.cc/120?img=12",
      shortTag: "Crisp lists",
      styleMode: "tactical",
      niche: "influencer creator systems",
    },
    {
      id: "sahil_bloom",
      name: "Sahil Bloom",
      initials: "SB",
      avatarBg: "#134E8E",
      avatarUrl: "https://i.pravatar.cc/120?img=61",
      shortTag: "Mental models",
      styleMode: "contrarian",
      niche: "influencer mental models frameworks",
    },
    {
      id: "lara_acosta_cr",
      name: "Lara Acosta",
      initials: "LA",
      avatarBg: "#7C2D12",
      avatarUrl: "https://i.pravatar.cc/120?img=32",
      shortTag: "Human stories",
      styleMode: "storyteller",
      niche: "influencer creator stories",
    },
    {
      id: "dan_koe",
      name: "Dan Koe",
      initials: "DK",
      avatarBg: "#1B4332",
      avatarUrl: "https://i.pravatar.cc/120?img=68",
      shortTag: "Deep takes",
      styleMode: "contrarian",
      niche: "influencer philosophy creator",
    },
  ],
  executive: [
    {
      id: "claire_hj",
      name: "Claire H. Johnson",
      initials: "CJ",
      avatarBg: "#1B4332",
      avatarUrl: "https://i.pravatar.cc/120?img=44",
      shortTag: "Calm operator",
      styleMode: "storyteller",
      niche: "executive leadership scaling operator",
    },
    {
      id: "shreyas_doshi",
      name: "Shreyas Doshi",
      initials: "SD",
      avatarBg: "#134E8E",
      avatarUrl: "https://i.pravatar.cc/120?img=65",
      shortTag: "Clear systems",
      styleMode: "tactical",
      niche: "executive product strategy operator",
    },
    {
      id: "dave_kellogg",
      name: "Dave Kellogg",
      initials: "DK",
      avatarBg: "#18181B",
      avatarUrl: "https://i.pravatar.cc/120?img=67",
      shortTag: "Candid truths",
      styleMode: "contrarian",
      niche: "executive saas board metrics",
    },
    {
      id: "julie_zhuo",
      name: "Julie Zhuo",
      initials: "JZ",
      avatarBg: "#7C2D12",
      avatarUrl: "https://i.pravatar.cc/120?img=47",
      shortTag: "Team craft",
      styleMode: "storyteller",
      niche: "executive management design leadership",
    },
  ],
  custom: [
    {
      id: "justin_welsh_cu",
      name: "Justin Welsh",
      initials: "JW",
      avatarBg: "#18181B",
      avatarUrl: "https://i.pravatar.cc/120?img=12",
      shortTag: "Clear systems",
      styleMode: "tactical",
      niche: "custom creator systems",
    },
    {
      id: "sahil_bloom_cu",
      name: "Sahil Bloom",
      initials: "SB",
      avatarBg: "#134E8E",
      avatarUrl: "https://i.pravatar.cc/120?img=61",
      shortTag: "Sharp notes",
      styleMode: "contrarian",
      niche: "custom frameworks notes",
    },
    {
      id: "lara_acosta_cu",
      name: "Lara Acosta",
      initials: "LA",
      avatarBg: "#7C2D12",
      avatarUrl: "https://i.pravatar.cc/120?img=32",
      shortTag: "Human stories",
      styleMode: "storyteller",
      niche: "custom human stories",
    },
    {
      id: "ali_abdaal",
      name: "Ali Abdaal",
      initials: "AA",
      avatarBg: "#1B4332",
      avatarUrl: "https://i.pravatar.cc/120?img=69",
      shortTag: "Friendly guide",
      styleMode: "tactical",
      niche: "custom education friendly guide",
    },
  ],
};

export const EXTRA_CURATED_CREATORS: CuratedCreatorVoice[] = [
  {
    id: "elena_verna",
    name: "Elena Verna",
    initials: "EV",
    avatarBg: "#134E8E",
    avatarUrl: "https://i.pravatar.cc/120?img=45",
    shortTag: "PLG & growth",
    styleMode: "tactical",
    niche: "growth plg saas founder executive",
  },
  {
    id: "katelyn_bourgoin",
    name: "Katelyn Bourgoin",
    initials: "KB",
    avatarBg: "#7C2D12",
    avatarUrl: "https://i.pravatar.cc/120?img=48",
    shortTag: "Buyer psychology",
    styleMode: "storyteller",
    niche: "marketing psychology copy founder freelancer",
  },
  {
    id: "alex_hormozi",
    name: "Alex Hormozi",
    initials: "AH",
    avatarBg: "#18181B",
    avatarUrl: "https://i.pravatar.cc/120?img=13",
    shortTag: "Direct offers",
    styleMode: "contrarian",
    niche: "founder offers sales blunt",
  },
  {
    id: "april_dunford",
    name: "April Dunford",
    initials: "AD",
    avatarBg: "#1B4332",
    avatarUrl: "https://i.pravatar.cc/120?img=49",
    shortTag: "B2B positioning",
    styleMode: "tactical",
    niche: "positioning b2b saas consultant executive",
  },
  {
    id: "chris_walker",
    name: "Chris Walker",
    initials: "CW",
    avatarBg: "#134E8E",
    avatarUrl: "https://i.pravatar.cc/120?img=58",
    shortTag: "GTM contrarian",
    styleMode: "contrarian",
    niche: "gtm demand gen b2b founder executive",
  },
  {
    id: "guillermo_rauch",
    name: "Guillermo Rauch",
    initials: "GR",
    avatarBg: "#18181B",
    avatarUrl: "https://i.pravatar.cc/120?img=62",
    shortTag: "Ship velocity",
    styleMode: "tactical",
    niche: "engineering product founder ai",
  },
  {
    id: "wes_kao",
    name: "Wes Kao",
    initials: "WK",
    avatarBg: "#7C2D12",
    avatarUrl: "https://i.pravatar.cc/120?img=43",
    shortTag: "Spiky POV",
    styleMode: "contrarian",
    niche: "leadership operator communication executive",
  },
  {
    id: "kyle_poyar",
    name: "Kyle Poyar",
    initials: "KP",
    avatarBg: "#1B4332",
    avatarUrl: "https://i.pravatar.cc/120?img=64",
    shortTag: "SaaS benchmarks",
    styleMode: "tactical",
    niche: "pricing benchmarks saas vc founder",
  },
  {
    id: "emily_kramer",
    name: "Emily Kramer",
    initials: "EK",
    avatarBg: "#134E8E",
    avatarUrl: "https://i.pravatar.cc/120?img=41",
    shortTag: "MKT1 frameworks",
    styleMode: "tactical",
    niche: "b2b marketing startup operator",
  },
  {
    id: "pieter_levels",
    name: "Pieter Levels",
    initials: "PL",
    avatarBg: "#18181B",
    avatarUrl: "https://i.pravatar.cc/120?img=66",
    shortTag: "Indie builder",
    styleMode: "contrarian",
    niche: "indie builder solo founder shipping",
  },
];

export function getAllCuratedCreators(): CuratedCreatorVoice[] {
  const seenNames = new Set<string>();
  const merged: CuratedCreatorVoice[] = [];

  for (const list of Object.values(CREATOR_STYLE_BY_ICP)) {
    for (const c of list) {
      const key = c.name.toLowerCase();
      if (!seenNames.has(key)) {
        seenNames.add(key);
        merged.push(c);
      }
    }
  }

  for (const c of EXTRA_CURATED_CREATORS) {
    const key = c.name.toLowerCase();
    if (!seenNames.has(key)) {
      seenNames.add(key);
      merged.push(c);
    }
  }

  return merged;
}

export function searchCuratedCreators(
  query: string,
  customCreators: CuratedCreatorVoice[] = []
): CuratedCreatorVoice[] {
  const q = query.trim().toLowerCase();
  const combined = [...customCreators, ...getAllCuratedCreators()];
  if (!q) return combined;
  return combined.filter((c) =>
    `${c.name} ${c.shortTag} ${c.niche}`.toLowerCase().includes(q)
  );
}

export function parseCreatorFromLinkedInInput(rawInput: string): {
  name: string;
  initials: string;
  idSlug: string;
  normalizedUrl: string;
} | null {
  const cleaned = rawInput
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
  if (!cleaned) return null;

  const inMatch = cleaned.match(/linkedin\.com\/(?:in|pub)\/([^/?#]+)/i);
  let slug =
    inMatch?.[1] ??
    cleaned.replace(/^https?:\/\/(www\.)?/i, "").replace(/^@/, "");

  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Keep raw slug if URI decoding fails
  }

  slug = slug
    .replace(/-[0-9a-f]{5,}$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!slug || slug.includes("/") || slug.includes(".")) return null;

  const words = slug
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

  const name = words.join(" ");
  if (name.length < 2) return null;

  const firstInitial = words[0]?.[0] ?? "C";
  const lastInitial = words[words.length - 1]?.[0] ?? "V";
  const initials =
    words.length >= 2
      ? `${firstInitial}${lastInitial}`.toUpperCase()
      : name.slice(0, 2).toUpperCase();
  const idSlug = words
    .join("_")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");

  const normalizedUrl = cleaned.startsWith("http")
    ? cleaned
    : `https://www.linkedin.com/in/${idSlug.replace(/_/g, "-")}`;

  return { name, initials, idSlug, normalizedUrl };
}

export function cleanDomainFromUrl(rawUrl: string | undefined, fallbackUrl: string): string {
  const source = rawUrl && rawUrl.trim().length > 0 ? rawUrl.trim() : fallbackUrl;
  return (
    source
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\/.*$/, "")
      .trim() || "brandtopost.com"
  );
}

export function transformStarterPostLinesForVoice(
  post: StarterPostTemplate,
  idx: number,
  styleMode: CreatorStyleMode
): string[] {
  if (styleMode === "own") return [...post.lines];

  const lead = post.lines[0] ?? "";
  const mid = post.lines[1] ?? "";
  const end = post.lines[2] ?? "";

  if (styleMode === "tactical") {
    if (idx === 0 || post.visualType === "quote_card") {
      return [
        `${lead} Here is the 3-step fix:`,
        `1. Drop the default habit: ${lead.replace(/\.$/, "")}.`,
        `2. Lead with real proof: ${mid || end}`,
        "3. Repeat weekly with zero fluff.",
      ];
    }
    return [
      `${post.compLeftTitle} vs. ${post.compRightTitle} comes down to 2 rules:`,
      `• Old way: ${post.compLeftStat}`,
      `• New way: ${post.compRightStat}`,
      end || mid || "Systems beat willpower every week.",
    ];
  }

  if (styleMode === "contrarian") {
    if (idx === 0 || post.visualType === "quote_card") {
      return [
        "Unpopular truth:",
        lead,
        mid || "Most people ignore it until their numbers drop.",
        end || "Cut the noise. Do what actually works.",
      ];
    }
    return [
      `${post.compLeftTitle} is a trap.`,
      `Result: ${post.compLeftStat}.`,
      `Switch to ${post.compRightTitle.toLowerCase()} -> ${post.compRightStat}.`,
    ];
  }

  // storyteller
  if (idx === 0 || post.visualType === "quote_card") {
    return [
      "Something clicked for me this week.",
      lead,
      mid || "Nobody talks about this part honestly.",
      end || "Have you noticed the same shift lately?",
    ];
  }
  return [
    "Quick real-world contrast from this week:",
    `Before: ${post.compLeftTitle} (${post.compLeftStat}).`,
    `After: ${post.compRightTitle} (${post.compRightStat}).`,
  ];
}

export function transformCarouselHookForVoice(
  baseHook: string,
  styleMode: CreatorStyleMode
): string {
  if (styleMode === "own") return baseHook;
  if (styleMode === "tactical") return `Steal the 5-step breakdown: ${baseHook}`;
  if (styleMode === "contrarian") return `Most people get this backwards. ${baseHook}`;
  return `A quick story turned into 5 slides: ${baseHook}`;
}
