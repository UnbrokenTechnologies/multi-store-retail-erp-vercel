# Production Blockers, Limitations & Zero-Subscription Cost Report

## 1. Mandatory Cloud Subscription Cost: ₹0/month
Using **Mode A (Cloudflare Pages Free + Cloudflare Workers Free + Cloudflare R2 Free + Supabase Free)** combined with **Mode B (Office PC Local Server NestJS + Durable Worker + Windows Task Scheduler)** achieves **₹0/month** mandatory cloud subscription cost while preserving **100% of business features**.

## 2. Verified Infrastructure Limitations & Exact Blockers

| # | Area | Exact Limitation / Blocker | Handling in New Project |
|---|---|---|---|
| 1 | **Vercel Hobby Commercial Terms** | Vercel Hobby prohibits commercial business use and caps cron frequency to 1/day. | `vercel.json` configs provided for non-commercial testing only; commercial ₹0/mo production uses Mode A (Cloudflare Pages/Workers Free) + Mode B (Local Server). |
| 2 | **Supabase Free 500 MB & 7-Day Pause & No Native PITR** | Supabase Free caps DB at 500 MB, File Storage at 1 GB, pauses inactive projects after 7 days, and provides no native PITR/daily backups. | Real-time `QuotasModule` alerts at 70%/85%/95%; Mode B local `pg_dump` + R2 encrypted `.erpbak` backups + smart IST date-wise reversal preserve full recovery without paid PITR; self-hosted PostgreSQL fallback plan documented when DB approaches 500 MB. |
| 3 | **Pending Additive Migrations (`0012`–`0015`) on Live DB** | Existing production Supabase (`qmmdnvicntoeuqgtsajp`) must not be modified without explicit approval. | `0012`–`0015` preserved in `supabase/migrations/`; `JobsService` & `BackupService` include JSONB `settings` compatibility fallback until approved migration cutover. |
| 4 | **Serverless `pg_dump` / `pg_restore` Binaries** | Vercel Functions & Edge Functions lack PostgreSQL client binaries and cannot restore a managed database via HTTP request. | Mode B local office server / operator workstation executes `pg_dump` / `pg_restore`; serverless mode creates verified logical table snapshots to Cloudflare R2 / Supabase Storage. |
| 5 | **LIVE Payment Provider Credentials & Static Outbound IP** | Payment adapters run in `MOCK` mode (`PAYMENT_MODE=MOCK`). Real UPI/Card charges require official merchant keys, KYC, physical EDC hardware, and static IP allowlisting where mandated by banks/gateways. | Keep `PAYMENT_MODE=MOCK` until credentials & Mode B static-IP/NAT egress are verified. |
| 6 | **Physical POS Hardware** | USB/Serial thermal printers, RJ11 cash drawers, RS-232 scales, and physical EDC terminals require on-site hardware testing. | ESC/POS commands & IPC channels preserved; requires attached store hardware for live sign-off. |
| 7 | **Windows Authenticode Code Signing** | Unsigned Electron NSIS `.exe` triggers Windows SmartScreen prompts; EV/OV code signing certificates have a commercial CA cost. | Separate `beta` test installer built cleanly; production code-signing certificate requires explicit user procurement if SmartScreen removal is desired. |
