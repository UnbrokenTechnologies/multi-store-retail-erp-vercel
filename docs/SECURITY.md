# Security & Transaction Integrity Audit

## 1. Single-Company Authentication & Store/Counter Isolation
- Every protected NestJS endpoint uses `JwtAuthGuard` + `PermissionsGuard`.
- JWTs are verified against Supabase Auth (JWKS / `SUPABASE_JWT_SECRET` / `auth.getUser`).
- `companyId`, `internalTenantId`, `roles`, `permissions`, `locationIds`, and `registerIds` are resolved exclusively server-side from `SingleCompanyService`, `employees`, `employee_roles`, `role_permissions`, and `employee_locations`. Client-supplied company IDs, tenant IDs, roles, or store permissions are rejected.
- Legacy `platform_admins` and `x-tenant-id` header switching are completely disabled.

## 2. PostgreSQL RLS & Least Privilege
- All `public` business tables (existing `0001`–`0011` and new `0012_single_company_erp.sql` tables) have Row Level Security (`ENABLE ROW LEVEL SECURITY`) and direct `anon`/`authenticated` privileges revoked.
- Reporting views (`report_stock`, `report_sales`, `report_audit`) use `security_invoker = true`.
- `trg_single_company_guard` and `trg_single_tenant_guard` prevent creating additional companies or tenants at the database level.

## 3. Electron Desktop Security
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`.
- Navigation restricted to approved POS origin (`will-navigate` + `setWindowOpenHandler` deny).
- Strict Content Security Policy injected via `session.defaultSession.webRequest.onHeadersReceived`.
- `preload.cjs` exposes only an explicit allowlisted IPC bridge (`ALLOWED_CHANNELS`)—no filesystem or shell execution access is exposed to the renderer.

## 4. Financial & Concurrency Safeguards
- All monetary math uses integer minor units (INR paise).
- Manual cart/line discounts require `pos.billing:apply_discount` and price overrides require `pos.billing:override_price` enforced server-side.
- Stock deductions, transfers, returns, and audit approvals enforce idempotency keys (`event_key`), negative stock prevention, over-return quantity guards, and duplicate-approval rejection.
- Helmet HTTP headers and `@nestjs/throttler` rate limiting protect the API.
