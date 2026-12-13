# Serverless & Durable Job Architecture (`SERVERLESS_JOB_ARCHITECTURE.md`)

## Audit of Original Process Assumptions
- Original `BackupService.onModuleInit` ran `setInterval(..., 60_000)`. In serverless mode (`VERCEL=1`, `SERVERLESS_MODE=true`, or `DISABLE_IN_PROCESS_SCHEDULER=true`), this timer is suppressed cleanly.
- No `WebSocket` servers exist inside `apps/api`; realtime updates use Supabase Realtime + polling fallback.

## PostgreSQL Durable Job Queue (`durable_jobs`)
1. **Atomic Claiming**: `claim_durable_jobs(p_tenant_id, p_worker_id, p_limit, p_lease_seconds)` uses `FOR UPDATE SKIP LOCKED` so concurrent workers/invocations never claim the same job.
2. **Lease Recovery**: If a serverless invocation crashes mid-job, `lease_expires_at < now()` automatically makes the job reclaimable on the next tick.
3. **Exponential Backoff & DLQ**: Failed jobs retry with `min(3600, 2^attempt * 30)` seconds delay up to `max_attempts`, then transition to `dead_letter` for operator review.
4. **Idempotency**: Enforced via `unique(tenant_id, idempotency_key)`.
5. **Fallback Compatibility**: When `0015_serverless_durable_jobs_and_quotas.sql` is not yet applied on a staging DB, `JobsService` falls back cleanly to `dr.durable_jobs` in `settings` with identical lease/backoff semantics.
