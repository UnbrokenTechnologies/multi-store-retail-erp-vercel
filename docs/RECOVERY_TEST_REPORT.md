# Enterprise Backup, Restore & Disaster Recovery Test Report (`RECOVERY_TEST_REPORT.md`)

**Project**: Single Company, Multi-Store Retail ERP Software (`D:\multi-store-retail-erp`)  
**Supabase Reference**: `qmmdnvicntoeuqgtsajp` (`https://qmmdnvicntoeuqgtsajp.supabase.co`)  
**Verification Environment**: Windows (`NODE_ENV=development` / isolated staging memory+tempfs DR drill + Chromium Playwright E2E + Windows NSIS Packaging)

---

## 1. Automated Build, Static Analysis & Test Matrix

| Check Command | Scope | Observed Result |
|---|---|---|
| `npm run test:supabase` | Live Supabase REST connectivity (`tenants`, `companies`, `stores`, `registers`, `products`, `employees`) | **Passed** (`1`, `1`, `1`, `1`, `2`, `6` rows respectively) |
| `npx turbo run build --concurrency=2` | All **27** monorepo workspaces (`4` Next.js web apps, NestJS `api`, `pos-desktop`, `21` shared packages) | **Passed** (`27/27` successful) |
| `npm run typecheck` | All monorepo TypeScript projects | **Passed** |
| `npm run lint` | ESLint across all `48` workspace tasks | **Passed** (`48/48` successful) |
| `npm test` (`turbo run test`) | `@multi-store-retail-erp/api` Jest suite (`PermissionsGuard`) | **Passed** (`1` suite, `2/2` tests) |
| `npm test` (`vitest run`) | Unit, integration, and security suites (`8` files) | **Passed** (`8/8` files, `38/38` tests) |
| `npm run test:e2e` | Chromium Playwright browser + live NestJS API (`apps` 3100–3103, API 4100) | **Passed** (`5/5` E2E specs in `24.8s`) |
| `npm run build:windows` | Electron Builder (`electron-builder --win` x64 NSIS) | **Passed** (`Retail ERP POS Setup 1.0.0.exe` built) |

---

## 2. Backup & Recovery Unit / Integration / Security Test Coverage

- [`tests/unit/backup-recovery.test.ts`](file:///D:/multi-store-retail-erp/tests/unit/backup-recovery.test.ts) (`7/7` passed):
  - `gzip` + `AES-256-GCM` packaging (`RETAIL_ERP_BACKUP_V1`), dual `SHA-256` verification, wrong-key rejection, and tampered-ciphertext rejection.
  - `Asia/Kolkata` (`UTC+05:30`) schedule evaluation (`00:00` daily, Sunday weekly, month-end, March 31 FY-end, and `>90m` missed schedule detection).
  - Retention enforcement (`30d` daily expiration vs `>= 90d` `pre_restore`, `fy_end`, and `legalHold` protection).
  - HMAC-SHA256 short-lived signed download token verification (`backupId` + `employeeId` + expiry).
  - IST business-date conversion (`2026-12-12` IST `2026-12-11T18:30:00.000Z .. 2026-12-12T18:29:59.999Z` targeting closing baseline `2026-12-11`).
  - Recovery impact analysis preserving subsequent valid invoices, flagging electronic/UPI manual settlement warnings, blocking unapproved cross-store transfers, self-approval dual-control blocking, stale `planHash` rejection, and negative-stock invariant failure detection.
  - Recovery epoch & sync generation validation quarantining stale-epoch or maintenance-locked offline POS events without deletion.
- [`tests/integration/sqlite-backup.test.ts`](file:///D:/multi-store-retail-erp/tests/integration/sqlite-backup.test.ts) (`1/1` passed):
  - Real `node:sqlite` WAL database inside `Retail ERP POS/` directory layout (`database/`, `backups/`, `logs/`, `config/`, `receipts/`).
  - Atomic `VACUUM INTO` snapshot + `PRAGMA integrity_check === 'ok'` + `AES-256-GCM` `.posbak` encryption.
  - Restoring prior catalog snapshot while creating mandatory `pre_restore` safety backup and preserving queued unsynchronized `offline_outbox` invoices intact (`preservedPendingInvoices: 1`).
  - Rejecting tampered `.posbak` bytes.
- [`tests/security/rbac.test.ts`](file:///D:/multi-store-retail-erp/tests/security/rbac.test.ts) (`5/5` passed):
  - Single-company scope isolation, Store/Register isolation, and role isolation across `Cashier`, `Store Manager`, and `Company Administrator` for `backup.download`, `backup.create`, `recovery.store`, `recovery.full_database`, `recovery.preview`, and `maintenance.manage`.

---

## 3. Executed Live API OpenAPI & Isolated Recovery Lifecycle Drill

Executed via isolated Node harness booting compiled [`apps/api/dist/main.js`](file:///D:/multi-store-retail-erp/apps/api/dist/main.js) and invoking compiled `BackupService`, `RecoveryService`, `MaintenanceService`, and `InventoryService`:

1. **Live API Swagger & Security Verification**:
   - `GET /api/v1/health` returned `200` (`status: "ok"`).
   - `GET /api/docs-json` exposed `134` OpenAPI paths including all `18` DR routes (`/api/v1/backups/*`, `/api/v1/backup-settings`, `/api/v1/recovery/*`, `/api/v1/maintenance/status`).
   - Unauthenticated `GET /api/v1/backups`, `GET /api/v1/recovery/restore-points`, and `GET /api/v1/maintenance/status` all returned `401 Unauthorized`.
2. **Measured Backup & Smart Date Rollback Lifecycle Drill**:
   - Manual encrypted backup creation duration: **`17 ms`** (`3,011` encrypted bytes).
   - Artifact `SHA-256` & `AES-256-GCM` verification: **`true`**; tampered envelope verification rejected (**`false`**); signed HMAC download link issued.
   - Smart Date Rollback (`2026-12-12` IST) execution duration: **`18 ms`** (including mandatory verified `pre_restore` safety backup prior to mutation).
   - Stock balance restoration: `7` -> `9` (`+2` units restored for rolled-back `inv-12`); post-rollback invariant check **`valid: true`** (zero negative stock).
   - Invoice integrity: `inv-12` transitioned to `reversed` with Credit Note issued (`1` credit note created, original invoice number preserved); subsequent valid `2026-12-13` invoice `inv-13` remained untouched (`status: "paid"`).
   - Sync protection: Open offline `sync_events` item moved cleanly to `dr.sync_quarantine` (`quarantinedEventsCount: 1`); recovery epoch transitioned `1 -> 2`.
   - Undo Recovery: Restored `inv-12` status back to `paid`, restored stock `9 -> 7`, created another `pre_restore` safety backup, and bumped recovery epoch `2 -> 3`.

---

## 4. Remaining Production Prerequisites / Blockers

1. **Pending SQL Migration Execution**: [`0014_backup_recovery_system.sql`](file:///D:/multi-store-retail-erp/supabase/migrations/0014_backup_recovery_system.sql) (alongside `0012` / `0013`) has not been executed against live Supabase (`qmmdnvicntoeuqgtsajp`), pending explicit user/admin approval.
2. **External Storage & Key Secrets**: `.env` currently does not configure `DATABASE_URL`, a dedicated `BACKUP_ENCRYPTION_KEY`, `BACKUP_S3_*`, `SUPABASE_ACCESS_TOKEN`, or a private Supabase storage bucket (`0` buckets exist). Configure these secrets before enabling automated cloud off-site storage or `pg_dump` physical snapshots in production.
3. **Managed Supabase PITR**: Project `qmmdnvicntoeuqgtsajp` does not currently expose automated PITR API endpoints (`pitrAvailable: false`). Upgrade to Supabase Pro + PITR add-on and set `SUPABASE_ACCESS_TOKEN` to enable WAL point-in-time recovery.
4. **Live Gateway Refunds**: Payment adapters run in `PAYMENT_MODE=MOCK`; external electronic refunds remain operator/provider-verified actions rather than automatic DB-rollback side effects.
