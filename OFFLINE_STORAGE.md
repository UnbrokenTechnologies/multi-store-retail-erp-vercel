# Offline Storage (`OFFLINE_STORAGE.md`)

## 1. Electron Desktop POS (`apps/pos-desktop`)
- **Engine**: Built-in Node.js `node:sqlite` (`DatabaseSync`, WAL mode, `busy_timeout = 5000`, `PRAGMA integrity_check`).
- **Tables**: `offline_catalog`, `offline_outbox`, `offline_session`, `sync_epoch_state`, `local_backups`.
- **Isolated UserData Path**: Defaults to `<userData>/Retail ERP POS Test` (via `POS_USERDATA_FOLDER`) so development/testing never touches the original `Retail ERP POS` database.
- **Local `.posbak` Backups**: Hourly + manual + `pre_restore` + `pre_update` via `VACUUM INTO` -> `PRAGMA integrity_check` -> gzip + AES-256-GCM. Restoration strictly preserves all unsynchronized `offline_outbox` rows.

## 2. Retail POS Web PWA (`apps/retail-pos`)
- **IndexedDB (`retail_erp_pos_offline` v2)**: Stores `outbox`, `catalog`, `meta` (`recoveryEpoch`, `syncGeneration`, `masterDataVersion`), and `backups` (`RETAIL_ERP_IDB_BACKUP_V2` WebCrypto AES-GCM + PBKDF2).
- **Service Worker (`apps/retail-pos/public/sw.js`)**: Caches static shell assets only (`/` and `/_next/static/`), strictly excludes `/api/*` and authorization headers, and waits for safe activation without interrupting active billing.
- **Offline Tender Rule**: `assertOfflinePaymentAllowed` permits **cash-only** offline bills; UPI/Card payments require online gateway confirmation.
