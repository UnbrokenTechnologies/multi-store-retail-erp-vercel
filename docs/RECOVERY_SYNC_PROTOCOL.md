# Recovery-Aware Offline Synchronization Protocol (`RECOVERY_SYNC_PROTOCOL.md`)

Implemented across `@multi-store-retail-erp/sync-engine`, `SynchronizationModule` (`apps/api/src/modules/synchronization/synchronization.module.ts`), `MaintenanceService`, and `RecoveryService`.

---

## 1. Epoch & Sync Generation Model

Central state maintains an incrementing monotonically ordered `RecoveryEpochRecord`:
- `epochNumber` (starts at `1`, increments atomically on every central recovery execution or undo)
- `syncGeneration` (`gen-<epochNumber>`)
- `masterDataVersion` (`md-<version>`)
- `reversedInvoiceIds` (set of centrally reversed invoices)

POS terminals stamp every outbox event (`OfflineOutboxEvent`) with:
- `recoveryEpoch`
- `syncGeneration`
- `masterDataVersion`
- `localSequence`
- `deviceId`, `locationId`, `idempotencyKey`, `eventKey`

---

## 2. Quarantine & Stale-Device Handling (`validateSyncEpochAndGeneration`)

When a terminal pushes batched offline events to `POST /api/v1/sync/push`:
1. Backend loads live `RecoverySyncEpochState` from `MaintenanceService`.
2. Evaluates maintenance locks and epoch/generation parity (`validateSyncEpochAndGeneration`):
   - **If `maintenanceActive` overlaps store/register**: rejects immediate posting and **quarantines** the event cleanly (`status: 'conflict'`, recorded in `dr.sync_quarantine`) without discarding the offline bill.
   - **If `deviceEpoch < epochNumber` or `deviceSyncGeneration !== syncGeneration`**: rejects automatic ledger mutation and places the event into `dr.sync_quarantine` with `reason` explaining epoch mismatch.
3. Response returns `epochNumber`, `syncGeneration`, and `masterDataVersion` so terminals refresh master catalog, update `sync_epoch_state`, and display quarantine warnings to operators.

---

## 3. Administrator Quarantine Resolution

In **Company Admin -> Backup & Recovery -> Sync Conflict Management** (`POST /api/v1/recovery/sync-conflicts/:id/resolve`):
- **`reconcile_post`**: Re-validates post-recovery stock/catalog and commits offline cash bill cleanly using idempotency key `q:<eventKey>`.
- **`reject_preserve_audit`**: Marks conflict resolved-rejected while permanently preserving the quarantined offline payload in `dr.sync_quarantine` and audit log for statutory traceability (never hard-deletes).
- **`manual_override_post`**: Authorized recovery administrator posts with explicit override notes logged to `recovery_audit_logs`.
