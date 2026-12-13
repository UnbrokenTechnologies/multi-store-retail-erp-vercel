# Architecture — Zero-Subscription Hybrid & Vercel-Compatible ERP

## Verified Provider Limits & Commercial Terms (2025/2026)

| Provider | Free Tier Quotas | Commercial Use | Role in Architecture |
|---|---|---|---|
| **Cloudflare Pages Free** | Unlimited static requests/bandwidth, 500 builds/mo, 20,000 files/deploy | Allowed | Hosts all 4 Next.js static exports (`retail-pos`, `back-office`, `stock-audit`, `company-admin`) at ₹0/mo with 0 ms CPU |
| **Cloudflare Workers Free** | 100,000 req/day, 10 ms CPU/invocation, 128 MB RAM | Allowed | `workers/erp-edge-gateway` lightweight CORS proxy & IST cron trigger |
| **Cloudflare R2 Free** | 10 GB/mo storage, $0 egress, 1M Class A / 10M Class B ops | Allowed | Off-site encrypted `.erpbak` backup storage (`s3_compatible` SigV4) |
| **Supabase Free** | 500 MB PostgreSQL, 1 GB Storage, 5 GB egress, 500k Edge Function invocations (2s CPU / 150s wall-clock), `pg_cron` supported, pauses after 7d inactivity, **no native backups/PITR** | Allowed | Central PostgreSQL, Auth, Realtime, Edge Functions, Durable PG Job Queue |
| **Vercel Hobby** | 1M invocations/mo, 300s max duration, **max 1 cron/day per expression** | **Non-Commercial / Personal Only** | Optional testing/preview via `vercel.json` per app; never use Hobby for commercial store production |
| **GitHub Free** | Unlimited CI minutes for public repos; 2,000 Linux-equiv min/mo for private repos | Allowed | Source control + CI + Windows EXE builds (`build-pos-windows.yml`) |

## Architecture Diagram

```mermaid
flowchart LR
  POS["Retail POS Desktop (Electron + SQLite)"] --> GW["Cloudflare Worker / Tunnel HTTPS"]
  WEB["4 Web Apps (Cloudflare Pages Free Static / Vercel Hobby Test)"] --> GW
  GW --> API["NestJS API (Mode B Local Server OR Vercel Fluid Compute)"]
  API --> DB["Supabase Free PostgreSQL + RLS + Durable Jobs + pg_cron"]
  API --> R2["Cloudflare R2 Free (10 GB AES-256-GCM Backups)"]
  JOBS["Mode B Durable Worker (apps/jobs) / Windows Task Scheduler"] --> DB
  JOBS --> R2
```
