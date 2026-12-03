# ADR 0002: Phase 4 Calendar, Idempotent `bundle.social` Publishing, and LinkedIn Analytics

## Status
Accepted (Phase 4)

## Context
Phase 4 brings the LinkedIn publishing loop online across `/calendar`, `/posts` shared modals, Trigger.dev background tasks, `/api/webhooks/bundle-social`, and `/analytics` Tab 1 while maintaining zero vendor SDK leakage outside `packages/providers` and strict protection against accidental or duplicate publishing.

## Decisions
1. **Unified Post & Calendar Source of Truth (`packages/db/src/posts-store.ts`):** Calendar events map directly onto workspace post records (`calendarDateIso`, `calendarTimeLabel`, `calendarHour`, `scheduledForIso`), keeping `/posts`, `/calendar` (Month, Week, Day, Agenda, Status, List), and `/analytics` synchronized in real time.
2. **Inert `planned` Slot Isolation:** `runPublishScheduledPostWorkflow` hard-skips `planned` and `draft` statuses before touching `SocialPublisherPort`, guaranteeing safe idea planning on the calendar.
3. **DST-Aware IANA Timezone Scheduling:** Workspaces persist IANA timezone identifiers (e.g. `Asia/Kolkata`, `America/New_York`); `buildScheduledUtcIso` resolves local calendar dates and times into exact UTC timestamps across DST boundaries.
4. **Future Delay Guard in `FakeJobQueueAdapter`:** Enqueued jobs with `delayUntil` in the future remain queued rather than executing immediately on the microtask queue, preserving realistic `scheduled` status until `Publish Now`, due time, or `cron.publish-sweeper` (`> 2 min` overdue) fires.
5. **Webhook Signature & State Reconciliation:** `/api/webhooks/bundle-social` enforces constant-time HMAC/secret verification and Zod payload validation before reconciling `post.published`, `post.failed`, and `comment.created` through `transitionPostStatus`.
