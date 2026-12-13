# Multi-Store Retail ERP — Zero-Subscription Hybrid & Vercel-Compatible Edition

**Directory**: `D:\multi-store-retail-erp-vercel`  
**Project Name**: `multi-store-retail-erp-vercel`  
**Internal Workspace Namespace**: `@multi-store-retail-erp/*`  
**Target Mandatory Monthly Cloud Cost**: **₹0/month** (Zero Subscription Hybrid Architecture with Optional Vercel Hobby Testing Configs)

---

## Deployment Modes (100% Feature Parity, Zero Feature Loss)

### Mode A — Zero-Subscription Free Cloud Mode (₹0/month)
- **Web Frontends (`retail-pos`, `back-office`, `stock-audit`, `company-admin`)**: Static App Router exports (`NEXT_OUTPUT_MODE=export`) hosted on **Cloudflare Pages Free** (unlimited static bandwidth, commercial use permitted, 0 ms Worker CPU).
- **Database, Auth & Realtime**: **Supabase Free** (500 MB PostgreSQL, 1 GB File Storage, 5 GB egress, `pg_cron` + `pg_net`, Supabase Auth & Realtime).
- **Edge Gateway & Edge Functions**: **Cloudflare Workers Free** (`workers/erp-edge-gateway`, 100k req/day, <=10 ms CPU) + **Supabase Edge Functions** (`supabase/functions/*`, 500k invocations/mo).
- **Off-Site Encrypted Backups**: **Cloudflare R2 Free** (10 GB/mo storage, $0 egress) via built-in SigV4 client (`s3_compatible`) or private Supabase bucket (`supabase_private`).
- **Offline POS**: Windows Electron POS (`apps/pos-desktop`, SQLite) + Retail POS Web PWA (`apps/retail-pos`, IndexedDB + Service Worker `sw.js`).

### Mode B — Zero-Subscription Free Cloud + Local Office Server Mode (₹0/month)
- **Web Frontends**: Cloudflare Pages Free (or served locally).
- **Central NestJS API & Durable Workers (`apps/api`, `apps/jobs`)**: Existing Windows/Linux office computer running `apps/api` + `apps/jobs` with auto-start on boot (`scripts/windows/register-local-server.ps1`), Windows Task Scheduler daily backup (`scripts/windows/register-backup-task.ps1`), full `pg_dump` / `pg_restore`, large report exports, and zero serverless CPU/timeout caps.
- **Secure Remote Store Access**: **Cloudflare Tunnel (`cloudflared`)** HTTPS outbound tunnel — PostgreSQL and internal admin ports are never exposed directly to the public internet.

### Optional Mode C — Vercel Hobby Testing Mode (Non-Commercial Testing Only)
- Independent `vercel.json` configurations are included for `apps/retail-pos`, `apps/back-office`, `apps/stock-audit`, `apps/company-admin`, and `apps/api` (Fluid Compute + Vercel Functions + Vercel Cron).
- **Important**: Per Vercel's Terms of Service, Vercel Hobby is strictly for personal/non-commercial testing. Commercial store production usage must use Mode A/Mode B (₹0/month) or an approved Vercel Pro plan.

---

## Applications & Local Development Ports

| App / Service | Directory | Default Port | Alternate Isolated Port | Purpose |
|---|---|---|---|---|
| Retail POS (Web + PWA) | `apps/retail-pos` | `3000` | `3100` | 3-panel touchscreen billing, GST, split payments, IndexedDB offline + SW |
| Back Office | `apps/back-office` | `3001` | `3101` | Catalog, suppliers, POs/GRNs, stock transfers, promotions |
| Stock Audit | `apps/stock-audit` | `3002` | `3102` | Blind/guided counts, variance review, dual-control approvals |
| Company Admin | `apps/company-admin` | `3003` | `3103` | Single company profile, stores, HR/payroll, RBAC, Backup/Recovery & Free Quotas |
| NestJS Central API | `apps/api` | `4000` | `4100` | REST API (`/api/v1`), Swagger (`/api/docs`), internal cron (`/api/v1/internal/cron/*`) |
| Durable Jobs Worker | `apps/jobs` | — | — | Mode B durable PostgreSQL queue & IST scheduler runner |
| Desktop POS | `apps/pos-desktop` | — | — | Isolated Electron POS (`com.retailerp.posdesktop.verceltest` / `Retail ERP POS Test`) |
| Edge Gateway | `workers/erp-edge-gateway` | — | — | Cloudflare Worker Free proxy & IST cron trigger |

---

## Local Development Commands

```bash
# 1. Install dependencies
npm install

# 2. Check environment configuration
npm run env:check

# 3. Verify deployment readiness
npm run verify:readiness

# 4. Run typecheck, lint, and tests
npm run typecheck
npm run lint
npm run test

# 5. Start all web apps + API locally
npm run dev

# 6. Start individual services
npm run dev:api
npm run dev:jobs
npm run dev:pos
npm run dev:back-office
npm run dev:stock-audit
npm run dev:company-admin
npm run dev:desktop

# 7. Build all workspaces (standard Next.js + NestJS + packages)
npm run build

# 8. Build Cloudflare Pages static exports for all 4 web apps
npm run build:pages

# 9. Build isolated Windows POS Desktop EXE installer
npm run build:windows
```

---

## Key Documentation Index

- Audit & Parity: [ORIGINAL_PROJECT_AUDIT.md](file:///D:/multi-store-retail-erp-vercel/ORIGINAL_PROJECT_AUDIT.md), [FEATURE_PARITY_MATRIX.md](file:///D:/multi-store-retail-erp-vercel/FEATURE_PARITY_MATRIX.md), [VERCEL_MIGRATION_PLAN.md](file:///D:/multi-store-retail-erp-vercel/VERCEL_MIGRATION_PLAN.md)
- Architecture & Deployment: [VERCEL_ARCHITECTURE.md](file:///D:/multi-store-retail-erp-vercel/VERCEL_ARCHITECTURE.md), [VERCEL_DEPLOYMENT_GUIDE.md](file:///D:/multi-store-retail-erp-vercel/VERCEL_DEPLOYMENT_GUIDE.md), [VERCEL_BEGINNER_SETUP.md](file:///D:/multi-store-retail-erp-vercel/VERCEL_BEGINNER_SETUP.md), [VERCEL_ENVIRONMENT_VARIABLES.md](file:///D:/multi-store-retail-erp-vercel/VERCEL_ENVIRONMENT_VARIABLES.md)
- Serverless Jobs & Cron: [VERCEL_CRON_SETUP.md](file:///D:/multi-store-retail-erp-vercel/VERCEL_CRON_SETUP.md), [VERCEL_WORKFLOWS.md](file:///D:/multi-store-retail-erp-vercel/VERCEL_WORKFLOWS.md), [SERVERLESS_JOB_ARCHITECTURE.md](file:///D:/multi-store-retail-erp-vercel/SERVERLESS_JOB_ARCHITECTURE.md)
- Database & DR: [SUPABASE_CONFIGURATION.md](file:///D:/multi-store-retail-erp-vercel/SUPABASE_CONFIGURATION.md), [DATABASE_CUTOVER_PLAN.md](file:///D:/multi-store-retail-erp-vercel/DATABASE_CUTOVER_PLAN.md), [BACKUP_SYSTEM.md](file:///D:/multi-store-retail-erp-vercel/BACKUP_SYSTEM.md), [RESTORE_SYSTEM.md](file:///D:/multi-store-retail-erp-vercel/RESTORE_SYSTEM.md), [DISASTER_RECOVERY.md](file:///D:/multi-store-retail-erp-vercel/DISASTER_RECOVERY.md)
- Offline, Sync, Desktop & Payments: [OFFLINE_STORAGE.md](file:///D:/multi-store-retail-erp-vercel/OFFLINE_STORAGE.md), [SYNC_ENGINE.md](file:///D:/multi-store-retail-erp-vercel/SYNC_ENGINE.md), [POS_BUILD.md](file:///D:/multi-store-retail-erp-vercel/POS_BUILD.md), [AUTO_UPDATE.md](file:///D:/multi-store-retail-erp-vercel/AUTO_UPDATE.md), [PAYMENT_INTEGRATION.md](file:///D:/multi-store-retail-erp-vercel/PAYMENT_INTEGRATION.md), [SECURITY_GUIDE.md](file:///D:/multi-store-retail-erp-vercel/SECURITY_GUIDE.md)
- Reports & Blockers: [TEST_REPORT.md](file:///D:/multi-store-retail-erp-vercel/TEST_REPORT.md), [ORIGINAL_PROJECT_INTEGRITY_REPORT.md](file:///D:/multi-store-retail-erp-vercel/ORIGINAL_PROJECT_INTEGRITY_REPORT.md), [PRODUCTION_BLOCKERS.md](file:///D:/multi-store-retail-erp-vercel/PRODUCTION_BLOCKERS.md)
