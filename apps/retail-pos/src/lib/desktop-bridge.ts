export interface DesktopLocalBackupRecord {
  backupId: string;
  triggerType: string;
  filePath: string;
  checksumSha256: string;
  sizeBytes: number;
  pendingOutboxCount: number;
  verified: boolean;
  encrypted: boolean;
  recoveryEpoch: number;
  createdAtIso: string;
}

export interface RetailErpDesktopBridge {
  getDeviceInfo: () => Promise<{
    deviceId: string;
    appVersion: string;
    userDataDir: string;
    platform: string;
  }>;
  getOfflineStatus: () => Promise<{
    pendingCount: number;
    dbPath: string;
    walMode: boolean;
    recoveryEpoch: number;
  }>;
  saveOfflineBill: (bill: unknown) => Promise<{ saved: boolean; idempotencyKey: string }>;
  listOutbox: () => Promise<unknown[]>;
  markSynced: (eventKey: string) => Promise<{ synced: boolean }>;
  printReceipt: (receiptPayload: unknown) => Promise<{ printed: boolean }>;
  kickCashDrawer: () => Promise<{ opened: boolean }>;
  listLocalBackups: () => Promise<DesktopLocalBackupRecord[]>;
  createLocalBackup: (triggerType?: string) => Promise<DesktopLocalBackupRecord>;
  verifyLocalBackup: (backupId: string) => Promise<{
    valid: boolean;
    checksumSha256?: string;
    integrityOk?: boolean;
    error?: string;
  }>;
  restoreLocalBackup: (backupId: string) => Promise<{
    restored: boolean;
    preRestoreBackupId: string;
    preservedPendingCount: number;
  }>;
  setBillingActive: (active: boolean) => Promise<{ billingActive: boolean }>;
  getUpdateReadiness: () => Promise<{
    readyToInstallUpdate: boolean;
    billingActive: boolean;
    pendingOutboxCount: number;
    schemaVersion: number;
    appVersion: string;
  }>;
}

export function getDesktopBridge(): RetailErpDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { retailErpDesktop?: RetailErpDesktopBridge }).retailErpDesktop;
  return candidate ?? null;
}

export async function setDesktopBillingActive(active: boolean): Promise<void> {
  const bridge = getDesktopBridge();
  if (!bridge?.setBillingActive) return;
  try {
    await bridge.setBillingActive(active);
  } catch {
    // Ignore IPC errors outside Electron preload context
  }
}
