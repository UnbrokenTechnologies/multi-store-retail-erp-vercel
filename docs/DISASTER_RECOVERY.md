# Disaster Recovery Runbook (`DISASTER_RECOVERY.md`)

**Target RPO**: Up to `24 hours` with daily automated `00:00 IST` snapshots (minimized further via hourly local SQLite backups and optional Supabase Pro PITR).  
**Target RTO**: `60 minutes` initial operational target, subject to database size and periodic isolated staging drills.

> Never declare RTO/RPO guaranteed without executing staging drills matching current database volume.

---

## 1. Emergency Full Database Disaster Recovery Runbook

1. **Incident Declaration & Maintenance Lock**:
   - Activate `Full System Maintenance` (`POST /api/v1/maintenance/control` or Company Admin **Maintenance Mode** tab) to halt POS billing, stock movements, purchasing, returns, and offline sync commits.
2. **Pre-Restore Safety Snapshot**:
   - Execute `pre_restore` manual backup (`POST /api/v1/backups/manual`) and download/verify offsite copy if the database is still partially readable.
3. **Audit Non-Database Assets**:
   - Inspect `NonDbResourceManifest` on the target backup artifact to identify any Supabase Auth (`auth.users`) or Storage bucket objects needed alongside PostgreSQL state.
4. **Isolated Staging Restore (Mandatory Gate)**:
   - Never run destructive `DROP/TRUNCATE` against live production Supabase directly.
   - Provision an isolated staging PostgreSQL / Supabase instance.
   - Decrypt verified `.erpbak` artifact using `verifyAndUnpackEncryptedBackup` with out-of-band `BACKUP_ENCRYPTION_KEY`, validate schema migration `0001..0014` compatibility, and restore data into staging.
5. **Post-Restore Staging Verification**:
   - Confirm row counts across `stores`, `products`, `stock_balances`, `sales_invoices`, `employees`, `roles`, and `document_sequences`.
   - Verify RLS is enabled on all public tables, negative stock count = `0`, and `GST` sequence numbers remain strictly monotonic.
6. **Production Cutover & New Recovery Epoch**:
   - Coordinate managed Supabase PITR or operator-assisted production restore via Supabase Dashboard / CLI (`SUPABASE_ACCESS_TOKEN`).
   - Bump `RecoveryEpoch` on central API (`MaintenanceService.bumpRecoveryEpoch`) so every reconnecting POS terminal quarantines stale-epoch offline bills instead of overwriting recovered state.
7. **Terminal Sync Reconciliation & Exit Maintenance**:
   - Review quarantined offline bills under **Sync Conflict Management**, reconcile valid cash invoices, clear `postRecoveryIntegrityPending`, and deactivate Maintenance Mode.
