# Environment Variables Reference

Templates provided in repository root (never commit real `.env` files):
- `.env.example` (full local development template)
- `.env.vercel.example` (optional Vercel Hobby testing)
- `.env.cloudflare.example` (Cloudflare Pages static build)
- `.env.local-server.example` (Mode B Windows/Linux central server)
- `.env.pos-desktop.example` (Electron desktop POS)

## Security Rules
- **NEVER** prefix `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_S3_SECRET_ACCESS_KEY`, or `CRON_SECRET` with `NEXT_PUBLIC_`.
- **NEVER** embed server secrets or GitHub PATs inside the Electron POS `.exe`.
- Use separate Supabase projects, R2 buckets, and `CRON_SECRET` values for Preview/Staging vs. Production.

| Variable | Surface | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | API / Jobs | Backend Supabase access (server-side only) |
| `DATABASE_URL` | API / Jobs | Transaction pooler (6543) in serverless; Direct (5432) for `pg_dump`/migrations |
| `PG_POOL_MAX` | API / Jobs | Default `3` in serverless (`VERCEL=1`), `10` in local server |
| `SERVERLESS_MODE`, `DISABLE_IN_PROCESS_SCHEDULER` | API | Disables `setInterval` in serverless instances |
| `CRON_SECRET` | API / Cron / CF Worker | Authorizes `/api/v1/internal/cron/*` |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Frontends | Public client configuration |
| `NEXT_OUTPUT_MODE` | Frontends | `export` for Cloudflare Pages static build; `default` for Vercel/Node |
| `BACKUP_STORAGE_PROVIDER`, `BACKUP_ENCRYPTION_KEY` | API / Jobs | `local_encrypted`, `supabase_private`, or `s3_compatible` (R2/S3) |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | API / Jobs | Cloudflare R2 / S3 SigV4 backup credentials |
| `POS_USERDATA_FOLDER`, `UPDATE_CHANNEL`, `POS_UPDATE_URL` | Electron POS | Keeps test POS DB isolated (`Retail ERP POS Test`, `beta` channel) |
| `QUOTA_WARN_PERCENT`, `QUOTA_HIGH_PERCENT`, `QUOTA_CRITICAL_PERCENT` | API | Defaults `70`, `85`, `95` |
