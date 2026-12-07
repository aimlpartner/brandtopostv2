# BrandToPost v2 — Master Phase 1 Production Architecture & Infra Blueprint

> **Purpose of This Document:** Hand-off specification for **Antigravity** to provision all Phase 1 infrastructure, scaffold the monorepo, and convert the two approved HTML prototypes ([brandtopost_onboarding_skeleton.html](./brandtopost_onboarding_skeleton.html) and [brandtopost_app_skeleton.html](./brandtopost_app_skeleton.html)) into a production-grade SaaS that **does not break under real-world edge cases**.
>
> **Locked Product Scope:** LinkedIn-only · Individual personal profiles only (no Company Page publishing) · Optional Company Brand DNA (`Mention Brand` checkbox) · USA-only (`+1`) outbound AI phone calls · Zero visual editor UI in Phase 1 · 100% dynamic post-first visuals & searchable vector PDFs.
>
> **Companion Quality & Cost Spec:** [POST_ASSEMBLY_ENGINE_PHASE1.md](./POST_ASSEMBLY_ENGINE_PHASE1.md) (`10` vendor accounts, `1` unified Google Gemini AI key, `~$830/mo` COGS at 100 paying users).

---

## 0. Why v1 Broke — And How v2 Eliminates Every Failure Mode

| What Broke in v1 | Root Architectural Cause | v2 Structural Fix |
| :--- | :--- | :--- |
| Post or visual generation timed out mid-request | Long AI / rendering work ran inside synchronous HTTP routes | **2-second HTTP rule:** Web routes validate, write state, and enqueue a durable **Inngest** job; UI updates live via **Supabase Realtime** |
| Changing or fixing one API broke 15 files | Vendor SDKs imported directly inside UI routes and components | **Ports & Adapters (`packages/providers`):** App code only calls our own TypeScript interfaces; vendor SDKs are banned outside `packages/providers` via ESLint |
| Visuals overflowed, overlapped faces, or looked repetitive | Fixed coordinate boxes and unverified image outputs | **`VisualSpec` JSON contract + Vision Saliency Continuous Solver + Cloudflare Chromium vector render + Vision QC Gate (`≥ 8/10`) + automatic fallback chain** |
| Scheduled posts double-published or silently never fired | Naive cron queries without row locks, versioning, or idempotency | **Optimistic `version` lock + `SELECT ... FOR UPDATE` + deterministic idempotency keys + 5-min overdue safety sweeper** |
| LLM randomly returned malformed JSON or AI clichés | Raw text prompts with fragile string parsing | **Zod-enforced structured outputs + 1 auto-repair pass + model failover (`gemini-4-carbon` → `gemini-4-neon` / `gemini-3.8-flash`) + pure-TS deterministic linter** |
| Tweaking a prompt fixed one case and ruined ten others | Unversioned inline prompt strings | **Versioned prompt files (`prompts/*.md`) + 40-case golden eval suite run in CI** |
| Onboarding felt slow waiting on scrapes and crawls | Sequential blocking steps during signup | **Parallel background prefetch:** LinkedIn scrape starts at Step 3 and site crawl starts at Step 4 while the user taps through Steps 5–6 |
| Daily call times shifted by 1 hour twice a year | Storing fixed UTC offsets instead of user timezones | **Store IANA timezone (`America/New_York`) + recompute next UTC fire timestamp after every run** |
| Bugs discovered by angry users instead of engineering | Missing tracing across web → queue → AI/vendor | **End-to-end `correlationId` propagated from browser action → Inngest → vendor call → Sentry & `ai_calls` ledger** |

---

## 1. The 12 Non-Negotiable Engineering Rules

1. **Strict TypeScript everywhere (`strict: true`, `noUncheckedIndexedAccess: true`).** Zero `any` across web, jobs, and voice agent.
2. **Zod validation at every trust boundary:** HTTP/Server Action inputs, webhooks, env vars, job payloads, DB `jsonb` columns, and all LLM responses.
3. **Zero vendor SDK imports outside `packages/providers`.** Enforced in CI via `eslint-plugin-boundaries`.
4. **All web requests finish in `< 2 seconds`.** Anything involving scraping, crawling, image generation, Chromium rendering, or multi-post fan-out runs in Inngest.
5. **Postgres is the single source of truth.** Background workers pass `{ id, expectedVersion }` only and re-read fresh DB rows before acting.
6. **Every external side effect carries an `idempotencyKey`** (LinkedIn publish, first comment, outbound phone call, email send, billing mutation).
7. **Every status column transitions exclusively through `packages/core/state-machines/*`** inside a DB transaction that bumps `version` and appends to `audit_log`.
8. **Every external call has an explicit timeout, classified error (`TRANSIENT` | `PERMANENT` | `QUOTA` | `USER_ACTION_REQUIRED`), retry backoff, and fallback.**
9. **Never block the post on a visual failure.** If image generation and fallbacks all fail, finalize the post cleanly as `text_only` and surface a 1-click `↻ Retry visual` button.
10. **Zero client-to-Postgres direct writes.** Browser talks strictly to authenticated Next.js Server Actions / API routes; Supabase RLS stays enabled as defense-in-depth.
11. **Every schema change is a committed Drizzle migration.** Zero manual table edits in the Supabase dashboard in staging/production.
12. **Zero mocks that drift:** Every provider port ships a deterministic **in-memory Fake adapter** (`PROVIDERS_MODE=fake`) tested against the same contract suite as the live adapter.

---

## 2. Complete End-to-End User Flows & HTML-to-Production Mapping

### 2.1 Entry, Auth & Routing Gate

```mermaid
flowchart LR
    LP["Marketing / Login (/login)"] -- "Continue with Google or Magic Link (Supabase Auth)" --> CB["/auth/callback"]
    CB --> CHK{"workspace.onboardingCompleted?"}
    CHK -- "false (New User)" --> OB["/onboarding (Steps 1 -> 8)"]
    CHK -- "true (Returning User)" --> APP["/posts (Main Workspace)"]
    OB -- "Completes Step 8" --> APP
    PUB1["/v/[token] (No-Login Exec Voice)"] --> R2["Direct R2 Upload + Deepgram"]
    PUB2["/r/[token] (No-Login Team Draft)"] --> TEAM["Copy / Post to LinkedIn"]
    PUB3["/p/[token] (15m Call Preview Cancel)"] --> CANCEL["Cancel or Edit Scheduled Post"]
```

- **Middleware (`apps/web/middleware.ts`):**
  - Public routes (no session required): `/login`, `/auth/callback`, `/v/[token]`, `/r/[token]`, `/p/[token]`, `/api/webhooks/*`, `/api/mcp/*` (uses its own OAuth 2.1 Bearer token).
  - Protected routes: if unauthenticated → redirect `/login`. If authenticated and `onboarding_completed === false` → redirect `/onboarding` (resuming at `workspace.onboarding_step` so refreshing the browser never loses progress!).

---

### 2.2 Flow A — 8-Step Parallel Onboarding ([brandtopost_onboarding_skeleton.html](./brandtopost_onboarding_skeleton.html))

The magic of Onboarding is **hiding 15–25 seconds of scraping/crawling behind Steps 5–6** (zero rigid visual-format picker since visuals are 100% autonomous and post-driven) so Step 7 feels instantaneous:

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Web as Next.js (/onboarding)
    participant DB as Supabase Postgres + Realtime
    participant Jobs as Inngest
    participant Ext as bundle.social / Apify / Cloudflare / LiveKit

    User->>Web: Step 1 (ICP role) + Step 2 (Endgame goals)
    Web->>DB: Save icp_role, goals[], onboarding_step = 3

    User->>Web: Step 3 "Connect LinkedIn in 1 Click"
    Web->>Ext: bundle.social hosted OAuth popup
    Ext-->>Web: Callback (accountId, slug, name, avatar)
    Web->>DB: Upsert social_accounts + create onboarding_run
    Web->>Jobs: Enqueue onboarding.scan-linkedin (ASYNC #1)
    Note over Jobs,Ext: Runs while user is on Steps 4-6:<br/>Apify 30-50 posts -> Voice v6 + niche creators

    User->>Web: Step 4 "Scan Company Site" OR "Personal Only"
    alt Has Company Site
        Web->>Jobs: Enqueue onboarding.crawl-brand-site (ASYNC #2)
        Note over Jobs,Ext: Runs while user is on Steps 5-6:<br/>Cloudflare /crawl + /screenshot + /scrape -> Brand DNA
    else Personal Brand Only
        Web->>DB: Set has_company_brand = false, brand_blend = false
    end

    User->>Web: Step 5 (Vibe + Not-For rules)
    Web->>DB: Save guardrails (brain_files 02 & 06)

    User->>Web: Step 6 (30s Voice Orb via LiveKit OR quick pill tap)
    Web->>DB: Save lived story into brain_files (chapter 04)

    Jobs-->>DB: ASYNC #1 & #2 complete -> write 7 Brain + 7 Brand chapters -> Realtime broadcast
    User->>Web: Step 7 "Your Complete Brand Brain Is Ready"<br/>(2x2 synthesis + search creator library + clone voice via LinkedIn URL)
    opt User pastes LinkedIn URL to add custom creator voice
        Web->>Jobs: Enqueue style.clone-from-url (cached if creator already in DB)
        Jobs-->>DB: Save writing_styles row -> Realtime broadcast
    end
    User->>Web: Clicks "Generate My First 3 Posts + Visuals ->"
    Web->>Jobs: Enqueue onboarding.generate-starter-posts (3 parallel posts + 4:5 visuals)
    Jobs-->>DB: Stream 3 starter posts + PNG/PDF assets -> Realtime broadcast
    User->>Web: Step 8 "Pick a post + visual" -> sets onboarding_completed = true -> /posts
```

#### Step-by-Step Onboarding Mapping Table

| HTML ID | User Action | Server Action / Route | Background Job Enqueued | DB Writes | Graceful Fallback If Vendor Fails |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `#step-1` | Picks ICP (`founder`, `freelancer`, `ghostwriter`, `job_aspirant`, `influencer`, `executive`, `custom`) | `saveOnboardingIcpAction` | None | `workspaces.icp_role`, `onboarding_step = 2` | Pure DB write |
| `#step-2` | Picks 1–2 endgame goals (+ custom goal) | `saveOnboardingGoalsAction` | None | `workspace_settings.goals`, `onboarding_step = 3` | Pure DB write |
| `#step-3` | Clicks **Connect LinkedIn in 1 Click** (or *Skip*) | `GET /api/linkedin/connect` → `/api/linkedin/callback` | `onboarding.scan-linkedin` | `social_accounts`, `onboarding_runs.linkedin_status = 'running'` | If skipped or Apify has `< 5` posts: falls back cleanly to Step 5 + Step 6 cold-start inputs |
| `#step-4` | Chooses **Scan my company site** (`url`) OR **Personal brand only** | `saveBrandScopeAction` | `onboarding.crawl-brand-site` *(only if site mode)* | `workspaces.has_company_brand`, `brand_dna` (`status = 'crawling'`) | Cloudflare Browser Run → Firecrawl Free → manual hex/logo picker on Step 7 |
| `#step-5` | Picks personality vibe + `"✕ Not For"` banned rules | `saveVoiceGuardrailsAction` | None | `brain_files` (`02_voice`, `06_guardrails`) | Pure DB write |
| `#step-6` | Speaks 25s into LiveKit orb (`gemini-3.8-live`) OR taps quick answer / skips | `POST /api/voice/onboarding-token` + `saveKickoffStoryAction` | None | `voice_sessions`, `brain_files` (`04_stories`) | Quick-tap pills & text input always work if mic permission denied |
| `#step-7` | Tweaks 2×2 Brand Brain summary (incl. default backdrop mood) + selects `My own voice`, **searches curated creator library**, or **clones any creator voice via LinkedIn URL** | `searchCreatorLibraryAction`, `cloneCreatorStyleAction`, `finalizeBrainAndGenerateStarterAction` | Optional `style.clone-from-url` + `onboarding.generate-starter-posts` | Finalizes `brain_files`, `brand_dna`, `writing_styles`, `active_style_id`, `workspace_settings.visual_prefs` | Global `creators` cache returns known LinkedIn voices in `< 100ms`; live Apify clone falls back to own/library voice if profile is private |
| `#step-8` | Reviews first 3 complete posts + autonomous `4:5` visuals / swipeable PDF; schedules 1 or enters workspace | `completeOnboardingAction` | Optional `publish.schedule-post` | `workspaces.onboarding_completed = true` → redirect `/posts` | If any visual failed, post card still renders clean text + `↻ Retry visual` |

---

### 2.3 Flow B — Main Workspace Views, Modals & Public Magic Links ([brandtopost_app_skeleton.html](./brandtopost_app_skeleton.html))

Every single view in `brandtopost_app_skeleton.html` maps 1-for-1 to a Next.js App Router route under `apps/web/app/(workspace)/` sharing the persistent `236px` left sidebar layout:

| HTML View / Modal | Production Route | Core User Actions | Server Actions / Endpoints | Inngest Functions | DB Tables Read / Written |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Sidebar Shell** (`#ws-account-menu`) | `app/(workspace)/layout.tsx` | View connected personal LinkedIn status, jump to My Brain, view visual/voice usage meter | Server Component layout query + Realtime subscription | None | `workspaces`, `social_accounts`, `usage_ledger` |
| **View 1: Posts** (`#view-write`) | `/posts` | Guided AI (`Angle + Topic + Proof`) or Manual write; pick Voice, Delivery (`Auto`, `Single`, `PDF`, `Text only`), optional art direction, `Mention Brand` checkbox; filter `All/Drafts/Planned/Scheduled`; inline visual actions (`↻ Regenerate`, `Switch PDF/Single`, `Upload`, `Remove`) | `createGuidedPostAction`, `createManualPostAction`, `regenerateVisualAction`, `switchVisualFormatAction`, `uploadCustomVisualAction`, `removeVisualAction` | `post.generate`, `visual.generate`, `visual.switch-format` | `posts`, `post_versions`, `post_first_comments`, `visual_specs`, `visual_assets` |
| **View 2A: Voice — Record Yourself** (`#voice-panel-self`) | `/voice` *(tab: `self`)* | Pick prompt or speak freely in live browser interview (`gemini-3.8-live`); view clean transcript + 3 drafted post angles; save any angle to `/posts` | `POST /api/voice/web-session`, `fanOutTranscriptAction`, `acceptVoiceDraftAction` | `voice.fan-out-posts`, `visual.generate` | `voice_sessions`, `transcripts`, `posts` |
| **View 2B: Voice — Daily AI Phone Call** (`#voice-panel-call`) | `/voice` *(tab: `call`)* | Enter `+1` US phone, run 10s voice OTP verify, check TCPA consent, pick call time + active days (`M–S`), missed-call retry (`15m/30m/1h/skip`), auto-post time & mode (`Auto-publish` vs `15m Email preview`), auto-visual checkbox, `Test call now` | `startPhoneVerifyCallAction`, `saveDailyCallScheduleAction`, `triggerTestCallAction` | `voice.verify-phone`, `voice.daily-scheduler` *(cron)*, `voice.dispatch-call`, `voice.retry-call`, `voice.call-to-autopost` | `phone_verifications`, `call_consents`, `call_schedules`, `call_attempts`, `posts` |
| **View 2C: Voice — Send Link to Someone Else** (`#voice-panel-link`) | `/voice` *(tab: `link`)* | Enter recipient name + 2 questions → mint no-login mobile recording link (`/v/[token]`) | `createExecVoiceLinkAction` | `voice.transcribe-exec-link` *(fires when recipient submits)* | `public_links`, `voice_sessions`, `transcripts`, `posts` |
| **View 3: Inspiration** (`#view-inspiration`) | `/inspiration` | 3-lane responsive left-to-right Masonry feed of LinkedIn posts; search, timeframe (`7d/30d/90d/All`), sort (`Newest/Outlier/Likes/Comments`), custom topic pills, signal pills (`Outliers`, `Hidden gems`, `Top performers`, `Saved`), follow up to 30 LinkedIn creators, **1-click Remix → `/posts`** | `GET /api/inspiration`, `followCreatorAction`, `toggleSaveSwipeAction`, `remixInspirationPostAction` | `inspiration.import-creator`, `inspiration.daily-sync` *(cron)* | `creators`, `creator_posts`, `workspace_followed_creators`, `saved_swipes` |
| **View 4: Writing Styles** (`#view-styles`) | `/styles` | Paste any `linkedin.com/in/<slug>` URL to clone creator voice (`v6` mobile metrics + signature moves + sample post); inspect/edit rules; set default style | `cloneCreatorStyleAction`, `updateWritingStyleAction`, `setDefaultStyleAction` | `style.clone-from-url` | `writing_styles`, `style_import_runs`, `creators`, `creator_posts` |
| **View 5: Calendar** (`#view-calendar` + `#calendar-plan-modal`) | `/calendar` | 6 views (`Month`, `Week`, `Day`, `Agenda`, `Status`, `List`), `< Today >`, month picker, timezone switcher, filters, `Planned` (inert) vs `Scheduled` (live) toggle, empty-month overlay | `upsertCalendarSlotAction`, `toggleSlotStatusAction`, `deleteCalendarSlotAction`, `updateTimezoneAction` | `publish.schedule-post` *(when confirmed as `scheduled`)* | `posts`, `publish_jobs`, `workspace_settings` |
| **View 6: Team Posts** (`#view-team`) | `/team` | Write 1 company update + select teammate chips → generate `N` unique drafts matched to each teammate's personal voice → inline edit, `Rewrite`, `Copy`, or `Send` magic link (`/r/[token]`); `+ Add teammate` | `generateTeamDraftsAction`, `rewriteTeamDraftAction`, `sendTeammateLinkAction`, `upsertTeammateProfileAction` | `team.fan-out-drafts` | `team_campaigns`, `team_members`, `team_drafts`, `public_links` |
| **View 7: My Brain** (`#view-brain`) | `/brain` | 7 inline-editable chapters (`01 Identity`, `02 Voice v6`, `03 Beliefs`, `04 Story Vault` with `Draft post →`, `05 Pillars & Readers`, `06 Hard Guardrails`, `07 Notes & .md files`) | `updateBrainChapterAction`, `createBrainNoteAction` | `brain.embed-chapter` *(async pgvector re-index)* | `brain_files`, `brain_file_versions` |
| **View 8: Company Brand** (`#view-company`) | `/company` | Toggle Company Brand `On/Off`, re-crawl website, edit 7 Brand DNA chapters (`01 Overview`, `02 Visual Kit` hexes + SVG logo upload, `03 Offers`, `04 ICP`, `05 Proof Stats`, `06 Battlecards`, `07 Voice & Docs`) | `toggleCompanyBrandAction`, `recrawlBrandSiteAction`, `updateBrandChapterAction`, `uploadBrandLogoAction` | `onboarding.crawl-brand-site`, `brain.embed-chapter` | `brand_dna`, `brand_crawl_runs` |
| **View 9: Analytics & MCP** (`#view-analytics`) | `/analytics` | **Tab 1 (`LinkedIn Analytics`):** `7d/30d/90d` KPIs, reach bar chart, format breakdown, sortable post table with `Repurpose →`. **Tab 2 (`Connect ChatGPT / Claude`):** calm 4-row MCP setup (`https://mcp.brandtopost.com/mcp`, `Claude/ChatGPT/Cursor` guide, safety summary, click-to-copy prompts) | `syncAnalyticsNowAction`, `POST /api/mcp` + `/api/oauth/*` | `analytics.daily-sync` *(cron)* | `post_analytics_snapshots`, `mcp_clients`, `mcp_tokens` |
| **Post Editor & Schedule Modals** (`#post-editor-modal`, `#schedule-modal`) | Shared client modals | Plain-text caption editing with live char counter (`3,000`), mobile fold check (`210ch`), live Anti-Slop badge, Auto First Comment (`+1 min`) input, date/time scheduling | `updatePostCaptionAction`, `schedulePostAction`, `publishNowAction` | `publish.schedule-post`, `publish.now` | `posts`, `post_versions`, `post_first_comments`, `publish_jobs` |
| **Public Route 1: Exec Voice Link** | `/v/[token]` | Busy exec opens on phone (zero login), sees 2 questions, records 2-min audio, taps Submit | `POST /api/public/voice/[token]/upload-url` → `POST .../complete` | `voice.transcribe-exec-link` → `voice.fan-out-posts` | `public_links`, `voice_sessions`, `transcripts`, `posts` |
| **Public Route 2: Teammate Draft Link** | `/r/[token]` | Teammate opens link (zero login), tweaks draft if desired, clicks `Copy for LinkedIn` (or 1-click schedule if connected) | `POST /api/public/review/[token]` | None | `public_links`, `team_drafts` |
| **Public Route 3: Daily Call 15m Cancel/Preview** | `/p/[token]` | User taps link in Resend email after a morning AI call to preview, edit, or cancel auto-publish within the 15-min window | `POST /api/public/preview/[token]/cancel` | Cancels pending `publish.schedule-post` run | `public_links`, `posts`, `publish_jobs` |

---

## 3. System Topology & Runtime Boundaries

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        BROWSER["Browser Web App + Public Mobile Links"]
        MCPCLI["ChatGPT / Claude / Cursor (MCP)"]
        USPHONE["Founder US Phone (+1)"]
    end

    subgraph Vercel["Vercel (apps/web)"]
        NEXT["Next.js App Router (UI + Server Actions + REST)"]
        MCPSRV["Remote MCP Endpoint (/api/mcp + OAuth 2.1 PKCE)"]
        WHINGEST["Webhook Receiver (/api/webhooks/*)"]
    end

    subgraph Inngest["Inngest Durable Workflows (apps/jobs + /api/inngest)"]
        T_OB["Onboarding Crawl & Scrape Workers"]
        T_POST["Caption + Visual + Chromium PDF Pipeline"]
        T_PUB["Exact-Minute Publisher + 1st Comment + Sweeper"]
        T_VOICE["Daily Call Cron + Retries + Deepgram Fan-Out"]
        T_INSP["Daily Creator Sync & Outlier Scorer"]
    end

    subgraph LiveKit["LiveKit Cloud (apps/voice-agent)"]
        LKAGENT["TypeScript Voice Agent + gemini-3.8-live"]
        LKSIP["LiveKit Native US Phone Numbers (+1)"]
    end

    subgraph Data["Supabase + Cloudflare R2"]
        SUPA[("Supabase Postgres + pgvector + Auth + Realtime")]
        R2[("Cloudflare R2 Private Bucket (Signed URLs)")]
    end

    subgraph Vendors["External APIs (Strictly Behind packages/providers)"]
        BUNDLE["bundle.social (LinkedIn OAuth, Posts, PDFs, Analytics)"]
        GEMINI["Google Gemini API (4-carbon, 3.8-flash, 3.5-flash-lite, nano-banana-2.1)"]
        CFBR["Cloudflare Browser Run (/screenshot, /pdf, /crawl, /scrape)"]
        DEEPGRAM["Deepgram Nova-3"]
        APIFY["Apify (+ Firecrawl Free fallback)"]
        RESEND["Resend + Stripe"]
    end

    BROWSER <--> NEXT
    BROWSER -- "Realtime WebSockets" --> SUPA
    BROWSER -- "Presigned PUT/GET" --> R2
    MCPCLI <--> MCPSRV
    NEXT --> SUPA
    MCPSRV --> SUPA
    NEXT -- "Enqueue" --> Inngest
    MCPSRV -- "Enqueue" --> Inngest
    Inngest --> SUPA
    Inngest --> R2
    Inngest --> Vendors
    T_VOICE -- "Dispatch" --> LKAGENT
    LKAGENT <--> LKSIP <--> USPHONE
    BROWSER <-->|"WebRTC Orb"| LKAGENT
    LKAGENT -- "Transcript Webhook" --> WHINGEST
    BUNDLE -- "Publish Webhooks" --> WHINGEST
    WHINGEST --> SUPA
    WHINGEST -- "Enqueue" --> Inngest
```

---

## 4. Monorepo Layout & HTML-to-Next.js Conversion Rules

**Package Manager & Build:** `pnpm@9` workspaces + `turbo@2`.

```text
brandtopost/
├── apps/
│   ├── web/                        # Next.js 15+ App Router (Vercel)
│   │   ├── app/
│   │   │   ├── (auth)/login/       # Google OAuth + Magic Link
│   │   │   ├── auth/callback/      # Supabase session exchange + workspace bootstrap
│   │   │   ├── onboarding/         # 8-step flow from brandtopost_onboarding_skeleton.html
│   │   │   ├── (workspace)/        # Persistent 236px sidebar shell from brandtopost_app_skeleton.html
│   │   │   │   ├── posts/
│   │   │   │   ├── voice/
│   │   │   │   ├── inspiration/
│   │   │   │   ├── styles/
│   │   │   │   ├── calendar/
│   │   │   │   ├── team/
│   │   │   │   ├── brain/
│   │   │   │   ├── company/
│   │   │   │   └── analytics/
│   │   │   ├── v/[token]/          # Public no-login 2-min voice recorder
│   │   │   ├── r/[token]/          # Public no-login teammate draft card
│   │   │   ├── p/[token]/          # Public 15-min post-call preview / cancel
│   │   │   └── api/
│   │   │       ├── inngest/        # Durable Inngest v4 serve endpoint (GET/POST/PUT)
│   │   │       ├── linkedin/       # bundle.social OAuth start + callback
│   │   │       ├── webhooks/       # bundle-social, livekit, stripe
│   │   │       ├── mcp/            # Streamable HTTP MCP server
│   │   │       ├── oauth/          # OAuth 2.1 PKCE + Dynamic Client Registration for MCP
│   │   │       └── public/         # Token-scoped endpoints for /v, /r, /p
│   ├── jobs/                       # Inngest v4 functions & crons (thin wrappers calling packages/core)
│   └── voice-agent/                # LiveKit Agents worker (TypeScript + gemini-3.8-live)
├── packages/
│   ├── contracts/                  # Shared Zod schemas (Domain DTOs, VisualSpec, AI JSON, Job payloads)
│   ├── config/                     # Zod-validated env vars, model IDs, plan quotas, constants
│   ├── db/                         # Drizzle schema, SQL migrations, workspace-scoped repositories
│   ├── core/                       # Pure domain logic: state machines, use-cases, timezone math, outlier math
│   ├── lint/                       # Deterministic caption linter (100+ banned clichés, 50ch fold, link -> 1st comment)
│   ├── render/                     # Pure VisualSpec -> HTML string + continuous layout solver + luminance math
│   ├── ai/                         # Vercel AI SDK gateway, prompt loader, schema repair, ai_calls cost logger
│   ├── providers/                  # Port interfaces + Live adapters + In-memory Fake adapters
│   ├── observability/              # Pino JSON logger, Sentry wrapper, correlationId AsyncLocalStorage
│   └── ui/                         # Design tokens & calm Linear-style custom dropdowns/components (zero <select>)
├── prompts/                        # Versioned markdown prompts (writer.v1.md, art-director.v1.md, ...)
├── evals/                          # Golden test cases for prompt & visual regression
├── supabase/                       # Local Supabase CLI config + RLS policies + seed.sql
└── docs/adr/                       # Short Architecture Decision Records
```

### Design-System Fidelity Rules When Converting the HTML Prototypes
Preserve the exact visual tokens approved in `brandtopost_app_skeleton.html` inside `packages/ui/tailwind.config.ts`:
- **Colors:** `paper: '#F7F6F2'`, `sidebar: '#F0EFEA'`, `surface: '#EAE8E1'`, `ink: '#121210'`, `inkSoft: '#4A4945'`, `muted: '#7A7872'`, `rule: '#E2E0D8'`, `cobalt: '#134E8E'`, `linkedin: '#0A66C2'`.
- **Fonts:** `Instrument Serif` (sparingly for editorial visuals & chapter titles — **never** giant landing-page hero blasts inside settings tabs), `Inter` (UI), `JetBrains Mono` (metrics/timestamps).
- **UI Guardrails:** **Zero native `<select>` elements** (use `packages/ui` custom popovers), **un-boxed full-width hairline layouts** (`divide-y divide-rule`), **left-to-right flex lanes** for Inspiration Masonry (`3` cols `lg`, `2` `md`, `1` `sm`), and **calm `max-w-2xl mx-auto` horizontal rows** for settings (`Daily AI Phone Call` & `Connect ChatGPT / Claude`).

---

## 5. Ports & Adapters (`packages/providers`)

```ts
// packages/providers/src/ports.ts
export interface SocialPublisherPort {
  createAuthUrl(input: { workspaceId: string; redirectUri: string }): Promise<{ url: string; externalTeamId: string }>;
  completeAuth(input: { workspaceId: string; externalTeamId: string }): Promise<ConnectedLinkedInAccount>;
  publishTextOrImage(input: PublishPostCmd, idempotencyKey: string): Promise<{ externalPostId: string; postUrl?: string }>;
  publishPdfDocument(input: PublishPdfCmd, idempotencyKey: string): Promise<{ externalPostId: string; postUrl?: string }>;
  postFirstComment(input: { externalPostId: string; body: string }, idempotencyKey: string): Promise<{ commentId: string }>;
  fetchAccountAnalytics(input: { externalAccountId: string; days: number }): Promise<AccountAnalyticsDto>;
}

export interface LlmGatewayPort {
  generateStructured<T>(req: {
    task: "writer" | "style_cloner" | "art_director" | "team_rewriter" | "brain_synthesizer";
    promptId: string;
    schema: z.ZodType<T>;
    variables: Record<string, unknown>;
    workspaceId: string;
    correlationId: string;
  }): Promise<{ data: T; modelUsed: string; promptVersion: string; costMicros: number }>;
}

export interface ImagePlatePort {
  generateCleanPlate(input: { prompt: string; aspectRatio: "4:5" | "1:1"; correlationId: string }): Promise<{ pngBuffer: Buffer; costMicros: number }>;
}

export interface VisionPort {
  analyzePlateSaliency(pngBuffer: Buffer): Promise<PlateSaliencyDto>;
  auditRenderedVisual(pngBuffer: Buffer, intendedHeadline: string): Promise<VisualQcDto>;
  extractBrandKitFromSite(input: { screenshotPng: Buffer; candidateLogos: LogoCandidate[] }): Promise<ExtractedBrandVisualsDto>;
}

export interface BrowserRunPort {
  renderHtmlToPng(html: string, viewport: { width: number; height: number; deviceScaleFactor: number }): Promise<Buffer>;
  renderHtmlToPdf(html: string, pageSize: { widthPx: number; heightPx: number }): Promise<Buffer>;
  crawlSite(url: string, maxPages: number): Promise<{ pages: Array<{ url: string; markdown: string }>; screenshotPng: Buffer; domAssets: DomAssetsDto }>;
}

export interface LinkedInScraperPort {
  scrapeCreatorPosts(linkedinProfileUrl: string, limit: number): Promise<{ profile: ScrapedProfileDto; posts: ScrapedPostDto[] }>;
}

export interface VoiceAgentPort {
  createWebCallToken(input: { workspaceId: string; sessionKind: "onboarding" | "studio"; contextSummary: string }): Promise<{ roomName: string; participantToken: string; wsUrl: string }>;
  dispatchOutboundUsCall(input: { phoneE164: string; callAttemptId: string; contextSummary: string }, idempotencyKey: string): Promise<{ livekitCallId: string }>;
  dispatchVerificationCall(input: { phoneE164: string; code: string }, idempotencyKey: string): Promise<{ livekitCallId: string }>;
}

export interface AsyncTranscriberPort {
  transcribeAudioUrl(signedAudioUrl: string): Promise<{ text: string; durationSec: number; wordsCount: number }>;
}
```

---

## 6. Concrete PostgreSQL + `pgvector` Schema (`packages/db/src/schema.ts`)

Every tenant table includes `id uuid PRIMARY KEY` (UUIDv7), `workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE`, `created_at timestamptz DEFAULT now()`, `updated_at timestamptz DEFAULT now()`.

```sql
-- 1. CORE TENANCY & ONBOARDING
CREATE TYPE plan_tier AS ENUM ('free', 'pro', 'team');
CREATE TYPE post_status AS ENUM ('draft', 'planned', 'scheduled', 'publishing', 'retrying', 'published', 'failed');
CREATE TYPE visual_status AS ENUM ('none', 'queued', 'generating', 'ready', 'degraded_text_only');
CREATE TYPE visual_format AS ENUM ('none', 'single', 'pdf_deck', 'custom_upload');

CREATE TABLE users (
  id uuid PRIMARY KEY,                          -- matches auth.users.id from Supabase Auth
  email text UNIQUE NOT NULL,
  full_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspaces (
  id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  icp_role text NOT NULL DEFAULT 'founder',     -- founder | freelancer | ghostwriter | job_aspirant | influencer | executive | custom
  custom_role_label text,
  has_company_brand boolean NOT NULL DEFAULT false,
  company_brand_enabled boolean NOT NULL DEFAULT false,
  brand_blend_default boolean NOT NULL DEFAULT false,
  active_style_id uuid,                         -- null = own voice from brain_files
  timezone text NOT NULL DEFAULT 'America/New_York', -- IANA TZ
  plan plan_tier NOT NULL DEFAULT 'free',
  onboarding_step int NOT NULL DEFAULT 1,       -- 1..8
  onboarding_completed boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspace_settings (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  goals jsonb NOT NULL DEFAULT '[]',            -- string[]
  visual_prefs jsonb NOT NULL DEFAULT '{}',     -- { themeMood, personalPaperHex, personalInkHex, personalAccentHex }
  monthly_visuals_limit int NOT NULL DEFAULT 20,
  monthly_call_minutes_limit int NOT NULL DEFAULT 60,
  stripe_customer_id text,
  stripe_subscription_id text
);

CREATE TABLE onboarding_runs (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  linkedin_scan_status text NOT NULL DEFAULT 'idle', -- idle | running | ready | skipped | failed
  site_crawl_status text NOT NULL DEFAULT 'idle',    -- idle | running | ready | skipped | failed
  starter_posts_status text NOT NULL DEFAULT 'idle', -- idle | running | ready | failed
  matched_creator_ids uuid[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. CONNECTED PERSONAL LINKEDIN ACCOUNT (1 Personal Profile per Workspace)
CREATE TABLE social_accounts (
  id uuid PRIMARY KEY,
  workspace_id uuid UNIQUE NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'bundle_social',
  external_team_id text NOT NULL,               -- bundle.social teamId
  external_account_id text NOT NULL,            -- bundle.social socialAccountId
  linkedin_urn text,                            -- urn:li:person:...
  linkedin_slug text,
  display_name text NOT NULL,
  headline text,
  avatar_url text,
  status text NOT NULL DEFAULT 'connected',     -- connected | token_expired | disconnected
  connected_at timestamptz NOT NULL DEFAULT now()
);

-- 3. MY BRAIN (7 Chapters + Custom .md Notes) & COMPANY BRAND DNA (7 Chapters)
CREATE TABLE brain_files (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  chapter_key text NOT NULL,                    -- 01_identity | 02_voice_v6 | 03_beliefs | 04_stories | 05_pillars | 06_guardrails | 07_note:<slug>
  title text NOT NULL,
  structured_json jsonb NOT NULL DEFAULT '{}',  -- typed per chapter (e.g. VoiceProfileV6, StoryVaultItem[], GuardrailsConfig)
  content_markdown text NOT NULL DEFAULT '',
  embedding vector(1536),
  version int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, chapter_key)
);

CREATE TABLE brand_dna (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  website_url text,
  crawl_status text NOT NULL DEFAULT 'idle',    -- idle | crawling | ready | failed
  primary_hex text NOT NULL DEFAULT '#134E8E',
  paper_hex text NOT NULL DEFAULT '#F7F6F2',
  ink_hex text NOT NULL DEFAULT '#121210',
  accent_hex text NOT NULL DEFAULT '#134E8E',
  display_font text NOT NULL DEFAULT 'Instrument Serif',
  body_font text NOT NULL DEFAULT 'Inter',
  logo_svg_r2_key text,
  logo_png_r2_key text,
  chapters_json jsonb NOT NULL DEFAULT '{}',    -- 01_overview .. 07_lexicon
  crawled_pages jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. GLOBAL SHARED INSPIRATION CACHE & WRITING STYLES
CREATE TABLE creators (
  id uuid PRIMARY KEY,
  linkedin_slug text UNIQUE NOT NULL,           -- canonical lowercase slug
  full_name text NOT NULL,
  headline text,
  avatar_url text,
  follower_count int,
  last_scraped_at timestamptz,
  baseline_engagement float                     -- median engagement for outlierScore math
);

CREATE TABLE creator_posts (
  id uuid PRIMARY KEY,
  creator_id uuid NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  external_post_urn text UNIQUE NOT NULL,
  post_url text,
  body_text text NOT NULL,
  media_json jsonb NOT NULL DEFAULT '{}',       -- { kind: 'none'|'image'|'pdf'|'video', urls: [] }
  likes_count int NOT NULL DEFAULT 0,
  comments_count int NOT NULL DEFAULT 0,
  reposts_count int NOT NULL DEFAULT 0,
  outlier_score float,                          -- creator-relative multiplier
  topic_tags text[] NOT NULL DEFAULT '{}',
  embedding vector(1536),
  posted_at timestamptz NOT NULL
);
CREATE INDEX idx_creator_posts_posted ON creator_posts (posted_at DESC);
CREATE INDEX idx_creator_posts_outlier ON creator_posts (outlier_score DESC NULLS LAST);

CREATE TABLE workspace_followed_creators (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, creator_id)
);

CREATE TABLE saved_swipes (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  creator_post_id uuid NOT NULL REFERENCES creator_posts(id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, creator_post_id)
);

CREATE TABLE writing_styles (
  id uuid PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE, -- NULL = curated global starter style
  creator_id uuid REFERENCES creators(id),
  name text NOT NULL,
  avatar_url text,
  status text NOT NULL DEFAULT 'ready',         -- pending | analyzing | ready | failed
  voice_spec_v6 jsonb NOT NULL,                 -- CompiledVoiceProfileV6 (mobileFormatting, signatureMoves, hardRules)
  voice_markdown text NOT NULL,
  sample_post text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. POSTS, VISUAL SPECS & PUBLISHING
CREATE TABLE posts (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_kind text NOT NULL,                    -- guided | manual | voice_self | daily_call | exec_link | inspiration_remix | team | mcp | onboarding
  source_ref_id uuid,
  status post_status NOT NULL DEFAULT 'draft',
  body_text text NOT NULL,
  first_comment_text text,
  auto_first_comment boolean NOT NULL DEFAULT true,
  style_id uuid REFERENCES writing_styles(id),
  brand_blend_used boolean NOT NULL DEFAULT false,
  visual_status visual_status NOT NULL DEFAULT 'none',
  visual_format visual_format NOT NULL DEFAULT 'none',
  active_visual_spec_id uuid,
  planned_date date,                            -- used when status = 'planned' (inert)
  scheduled_for timestamptz,                    -- UTC timestamp when status = 'scheduled'
  published_at timestamptz,
  external_post_id text,
  external_post_url text,
  anti_slop_clean boolean NOT NULL DEFAULT true,
  prompt_versions jsonb NOT NULL DEFAULT '{}',
  version int NOT NULL DEFAULT 1,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_posts_ws_status ON posts (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_posts_due_sched ON posts (scheduled_for) WHERE status = 'scheduled' AND deleted_at IS NULL;

CREATE TABLE visual_specs (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  spec_version int NOT NULL DEFAULT 1,
  spec_json jsonb NOT NULL,                     -- VisualSpec (palette, fonts, slides[], solved continuous coords)
  rendered_png_r2_key text,                     -- 1080x1350 @2x PNG
  rendered_pdf_r2_key text,                     -- multi-page searchable vector PDF
  slide_preview_r2_keys text[] NOT NULL DEFAULT '{}',
  qc_score int,
  qc_report jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE publish_jobs (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  post_version int NOT NULL,
  idempotency_key text UNIQUE NOT NULL,         -- publish:{post_id}:v{post_version}
  trigger_run_id text,
  scheduled_for timestamptz NOT NULL,
  first_comment_status text NOT NULL DEFAULT 'pending', -- none | pending | posted | failed
  last_error_code text,
  last_error_message text,
  attempts int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. VOICE CAPTURE, DAILY US AI CALLS & PUBLIC LINKS
CREATE TABLE call_consents (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,                     -- +1XXXXXXXXXX
  consent_text_version text NOT NULL,
  ip_address text,
  user_agent text,
  consented_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE TABLE phone_verifications (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  code_hash text NOT NULL,
  verified_at timestamptz,
  expires_at timestamptz NOT NULL
);

CREATE TABLE call_schedules (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  phone_e164 text NOT NULL,
  phone_verified boolean NOT NULL DEFAULT false,
  local_call_time time NOT NULL DEFAULT '08:15',
  active_days int[] NOT NULL DEFAULT '{1,2,3,4,5}', -- 1=Mon..7=Sun
  retry_delay_mins int NOT NULL DEFAULT 30,     -- 0 | 15 | 30 | 60 (max 2 retries)
  local_publish_time time NOT NULL DEFAULT '09:30',
  publish_mode text NOT NULL DEFAULT 'auto',    -- auto | email_preview_15m
  auto_visual boolean NOT NULL DEFAULT true,
  next_call_at timestamptz,                     -- precomputed UTC fire time from workspace IANA TZ
  version int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_call_schedules_due ON call_schedules (next_call_at) WHERE enabled = true AND phone_verified = true;

CREATE TABLE voice_sessions (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  mode text NOT NULL,                           -- onboarding_orb | browser_self | daily_phone_call | exec_magic_link
  recipient_name text,
  prompts_json jsonb NOT NULL DEFAULT '[]',
  audio_r2_key text,                            -- auto-purged after 30 days
  transcript_text text,
  duration_sec int,
  call_attempt_num int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'pending',       -- pending | in_progress | completed | no_answer | too_short | failed
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public_links (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  token_hash text UNIQUE NOT NULL,              -- SHA-256 of high-entropy URL token
  kind text NOT NULL,                           -- exec_voice | team_draft | call_preview_cancel
  target_id uuid NOT NULL,                      -- voice_session_id | team_draft_id | post_id
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. TEAM POSTS, ANALYTICS, MCP & PLATFORM LEDGERS
CREATE TABLE team_members (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  role_title text NOT NULL,
  email text,
  avatar_url text,
  linkedin_url text,
  voice_notes text NOT NULL DEFAULT ''
);

CREATE TABLE team_campaigns (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  master_update text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE team_drafts (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES team_campaigns(id) ON DELETE CASCADE,
  team_member_id uuid NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  body_text text NOT NULL,
  status text NOT NULL DEFAULT 'ready',         -- generating | ready | sent | copied
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE post_analytics_snapshots (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  post_id uuid REFERENCES posts(id) ON DELETE SET NULL,
  external_post_id text NOT NULL,
  snapshot_date date NOT NULL,
  impressions int NOT NULL DEFAULT 0,
  likes int NOT NULL DEFAULT 0,
  comments int NOT NULL DEFAULT 0,
  reposts int NOT NULL DEFAULT 0,
  profile_visits int NOT NULL DEFAULT 0,
  UNIQUE (external_post_id, snapshot_date)
);

CREATE TABLE webhook_events (
  id uuid PRIMARY KEY,
  provider text NOT NULL,                       -- bundle_social | livekit | stripe
  external_event_id text NOT NULL,
  payload jsonb NOT NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_event_id)
);

CREATE TABLE ai_calls (
  id uuid PRIMARY KEY,
  workspace_id uuid,
  correlation_id text NOT NULL,
  task text NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cost_micros bigint NOT NULL DEFAULT 0,
  latency_ms int NOT NULL,
  succeeded boolean NOT NULL,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usage_ledger (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  period_month text NOT NULL,                   -- '2026-12'
  metric text NOT NULL,                         -- 'visual_generated' | 'call_seconds' | 'post_published'
  quantity int NOT NULL,
  idempotency_key text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY,
  workspace_id uuid,
  actor text NOT NULL,                          -- user:<id> | system:job | mcp:<client_id>
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  from_state text,
  to_state text NOT NULL,
  correlation_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

---

## 7. State Machines (`packages/core/state-machines`)

All transitions validate `currentState → nextState`, increment `version`, write `audit_log`, and enqueue downstream Inngest functions inside a single database transaction:

1. **Post State Machine:** `draft` ↔ `planned` (safe inert slot; publisher ignores `planned` rows completely) → `scheduled` → `publishing` → `published` (or `retrying` → `failed` → manual `scheduled`).
2. **Visual State Machine:** `none` → `queued` → `generating` (Art Director → Plate Gen/Matte/SVG → Vision Saliency → Cloudflare Chromium Render → Vision QC Gate `≥ 8/10`) → `ready` (or up to 2 `~1s` layout re-solves → 1 plate regeneration → `degraded_text_only` so the post is **never** stuck).
3. **Daily Call State Machine:** `scheduled` → `dialing` → `in_progress` → `completed` → `drafting` → `awaiting_preview` (if 15m email mode) → `scheduled_publish` (or `no_answer` → `+retry_delay_mins` up to 2 retries → `missed_today`).

---

## 8. Complete Inngest v4 Function & Cron Catalog (`apps/jobs`)

| Task ID | Queue & Concurrency | Max Duration | Retries | Triggered By | Exact Responsibility |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `onboarding.scan-linkedin` | `apify` (`3`) | `180s` | `2` | Step 3 LinkedIn OAuth | Checks global `creators` cache; scrapes 30–50 posts via Apify if stale; compiles `VoiceProfileV6` + matches 4 niche creators; updates `onboarding_runs` |
| `onboarding.crawl-brand-site` | `cf-browser` (`6`) | `90s` | `2` | Step 4 Site URL / View 8 Re-crawl | Calls Cloudflare Browser Run `/crawl` (10 pages) + `/screenshot` + `/scrape` (falls back to Firecrawl Free if blocked); runs `gemini-3.8-flash` Vision for colors/logo; saves `brand_dna` |
| `onboarding.generate-starter-posts` | `llm-gemini` (`15`) | `90s` | `2` | Step 7 CTA | Generates 3 distinct starter captions via `gemini-4-carbon` + triggers 3 parallel `visual.generate` child runs |
| `post.generate` | `llm-gemini` (`20`) | `60s` | `2` | Guided AI / Remix | Merges 6 context layers (`POST_ASSEMBLY_ENGINE_PHASE1.md`) via `gemini-4-carbon`, validates JSON via Zod, runs `packages/lint` anti-slop & 50ch fold check, extracts URLs to `first_comment_text`, triggers `visual.generate` if needed |
| `visual.generate` | `gemini-image` (`10`) | `90s` | `2` | `post.generate` / Regenerate / Switch Format | Runs Art Director → `gemini-nano-banana-2.1` clean plate (or matte/SVG) → `gemini-3.5-flash-lite` saliency + `Sharp` luminance → Cloudflare Browser Run PNG/PDF → `gemini-3.8-flash` QC Gate (`≥ 8/10`) → uploads to R2 |
| `style.clone-from-url` | `apify` (`3`) | `180s` | `2` | Step 7 / View 4 Clone Style | Reuses `creator_posts` cache or scrapes up to 250 posts via Apify; runs statistical 50ch analyzer + `gemini-4-carbon` (`thinkingLevel: high`) `v6` compiler |
| `voice.verify-phone` | `voice-dispatch` (`10`) | `45s` | `1` | View 2B Verify button | Places 10s LiveKit US call reading/checking verification confirmation |
| `voice.dispatch-call` | `voice-dispatch` (`10`) | `240s` | `0` *(handled by call state machine)* | Daily Call cron / Test Call | Verifies TCPA consent + `08:00–21:00` local window + monthly minute quota; dispatches LiveKit US SIP call (`max 180s`) |
| `voice.transcribe-exec-link` | `transcribe` (`10`) | `120s` | `3` | `/v/[token]` upload complete | Sends signed R2 URL to Deepgram `Nova-3` → saves transcript → triggers `voice.fan-out-posts` |
| `voice.fan-out-posts` | `llm-gemini` (`15`) | `90s` | `2` | Browser Voice / Daily Call / Exec Link | Turns 1 spoken transcript into 3 grounded posts via `gemini-4-carbon` (or 1 auto-scheduled post + visual for Daily Call, sending Resend 15m preview email if configured) |
| `team.fan-out-drafts` | `llm-gemini` (`15`) | `90s` | `2` | View 6 Write Team Posts | Rewrites 1 company update in parallel across `N` selected teammates' individual voice profiles via `gemini-4-carbon` |
| `publish.schedule-post` | `publisher-bundle` (`5`) | `60s` | `4` *(exp backoff)* | Schedule modal / Daily Call | Delayed until `scheduled_for`; locks row (`version` check); publishes text/PNG/PDF via `bundle.social` with `idempotencyKey`; schedules `publish.first-comment` `+60s` |
| `publish.first-comment` | `publisher-bundle` (`5`) | `45s` | `3` | `publish.schedule-post` `+60s` | Posts `first_comment_text` on the live LinkedIn post via `bundle.social` |
| `cron.daily-call-dispatcher` | Cron: `* * * * *` *(every 1 min)* | `30s` | `1` | Scheduled Cron | Queries `call_schedules WHERE enabled AND next_call_at <= now()`, advances `next_call_at` to next active local day, enqueues `voice.dispatch-call` |
| `cron.publish-sweeper` | Cron: `*/5 * * * *` *(every 5 min)* | `30s` | `1` | Scheduled Cron | Finds any `scheduled` post `> 2 min` overdue and re-enqueues `publish.schedule-post` safely using the same idempotency key |
| `cron.daily-inspiration-sync` | Cron: `0 6 * * *` *(daily)* | `600s` | `2` | Scheduled Cron | Refreshes global `creators` that have `≥ 1` follower, recalculates `outlier_score`, writes `pgvector` embeddings |
| `cron.daily-analytics-sync` | Cron: `0 7 * * *` *(daily)* | `300s` | `2` | Scheduled Cron | Pulls LinkedIn post & profile metrics from `bundle.social` into `post_analytics_snapshots` |
| `cron.audio-retention-purge` | Cron: `0 4 * * *` *(daily)* | `120s` | `2` | Scheduled Cron | Deletes raw R2 audio files older than `30 days` (keeping text transcripts) |

---

## 9. Realtime Channels, Storage Layout & Remote MCP Server

### 9.1 Supabase Realtime (Zero Polling Loops in UI)
Every workspace subscribes to **one lightweight channel**: `workspace:{workspaceId}` listening on Postgres changes for:
- `onboarding_runs` → updates Step 3/4/7/8 status pills live.
- `posts` & `visual_specs` → flips visual shimmer from `generating` → crisp rendered `4:5` PNG or swipeable PDF card automatically the instant Cloudflare Browser Run finishes.
- `writing_styles` → unlocks a newly cloned LinkedIn creator style as soon as `status = 'ready'`.
- `voice_sessions` → notifies `/voice` the moment an executive submits a `/v/[token]` recording or a Daily Call finishes.

### 9.2 Private Cloudflare R2 Key Hierarchy + CORS
Single private bucket `brandtopost-prod` (zero public bucket access; served via 1-hour presigned GET URLs or Next.js authenticated image proxy):
- `workspaces/{wsId}/brand/logo.svg` & `logo.png`
- `workspaces/{wsId}/posts/{postId}/v{specVer}/plate.png`
- `workspaces/{wsId}/posts/{postId}/v{specVer}/final.png` (`1080×1350 @2x`)
- `workspaces/{wsId}/posts/{postId}/v{specVer}/deck.pdf` (searchable multi-page LinkedIn PDF)
- `workspaces/{wsId}/voice/{sessionId}/raw.{webm|m4a}` (30-day lifecycle auto-delete rule configured directly on R2 prefix `workspaces/*/voice/`)
- **CORS Rule:** Allow `PUT` from `APP_URL` solely for presigned upload URLs (`/v/[token]` mobile audio + custom visual upload, max `25 MB`).

### 9.3 Remote MCP Server (`/api/mcp` + OAuth 2.1 PKCE)
Hosted on `https://mcp.brandtopost.com/mcp` (rewritten in Vercel `vercel.json` to `apps/web/app/api/mcp/route.ts`), unlocked on the `$0` Free plan:
- **Discovery & Auth:** Implements `/.well-known/oauth-authorization-server`, Dynamic Client Registration (`/api/oauth/register`), and OAuth 2.1 Authorization Code + PKCE (`S256`).
- **3 Permission Tiers Enforced in Code:**
  - `readOnlyHint: true`: `get_my_brain`, `get_company_brand`, `list_posts_and_calendar`, `get_linkedin_analytics`
  - `draftWrite`: `create_post_draft` (runs full 6-layer assembly + anti-slop linter + optional visual!), `update_post_draft`, `plan_calendar_slot` (inert `planned` status only)
  - `destructiveHint: true` *(requires explicit `confirmed: true` user turn)*: `schedule_or_publish_post`, `delete_post_draft`

---

## 10. Complete Environment Variable Contract (`packages/config/src/env.ts`)

App boot fails immediately with a clear Zod error if any required variable is missing when `PROVIDERS_MODE=live`:

```bash
# --- Mode & App URLs ---
NODE_ENV=development                          # development | test | production
PROVIDERS_MODE=fake                           # fake (0 keys needed!) | live
NEXT_PUBLIC_APP_URL=http://localhost:3000
MCP_BASE_URL=http://localhost:3000            # https://mcp.brandtopost.com in prod

# --- 1. Supabase (Postgres + pgvector + Google Auth + Realtime) ---
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=                                 # Transaction pooler (port 6543) for serverless
DIRECT_DATABASE_URL=                          # Session/direct (port 5432) for Drizzle migrations

# --- 2. Inngest v3/v4 (Durable Background Jobs & Cron) ---
INNGEST_EVENT_KEY=
INNGEST_SIGNING_KEY=
INNGEST_APP_ID=brandtopost

# --- 3. bundle.social (LinkedIn OAuth, Posts, PDFs, First Comment, Analytics) ---
BUNDLE_SOCIAL_API_KEY=
BUNDLE_SOCIAL_ORG_ID=
BUNDLE_SOCIAL_WEBHOOK_SECRET=

# --- 4. Google Gemini API (1 Unified Key: 4-carbon, 4-neon, 3.8-flash, 3.5-flash-lite, nano-banana-2.1, 3.8-live) ---
GEMINI_API_KEY=

# --- 5. Cloudflare (Browser Run + R2 Storage — 1 Cloudflare Account) ---
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_BROWSER_RUN_API_TOKEN=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=brandtopost-prod

# --- 6. Firecrawl Free (Fallback Site Crawler Only) ---
FIRECRAWL_API_KEY=                            # Optional fallback when Cloudflare /crawl is WAF-blocked

# --- 7. Apify (Cookie-Free Public LinkedIn Creator Scraper) ---
APIFY_API_TOKEN=
APIFY_LINKEDIN_POSTS_ACTOR_ID=

# --- 8. LiveKit Cloud (WebRTC Voice + Native US +1 Outbound SIP) ---
LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
LIVEKIT_US_SIP_TRUNK_ID=
LIVEKIT_WEBHOOK_SECRET=

# --- 9. Deepgram (Nova-3 Async Exec Voice Links) ---
DEEPGRAM_API_KEY=

# --- 10. Resend (Emails & 15m Call Preview) & Stripe (Billing) ---
RESEND_API_KEY=
EMAIL_FROM="BrandToPost <hello@brandtopost.com>"
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRO_PRICE_ID=

# --- Observability ---
NEXT_PUBLIC_SENTRY_DSN=
SENTRY_AUTH_TOKEN=
NEXT_PUBLIC_POSTHOG_KEY=
```

---

## 11. Security, Observability & Testing Guardrails

- **US TCPA Voice Call Safety (`packages/core/policies/call-policy.ts`):** Hard-blocks dispatching any outbound `+1` call unless: **(a)** `phone_verified = true`, **(b)** unrevoked `call_consents` row exists, **(c)** current local time in `workspace.timezone` is strictly between `08:00` and `21:00`, and **(d)** `call_attempts_today < 3`. Every call opens with explicit AI identification and honors spoken `"stop calling"` immediately.
- **Observability:** Every Server Action, API route, and webhook creates a `correlationId` (`AsyncLocalStorage`), passes it into Inngest event payloads, attaches it to Sentry scopes, and logs structured JSON (`ai_calls`, `publish_attempts`). Alerts fire on Slack/email if publish error rate exceeds `2%`, any post stays in `publishing` `> 10 min`, or daily AI spend crosses budget.
- **Testing Matrix (`PROVIDERS_MODE=fake`):**
  1. **Unit (`Vitest`):** State machines, 100+ cliché caption linter, 50ch mobile fold math, DST timezone recurrence, continuous layout solver, outlier score math.
  2. **Contract (`Vitest`):** Recorded real fixtures for `bundle.social`, Cloudflare Browser Run, Gemini structured JSON, Apify, Deepgram.
  3. **Visual Regression (`Playwright`):** 40 `VisualSpec` fixtures (2-word hook, 16-word hook, dark plate, busy plate triggering Bottom Paper Band, 6-slide PDF deck) diffed in CI.
  4. **E2E (`Playwright`):** Full flow from `/login` → `/onboarding` (`#step-1`..`#step-8`) → `/posts` → schedule → publish with `PROVIDERS_MODE=fake`.

---

## 12. Exact Infra Setup & Execution Order for Antigravity

When starting the implementation workspace, execute in this exact sequence so **every milestone compiles, passes tests, and ships cleanly**:

### Phase 0 — Day-0 Infrastructure & Monorepo Scaffold (Do This First)
1. **Scaffold Monorepo:** Initialize `pnpm` workspace + `turbo.json` + shared `tsconfig.base.json` (`strict: true`) + `eslint-plugin-boundaries` locking `packages/providers` isolation.
2. **Wire Config & Schemas:** Create `packages/config/src/env.ts` (Zod env contract above) + `packages/contracts` (`VisualSpec`, `VoiceProfileV6`, `PostDraftJson`) + all port interfaces and **in-memory Fake adapters** (`PROVIDERS_MODE=fake`).
3. **Database & Auth:** Initialize `supabase/` CLI config + `packages/db` Drizzle schema (all tables in Section 6) + generate initial migration + enable `pgvector` & Realtime on `onboarding_runs`, `posts`, `visual_specs`, `writing_styles`, `voice_sessions` + wire Google OAuth in `/login` & `/auth/callback`.
4. **Jobs & Observability:** Initialize `apps/jobs` (`Inngest` functions + shared concurrency queues + `/api/inngest`) + `packages/observability` (Sentry + Pino + `correlationId`).
5. **Gate Check:** `pnpm turbo build test typecheck` passes `100%` with `PROVIDERS_MODE=fake` before building UI screens.

### Phase 1 — Convert Onboarding Prototype (`brandtopost_onboarding_skeleton.html` → `/onboarding`)
- Port `#step-1` through `#step-8` into clean modular React components under `apps/web/app/onboarding/` preserving exact paper/ink styling and zero step numbers.
- Wire Cloudflare Browser Run `/crawl` + `/screenshot` + `/scrape` adapter (+ Firecrawl Free fallback), Apify LinkedIn scraper adapter, `bundle.social` OAuth connect, Creator Library search + inline LinkedIn URL voice cloning (`style.clone-from-url`), and Supabase Realtime progress into Step 7 & Step 8.

### Phase 2 — Core Workspace Shell, My Brain, Company Brand & Writing Styles
- Port persistent `236px` sidebar shell + `/brain` (7 inline-editable chapters) + `/company` (7 Brand DNA chapters + R2 SVG logo upload) + `/styles` (URL Style Cloner `v6`).

### Phase 3 — Post Assembly Engine, Native-Grade Visuals & `/posts`
- Implement `packages/lint` (anti-slop + 50ch fold + first-comment link extractor) + `packages/ai` (`gemini-4-carbon` + `gemini-4-neon` / `gemini-3.8-flash` failover) + `packages/render` (continuous coordinate solver + luminance flip + Bottom Paper Band fallback).
- Wire `gemini-nano-banana-2.1` clean plates + Cloudflare Browser Run `/screenshot` (`@2x` PNG) & `/pdf` (searchable multi-page LinkedIn PDF) + `gemini-3.8-flash` Vision QC Gate (`≥ 8/10`) into `/posts`.

### Phase 4 — Calendar, `bundle.social` Publishing & Analytics
- Port `/calendar` (all 6 views: `Month`, `Week`, `Day`, `Agenda`, `Status`, `List` + `Planned` vs `Scheduled` modal) + `#post-editor-modal` + `#schedule-modal`.
- Wire `publish.schedule-post`, `publish.first-comment`, `/api/webhooks/bundle-social`, 5-min overdue sweeper, and `/analytics` Tab 1.

### Phase 5 — Voice Capture, Daily US AI Phone Call & Public Magic Links
- Deploy `apps/voice-agent` (`LiveKit Agents` + `gemini-3.8-live` + LiveKit Native US `+1` phone number).
- Port `/voice` (`Record Yourself` WebRTC, `Daily AI Phone Call` 5-row settings + 10s voice verify + TCPA consent + 30m retry + Resend 15m preview `/p/[token]`, and `Send Link` `/v/[token]` + Deepgram `Nova-3`) + `/team` (`/r/[token]`).

### Phase 6 — Free Remote MCP Server, Stripe Quotas & Launch Hardening
- Ship `/api/mcp` + OAuth 2.1 PKCE (`/analytics` Tab 2), Stripe Pro subscriptions + `usage_ledger` hard caps, visual regression snapshots, and Playwright E2E suite.
