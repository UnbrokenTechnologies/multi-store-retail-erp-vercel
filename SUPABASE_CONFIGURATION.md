# Supabase Configuration & Connection Modes

## Protected Production Database
- **Project Ref**: `qmmdnvicntoeuqgtsajp` (`https://qmmdnvicntoeuqgtsajp.supabase.co`)
- **Strict Rule**: Do NOT run migrations, resets, or destructive tests against `qmmdnvicntoeuqgtsajp`. Always use an isolated Supabase dev/staging project or local Supabase CLI during testing.

## Connection Pooling Rules (`packages/database/src/clients.ts`)
- **Serverless API (`VERCEL=1` or `SERVERLESS_MODE=true`)**: Use Supabase **Transaction Pooler (port `6543`, `?pgbouncer=true`)** with `PG_POOL_MAX=3`, `idleTimeoutMillis=10000`, `allowExitOnIdle=true`. Note: Prepared statements / session-level advisory locks are avoided in transaction pooler mode; `JobsService` uses standard RPCs / SQL queries compatible with PgBouncer transaction mode.
- **Mode B Local Server / Migrations / `pg_dump`**: Use **Direct Connection (port `5432`)** or Session Pooler (`PG_POOL_MAX=10`).
- **Security**: `SUPABASE_SECRET_KEY` and `DATABASE_URL` stay strictly server-side (`apps/api`, `apps/jobs`), never in `NEXT_PUBLIC_*` or Electron installers. All existing RLS policies remain enabled.
