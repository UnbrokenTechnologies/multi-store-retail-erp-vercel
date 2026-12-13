# Local POS Backup Architecture (`POS_LOCAL_BACKUP.md`)

Covers both **Windows Electron Desktop POS** (`apps/pos-desktop/`) and **Web Retail POS IndexedDB** (`apps/retail-pos/`).

---

## 1. Windows Electron Desktop POS (`SQLite WAL`)

### Persistent User Data Directory Layout (`app.getPath('userData')`)
```text
Retail ERP POS/
  database/    # pos-offline.sqlite (+ -wal / -shm)
  backups/     # posbak-<ts>-<hex>.posbak + .meta.json manifests
  logs/        # backup.log operational audit trail
  config/      # device-seed.bin (0600 key material) + device-id.txt
  receipts/    # printable receipt cache
```

### Safe Consistent Snapshot Mechanism (`apps/pos-desktop/backup-manager.cjs`)
- **NEVER copies raw `.sqlite` directly while WAL transactions exist**. Uses SQLite's built-in `VACUUM INTO '<tempSnap>'` to produce an atomic, transactionally consistent copy.
- Validates `PRAGMA integrity_check === 'ok'` on the extracted snapshot before packaging.
- Compresses (`gzip`) and encrypts (`AES-256-GCM`, HKDF-SHA256 key derived from `POS_LOCAL_BACKUP_KEY` or machine-bound `device-seed.bin`).
- Tracks `plaintextSha256`, `ciphertextSha256`, `pendingOutboxCount`, and current `recoveryEpoch`.
- Automatic triggers: hourly (`3600s` interval), day closing, manual cashier request, pre-update (before auto-update schema changes), and mandatory `pre_restore` (`90-day` retention vs `7-day` default hourly retention).

### Zero-Data-Loss Local Restore & Update Safety
- `restoreSqliteBackupPreservingPending` always creates a mandatory `pre_restore` backup first, verifies `.posbak` integrity, snapshots all unsynchronized `offline_outbox` rows (`status != 'synced'`), replaces `offline_catalog`, and re-inserts all pending offline bills in a single `BEGIN IMMEDIATE ... COMMIT` transaction.
- `erp:set-billing-active` tracks whether active items exist in POS cart; `erp:get-update-readiness` blocks disruptive restarts during active billing.

---

## 2. Web POS IndexedDB (`RETAIL_ERP_IDB_BACKUP_V2`)

Implemented in [`apps/retail-pos/src/lib/indexeddb-offline.ts`](file:///D:/multi-store-retail-erp/apps/retail-pos/src/lib/indexeddb-offline.ts) & [`apps/retail-pos/src/features/cash-register/cash-register-view.tsx`](file:///D:/multi-store-retail-erp/apps/retail-pos/src/features/cash-register/cash-register-view.tsx):
- Schema v2 stores: `outbox`, `catalog`, `meta`, `backups`.
- Optional PBKDF2-SHA256 + AES-256-GCM (WebCrypto) encrypted `.erpidb.json` export with `SHA-256` payload verification.
- `navigator.storage.estimate()` storage quota telemetry displayed in Cash Register UI.
- `restoreIndexedDbBackupPreservingPending` preserves all existing unsynced local bills when restoring catalog/epoch metadata.
- **Policy**: Never stores plaintext employee passwords or privileged Supabase keys in IndexedDB; IndexedDB is cache + temporary outbox only.
