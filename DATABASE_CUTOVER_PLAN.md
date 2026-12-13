# Database Cutover Plan (Staging -> Protected Production `qmmdnvicntoeuqgtsajp`)

1. **Pre-Cutover Verification (Isolated Staging Project)**:
   - Apply additive migrations `0012_single_company_erp.sql`, `0013_hr_payroll_attendance.sql`, `0014_backup_recovery_system.sql`, and `0015_serverless_durable_jobs_and_quotas.sql`.
   - Verify RLS policies, single-company binding (`APP_COMPANY_ID`, `APP_INTERNAL_TENANT_ID`), and `npm run test:supabase`.
2. **Pre-Migration Safety Backup (Mandatory)**:
   - Execute a verified `pg_dump` + encrypted `.erpbak` snapshot of `qmmdnvicntoeuqgtsajp` before running any additive SQL.
3. **Explicit Approval Gate**:
   - Do not execute `0012`–`0015` on `qmmdnvicntoeuqgtsajp` until administrator reviews and approves the SQL diff.
4. **Prevent Duplicate Schedulers During Cutover**:
   - Keep `DISABLE_IN_PROCESS_SCHEDULER=true` on the old project or stop old scheduled jobs **before** enabling the single authoritative production scheduler (Mode B Task Scheduler OR Cloudflare Worker Cron OR Vercel Cron) against `qmmdnvicntoeuqgtsajp`.
5. **Post-Cutover Smoke Check**:
   - Verify `/api/v1/health`, `/api/v1/quotas/summary`, login, POS billing, and one manual verified backup.
