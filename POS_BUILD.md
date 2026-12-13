# Windows Desktop POS Build & Isolation (`POS_BUILD.md`)

## Test Identity Isolation (Mandatory)
- **App ID**: `com.retailerp.posdesktop.verceltest` (original uses `com.retailerp.posdesktop`)
- **Product Name**: `Retail ERP POS Test` (original uses `Retail ERP POS`)
- **Local UserData Folder**: `Retail ERP POS Test` (configurable via `POS_USERDATA_FOLDER`)
- **SQLite Database**: Built-in `node:sqlite` (`DatabaseSync`) — zero external SQLite or Node.js installation required for cashiers.
- **Output Directory**: `D:\multi-store-retail-erp-vercel\apps\pos-desktop\release`

## Local Build Commands
```bash
npx turbo run build --filter=@multi-store-retail-erp/pos-desktop...
npm run build:windows
```

## GitHub Actions Automated Windows Build
- Workflow: [build-pos-windows.yml](file:///D:/multi-store-retail-erp-vercel/.github/workflows/build-pos-windows.yml)
- Runs on `windows-latest`, runs `npm ci`, typecheck, tests, builds workspace dependencies, packages NSIS `.exe` installer, and uploads build artifacts. Releases publish **only** on `pos-v*` tags (never on routine dev commits).

## Approved Production Migration Strategy (Future Cutover Only)
1. Validate test installer (`Retail ERP POS Test`) on staging POS hardware.
2. Only after explicit administrator approval, update `appId`, `productName`, `POS_USERDATA_FOLDER`, and `POS_DESKTOP_URL` to production values, preserving existing `pos-offline.sqlite` via additive `openOfflineSqlite` column migrations (`CURRENT_SQLITE_SCHEMA_VERSION = 2`) and mandatory `pre_update` `.posbak` backup.
