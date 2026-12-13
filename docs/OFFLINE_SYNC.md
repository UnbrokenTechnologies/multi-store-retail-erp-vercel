# Offline POS & Synchronization Architecture

## 1. Dual Offline Storage Engines
- **Browser POS (`apps/retail-pos`)**: IndexedDB (`retail_erp_pos_offline`) storing cached product catalog (`catalog`) and pending outbox events (`outbox`).
- **Windows Desktop POS (`apps/pos-desktop`)**: Local SQLite (`pos-offline.sqlite` in Electron `userData`) via `node:sqlite`, storing `offline_catalog`, `offline_outbox`, and bounded `offline_session`.

## 2. Security & Payment Constraints
- Privileged Supabase keys (`SUPABASE_SECRET_KEY`) are **never** stored on POS client devices.
- Offline sessions are bounded by `OFFLINE_SESSION_TTL_HOURS` (`isOfflineSessionValid`).
- **Cash-Only Offline Rule**: `assertOfflinePaymentAllowed()` blocks marking UPI, card, or wallet tenders as confirmed offline without an official verified offline workflow.

## 3. Outbox Sync & Conflict Resolution
1. Offline bills are queued with a unique `eventKey` (`idempotencyKey`) and `localId`.
2. On reconnect (automatic or manual), `POST /api/v1/sync/events` checks `sync_events(tenant_id, event_key)` to prevent duplicate invoice/stock processing on retries.
3. Server-side validation checks central `stock_balances` (`detectStockConflict`). If offline deducted quantity exceeds central available stock, central inventory is **not** silently overwritten—a `sync_conflicts` record (`status = 'open'`) is created for manager review and manual resolution (`POST /api/v1/sync/conflicts/:id/resolve`).
4. Checkpoints are recorded in `sync_checkpoints`.
