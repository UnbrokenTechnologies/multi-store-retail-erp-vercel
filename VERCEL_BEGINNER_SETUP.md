# Beginner-Friendly Step-by-Step Setup Guide

1. **Create Free Accounts (No Credit Card Required for Mode A/B)**:
   - GitHub Free account -> push `multi-store-retail-erp-vercel` repository.
   - Supabase Free project (for staging/dev testing; keep `qmmdnvicntoeuqgtsajp` untouched).
   - Cloudflare Free account (Cloudflare Pages + Cloudflare R2 10 GB free backup bucket + optional `cloudflared` tunnel).
2. **Apply Database Migrations on Your Dev/Staging Supabase Project**:
   - Run `supabase/migrations/0001` through `0015_serverless_durable_jobs_and_quotas.sql` in SQL Editor.
3. **Configure `.env` Locally**:
   - Copy `.env.example` to `.env` and fill your **dev/staging** Supabase keys, `APP_COMPANY_ID`, `APP_INTERNAL_TENANT_ID`, `CRON_SECRET` (32+ random chars), and `BACKUP_ENCRYPTION_KEY` (32+ random chars).
4. **Verify Locally**:
   ```bash
   npm install
   npm run env:check
   npm run verify:readiness
   npm run test
   npm run dev
   ```
5. **Deploy Frontends to Cloudflare Pages Free (₹0/mo)**:
   - Create 4 Pages projects pointing to `apps/retail-pos`, `apps/back-office`, `apps/stock-audit`, and `apps/company-admin` with `NEXT_OUTPUT_MODE=export`, output directory `out`.
6. **Start Local Server Mode B (or Deploy API to Vercel Hobby for Non-Commercial Testing)**:
   - On your office PC, run `scripts/windows/register-local-server.ps1` and `scripts/windows/register-backup-task.ps1` to keep the NestJS API, durable job worker, and 00:00 IST backups running automatically at ₹0/month.
