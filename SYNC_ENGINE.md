# Synchronization Engine (`SYNC_ENGINE.md`)

- **Idempotency & Bounded Batches**: Every offline bill carries a deterministic `eventKey` (UUID-backed) + `deviceId` + `locationId` + `recoveryEpoch` + `syncGeneration`. `POST /api/v1/sync/events` deduplicates via `sync_events(tenant_id, event_key)`.
- **Epoch & Maintenance Protection**: `validateSyncEpochAndGeneration` checks central `MaintenanceService` state and `epochNumber`. Stale-epoch or maintenance-window events are quarantined in `dr.sync_quarantine` / `sync_quarantine` — never dropped or silently allowed to recreate reversed invoices.
- **Stock Conflict Detection**: `detectStockConflict` compares `offlineDeductedQty` against `centralAvailableQty` and records `sync_conflicts` when central stock is insufficient.
- **Server Acknowledgement**: Local SQLite (`erp:offline-mark-synced`) and IndexedDB (`markOfflineEventSynced`) only mark events `synced` after the server confirms durable persistence.
