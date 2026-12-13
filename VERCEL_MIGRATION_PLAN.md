# Migration Plan — Hybrid Zero-Subscription & Vercel-Compatible Architecture

## Phase 1: Read-Only Audit & Isolation
1. SHA-256 hash all source files in `D:\multi-store-retail-erp` (manifest stored in scratch; original directory untouched).
2. Copy clean source tree into `D:\multi-store-retail-erp-vercel`, excluding `.git`, `node_modules`, `.next`, `.turbo`, `dist`, `release`, and real `.env` secrets.
3. Initialize independent Git repository (`main` branch, no original remote).

## Phase 2: Serverless & Zero-Subscription Backend Adaptations (`apps/api`, `packages/*`)
1. Extract `createConfiguredApp()` in `apps/api/src/app.factory.ts` with `rawBody: true` for payment webhooks.
2. Add `apps/api/src/serverless.ts` with cached singleton Express handler so Vercel Functions never double-initialize NestJS.
3. Suppress `setInterval` in `BackupService` when `isServerlessRuntime()` or `DISABLE_IN_PROCESS_SCHEDULER=true`.
4. Implement real `node:crypto` AWS SigV4 client in `packages/backup-engine` for Cloudflare R2 Free (`s3_compatible`) and wire upload, read-back verification, presigned downloads, and retention deletion in `BackupService`.
5. Bound `createDrizzlePgPool()` to `PG_POOL_MAX` (default `3` in serverless, `10` in local server) with idle exit.
6. Add `JobsModule` (PostgreSQL-backed durable queue with `FOR UPDATE SKIP LOCKED`, leases, exponential backoff, DLQ, and `CRON_SECRET`-protected `/api/v1/internal/cron/*` endpoints) + `QuotasModule` + async `/api/v1/reports/jobs`.

## Phase 3: Zero-Subscription Mode A & Mode B Infrastructure
1. Enable `NEXT_OUTPUT_MODE=export` across all 4 Next.js apps so they deploy as **static sites on Cloudflare Pages Free** (0 ms CPU, unlimited bandwidth, ₹0/mo, commercial use allowed), while retaining per-app `vercel.json` for optional Vercel Hobby testing.
2. Add safe PWA Service Worker (`apps/retail-pos/public/sw.js`).
3. Add Cloudflare Worker Free edge gateway (`workers/erp-edge-gateway`) and Supabase Edge Functions (`cron-dispatcher`, `webhook-receiver`).
4. Add `apps/jobs` standalone worker + Windows Task Scheduler & startup scripts (`scripts/windows/*`) for **Mode B** local office server fallback.

## Phase 4: Desktop POS Isolation & Verification
1. Configure isolated dev/test Electron identity (`com.retailerp.posdesktop.verceltest`, `Retail ERP POS Test`) and `electron-updater` `beta` channel.
2. Run `npm install`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm run build:pages`, and `npm run build:windows`.
3. Re-hash `D:\multi-store-retail-erp` and verify 0 modifications.
