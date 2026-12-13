# Feature Parity Matrix — Original vs. New Project

**Target**: Removed features = 0 | Disabled features = 0 | Unauthorized UI changes = 0

| Feature ID | Module | Feature Name | Original Location | New Runtime / Mode | Parity Status |
|---|---|---|---|---|---|
| F-01 | Auth & RBAC | Supabase JWT Auth, Employee Context, Role Matrix, Store Isolation | `apps/api/src/common/auth.guard.ts`, `packages/rbac` | Mode A/B/C (NestJS / Vercel / Local) | Preserved 100% |
| F-02 | Company Admin | Company Settings, Multi-GSTIN, Branding, Stores, Warehouses, Registers | `apps/company-admin`, `apps/api/src/modules/companies,stores,warehouses,registers` | CF Pages Free / Vercel Hobby / Local + NestJS | Preserved 100% |
| F-03 | HR & Payroll | Employees, KYC, Salary Structures, Attendance, Leaves, Advances, Payroll Runs | `apps/company-admin/src/features/employees,hr`, `apps/api/src/modules/hr` | CF Pages Free / Vercel Hobby / Local + NestJS | Preserved 100% |
| F-04 | Retail POS | Product Search, Barcode Scan, Cart, Discounts, Promotions, GST, Invoice Print | `apps/retail-pos`, `packages/billing-engine,tax-engine,promotion-engine` | CF Pages Free / Vercel Hobby / Local + NestJS | Preserved 100% |
| F-05 | Returns & Exchange | Sales Returns, Credit Notes, Exchanges, Loyalty & Store Credit | `apps/retail-pos/src/features/returns,customers`, `apps/api/src/modules/returns,exchanges,loyalty` | CF Pages Free / Vercel Hobby / Local + NestJS | Preserved 100% |
| F-06 | Cash Register | Cash Sessions, Movements, Day Closing, IndexedDB Backup/Restore | `apps/retail-pos/src/features/cash-register`, `apps/retail-pos/src/lib/indexeddb-offline.ts` | Browser IndexedDB + NestJS | Preserved 100% |
| F-07 | Back Office | Products, Variants, Barcodes, Categories, Brands, Suppliers, POs, GRNs, Transfers | `apps/back-office`, `apps/api/src/modules/products,purchases,inventory,stock-transfer` | CF Pages Free / Vercel Hobby / Local + NestJS | Preserved 100% |
| F-08 | Stock Audit | Audit Assignments, Blind Counting, Variance Detection, Dual-Control Approvals | `apps/stock-audit`, `apps/api/src/modules/stock-audit` | CF Pages Free / Vercel Hobby / Local + NestJS | Preserved 100% |
| F-09 | Payments & Webhooks | Cash, UPI Dynamic QR, Card/EDC, Split/Hybrid, 7 Adapters, Replay-Protected Webhooks | `apps/api/src/modules/payments,webhooks,refunds,reconciliation` | NestJS (`rawBody: true`) + Supabase Edge Function | Preserved + Raw Body Fix |
| F-10 | Reports & Exports | Dashboard, Sales, Stock, Audit, GST, Consolidated Company Reports (CSV/TSV/Print) | `apps/api/src/modules/reports/reports.module.ts`, `packages/report-engine` | Sync + Durable Async `/reports/jobs` | Preserved + Async Jobs |
| F-11 | Backup System | Daily/Weekly/Monthly/FY/Manual/Pre-Restore Encrypted Backups + Verification + Retention | `apps/api/src/modules/backup`, `packages/backup-engine` | Local Disk + Supabase Storage + **Cloudflare R2 / S3 SigV4** | Preserved + R2/S3 Added |
| F-12 | Smart Recovery | 12-12-2026 -> 11-12-2026 Date Rollback, Store/Tx Recovery, Dual Control, Undo, Maintenance | `apps/api/src/modules/recovery`, `packages/recovery-engine`, `MaintenanceService` | NestJS + Durable Jobs + DB Maintenance Lock | Preserved 100% |
| F-13 | Serverless Scheduler | IST 00:00 Cron, Deduplication, Missed Catch-up, Durable PG Queue + Leases + DLQ | `apps/api/src/modules/jobs`, `supabase/migrations/0015`, `workers/erp-edge-gateway` | Vercel Cron / CF Worker Cron / PG `pg_cron` / Mode B Worker | Upgraded for Serverless |
| F-14 | Offline Web PWA | App Shell Service Worker + IndexedDB Outbox + Safe Update Deferral | `apps/retail-pos/public/sw.js`, `apps/retail-pos/src/lib/indexeddb-offline.ts` | Browser PWA | Completed |
| F-15 | Desktop POS | Windows NSIS EXE, SQLite WAL, `VACUUM INTO` `.posbak`, Hardware IPC, Auto-Update | `apps/pos-desktop` (`com.retailerp.posdesktop.verceltest`) | Isolated Local Windows EXE + `electron-updater` | Preserved + Isolated + Updater |
| F-16 | Free Quota Monitor | Real Supabase DB 500MB + Backup Storage + 70/85/95% Alerts | `apps/api/src/modules/quotas`, `BackupRecoveryView` (`Free Quotas & Usage` tab) | NestJS + PostgreSQL `get_database_usage_stats` RPC | Completed |
