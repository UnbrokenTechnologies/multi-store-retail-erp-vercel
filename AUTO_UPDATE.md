# POS Desktop Auto-Update (`AUTO_UPDATE.md`)

## Implementation (`apps/pos-desktop/main.cjs` + `preload.cjs`)
- Uses `electron-updater` configured in `apps/pos-desktop/package.json` with a separate `beta` channel targeting `multi-store-retail-erp-vercel` (never pushing updates to the original POS app).
- **Zero Embedded Secrets**: No GitHub PATs or server secrets are bundled inside the installer.
- **Active Billing Safety Guard**:
  - Renderer updates `erp:set-billing-active` during cart/payment/printing.
  - `erp:get-update-readiness` reports `safeToRestartForUpdate` and `pendingOutboxCount`.
  - `erp:install-update-when-idle` strictly refuses to restart if `activeBillingInProgress === true` and automatically creates a verified `pre_update` local SQLite `.posbak` backup (90-day retention) before calling `autoUpdater.quitAndInstall`.

## Code-Signing Cost Note
- Unsigned NSIS installers trigger Windows SmartScreen warnings on first launch. Eliminating SmartScreen requires an Authenticode / EV Code Signing certificate (commercial CA fee), which cannot be bypassed in software without an external certificate.
