# ADR 0004: Phase 6 Remote MCP Server (OAuth 2.1 PKCE), Stripe Usage Caps & Visual/E2E Hardening

## Status
Accepted (Phase 6 — Launch Ready)

## Context
Phase 6 completes the Phase 1 production blueprint across the free Remote MCP endpoint (`https://mcp.brandtopost.com/mcp` → `/api/mcp`), OAuth 2.1 PKCE Dynamic Client Registration, Stripe subscription billing + `usage_ledger` hard caps, `/inspiration` outlier discovery, the 40-case `VisualSpec` regression suite, and Playwright end-to-end verification.

## Decisions
1. **OAuth 2.1 + PKCE (`S256`) & Hashed Token Storage (`packages/db/src/schema.ts` + `phase6-store.ts`):** MCP clients discover metadata via `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource`, self-register at `/api/oauth/register`, obtain single-use `S256` authorization codes at `/api/oauth/authorize`, and redeem/rotate SHA-256 hashed Bearer tokens at `/api/oauth/token`.
2. **3-Tier MCP Tool Guardrails (`packages/core/src/mcp/workflows.ts`):** All 9 MCP tools declare explicit `readOnlyHint` and `destructiveHint` annotations. Destructive/live actions (`schedule_or_publish_post`, `delete_post_draft`) hard-reject calls with `CONFIRMATION_REQUIRED` unless `confirmed: true` is explicitly supplied after human approval, and every mutation appends an `mcp:<clientId>` entry to `audit_log`.
3. **Zero-SDK Stripe Adapter & Graceful `usage_ledger` Hard Caps (`packages/providers/src/live-phase6.ts` + `packages/core/src/billing/workflows.ts`):** Stripe Checkout, Customer Portal, and replay-safe (`300s` window) constant-time `Stripe-Signature` (`t=...,v1=...`) verification live strictly inside `packages/providers`. Monthly `usage_ledger` hard caps (`5` Free / `20` Pro / `100` Team visuals; `10m` / `60m` / `240m` US phone calls) never crash post drafting (Rule 9) — over-cap visuals degrade cleanly to `degraded_text_only` until upgraded.
4. **40-Case Deterministic `VisualSpec` Regression & Playwright E2E:** 40 golden `VisualSpec` fixtures validate elastic font clamping, luminance contrast flipping, Bottom Editorial Paper Band fallbacks, and multi-slide PDF splitting alongside full-stack Playwright E2E tests under `PROVIDERS_MODE=fake`.
