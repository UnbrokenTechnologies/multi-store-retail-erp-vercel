# Single Company, Multi-Store Retail ERP — Architecture

## 1. Overview

This platform is an internal enterprise **Single Company, Multi-Store Retail ERP** built as a Turborepo + npm workspaces monorepo in `D:\multi-store-retail-erp`, integrated with the existing Supabase project (`qmmdnvicntoeuqgtsajp`).

It intentionally excludes all multi-tenant SaaS, Super Admin, tenant onboarding, and subscription features. **Company Owner** / **Company Administrator** is the highest authority.

## 2. Monorepo Topology

```text
multi-store-retail-erp/
├── apps/
│   ├── retail-pos/       (Next.js App Router, Port 3000)
│   ├── back-office/      (Next.js App Router, Port 3001)
│   ├── stock-audit/      (Next.js App Router, Port 3002)
│   ├── company-admin/    (Next.js App Router, Port 3003)
│   ├── pos-desktop/      (Electron Windows POS + SQLite Offline Engine)
│   └── api/              (NestJS REST API + Swagger/OpenAPI, Port 4000)
├── packages/
│   ├── ui/               (Shared Shadcn/Tailwind design system & shell)
│   ├── auth/             (Supabase Auth JWT verification & employee context)
│   ├── database/         (Drizzle schema, Supabase client, live DB types)
│   ├── rbac/             (Single-company, store, counter, app, module, action permissions)
│   ├── types/            (Shared TypeScript domain contracts)
│   ├── config/           (Zod-validated environment & port configuration)
│   ├── validation/       (Zod schemas shared between Next.js and NestJS)
│   ├── tax-engine/       (Indian GST CGST/SGST/IGST, HSN summary, FY numbering)
│   ├── billing-engine/   (Exact minor-unit invoice & exchange math)
│   ├── inventory-engine/ (Atomic stock ledger, 10-status store transfer engine)
│   ├── purchase-engine/  (PO approval & partial/full GRN verification)
│   ├── audit-engine/     (Variance calculation & dual-control audit approval)
│   ├── promotion-engine/ (Discounts, BOGO/BxGy, coupons, stacking, loyalty)
│   ├── payment-engine/   (Provider-independent adapter, hybrid split, UPI QR, EDC)
│   ├── report-engine/    (Authorized query builders & CSV/XLSX/PDF exporters)
│   ├── sync-engine/      (Outbox queue, idempotency, checkpoints, conflicts)
│   ├── hardware/         (ESC/POS thermal printer, USB barcode, cash drawer, scale)
│   └── utils/            (Currency minor-unit math, GSTIN/PAN/HSN helpers, FY formatters)
├── supabase/             (Applied 0001..0011 untouched + 0012_single_company_erp.sql)
├── tests/                (Unit, integration, security & Playwright E2E suites)
├── docs/                 (Architecture, DB Audit, ERD, API, Install, Deploy, Security)
└── scripts/              (Workspace dev/build/validation scripts)
```

## 3. Core Architectural Principles

1. **Single-Company Enforcement**:
   - The backend (`SingleCompanyService`) binds exclusively to the single configured company (`APP_COMPANY_ID`) and internal compatibility tenant (`APP_INTERNAL_TENANT_ID`).
   - Creating additional companies or tenants is blocked at both API (`403 Forbidden`) and database (`trg_single_company_guard`) levels.
   - `JwtAuthGuard` verifies Supabase Auth JWTs, resolves the active employee record, and never trusts frontend-supplied company IDs, tenant IDs, roles, or store permissions.
2. **Exact Integer Minor-Unit Accounting**:
   - All monetary values are calculated in integer paise in `@multi-store-retail-erp/utils`, `@multi-store-retail-erp/tax-engine`, `@multi-store-retail-erp/billing-engine`, `@multi-store-retail-erp/payment-engine`, and `@multi-store-retail-erp/promotion-engine`.
3. **Atomic Inventory & Store-to-Store Transfer Ledger**:
   - Store balances are independent under a shared centralized product catalog with store-specific pricing and availability overrides.
   - Transfers follow the full workflow (`draft -> pending_approval -> approved/reserved -> dispatched -> in_transit -> partially_received -> received / rejected / cancelled`).
4. **Provider-Independent Payment State Machine (`MOCK` Mode Default)**:
   - Supports Cash, UPI Dynamic QR, Card EDC, Wallet, Bank Transfer, Gift Voucher, Store Credit, Loyalty Points, Credit Sale, and Hybrid splits across 7 provider adapters (`razorpay`, `phonepe`, `paytm`, `pinelabs`, `worldline`, `cashfree`, `bharatpe`).
5. **Bounded Offline POS & Outbox Sync**:
   - Browser POS uses IndexedDB; Electron Windows POS (`apps/pos-desktop`) uses SQLite (`node:sqlite`).
   - Offline mode permits cash-only billing with bounded device sessions and idempotent outbox conflict detection; privileged Supabase keys never leave the backend.
