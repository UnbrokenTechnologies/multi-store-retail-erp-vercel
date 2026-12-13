# Original Project Audit (Read-Only Inspection)

**Original Directory (Strictly Read-Only)**: `D:\multi-store-retail-erp`  
**Baseline Snapshot**: 319 tracked non-generated files SHA-256 hashed prior to copying; 314 clean files copied (excluding `.env` secrets and `.tsbuildinfo`).

---

## 1. Monorepo Inventory

### Applications (6 original -> 7 with `apps/jobs` in new project)
1. `apps/retail-pos` (Next.js App Router, port `3000`): 100% `'use client'` SPA workspace (`billing`, `customers`, `invoices`, `returns`, `cash-register`, `reports`). Has `public/manifest.json` and `src/lib/indexeddb-offline.ts` (`RETAIL_ERP_IDB_BACKUP_V2`, WebCrypto AES-GCM + PBKDF2). **Gap identified**: No `public/sw.js` service worker existed in the original project.
2. `apps/back-office` (Next.js App Router, port `3001`): 100% `'use client'` SPA (`catalog`, `suppliers`, `purchases`, `inventory`, `transfers`, `promotions`, `reports`).
3. `apps/stock-audit` (Next.js App Router, port `3002`): 100% `'use client'` SPA (`sessions`, `counting`, `approvals`, `reports`).
4. `apps/company-admin` (Next.js App Router, port `3003`): 100% `'use client'` SPA (`dashboard`, `company`, `stores`, `warehouses`, `employees`, `attendance`, `payroll`, `rbac`, `payments`, `reports`, `backup-recovery` with 15 submodules + 12-step Recovery Wizard). **Gap identified**: Lacked a unified Free-Tier Quota & Resource Monitoring view across Supabase/R2/Workers/GitHub Actions.
5. `apps/api` (NestJS 11 + Express, port `4000`): 38 business & platform modules under `/api/v1` with Swagger at `/api/docs`. **Gaps identified for serverless**:
   - `main.ts` only called `app.listen(...)` without a cached serverless Express handler (`serverless.ts`) or `rawBody: true`.
   - `BackupService.onModuleInit()` started an in-process `setInterval(..., 60_000)`.
   - `BackupService` implemented `local_encrypted` and `supabase_private` storage, leaving `s3_compatible` (Cloudflare R2 / S3) unimplemented.
   - `WebhooksController` computed `JSON.stringify(body)` instead of reading HTTP `req.rawBody`.
   - `ReportsController` only supported synchronous responses without durable async report jobs.
   - `Apps/api` lacked external cron endpoints (`/api/v1/internal/cron/*`) and durable PostgreSQL job queue (`durable_jobs`).
6. `apps/pos-desktop` (Electron 35.7.5 + `node:sqlite` + `electron-builder` NSIS):
   - Uses `VACUUM INTO` `.posbak` AES-256-GCM encrypted local SQLite backups, `offline_catalog`, `offline_outbox`, `offline_session`, `sync_epoch_state`, `local_backups`, strict CSP, `contextIsolation: true`, `sandbox: true`.
   - **Gaps identified**: No `electron-updater` IPC handlers yet (`get-update-readiness` existed without `check-for-updates` / `install-update-when-idle`), and hardware USB/Serial spooling + physical EDC terminal integration are software-stubbed (`requiresPhysicalDeviceTesting: true`).

### Shared Packages (18 original)
- Engines: `@multi-store-retail-erp/audit-engine`, `backup-engine`, `billing-engine`, `inventory-engine`, `payment-engine`, `payroll-engine`, `promotion-engine`, `purchase-engine`, `recovery-engine`, `report-engine`, `sync-engine`, `tax-engine`.
- Core: `@multi-store-retail-erp/auth`, `config`, `database`, `hardware`, `rbac`, `types`, `ui`, `utils`, `validation`.
- **Serverless finding**: `@multi-store-retail-erp/database` (`clients.ts`) hardcoded `new Pool({ connectionString, max: 20 })` without serverless pool bounds or SSL defaults; `@multi-store-retail-erp/hardware` is pure TypeScript (no native Electron bindings), so it does not taint backend bundles.

### Database Migrations & Supabase Edge Functions
- `supabase/migrations/0001` through `0014` (`0012_single_company_erp.sql`, `0013_hr_payroll_attendance.sql`, `0014_backup_recovery_system.sql`).
- Note from `docs/IMPLEMENTATION_STATUS.md`: Migrations `0012`–`0014` are authored in repo and **not yet applied** to production Supabase (`qmmdnvicntoeuqgtsajp`). `BackupService` & `RecoveryService` use `settings` JSONB buckets as runtime persistence so they operate cleanly either way.
- `supabase/functions/health/index.ts` was the only Edge Function in the original project.

---

## 2. Implemented vs. Incomplete vs. Mock Status

| Area | Original Project Actual Status | Notes |
|---|---|---|
| Single-Company Auth, Employee RBAC & Store Isolation | Implemented | Supabase Auth JWT + `JwtAuthGuard` + `PermissionsGuard` + `resolveLocationAccess` |
| Company Admin, Stores, Warehouses, Employees, HR/Payroll | Implemented | Real DB + `settings` payroll runs/leaves/advances |
| Back Office (Products, Suppliers, PO/GRN, Transfers, Promotions) | Implemented | 10-status transfer workflow, store pricing overrides |
| Retail POS (Billing, GST, Returns, Exchanges, Cash Register) | Implemented | Minor-unit INR GST, FY invoice sequencing, 58mm/80mm/A4 print |
| Stock Audit (Blind/Guided, Variance, Dual Control) | Implemented | `audit-engine` + separation-of-duties approval |
| Payment Engine (7 Adapters: Razorpay, PhonePe, Paytm, PineLabs, Worldline, Cashfree, BharatPe) | Implemented in `MOCK` mode | Real HMAC webhook verification; `LIVE` provider APIs/hardware require merchant credentials & physical terminals |
| Backup & Recovery (AES-256-GCM, IST Scheduler, Date Rollback, Epoch Bump, Maintenance Mode) | Implemented (In-process scheduler + local/Supabase bucket) | `s3_compatible` (R2/S3) & serverless cron/durable job queue added in new project |
| Desktop POS (`apps/pos-desktop`) | Implemented (`VACUUM INTO`, SQLite WAL, NSIS EXE) | Physical USB/Serial printer, drawer, scale & `electron-updater` release hosting require physical devices / release repo |
| Retail POS Web PWA | Partial (manifest + IndexedDB only) | Service Worker (`sw.js`) added in new project |
| Free-Tier Quota Monitoring | Incomplete (Backup storage quota only) | Added `QuotasModule` + `Free Quotas & Usage` UI in new project |
