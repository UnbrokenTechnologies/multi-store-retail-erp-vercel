# Enterprise Single Company, Multi-Store Retail ERP

Monorepo built with **Turborepo**, **npm workspaces**, **Next.js App Router**, **NestJS**, **Supabase PostgreSQL**, and **Electron**.

## Applications & Development Ports

| App | Directory | Port | Purpose |
|---|---|---|---|
| Retail POS | `apps/retail-pos` | `3000` | 3-panel touchscreen billing, GST, split payments, offline cash queue |
| Back Office | `apps/back-office` | `3001` | Central catalog, suppliers, procurement, stock transfers & inventory |
| Stock Audit | `apps/stock-audit` | `3002` | Physical/blind stock counting, variance & manager approvals |
| Company Admin | `apps/company-admin` | `3003` | Single company profile, stores, counters, employees, RBAC & devices |
| NestJS API | `apps/api` | `4000` | Single-company REST API + Swagger (`/api/docs`) |
| Desktop POS | `apps/pos-desktop` | — | Electron Windows POS + SQLite offline outbox + hardware IPC |

## Quick Start

1. Copy `.env.example` to `.env` and populate your Supabase credentials (never commit `.env`).
2. Install dependencies: `npm install`
3. Verify Supabase connectivity: `npm run test:supabase`
4. Run all tests: `npm test`
5. Start all development servers: `npm run dev` (or individually via `npm run dev:api`, `npm run dev:pos`, etc.)
