# Disaster Recovery Runbook (`DISASTER_RECOVERY.md`)

1. **Activate Maintenance Mode**: `POST /api/v1/maintenance/control` (`full_system`, `store_specific`, `terminal_specific`, or `read_only`) stored centrally in Supabase `settings` / `maintenance_sessions` — enforced across all serverless & local API instances.
2. **Verify Latest Off-Site Backup**: Inspect Cloudflare R2 / Supabase Private / Local `.erpbak` artifacts in Company Admin -> Backup & Recovery and click **Verify** (`POST /api/v1/backups/:id/verify`).
3. **Database-Level Restore (When Full Restore Is Required)**:
   - Vercel Functions and Edge Functions **cannot** execute `pg_restore` against a managed Supabase cluster.
   - Use **Mode B Local Server** (with PostgreSQL client tools) or operator workstation: decrypt `.erpbak` using `BACKUP_ENCRYPTION_KEY`, verify SHA-256, and restore into an isolated staging project first via `pg_restore` / `psql` before cutover.
4. **Offline Terminal Quarantine**: After `recoveryEpoch` bumps, disconnected POS terminals trying to sync old-epoch events are automatically placed into `sync_quarantine` (never silently deleted) for manager reconciliation.
