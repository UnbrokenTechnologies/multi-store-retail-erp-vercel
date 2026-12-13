# Restore & Governance System (`RESTORE_SYSTEM.md`)

**Modules**: `@multi-store-retail-erp/recovery-engine`, `RecoveryModule` (`apps/api/src/modules/recovery/`), Company Admin Recovery Wizard (`apps/company-admin/src/features/backup-recovery/recovery-wizard.tsx`).

---

## 1. Supported Recovery Methods

1. **`smart_date_rollback`** *(Default)*: Targets an `Asia/Kolkata` business date or range (e.g. `2026-12-12` back to `2026-12-11` closing) using non-destructive compensating reversals and stock restoration while preserving subsequent valid transactions (`2026-12-13+`).
2. **`store_wise_recovery`**: Scopes rollback/restoration strictly to selected store(s) (`locationIds`) or billing terminal(s) (`registerIds`), preserving unaffected stores and detecting inter-store `stock_transfers`.
3. **`transaction_reversal`**: Reverses specific `sales_invoice` or standalone inventory movements while preserving statutory invoice numbers and issuing Credit Notes (`CRN-REV-...`).
4. **`point_in_time_recovery` (PITR)**: Displays honest Supabase PITR availability (`pitrSupported: false` unless upgraded to Supabase Pro + PITR add-on and verified), verified snapshot restore points, RPO (`24h` snapshot default / PITR-dependent), and RTO (`60m` target).
5. **`full_database_restore`**: High-risk emergency workflow requiring dual-control approval, recent admin password re-authentication, confirmation phrase `"CONFIRM FULL RESTORE"`, mandatory safety backup verification, central maintenance lock, and isolated staging restore validation before production cutover.

---

## 2. Mandatory Multi-Step Recovery Workflow

1. **Preview (`POST /api/v1/recovery/preview`)**: Computes `RecoveryImpactReport` with affected counts, non-cash payment warnings, cross-store transfer dependencies, statutory GST/FY locks, pending offline sync events, preserved subsequent invoice counts, and deterministic `planHash` (SHA-256).
2. **Submit Request (`POST /api/v1/recovery/requests`)**: Re-runs live preview to reject stale plans (`409 Conflict` if business data changed since preview) and checks idempotency key.
3. **Approval (`POST /api/v1/recovery/requests/:id/approve`)**: High-risk methods (`full_database_restore`, `point_in_time_recovery`, cross-store expansion, closed GST/FY overrides, or `>= 25` invoices) enforce **Dual Control / Separation of Duties**—requester cannot self-approve (`evaluateRecoveryGovernance`).
4. **Execute (`POST /api/v1/recovery/requests/:id/execute`)**:
   - Verifies exact confirmation phrase (`"CONFIRM ROLLBACK"` or `"CONFIRM FULL RESTORE"`).
   - Verifies administrator password directly against Supabase Auth (`verifyAdminPassword`).
   - Engages **Maintenance Mode** (`full_system` or `store_specific`) blocking Sales, Purchases, Inventory, Cash Register, Returns, and Synchronization writes.
   - Executes & verifies a **mandatory `pre_restore` safety backup** (blocks execution if safety backup fails).
   - Applies compensating reversals, bumps `RecoveryEpoch` (`epochNumber + 1`), and quarantines open offline `sync_events`.
   - Validates post-recovery invariants (`validateRecoveryInvariants`: zero negative stock, audit log integrity, statutory invoice preservation).
   - Unlocks maintenance mode automatically only when invariants pass on non-full-DB recoveries (keeps lock active on failures or `full_database_restore` pending operator staging validation).

---

## 3. Undo Recovery (`POST /api/v1/recovery/requests/:id/undo`)

- Requires exact phrase `"CONFIRM UNDO"` + fresh password re-authentication.
- Creates a new `pre_restore` safety backup before touching any row.
- Restores original invoice statuses and re-applies inventory deltas for undone records without wiping recovery audit logs.
- Bumps `RecoveryEpoch` again so all POS terminals reconcile cleanly.
