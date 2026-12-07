# ADR 0001: Phase 0 Monorepo, Ports & Adapters Isolation, and Next.js 16 Proxy

## Status
Accepted (Phase 0 — Day-0 Scaffold)

## Context
BrandToPost v2 eliminates v1 timeouts, vendor coupling, double-publishing, and brittle prompts by enforcing 12 non-negotiable engineering rules across Next.js (`apps/web`), Inngest (`apps/jobs` + `/api/inngest`), and LiveKit (`apps/voice-agent`).

## Decisions
1. **Monorepo (`pnpm@9` + `turbo@2`):** Shared strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, zero `any`) via `tsconfig.base.json`.
2. **Ports & Adapters Boundary (`packages/providers`):** All external vendor SDKs (Supabase Auth/Realtime, Gemini, bundle.social, Cloudflare Browser Run & R2, Apify, Firecrawl, LiveKit, Deepgram, Resend, Stripe) live exclusively inside `packages/providers`, enforced in CI via `eslint-plugin-boundaries`.
3. **Deterministic Fake Mode (`PROVIDERS_MODE=fake`):** Every port provides an in-memory deterministic Fake adapter tested against the shared provider contract suite so builds, typechecks, unit tests, and E2E flows run with zero external keys.
4. **Next.js 16 Conventions:** Uses `apps/web/proxy.ts` (replacing deprecated `middleware.ts` in Next.js 16) for route gating and `<Suspense>` boundaries for `cacheComponents: true` compatibility.
