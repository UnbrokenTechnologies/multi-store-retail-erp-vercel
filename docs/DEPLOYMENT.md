# Deployment, Backup & Recovery Guide

## 1. Deployment Topology
- **Next.js Frontends (`retail-pos`, `back-office`, `stock-audit`, `company-admin`)**: Deploy independently to Node/Docker containers or behind an Nginx/Cloudflare reverse proxy mapped to internal subdomains (`pos.`, `office.`, `audit.`, `admin.`).
- **NestJS API (`apps/api`)**: Deploy as a stateless container (`node dist/main.js`) with `NODE_ENV=production`, strict `CORS_ORIGINS`, TLS termination, `APP_COMPANY_ID` + `APP_INTERNAL_TENANT_ID`, and secret manager injection for `SUPABASE_SECRET_KEY` and payment gateway secrets.
- **Database (`Supabase PostgreSQL`)**:
  - Migrations `0001`–`0011` are already applied on `qmmdnvicntoeuqgtsajp`.
  - Review `supabase/migrations/0012_single_company_erp.sql` on staging before applying to production (`npx supabase db push`).

## 2. Backup & Recovery Policy
- **Automated Daily Backups**: Enable Supabase Point-in-Time Recovery (PITR) and daily `pg_dump` logical backups before any migration.
- **Pre-Migration Checklist**:
  1. Take a snapshot / backup of production PostgreSQL.
  2. Test `0012_single_company_erp.sql` on a disposable staging database.
  3. Run `npx supabase db push --dry-run` before applying.
- **Offline Terminal Recovery**:
  - Electron SQLite (`pos-offline.sqlite`) and browser IndexedDB store un-synced outbox events using idempotent `eventKey`s.
  - Re-syncing after crash or network restoration replays queued events safely without duplicating posted invoices or stock deductions.
