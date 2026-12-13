# Cron & Scheduled Jobs Setup (IST -> UTC)

**Business Timezone**: `Asia/Kolkata` (UTC+05:30, no DST)  
**Daily Backup Target**: `00:00 IST` = **`30 18 * * *` UTC**

## Supported Authoritative Schedulers (Never Run Duplicate Production Schedulers)
1. **Mode B (Local Server / Windows Task Scheduler)**: `scripts/windows/register-backup-task.ps1` runs `apps/jobs/dist/worker.js --once` at `00:00` local IST, or continuous `apps/jobs` worker every 30s.
2. **Mode A (Cloudflare Workers Free Cron)**: `workers/erp-edge-gateway/wrangler.toml` triggers `30 18 * * *` and `0 19 * * *` UTC with `Authorization: Bearer $CRON_SECRET`.
3. **Mode A (Supabase `pg_cron` + `pg_net`)**: `pg_cron` schedules `cron-dispatcher` Edge Function or `claim_durable_jobs`.
4. **Optional Vercel Hobby Cron (`apps/api/vercel.json`)**:
   - `/api/v1/internal/cron/daily-backup` -> `30 18 * * *`
   - `/api/v1/internal/cron/reconcile-and-retry` -> `0 19 * * *`
   - *(Note: Vercel Hobby restricts cron expressions to once-per-day frequency).*

## Security & Deduplication
- All `/api/v1/internal/cron/:cronName` endpoints verify `CRON_SECRET` via `timingSafeEqual` and reject `VERCEL_ENV === 'preview'`.
- `JobsService.triggerCronSchedule` records `cronName:YYYY-MM-DD` (IST date) in `cron_executions` / `dr.cron_executions` and enqueues idempotent durable jobs (`cron:daily:YYYY-MM-DD`) so duplicate triggers never create duplicate backups.
- Missed schedules (>90 min past `00:00 IST`) emit a `backup.missed` notification and automatically run catch-up via `/api/v1/internal/cron/tick`.
