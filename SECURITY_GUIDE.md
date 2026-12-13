# Security Guide (`SECURITY_GUIDE.md`)

- **Authentication**: Supabase Auth JWT verified server-side by `JwtAuthGuard` (`SupabaseTokenVerifier`).
- **Authorization & RBAC**: `PermissionsGuard` + `resolveTenantId` + `resolveCompanyId` + `resolveLocationAccess` + `resolveRegisterAccess` on every protected endpoint.
- **Row-Level Security**: Enabled across all tables (`0001`–`0015`); direct `anon` and `authenticated` privileges revoked on all sensitive DR, durable job, cron, report job, and quota tables.
- **Cron & Webhook Security**:
  - `/api/v1/internal/cron/*` uses constant-time `timingSafeEqual` comparison against `CRON_SECRET` and rejects `VERCEL_ENV === 'preview'`.
  - Payment webhooks verify HMAC-SHA256 signatures against raw HTTP body bytes with replay protection.
- **CORS & Headers**: Explicit `CORS_ORIGINS` allowlist (no wildcard `*` with `credentials: true`), `helmet()`, and `ThrottlerGuard` rate limiting.
- **Credential Hygiene**: Privileged keys (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_S3_SECRET_ACCESS_KEY`) remain strictly server-side; never exposed in `NEXT_PUBLIC_*` or Electron installers.
