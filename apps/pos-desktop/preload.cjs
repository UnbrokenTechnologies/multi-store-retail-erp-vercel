const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_CHANNELS = new Set([
  'erp:get-device-info',
  'erp:offline-status',
  'erp:offline-save-bill',
  'erp:offline-list-outbox',
  'erp:offline-mark-synced',
  'erp:print-receipt',
  'erp:kick-cash-drawer',
  'erp:backup-list',
  'erp:backup-create',
  'erp:backup-verify',
  'erp:backup-restore',
  'erp:set-billing-active',
  'erp:get-update-readiness',
  'erp:check-for-updates',
  'erp:install-update-when-idle',
]);

function safeInvoke(channel, payload) {
  if (!ALLOWED_CHANNELS.has(channel)) {
    return Promise.reject(new Error(`Blocked IPC channel: ${channel}`));
  }
  return ipcRenderer.invoke(channel, payload);
}

contextBridge.exposeInMainWorld('retailErpDesktop', {
  getDeviceInfo: () => safeInvoke('erp:get-device-info'),
  getOfflineStatus: () => safeInvoke('erp:offline-status'),
  saveOfflineBill: (bill) => safeInvoke('erp:offline-save-bill', bill),
  listOutbox: () => safeInvoke('erp:offline-list-outbox'),
  markSynced: (eventKey) => safeInvoke('erp:offline-mark-synced', { eventKey }),
  printReceipt: (receiptPayload) => safeInvoke('erp:print-receipt', receiptPayload),
  kickCashDrawer: () => safeInvoke('erp:kick-cash-drawer'),
  listLocalBackups: () => safeInvoke('erp:backup-list'),
  createLocalBackup: (triggerType = 'manual') => safeInvoke('erp:backup-create', { triggerType }),
  verifyLocalBackup: (backupId) => safeInvoke('erp:backup-verify', { backupId }),
  restoreLocalBackup: (backupId) => safeInvoke('erp:backup-restore', { backupId }),
  setBillingActive: (active) => safeInvoke('erp:set-billing-active', active),
  getUpdateReadiness: () => safeInvoke('erp:get-update-readiness'),
  checkForUpdates: () => safeInvoke('erp:check-for-updates'),
  installUpdateWhenIdle: () => safeInvoke('erp:install-update-when-idle'),
});
