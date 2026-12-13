# Deployment Guide — Cloudflare Free + Local Server (₹0/mo) & Optional Vercel Hobby

## 1. Mode A — Cloudflare Pages Free (All 4 Web Apps, Commercial-Safe, ₹0/mo)

Because all four Next.js apps (`retail-pos`, `back-office`, `stock-audit`, `company-admin`) are 100% client-rendered App Router workspaces, building with `NEXT_OUTPUT_MODE=export` produces pure static bundles (`out/`) with **0 ms Worker CPU** and **unlimited free requests**.

| Project Name | Root Directory | Build Command | Output Directory | Required Env Vars |
|---|---|---|---|---|
| `retail-erp-pos` | `apps/retail-pos` | `npm install --prefix ../.. && npx turbo run build --filter=@multi-store-retail-erp/retail-pos` | `out` | `NEXT_OUTPUT_MODE=export`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL` |
| `retail-erp-back-office` | `apps/back-office` | `npm install --prefix ../.. && npx turbo run build --filter=@multi-store-retail-erp/back-office` | `out` | Same as above |
| `retail-erp-stock-audit` | `apps/stock-audit` | `npm install --prefix ../.. && npx turbo run build --filter=@multi-store-retail-erp/stock-audit` | `out` | Same as above |
| `retail-erp-company-admin` | `apps/company-admin` | `npm install --prefix ../.. && npx turbo run build --filter=@multi-store-retail-erp/company-admin` | `out` | Same as above |

---

## 2. Mode B — Local Office Server + Cloudflare Tunnel (₹0/mo Central API & Heavy Jobs)

1. Copy `.env.local-server.example` to `.env` on the office Windows/Linux PC.
2. Build shared packages, API, and Jobs worker:
   ```bash
   npm install
   npm run build:api
   npx turbo run build --filter=@multi-store-retail-erp/jobs
   ```
3. Register Windows auto-start & daily 00:00 IST backup tasks:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/windows/register-local-server.ps1
   powershell -ExecutionPolicy Bypass -File scripts/windows/register-backup-task.ps1
   ```
4. Expose **only** the NestJS HTTP port (`127.0.0.1:4000`) over HTTPS via **Cloudflare Tunnel (`cloudflared`)** (`cloudflared tunnel route dns erp-api api.yourdomain-or-tunnel`). Never expose PostgreSQL or admin OS ports to the public internet.
5. **Uptime & Hardware Requirements**: Standard office PC (4+ GB RAM, Windows 10/11 or Ubuntu 22.04+, UPS power backup, stable broadband). If the internet drops, Electron POS continues offline cash billing in SQLite and syncs automatically upon reconnect.

---

## 3. Optional Mode C — Vercel Projects (Non-Commercial Hobby Testing OR Paid Pro Commercial)

| Vercel Project Name | Framework Preset | Root Directory | Install Command | Build Command | Node.js | Duration / Region |
|---|---|---|---|---|---|---|
| `retail-erp-vercel-admin` | Next.js | `apps/company-admin` | `npm install --prefix ../..` | `npx turbo run build --filter=@multi-store-retail-erp/company-admin` | 22.x | `bom1` (Mumbai) |
| `retail-erp-vercel-back-office` | Next.js | `apps/back-office` | `npm install --prefix ../..` | `npx turbo run build --filter=@multi-store-retail-erp/back-office` | 22.x | `bom1` |
| `retail-erp-vercel-pos` | Next.js | `apps/retail-pos` | `npm install --prefix ../..` | `npx turbo run build --filter=@multi-store-retail-erp/retail-pos` | 22.x | `bom1` |
| `retail-erp-vercel-stock-audit` | Next.js | `apps/stock-audit` | `npm install --prefix ../..` | `npx turbo run build --filter=@multi-store-retail-erp/stock-audit` | 22.x | `bom1` |
| `retail-erp-vercel-api` | NestJS | `apps/api` | `npm install --prefix ../..` | `npx turbo run build --filter=@multi-store-retail-erp/api` | 22.x | 60s / `bom1` |

- **Commercial Vercel Hosting Cost**: Vercel Hobby is ₹0/mo (personal/non-commercial testing only; 1 cron/day max). Commercial Vercel usage requires Vercel Pro (\$20/seat/month + usage overages).
