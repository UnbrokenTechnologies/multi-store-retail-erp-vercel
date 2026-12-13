# Enterprise Backup System Architecture (`BACKUP_SYSTEM.md`)

**Project**: Single Company, Multi-Store Retail ERP Software (`D:\multi-store-retail-erp`)  
**Supabase Project**: Retail ERP (`qmmdnvicntoeuqgtsajp`)

---

## 1. Architecture Overview

The central backup engine spans `@multi-store-retail-erp/backup-engine` (`packages/backup-engine/src/index.ts`), `BackupModule` (`apps/api/src/modules/backup/`), the Company Admin **Backup & Recovery** UI (`apps/company-admin/src/features/backup-recovery/`), and additive PostgreSQL schema [`0014_backup_recovery_system.sql`](file:///D:/multi-store-retail-erp/supabase/migrations/0014_backup_recovery_system.sql).

### Single-Company Guarantee
- All backups bind strictly to `SingleCompanyService` (`APP_COMPANY_ID` and `APP_INTERNAL_TENANT_ID`), enforced in backend guards and RLS policies.
- No multi-tenant SaaS export or subscription gating exists.

---

## 2. Backup Packaging & Integrity Verification

Implemented in [`packages/backup-engine/src/index.ts`](file:///D:/multi-store-retail-erp/packages/backup-engine/src/index.ts):
1. **Extraction**: Exports logical snapshots across `SNAPSHOT_TABLES` (organization, RBAC, catalog, inventory, purchasing, sales, payments, promotions, audits, sync, settings, activity logs) and optionally executes `pg_dump` when `DATABASE_URL` and local PostgreSQL client binaries exist.
2. **Compression**: Level-9 `gzip` (`gzipSync`).
3. **Authenticated Encryption**: `AES-256-GCM` with per-backup random 16-byte salt, HKDF-SHA256 derived 256-bit key (`info = "retail-erp-backup-v1"`), 12-byte IV, and 16-byte GCM authentication tag (`format: RETAIL_ERP_BACKUP_V1`).
4. **Dual Checksums**: Records both `plaintextSha256` and `ciphertextSha256` (`SHA-256`) alongside `tableCounts`, `schemaVersion` (`0014`), `appVersion`, and `nonDbManifest`.
5. **Independent Verification**: `POST /api/v1/backups/:id/verify` reads the artifact envelope, validates `ciphertextSha256`, derives the key from environment secret material (never stored inside backup bundles), decrypts via AES-256-GCM auth tag verification, decompresses gzip, verifies `plaintextSha256`, and records a `BackupVerificationRecord`.

---

## 3. Scheduler & Retention (`Asia/Kolkata`)

`BackupService` (`apps/api/src/modules/backup/backup.service.ts`) evaluates IST schedules every 60 seconds using `evaluateDueSchedulesIst`:

| Schedule Type | Trigger Rule (`Asia/Kolkata`) | Default Retention | Statutory Protection |
|---|---|---|---|
| `daily` | Daily at `00:00 IST` (representing preceding business day close) | `30 days` | Configurable (`min 7 days`) |
| `weekly` | Weekly on Sunday (`weeklyDayOfWeek = 0`) | `12 weeks` | Configurable (`min 4 weeks`) |
| `monthly` | Last calendar day of month | `12 months` | Configurable (`min 3 months`) |
| `fy_end` | March 31 (`03-31`) IST financial year close | Retained (`fy_end` exemption) | Exempt from auto-purge |
| `pre_restore` | Mandatory before every rollback, restore, or undo | `>= 90 days` | Enforced minimum 90 days |
| `pre_migration` | Before schema changes | Retained (`pre_migration` exemption) | Exempt from auto-purge |
| `pre_update` | Before POS app updates | `>= 30 days` | Preserved before schema upgrades |
| `store_closing` | Cashier day closing | `7 days` (`retentionLocalPosDays`) | Local terminal + telemetry |
| `local_hourly` | Hourly on Electron POS terminals | `7 days` (`retentionLocalPosDays`) | WAL `VACUUM INTO` snapshots |

### Missed Schedule Detection & Distributed Lock
- Acquires `dr.scheduler_lock` with TTL locking (`acquireLock`) so overlapping API instances cannot execute duplicate backup jobs.
- Any job overdue by more than `90 minutes` past target `HH:MM IST` is flagged in `missedTypes` (`backup.missed` alert) and executed automatically on catch-up tick.
- Failed backup executions retry with bounded attempts and emit `backup.failed` notifications.

---

## 4. Non-Database Resources (`NonDbResourceManifest`)

Logical PostgreSQL dumps do **not** contain Supabase Auth password hashes (`auth.users` requires `pg_dump` of `auth` schema or Supabase Admin Auth export), private Storage object binaries, Edge Functions, or environment secrets. `buildNonDbResourceManifest` attaches an explicit inventory of buckets, Edge Function expectations, and excluded secret keys (`SUPABASE_SECRET_KEY`, `BACKUP_ENCRYPTION_KEY`, KMS keys) to every artifact.

---

## 5. Additive Database Schema (`0014_backup_recovery_system.sql`)

Defines 17 normalized tables with composite tenant keys, check constraints, idempotency constraints, immutability triggers (`recovery_audit_logs`), and RLS policies:
`backup_settings`, `backup_schedules`, `backup_jobs`, `backup_artifacts`, `backup_verifications`, `recovery_epochs`, `restore_points`, `restore_requests`, `restore_approvals`, `restore_jobs`, `restore_impacts`, `rollback_transactions`, `sync_quarantine`, `maintenance_sessions`, `device_backup_status`, `recovery_audit_logs`, `backup_notifications`.

> Note: Pending explicit staging drill and user approval before applying [`0014_backup_recovery_system.sql`](file:///D:/multi-store-retail-erp/supabase/migrations/0014_backup_recovery_system.sql) to live Supabase (`qmmdnvicntoeuqgtsajp`). Runtime currently stores DR operational state in `settings` (`dr.*` keys) without altering production tables.
