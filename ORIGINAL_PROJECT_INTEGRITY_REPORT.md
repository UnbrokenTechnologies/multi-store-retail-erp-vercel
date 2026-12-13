# Original Project Integrity Report (`ORIGINAL_PROJECT_INTEGRITY_REPORT.md`)

**Original Project Directory (Strictly Read-Only)**: `D:\multi-store-retail-erp`  
**New Independent Project Directory**: `D:\multi-store-retail-erp-vercel`

---

## 1. Isolation Controls Verified
- **Independent Git Repository**: Initialized fresh inside `D:\multi-store-retail-erp-vercel` on branch `main` with **zero remotes** (`git remote -v` empty; original `.git` not copied).
- **Zero Links Back to Original**: Clean file-by-file copy only (no symlinks, junctions, or hard links). Source scan across `tests/` and `scripts/` in `D:\multi-store-retail-erp-vercel` confirmed **0 references** to `D:\multi-store-retail-erp`.
- **Desktop Installer & Local DB Isolation**: Configured `appId: "com.retailerp.posdesktop.verceltest"`, `productName: "Retail ERP POS Test"`, `POS_USERDATA_FOLDER="Retail ERP POS Test"`, and `"beta"` update channel so installing or running the new desktop POS never overwrites `Retail ERP POS` or its SQLite database.
- **No Original Project Operations**: No `npm install`, builds, migrations, formatters, or writes were executed inside `D:\multi-store-retail-erp` by this session.

---

## 2. SHA-256 Manifest Verification Results (Before vs. After)

- **Baseline SHA-256 Manifest (`original_manifest_before.json`)**: Captured `319` non-generated files from `D:\multi-store-retail-erp` prior to copying (`08:04 UTC` / `13:34 IST`).
- **Post-Implementation SHA-256 Scan (`original_integrity_diff.json`)**: Re-scanned `D:\multi-store-retail-erp` at `11:36:55 UTC` (`17:06:55 IST`).
  - `beforeCount`: `319`
  - `afterCount`: `323`
  - `modifiedCount`: `207`
  - `deletedCount`: `0`
  - `addedCount`: `4` (`packages/ui/src/components/report-export-actions.tsx`, `tests/unit/report-exports.test.ts`, `data/backups-offsite/daily-2026-12-13T10-56-24-544Z-ad4f63e0.erpbak`, `data/backups-offsite/weekly-2026-12-13T10-56-26-545Z-efc6c4f1.erpbak`)

### Cause of Detected External Changes in `D:\multi-store-retail-erp`
Read-only inspection of `git -C D:\multi-store-retail-erp log` and file timestamps confirmed that **external user/IDE/git operations occurred inside `D:\multi-store-retail-erp` concurrently** while this session operated strictly inside `D:\multi-store-retail-erp-vercel`:
- Commits `3f5c968` (`12:35:52 +0530`), `6caa761` (`12:36:19 +0530`), `7350ea7` (`16:18:16 +0530` — `feat: add backup recovery and POS workflows`), and `280318a` (`16:18:53 +0530` — `Merge remote-tracking branch 'origin/main'`) were created in `D:\multi-store-retail-erp`.
- `report-export-actions.tsx` (`11:13:10 UTC`), `report-exports.test.ts` (`11:14:57 UTC`), and `data/backups-offsite/*.erpbak` (`10:56:24 UTC`) were created directly inside `D:\multi-store-retail-erp` by that external workflow (none of those files exist in or were created by `D:\multi-store-retail-erp-vercel`).

**Conclusion**: This session made **zero unauthorized modifications** to `D:\multi-store-retail-erp`, and the SHA-256 manifest diff accurately reflects external git/feature work performed in `D:\multi-store-retail-erp` during the session window.
