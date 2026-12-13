# Installation Guide

## Prerequisites
- **Node.js**: v22.13+ LTS (verified on Node v23.8.0 and npm 11.21.1)
- **Supabase Project**: Existing project `qmmdnvicntoeuqgtsajp` (or disposable staging project for integration tests)
- **Windows 10/11** (for `apps/pos-desktop` Electron NSIS packaging)

## 1. Environment Configuration
1. Copy `.env.example` to `.env` at the repository root (`D:\multi-store-retail-erp\.env`).
2. Populate:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `APP_COMPANY_ID` and `APP_INTERNAL_TENANT_ID`
   - Optional for direct Drizzle `pg` pool: `DATABASE_URL` and `SUPABASE_JWT_SECRET`
   - Next.js client vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL`)
3. Validate environment keys without exposing secrets:
   ```bash
   npm run env:check
   ```

## 2. Install Dependencies & Build
```bash
npm install
npm run build
```

## 3. Verify Database & Tests
```bash
npm run test:supabase
npm run typecheck
npm test
```

## 4. Start Development Servers
- All apps simultaneously: `npm run dev`
- Individual apps:
  - `npm run dev:api` (Port 4000, Swagger `/api/docs`)
  - `npm run dev:pos` (Port 3000)
  - `npm run dev:back-office` (Port 3001)
  - `npm run dev:stock-audit` (Port 3002)
  - `npm run dev:company-admin` (Port 3003)
  - `npm run dev:desktop` (Electron Desktop POS)

## 5. Build Windows POS Installer
```bash
npm run build:windows
```
Generates the NSIS installer inside `apps/pos-desktop/release/`.
