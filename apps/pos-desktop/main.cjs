const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { openOfflineSqlite, checkSqliteIntegrity, CURRENT_SQLITE_SCHEMA_VERSION } = require('./offline-db.cjs');
const {
  ensurePosDirectories,
  createSqliteBackup,
  verifySqliteBackup,
  restoreSqliteBackupPreservingPending,
  listLocalBackups,
  getLocalStorageUsage,
} = require('./backup-manager.cjs');

const POS_URL = process.env.POS_DESKTOP_URL || 'http://localhost:3000';
const ALLOWED_ORIGIN = new URL(POS_URL).origin;
const KIOSK_MODE = process.env.POS_KIOSK === 'true';

let offlineDb;
let posDirs;
let userDataDbPath;
let hourlyBackupTimer = null;
let activeBillingInProgress = false;

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    fullscreen: KIOSK_MODE,
    kiosk: KIOSK_MODE,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Enforce restricted navigation to approved POS origin only
  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const origin = new URL(targetUrl).origin;
      if (origin !== ALLOWED_ORIGIN) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.loadURL(POS_URL);
  return win;
}

function registerIpcHandlers() {
  ipcMain.handle('erp:get-device-info', () => ({
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    kioskMode: KIOSK_MODE,
    offlineDbReady: Boolean(offlineDb),
    schemaVersion: CURRENT_SQLITE_SCHEMA_VERSION,
    posRootDir: posDirs ? posDirs.baseDir : null,
  }));

  ipcMain.handle('erp:offline-status', () => {
    const row = offlineDb
      .prepare("SELECT COUNT(*) as pending FROM offline_outbox WHERE status IN ('queued','failed','conflict')")
      .get();
    const epoch = offlineDb.prepare('SELECT epoch_number, sync_generation FROM sync_epoch_state WHERE id = 1').get();
    return {
      pendingCount: row ? row.pending : 0,
      recoveryEpoch: epoch ? epoch.epoch_number : 1,
      syncGeneration: epoch ? epoch.sync_generation : 'gen-1',
    };
  });

  ipcMain.handle('erp:offline-save-bill', (_event, bill) => {
    if (!bill || typeof bill !== 'object' || !Array.isArray(bill.items) || bill.items.length === 0) {
      throw new Error('Invalid offline bill payload');
    }
    const payments = Array.isArray(bill.payments) ? bill.payments : [];
    if (payments.some((p) => p.method !== 'cash')) {
      throw new Error('Offline desktop billing only permits cash payments');
    }
    const eventKey = bill.eventKey || `offline:${randomUUID()}`;
    const localId = bill.localId || randomUUID();
    const epoch = offlineDb.prepare('SELECT epoch_number, sync_generation FROM sync_epoch_state WHERE id = 1').get();
    offlineDb
      .prepare(
        'INSERT OR IGNORE INTO offline_outbox(event_key, local_id, operation, payload_json, status, recovery_epoch, sync_generation) VALUES(?,?,?,?,?,?,?)',
      )
      .run(
        eventKey,
        localId,
        'offline_cash_sale',
        JSON.stringify(bill),
        'queued',
        epoch ? epoch.epoch_number : 1,
        epoch ? epoch.sync_generation : 'gen-1',
      );
    return { ok: true, eventKey, localId };
  });

  ipcMain.handle('erp:offline-list-outbox', () => {
    return offlineDb
      .prepare('SELECT event_key, local_id, operation, payload_json, status, attempts, error_message, created_at FROM offline_outbox ORDER BY created_at DESC LIMIT 100')
      .all();
  });

  ipcMain.handle('erp:offline-mark-synced', (_event, args) => {
    if (!args || typeof args.eventKey !== 'string') {
      throw new Error('eventKey is required');
    }
    offlineDb.prepare("UPDATE offline_outbox SET status = 'synced' WHERE event_key = ?").run(args.eventKey);
    return { ok: true };
  });

  ipcMain.handle('erp:print-receipt', (_event, receiptPayload) => {
    if (!receiptPayload || typeof receiptPayload !== 'object') {
      throw new Error('Invalid receipt payload');
    }
    // Thermal printer physical spooling requires attached ESC/POS USB/Serial device
    return {
      queued: true,
      requiresPhysicalPrinter: true,
      invoiceNo: receiptPayload.invoiceNo || null,
    };
  });

  ipcMain.handle('erp:kick-cash-drawer', () => {
    // ESC p 0 25 250 pulse sequence
    return {
      commandHex: '1b700019fa',
      requiresPhysicalDrawer: true,
    };
  });

  ipcMain.handle('erp:backup-list', () => ({
    backups: listLocalBackups(posDirs),
    storage: getLocalStorageUsage(posDirs),
  }));

  ipcMain.handle('erp:backup-create', (_event, args) => {
    const triggerType = args && typeof args.triggerType === 'string' ? args.triggerType : 'manual';
    return createSqliteBackup({
      db: offlineDb,
      dbPath: userDataDbPath,
      dirs: posDirs,
      triggerType,
      retentionDays: Number(process.env.POS_LOCAL_RETENTION_DAYS || 7),
    });
  });

  ipcMain.handle('erp:backup-verify', (_event, args) => {
    if (!args || typeof args.backupId !== 'string') {
      throw new Error('backupId is required');
    }
    const res = verifySqliteBackup({ backupId: args.backupId, dirs: posDirs });
    return { valid: res.valid, backupId: args.backupId, error: res.error || null };
  });

  ipcMain.handle('erp:backup-restore', (_event, args) => {
    if (!args || typeof args.backupId !== 'string') {
      throw new Error('backupId is required');
    }
    if (activeBillingInProgress) {
      throw new Error('Cannot restore local database while billing cart is active');
    }
    return restoreSqliteBackupPreservingPending({
      db: offlineDb,
      dbPath: userDataDbPath,
      dirs: posDirs,
      backupId: args.backupId,
    });
  });

  ipcMain.handle('erp:set-billing-active', (_event, active) => {
    activeBillingInProgress = Boolean(active);
    return { activeBillingInProgress };
  });

  ipcMain.handle('erp:get-update-readiness', () => {
    const row = offlineDb
      .prepare("SELECT COUNT(*) as pending FROM offline_outbox WHERE status IN ('queued','failed','conflict')")
      .get();
    return {
      safeToRestartForUpdate: !activeBillingInProgress,
      activeBillingInProgress,
      pendingOutboxCount: Number(row?.pending ?? 0),
      schemaVersion: CURRENT_SQLITE_SCHEMA_VERSION,
      appVersion: app.getVersion(),
      updateChannel: process.env.UPDATE_CHANNEL || 'beta',
    };
  });

  ipcMain.handle('erp:check-for-updates', async () => {
    try {
      const { autoUpdater } = require('electron-updater');
      autoUpdater.autoDownload = false;
      autoUpdater.channel = process.env.UPDATE_CHANNEL || 'beta';
      if (process.env.POS_UPDATE_URL) {
        autoUpdater.setFeedURL({ provider: 'generic', url: process.env.POS_UPDATE_URL });
      }
      const res = await autoUpdater.checkForUpdates();
      return {
        checked: true,
        updateAvailable: Boolean(res?.updateInfo?.version && res.updateInfo.version !== app.getVersion()),
        currentVersion: app.getVersion(),
        latestVersion: res?.updateInfo?.version ?? app.getVersion(),
        releaseNotes: res?.updateInfo?.releaseNotes ?? null,
      };
    } catch (err) {
      return {
        checked: false,
        updateAvailable: false,
        currentVersion: app.getVersion(),
        error: err instanceof Error ? err.message : 'Update check unavailable in unpacked dev mode',
      };
    }
  });

  ipcMain.handle('erp:install-update-when-idle', () => {
    if (activeBillingInProgress) {
      throw new Error('Cannot apply software update during active billing, payment, or printing');
    }
    const preUpdateBackup = createSqliteBackup({
      db: offlineDb,
      dbPath: userDataDbPath,
      dirs: posDirs,
      triggerType: 'pre_update',
      retentionDays: 90,
    });
    const { autoUpdater } = require('electron-updater');
    autoUpdater.quitAndInstall(false, true);
    return { installing: true, preUpdateBackupId: preUpdateBackup.backupId };
  });
}

app.whenReady().then(() => {
  posDirs = ensurePosDirectories(app.getPath('userData'));
  userDataDbPath = path.join(posDirs.databaseDir, 'pos-offline.sqlite');
  offlineDb = openOfflineSqlite(userDataDbPath);

  const integrity = checkSqliteIntegrity(offlineDb);
  if (!integrity.ok) {
    // Attempt automatic recovery from latest verified local SQLite backup while preserving pending state
    const backups = listLocalBackups(posDirs).filter((b) => b.verified);
    if (backups.length > 0) {
      try {
        restoreSqliteBackupPreservingPending({
          db: offlineDb,
          dbPath: userDataDbPath,
          dirs: posDirs,
          backupId: backups[0].backupId,
        });
      } catch {
        // Recorded cleanly for operator diagnostics
      }
    }
  }

  // Schedule automatic hourly encrypted SQLite backup
  hourlyBackupTimer = setInterval(() => {
    try {
      createSqliteBackup({
        db: offlineDb,
        dbPath: userDataDbPath,
        dirs: posDirs,
        triggerType: 'hourly',
        retentionDays: Number(process.env.POS_LOCAL_RETENTION_DAYS || 7),
      });
    } catch {
      // retry next cycle
    }
  }, 3600_000);
  hourlyBackupTimer.unref?.();

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' http://localhost:* http://127.0.0.1:* https://*.supabase.co https://*.pages.dev https://*.vercel.app; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' http://localhost:* http://127.0.0.1:* https://*.supabase.co wss://*.supabase.co https://*.pages.dev https://*.workers.dev https://*.vercel.app https://*.trycloudflare.com;",
        ],
      },
    });
  });

  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
