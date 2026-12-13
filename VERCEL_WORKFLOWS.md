# Durable Workflows & Resumable Execution (`VERCEL_WORKFLOWS.md`)

Instead of relying on paid workflow plans or in-memory `setInterval`/`waitUntil`, multi-step workflows (scheduled backups, verification, retention, async reports, payment reconciliation, stale device checks, and multi-step date-wise recovery) run on a **PostgreSQL-backed durable state machine** (`supabase/migrations/0015_serverless_durable_jobs_and_quotas.sql` + `apps/api/src/modules/jobs/jobs.service.ts` + `apps/jobs/src/worker.ts`).

- **Optional Vercel Workflows**: If deploying commercially on Vercel Pro with Vercel Workflows enabled, `JobsService.enqueueJob` / `processDueJobs` can be invoked step-by-step without changing any API contracts.
- **Zero-Subscription Default**: Every step persists `status`, `progress_percent`, `checkpoint`, `attempt_count`, `lease_expires_at`, and `idempotency_key` in PostgreSQL so interrupted executions resume cleanly after function termination or server restart.
