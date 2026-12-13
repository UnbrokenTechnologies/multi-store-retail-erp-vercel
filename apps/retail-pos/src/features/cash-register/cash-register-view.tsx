'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DatabaseBackup, Download, HardDrive, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  useErp,
} from '@multi-store-retail-erp/ui';
import {
  exportIndexedDbBackup,
  getIndexedDbMeta,
  getIndexedDbQuotaStats,
  listOfflineEvents,
  restoreIndexedDbBackupPreservingPending,
  type IndexedDbBackupBundle,
} from '../../lib/indexeddb-offline';
import { getDesktopBridge, type DesktopLocalBackupRecord } from '../../lib/desktop-bridge';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function CashRegisterView() {
  const { pushToast, selection } = useErp();
  const [registerId, setRegisterId] = useState('');
  const [openingRupees, setOpeningRupees] = useState('2000');
  const [sessionId, setSessionId] = useState('');
  const [countedRupees, setCountedRupees] = useState('2000');

  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [quotaStats, setQuotaStats] = useState<{ usageBytes: number; quotaBytes: number; usagePercent: number }>({
    usageBytes: 0,
    quotaBytes: 0,
    usagePercent: 0,
  });
  const [idbMeta, setIdbMeta] = useState<{ recoveryEpoch: number; syncGeneration: string; masterDataVersion: string }>({
    recoveryEpoch: 1,
    syncGeneration: 'gen-1',
    masterDataVersion: 'md-1',
  });
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [desktopBackups, setDesktopBackups] = useState<DesktopLocalBackupRecord[]>([]);
  const [desktopBusy, setDesktopBusy] = useState(false);
  const [isDesktopApp, setIsDesktopApp] = useState(false);

  const refreshLocalTelemetry = useCallback(async () => {
    const [quota, meta, events] = await Promise.all([
      getIndexedDbQuotaStats(),
      getIndexedDbMeta(),
      listOfflineEvents(),
    ]);
    setQuotaStats(quota);
    setIdbMeta(meta);
    setPendingOutboxCount(events.filter((e) => e.status !== 'synced').length);

    const bridge = getDesktopBridge();
    if (bridge) {
      setIsDesktopApp(true);
      try {
        const list = await bridge.listLocalBackups();
        setDesktopBackups(list);
      } catch {
        setDesktopBackups([]);
      }
    }
  }, []);

  useEffect(() => {
    void refreshLocalTelemetry();
  }, [refreshLocalTelemetry]);

  async function reportLocalBackupBestEffort(params: {
    backupId: string;
    triggerType: 'hourly' | 'day_closing' | 'manual' | 'pre_update' | 'pre_migration';
    storageType: 'sqlite' | 'indexeddb';
    checksumSha256: string;
    sizeBytes: number;
    pendingOutboxCount: number;
    verified: boolean;
    encrypted: boolean;
    recoveryEpoch: number;
    createdAtIso: string;
    deviceIdCandidate?: string;
  }) {
    if (!selection.locationId || !UUID_REGEX.test(selection.locationId)) return;
    if (!params.deviceIdCandidate || !UUID_REGEX.test(params.deviceIdCandidate)) return;
    try {
      await apiFetch('/backups/local-report', {
        method: 'POST',
        body: {
          deviceId: params.deviceIdCandidate,
          locationId: selection.locationId,
          backupId: params.backupId,
          triggerType: params.triggerType,
          storageType: params.storageType,
          checksumSha256: params.checksumSha256,
          sizeBytes: params.sizeBytes,
          pendingOutboxCount: params.pendingOutboxCount,
          verified: params.verified,
          encrypted: params.encrypted,
          recoveryEpoch: params.recoveryEpoch,
          createdAtIso: params.createdAtIso,
        },
      });
    } catch {
      // Telemetry report fails softly if offline
    }
  }

  async function handleExportIndexedDbBackup(triggerType: 'manual' | 'day_closing' = 'manual') {
    try {
      const bundle = await exportIndexedDbBackup({
        locationId: selection.locationId ?? null,
        passphrase: backupPassphrase.trim() || undefined,
      });
      const json = JSON.stringify(bundle, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `retail-pos-indexeddb-${triggerType}-${bundle.createdAtIso.replace(/[:.]/g, '-')}.erpidb.json`;
      a.click();
      URL.revokeObjectURL(url);

      pushToast({
        title: bundle.encrypted ? 'Encrypted IndexedDB backup exported' : 'IndexedDB backup exported',
        description: `SHA-256 ${bundle.checksumSha256.slice(0, 12)}... (Epoch ${bundle.recoveryEpoch})`,
        variant: 'success',
      });
      await refreshLocalTelemetry();
    } catch (err) {
      pushToast({
        title: 'IndexedDB backup failed',
        description: err instanceof Error ? err.message : 'Unable to export backup',
        variant: 'error',
      });
    }
  }

  async function handleImportIndexedDbBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const bundle = JSON.parse(text) as IndexedDbBackupBundle;
      const result = await restoreIndexedDbBackupPreservingPending(
        bundle,
        backupPassphrase.trim() || undefined,
      );
      pushToast({
        title: 'IndexedDB restored safely',
        description: `Restored ${result.restoredCatalogCount} catalog item(s); preserved ${result.preservedPendingCount} pending offline bill(s).`,
        variant: 'success',
      });
      await refreshLocalTelemetry();
    } catch (err) {
      pushToast({
        title: 'IndexedDB restore failed',
        description: err instanceof Error ? err.message : 'Verification or decryption error',
        variant: 'error',
      });
    }
  }

  async function handleDesktopBackup(triggerType: 'manual' | 'day_closing') {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    setDesktopBusy(true);
    try {
      const [rec, info] = await Promise.all([bridge.createLocalBackup(triggerType), bridge.getDeviceInfo()]);
      await reportLocalBackupBestEffort({
        backupId: rec.backupId,
        triggerType,
        storageType: 'sqlite',
        checksumSha256: rec.checksumSha256,
        sizeBytes: rec.sizeBytes,
        pendingOutboxCount: rec.pendingOutboxCount,
        verified: rec.verified,
        encrypted: rec.encrypted,
        recoveryEpoch: rec.recoveryEpoch,
        createdAtIso: rec.createdAtIso,
        deviceIdCandidate: info.deviceId,
      });
      pushToast({
        title: 'SQLite encrypted local backup created',
        description: `${rec.backupId} • SHA-256 ${rec.checksumSha256.slice(0, 12)}...`,
        variant: 'success',
      });
      await refreshLocalTelemetry();
    } catch (err) {
      pushToast({
        title: 'Local SQLite backup failed',
        description: err instanceof Error ? err.message : 'Error creating backup',
        variant: 'error',
      });
    } finally {
      setDesktopBusy(false);
    }
  }

  async function handleVerifyDesktopBackup(backupId: string) {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    setDesktopBusy(true);
    try {
      const res = await bridge.verifyLocalBackup(backupId);
      if (res.valid) {
        pushToast({ title: 'Local backup verified', description: `Integrity & checksum valid (${backupId})`, variant: 'success' });
      } else {
        pushToast({ title: 'Backup integrity verification failed', description: res.error ?? 'Corrupted artifact', variant: 'error' });
      }
      await refreshLocalTelemetry();
    } finally {
      setDesktopBusy(false);
    }
  }

  async function handleRestoreDesktopBackup(backupId: string) {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    setDesktopBusy(true);
    try {
      const res = await bridge.restoreLocalBackup(backupId);
      pushToast({
        title: 'SQLite terminal state restored',
        description: `Safety snapshot ${res.preRestoreBackupId} created; preserved ${res.preservedPendingCount} pending offline invoice(s).`,
        variant: 'success',
      });
      await refreshLocalTelemetry();
    } catch (err) {
      pushToast({
        title: 'Local restore failed',
        description: err instanceof Error ? err.message : 'Restore blocked',
        variant: 'error',
      });
    } finally {
      setDesktopBusy(false);
    }
  }

  async function openShift(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ id: string }>('/pos/cash-sessions/open', {
        method: 'POST',
        body: { registerId, openingMinor: Math.round(Number(openingRupees) * 100) },
      });
      setSessionId(res.id);
      pushToast({ title: 'Cash shift opened', description: `Session ${res.id.slice(0, 8)}`, variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to open shift', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function closeShift(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/pos/cash-sessions/close', {
        method: 'POST',
        body: { sessionId, countedMinor: Math.round(Number(countedRupees) * 100) },
      });
      pushToast({ title: 'Day closing recorded', variant: 'success' });
      const bridge = getDesktopBridge();
      if (bridge) {
        await handleDesktopBackup('day_closing');
      }
    } catch (err) {
      pushToast({ title: 'Day closing failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Open Cashier Shift</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={openShift} className="space-y-3">
              <Input label="Billing Counter / Register ID" required placeholder="Register UUID" value={registerId} onChange={(e) => setRegisterId(e.target.value)} />
              <Input label="Opening Cash Float (INR)" required type="number" min="0" step="0.01" placeholder="2000.00" value={openingRupees} onChange={(e) => setOpeningRupees(e.target.value)} />
              <Button type="submit">Open Shift</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Close Shift & Day Closing</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={closeShift} className="space-y-3">
              <Input label="Cash Session ID" required placeholder="Cash Session UUID" value={sessionId} onChange={(e) => setSessionId(e.target.value)} />
              <Input label="Counted Closing Cash (INR)" required type="number" min="0" step="0.01" placeholder="2000.00" value={countedRupees} onChange={(e) => setCountedRupees(e.target.value)} />
              <Button type="submit" variant="secondary">Submit Day Closing</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <DatabaseBackup className="h-4 w-4 text-primary" />
            <CardTitle>Local Offline Backup & Terminal Recovery</CardTitle>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="neutral">Epoch {idbMeta.recoveryEpoch}</Badge>
            <Badge variant={pendingOutboxCount > 0 ? 'warning' : 'success'}>
              Pending Offline Bills: {pendingOutboxCount}
            </Badge>
            <Badge variant="neutral">
              Browser Storage: {Math.round(quotaStats.usageBytes / 1024)} KB ({quotaStats.usagePercent}%)
            </Badge>
            <Button variant="outline" size="sm" onClick={() => void refreshLocalTelemetry()}>
              <RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <Input
              label="Optional AES-GCM Backup Passphrase (min 8 chars)"
              type="password"
              placeholder="Passphrase for encrypted .erpidb export"
              value={backupPassphrase}
              onChange={(e) => setBackupPassphrase(e.target.value)}
            />
            <Button type="button" onClick={() => void handleExportIndexedDbBackup('manual')}>
              <Download className="h-4 w-4 mr-1.5" /> Export IndexedDB Backup
            </Button>
            <label className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 h-9">
              <Upload className="h-4 w-4 mr-1.5" /> Restore IndexedDB (Preserves Pending)
              <input type="file" accept=".json,.erpidb.json" className="hidden" onChange={handleImportIndexedDbBackup} />
            </label>
          </div>

          {isDesktopApp ? (
            <div className="border-t pt-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <HardDrive className="h-4 w-4 text-primary" />
                  <span>Windows Desktop SQLite Backups (VACUUM INTO + AES-256-GCM)</span>
                </div>
                <Button size="sm" disabled={desktopBusy} onClick={() => void handleDesktopBackup('manual')}>
                  Create Encrypted SQLite Backup
                </Button>
              </div>
              {desktopBackups.length === 0 ? (
                <p className="text-xs text-slate-500">No local SQLite snapshots recorded on this terminal yet.</p>
              ) : (
                <div className="overflow-x-auto border rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 border-b">
                      <tr>
                        <th className="text-left p-2">Backup ID</th>
                        <th className="text-left p-2">Trigger</th>
                        <th className="text-left p-2">Size</th>
                        <th className="text-left p-2">Pending Preserved</th>
                        <th className="text-left p-2">Status</th>
                        <th className="text-right p-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {desktopBackups.slice(0, 8).map((bk) => (
                        <tr key={bk.backupId} className="border-b last:border-b-0">
                          <td className="p-2 font-mono">{bk.backupId}</td>
                          <td className="p-2">{bk.triggerType}</td>
                          <td className="p-2">{(bk.sizeBytes / 1024).toFixed(1)} KB</td>
                          <td className="p-2">{bk.pendingOutboxCount}</td>
                          <td className="p-2">
                            <Badge variant={bk.verified ? 'success' : 'warning'}>
                              {bk.verified ? 'Verified' : 'Unverified'}
                            </Badge>
                          </td>
                          <td className="p-2 text-right space-x-2">
                            <Button size="sm" variant="outline" disabled={desktopBusy} onClick={() => void handleVerifyDesktopBackup(bk.backupId)}>
                              <ShieldCheck className="h-3.5 w-3.5 mr-1" /> Verify
                            </Button>
                            <Button size="sm" variant="secondary" disabled={desktopBusy} onClick={() => void handleRestoreDesktopBackup(bk.backupId)}>
                              Restore
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Note: Browser IndexedDB is temporary cache storage — always sync offline bills when online. Windows Electron Desktop POS additionally runs hourly AES-256-GCM SQLite WAL backups under AppData.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
