# Restore & Smart Date-Wise Rollback System (`RESTORE_SYSTEM.md`)

## Preserved Business Scenario (12-12-2026 -> Closing State of 11-12-2026)
- **UTC Window Calculation (`getIstBusinessWindowUtc`)**: `2026-12-12` in `Asia/Kolkata` maps to `2026-12-11T18:30:00.000Z` .. `2026-12-12T18:29:59.999Z`, preserving the closing state of `2026-12-11` (`2026-12-11T23:59:59.999+05:30`).
- **Compensating Reversals (Default)**:
  - Never blindly deletes rows by `created_at`.
  - Never reuses statutory invoice numbers or deletes valid subsequent-date transactions.
  - Preserves immutable audit logs (`recovery_audit_logs` trigger prevents UPDATE/DELETE).
- **Mandatory Governance**:
  1. Impact Preview (`POST /api/v1/recovery/preview`) computes deterministic `planHash`.
  2. Approval (`POST /api/v1/recovery/requests/:id/approve`) enforces dual-control separation of duties for high-risk scopes.
  3. Execution (`POST /api/v1/recovery/requests/:id/execute`) requires administrator password re-authentication, activates database-backed maintenance mode (`MaintenanceService`), creates & verifies a mandatory `pre_restore` safety backup, executes compensating reversals, validates post-recovery invariants, and bumps `recoveryEpoch` + `syncGeneration`.
  4. Undo (`POST /api/v1/recovery/requests/:id/undo`) cleanly reverses a prior recovery with fresh safety backup.
- **Native PITR Honesty**: Supabase Free does not provide PITR; `/api/v1/recovery/restore-points` probes Supabase Management API when configured and never fabricates unsupported PITR availability.
