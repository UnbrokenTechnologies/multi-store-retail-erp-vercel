# Backup & Recovery Security Controls (`BACKUP_SECURITY.md`)

---

## 1. Encryption & Key Management

- **Algorithm**: Authenticated `AES-256-GCM` with `gzip` compression (`zlib` level 9) prior to encryption (`RETAIL_ERP_BACKUP_V1` on central API, `POS_SQLITE_BAK_V1` on Electron POS).
- **Key Derivation**: `HKDF-SHA256` with fresh 128-bit cryptographic salt per backup and distinct `info` strings (`retail-erp-backup-v1`, `pos-sqlite-bak-v1`).
- **Key Separation**: Encryption master keys (`BACKUP_ENCRYPTION_KEY`) are read only from backend secret environment configuration and are **never** written inside `.erpbak` envelopes or `.meta.json` manifests.
- **Short-Lived Download URLs**: `GET /api/v1/backups/:id/download` issues a 5-minute (`300s`) HMAC-SHA256 token bound to both `backupId` and requesting `employeeId` (`signBackupDownloadToken` / `verifyBackupDownloadToken`) and logs every export to `recovery_audit_logs`.

---

## 2. Granular RBAC & Separation of Duties

Configured in [`packages/rbac/src/index.ts`](file:///D:/multi-store-retail-erp/packages/rbac/src/index.ts) and enforced by NestJS `JwtAuthGuard` + `PermissionsGuard` + `0014_backup_recovery_system.sql` RLS:
- **19 Permissions**: `backup.view`, `backup.create`, `backup.download`, `backup.verify`, `backup.configure`, `backup.retention.manage`, `backup.delete`, `recovery.view`, `recovery.preview`, `recovery.request`, `recovery.approve`, `recovery.execute`, `recovery.undo`, `recovery.store`, `recovery.transaction`, `recovery.full_database`, `recovery.audit.view`, `maintenance.manage`, `sync.quarantine.review`.
- **Dual Control**: `evaluateRecoveryGovernance` blocks self-approval whenever `requiresDualControlApproval === true` (full DB restore, PITR, cross-store expansion, closed-period override, or `>= 25` invoices).
- **Least Privilege**: Cashiers, Sales Executives, and Stock Auditors have zero backup download/delete or central restore privileges. Store Managers may view status and request store-scoped recovery only.
- **No Auth Bypass**: Frontend UI state is strictly advisory; every endpoint verifies Supabase JWT + DB RBAC + single-company tenant binding + password re-authentication (`verifyAdminPassword`) prior to execution.

---

## 3. Audit Trail Immutability & Tamper Detection

- `recovery_audit_logs` in `0014_backup_recovery_system.sql` attaches `prevent_recovery_audit_mutation()` trigger forbidding `UPDATE` or `DELETE`.
- Tampered `.erpbak` or `.posbak` bytes fail `ciphertextSha256`, GCM authentication tag verification, or `plaintextSha256` immediately and block any restore operation referencing that artifact.
- `restore_points` and `pre_restore` safety backups retain a mandatory minimum 90-day protection window and legal hold protections.
