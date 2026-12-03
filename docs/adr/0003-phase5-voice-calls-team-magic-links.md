# ADR 0003: Phase 5 Voice Capture, US TCPA Daily AI Calls, 1-to-N Team Posts & Hashed Public Magic Links

## Status
Accepted (Phase 5)

## Context
Phase 5 activates the full spoken capture and team amplification loop across `apps/voice-agent`, `/voice`, `/team`, LiveKit webhooks, Deepgram Nova-3 transcription, Cloudflare R2 storage, Resend transactional email, and the three zero-login magic-link flows (`/v/[token]`, `/r/[token]`, `/p/[token]`).

## Decisions
1. **Zero-SDK Live Providers (`packages/providers/src/live-phase5.ts`):** LiveKit HS256 JWT signing + Twirp US SIP participant dispatch, Cloudflare R2 AWS SigV4 presigned `PUT`/`GET` + object `DELETE`, Deepgram `Nova-3` async transcription, and Resend transactional emails are implemented strictly inside `packages/providers` using native `fetch` and Node `crypto` with `withTimeoutAndRetry` and `classifyHttpStatus`.
2. **US TCPA Hard Gate & Immediate Spoken Opt-Out (`apps/voice-agent` + `packages/core`):** Outbound phone calls enforce US `+1` E.164 numbers, a 10-second spoken 4-digit OTP verification (`phone_verifications`), unrevoked `call_consents`, local calling hours strictly within `08:00–21:00` in the workspace IANA timezone, and max 2 missed-call retries (`missed_today` thereafter). Every call opens with explicit AI Ghostwriter identification and immediately revokes consent if the user says `"stop calling"`, `"do not call"`, or `"unsubscribe"`.
3. **SHA-256 Public Magic-Link Storage (`packages/db/src/voice-team-store.ts`):** High-entropy URL tokens for `/v/[token]`, `/r/[token]`, and `/p/[token]` are indexed exclusively by SHA-256 `token_hash` with TTL enforcement and single-use locking on executive voice uploads.
4. **Safe 15-Minute Post-Call Cancel Window (`/p/[token]`):** When `publishMode = "email_preview_15m"` is selected, post-call autopilot emails a `/p/[token]` preview link via Resend and delays `publish.schedule-post` by at least 15 minutes; clicking Cancel transitions the post back to inert `draft` (bumping `version`), guaranteeing the queued publish job safely skips it.
5. **30-Day Raw Audio Retention Purge (`cron.audio-retention-purge`):** Raw voice recordings in Cloudflare R2 (`workspaces/*/voice/*`) are deleted after 30 days while keeping clean text transcripts and extracted post drafts intact.
