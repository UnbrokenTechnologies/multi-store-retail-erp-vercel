# Backup System (`BACKUP_SYSTEM.md`)

## Capabilities Preserved & Adapted
- **Schedules (`Asia/Kolkata`)**: Daily (`00:00 IST` / `18:30 UTC`), Weekly (Sunday), Monthly (last day IST), Financial Year End (March 31 IST), Manual, Pre-Restore Safety (min 90-day retention), Pre-Migration, Pre-Update, Store Closing, and Local POS Hourly SQLite backups.
- **Cryptography & Integrity (`@multi-store-retail-erp/backup-engine`)**: `gzip` level-9 compression + HKDF-SHA256 derived key + AES-256-GCM authenticated encryption + dual SHA-256 checksums (`plaintextSha256`, `ciphertextSha256`) + automatic post-write verification.
- **Off-Site Storage Providers**:
  - `s3_compatible`: Zero-dependency `node:crypto` AWS SigV4 upload, read-back verification, presigned download URL, and retention cleanup — works directly with **Cloudflare R2 Free (10 GB, $0 egress)** and AWS S3.
  - `supabase_private`: Private Supabase Storage bucket (`erp-backups-private`).
  - `local_encrypted`: Encrypted `.erpbak` on local/offsite server directories (Mode B).
- **Consistent PostgreSQL Backups**:
  - Mode B Local Server executes `pg_dump --schema=public --no-owner --no-acl` when PostgreSQL client tools are installed, alongside verified scoped table snapshots.
  - Serverless functions lack `pg_dump` binaries and rely on verified logical snapshots or Supabase-managed backups (note: Supabase Free does **not** include native daily backups or PITR; therefore Mode B `pg_dump` + Windows Task Scheduler + R2 off-site upload is the recommended ₹0/mo production backup path).
