# Backup Deployment & Operations Guide (`BACKUP_DEPLOYMENT.md`)

---

## 1. Environment Variables (Backend-Only Secrets)

Never place backup keys, `DATABASE_URL`, S3 credentials, or `SUPABASE_SECRET_KEY` in `NEXT_PUBLIC_*` frontend variables.

| Variable | Scope | Default / Notes |
|---|---|---|
| `BACKUP_STORAGE_PROVIDER` | Backend API | `local_encrypted` \| `supabase_private` \| `s3_compatible` |
| `BACKUP_STORAGE_DIR` | Backend API | `./data/backups` (off-site mirror automatically written to sibling `backups-offsite/`) |
| `BACKUP_ENCRYPTION_KEY` | Backend API | Required in production (`>= 32` hex/chars stored in KMS/Secret Manager; never persisted with artifacts) |
| `BACKUP_SUPABASE_BUCKET` | Backend API | `erp-backups-private` (create as **Private** bucket in Supabase Storage before enabling `supabase_private`) |
| `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | Backend API | Configure for S3/R2 off-site object lock storage |
| `DATABASE_URL` | Backend API | Direct Postgres connection string for `pg_dump` full physical/logical export |
| `SUPABASE_ACCESS_TOKEN` | Ops CLI / Runbook | Management API token for operator-assisted Supabase snapshot / PITR checks |
| `APP_VERSION` | Backend + Desktop | Tagged on every backup manifest (`1.0.0`) |

---

## 2. Production Deployment Considerations

- **Persistent Worker Requirement**: Deploy `apps/api` (NestJS) on a persistent container/VM (`Render`, `Fly.io`, `Railway`, `AWS ECS`, or dedicated Windows/Linux server) so the `Asia/Kolkata` `00:00 IST` backup scheduler executes reliably even when developer workstations are turned off. **Never run database backup jobs inside serverless Next.js / Vercel functions.**
- **Off-Site Isolation**: Always configure either `s3_compatible` or private cloud storage (`supabase_private` with replication) so the sole backup copy never resides on the same disk or failure domain as the database.
- **Database Migration Approval**: Before enabling native DR relational tables in production, apply [`0014_backup_recovery_system.sql`](file:///D:/multi-store-retail-erp/supabase/migrations/0014_backup_recovery_system.sql) first against staging, verify RLS + triggers, and obtain explicit administrator sign-off.
- **PITR Plan Upgrade**: Native PostgreSQL WAL Point-in-Time Recovery in Supabase requires upgrading project `qmmdnvicntoeuqgtsajp` to Supabase Pro + PITR add-on; until configured and verified, `/api/v1/recovery/restore-points` honestly reports `pitrAvailable: false`.
