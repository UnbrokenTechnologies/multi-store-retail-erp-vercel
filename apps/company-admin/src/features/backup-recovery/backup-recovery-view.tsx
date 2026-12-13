'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Archive,
  Clock,
  DatabaseBackup,
  Download,
  HardDrive,
  History,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { generateIdempotencyKey } from '@multi-store-retail-erp/utils';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  LoadingSkeleton,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';
import type {
  BackupArtifactDto,
  BackupOverviewResponse,
  BackupSettingsDto,
  RestoreJobDto,
  RestorePointsResponse,
  RestoreRequestDto,
  SyncQuarantineDto,
} from './backup-recovery.types';
import { RecoveryWizard } from './recovery-wizard';

type BackupSubmodule =
  | 'overview'
  | 'automatic'
  | 'manual'
  | 'history'
  | 'restore-points'
  | 'restore-db'
  | 'date-rollback'
  | 'store-recovery'
  | 'tx-recovery'
  | 'local-pos'
  | 'approvals'
  | 'recovery-history'
  | 'sync-conflicts'
  | 'maintenance'
  | 'settings'
  | 'free-quotas';

const SUBMODULES: Array<{ key: BackupSubmodule; label: string }> = [
  { key: 'overview', label: 'Backup Overview' },
  { key: 'automatic', label: 'Automatic Backup' },
  { key: 'manual', label: 'Manual Backup' },
  { key: 'history', label: 'Backup History' },
  { key: 'restore-points', label: 'Restore Points' },
  { key: 'restore-db', label: 'Restore Database' },
  { key: 'date-rollback', label: 'Date-wise Rollback' },
  { key: 'store-recovery', label: 'Store-wise Recovery' },
  { key: 'tx-recovery', label: 'Transaction Recovery' },
  { key: 'local-pos', label: 'Local POS Backups' },
  { key: 'approvals', label: 'Pending Approvals' },
  { key: 'recovery-history', label: 'Recovery History' },
  { key: 'sync-conflicts', label: 'Sync Conflicts' },
  { key: 'maintenance', label: 'Maintenance Mode' },
  { key: 'settings', label: 'Backup Settings' },
  { key: 'free-quotas', label: 'Free Quotas & Usage' },
];

interface StoreOption {
  id: string;
  code: string;
  location_id: string;
  locations?: { name?: string } | null;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupRecoveryView() {
  const { pushToast } = useErp();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<BackupSubmodule>('overview');

  // History filters
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Manual backup state
  const [manualType, setManualType] = useState<'manual' | 'pre_migration' | 'fy_end' | 'store_closing'>('manual');
  const [manualProvider, setManualProvider] = useState<'local_encrypted' | 'supabase_private' | 's3_compatible'>('local_encrypted');
  const [manualReason, setManualReason] = useState('Administrator on-demand verified snapshot');
  const [busy, setBusy] = useState(false);

  // Maintenance control state
  const [maintMode, setMaintMode] = useState<'full_system' | 'store_specific' | 'terminal_specific' | 'read_only'>('full_system');
  const [maintReason, setMaintReason] = useState('Scheduled recovery / schema validation window');
  const [maintLocId, setMaintLocId] = useState('');

  // Undo recovery state
  const [undoTargetReqId, setUndoTargetReqId] = useState<string | null>(null);
  const [undoReason, setUndoReason] = useState('');
  const [undoPassword, setUndoPassword] = useState('');
  const [undoPhrase, setUndoPhrase] = useState('');

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<BackupSettingsDto | null>(null);

  const overviewUrl = `/backups?fromDate=${encodeURIComponent(filterFrom)}&toDate=${encodeURIComponent(filterTo)}&backupType=${encodeURIComponent(filterType)}&status=${encodeURIComponent(filterStatus)}`;

  const overviewQuery = useQuery({
    queryKey: ['dr-backups-overview', filterFrom, filterTo, filterType, filterStatus],
    queryFn: () => apiFetch<BackupOverviewResponse>(overviewUrl),
  });

  const restorePointsQuery = useQuery({
    queryKey: ['dr-restore-points'],
    queryFn: () => apiFetch<RestorePointsResponse>('/recovery/restore-points'),
  });

  const historyQuery = useQuery({
    queryKey: ['dr-recovery-history'],
    queryFn: () =>
      apiFetch<{
        requests: RestoreRequestDto[];
        jobs: RestoreJobDto[];
        epoch: { epochNumber: number; syncGeneration: string; masterDataVersion: string };
      }>('/recovery/history'),
  });

  const syncConflictsQuery = useQuery({
    queryKey: ['dr-sync-conflicts'],
    queryFn: () =>
      apiFetch<{
        quarantinedEvents: SyncQuarantineDto[];
        legacyConflicts: Array<Record<string, unknown>>;
      }>('/recovery/sync-conflicts'),
  });

  const maintenanceQuery = useQuery({
    queryKey: ['dr-maintenance-status'],
    queryFn: () =>
      apiFetch<{
        maintenance: {
          active: boolean;
          mode: string;
          reason: string;
          postRecoveryIntegrityPending: boolean;
          locationIds: string[];
        };
        epoch: { epochNumber: number; syncGeneration: string };
      }>('/maintenance/status'),
  });

  const storesQuery = useQuery({
    queryKey: ['stores-list'],
    queryFn: () => apiFetch<StoreOption[]>('/stores'),
  });

  const quotasQuery = useQuery({
    queryKey: ['dr-free-quotas'],
    queryFn: () =>
      apiFetch<{
        zeroMandatorySubscriptionTargetInr: number;
        thresholds: { warningPercent: number; highPercent: number; criticalPercent: number };
        warnings: string[];
        measuredAt: string;
        metrics: Array<{
          provider: string;
          metricKey: string;
          label: string;
          usedValue: number | null;
          limitValue: number;
          unit: string;
          usagePercent: number | null;
          thresholdLevel: string;
          source: string;
          notes: string;
        }>;
        topTables: Array<{ tableName: string; estimatedRows: number; totalBytes: number }>;
      }>('/quotas/summary'),
  });

  useEffect(() => {
    if (overviewQuery.data?.settings && !settingsForm) {
      setSettingsForm(overviewQuery.data.settings);
      setManualProvider(overviewQuery.data.settings.storageProvider);
    }
  }, [overviewQuery.data?.settings, settingsForm]);

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['dr-backups-overview'] }),
      qc.invalidateQueries({ queryKey: ['dr-restore-points'] }),
      qc.invalidateQueries({ queryKey: ['dr-recovery-history'] }),
      qc.invalidateQueries({ queryKey: ['dr-sync-conflicts'] }),
      qc.invalidateQueries({ queryKey: ['dr-maintenance-status'] }),
      qc.invalidateQueries({ queryKey: ['dr-free-quotas'] }),
    ]);
  }

  async function handleRunManualBackup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ artifact: BackupArtifactDto }>('/backups/manual', {
        method: 'POST',
        body: {
          backupType: manualType,
          storageProvider: manualProvider,
          reason: manualReason,
          includeNonDbManifest: true,
        },
      });
      await refreshAll();
      pushToast({
        title: 'Encrypted backup verified',
        description: `Artifact ${res.artifact.id.slice(0, 8)} (${formatBytes(res.artifact.encryptedSizeBytes)}) verified with SHA-256 & AES-256-GCM.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Backup failed',
        description: err instanceof Error ? err.message : 'Unable to create backup',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyBackup(id: string) {
    setBusy(true);
    try {
      const res = await apiFetch<{ verified: boolean; notes: string }>(`/backups/${id}/verify`, {
        method: 'POST',
      });
      await refreshAll();
      pushToast({
        title: res.verified ? 'Integrity check passed' : 'Integrity check failed',
        description: res.notes,
        variant: res.verified ? 'success' : 'error',
      });
    } catch (err) {
      pushToast({
        title: 'Verification error',
        description: err instanceof Error ? err.message : 'Error verifying backup',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadBackup(id: string) {
    try {
      const link = await apiFetch<{
        downloadUrl: string;
        warning: string;
        directObjectStorage?: boolean;
      }>(`/backups/${id}/download`);
      const apiBase =
        process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '').replace(/\/api\/v1$/, '') ||
        'http://127.0.0.1:4000';
      const token =
        typeof window !== 'undefined' ? window.sessionStorage.getItem('erp_access_token') : null;
      const targetUrl = link.directObjectStorage
        ? link.downloadUrl
        : `${apiBase}/api/v1${link.downloadUrl}`;
      const resp = await fetch(targetUrl, {
        headers: !link.directObjectStorage && token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error(`Download failed (${resp.status})`);
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `retail-erp-${id.slice(0, 8)}.erpbak`;
      a.click();
      URL.revokeObjectURL(objUrl);
      pushToast({ title: 'Encrypted backup downloaded', description: link.warning, variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Download failed',
        description: err instanceof Error ? err.message : 'Error downloading artifact',
        variant: 'error',
      });
    }
  }

  async function handleDeleteBackup(id: string) {
    setBusy(true);
    try {
      await apiFetch(`/backups/${id}`, { method: 'DELETE' });
      await refreshAll();
      pushToast({ title: 'Expired backup removed', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Delete blocked',
        description: err instanceof Error ? err.message : 'Protected backup cannot be deleted',
        variant: 'warning',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSchedulerTick() {
    setBusy(true);
    try {
      const res = await apiFetch<{ triggered: string[]; missed: string[] }>('/backups/scheduler/tick', {
        method: 'POST',
      });
      await refreshAll();
      pushToast({
        title: 'Scheduler evaluated (Asia/Kolkata)',
        description: `Triggered: ${res.triggered.join(', ') || 'none'} · Missed catch-ups: ${res.missed.join(', ') || 'none'}`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Scheduler tick failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settingsForm) return;
    setBusy(true);
    try {
      const saved = await apiFetch<BackupSettingsDto>('/backup-settings', {
        method: 'PATCH',
        body: settingsForm,
      });
      setSettingsForm(saved);
      await refreshAll();
      pushToast({ title: 'Backup schedule & retention settings saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleEnforceRetention() {
    setBusy(true);
    try {
      const res = await apiFetch<{ expiredIds: string[]; reclaimableBytes: number }>(
        '/backups/retention/enforce',
        { method: 'POST' },
      );
      await refreshAll();
      pushToast({
        title: 'Retention policy enforced',
        description: `Removed ${res.expiredIds.length} expired archive(s) (${formatBytes(res.reclaimableBytes)} reclaimed).`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Retention enforcement failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveOrReject(reqId: string, decision: 'approved' | 'rejected') {
    setBusy(true);
    try {
      await apiFetch(`/recovery/requests/${reqId}/approve`, {
        method: 'POST',
        body: { decision },
      });
      await refreshAll();
      pushToast({ title: `Recovery request ${decision}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Approval decision failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleUndoSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!undoTargetReqId) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ safetyBackupArtifactId: string; restoredItems: number; newEpoch: number }>(
        `/recovery/requests/${undoTargetReqId}/undo`,
        {
          method: 'POST',
          body: {
            reason: undoReason,
            adminPassword: undoPassword,
            confirmationPhrase: undoPhrase,
            idempotencyKey: generateIdempotencyKey('rec-undo'),
          },
        },
      );
      setUndoTargetReqId(null);
      setUndoReason('');
      setUndoPassword('');
      setUndoPhrase('');
      await refreshAll();
      pushToast({
        title: 'Recovery undone cleanly',
        description: `Restored ${res.restoredItems} item(s); new Epoch #${res.newEpoch}.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Undo recovery failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveQuarantine(id: string, resolution: 'reconcile_post' | 'reject_preserve_audit') {
    setBusy(true);
    try {
      await apiFetch(`/recovery/sync-conflicts/${id}/resolve`, {
        method: 'POST',
        body: { resolution, notes: `Resolved by administrator (${resolution})` },
      });
      await refreshAll();
      pushToast({ title: `Quarantined transaction ${resolution}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Conflict resolution failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMaintenance(active: boolean) {
    setBusy(true);
    try {
      const updated = await apiFetch('/maintenance/control', {
        method: 'POST',
        body: {
          active,
          mode: maintMode,
          reason: maintReason,
          locationIds: maintMode === 'store_specific' && maintLocId ? [maintLocId] : [],
        },
      });
      await refreshAll();
      window.dispatchEvent(
        new CustomEvent('erp-maintenance-updated', {
          detail: { maintenance: updated, epoch: maintenanceQuery.data?.epoch },
        }),
      );
      pushToast({
        title: active ? 'Maintenance mode enabled' : 'Maintenance mode deactivated',
        variant: active ? 'warning' : 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Maintenance update failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  const overview = overviewQuery.data;
  const metrics = overview?.metrics;
  const stores = storesQuery.data ?? [];
  const pendingRequests = (historyQuery.data?.requests ?? []).filter((r) => r.status === 'pending_approval');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-2">
            <DatabaseBackup className="h-5 w-5 text-[#2563EB]" />
            Enterprise Backup, Smart Rollback &amp; Disaster Recovery
          </h2>
          <p className="text-xs text-slate-500">
            Single-Company Multi-Store Protection · IST 00:00 Scheduler · AES-256-GCM Backups · Epoch #{metrics?.recoveryEpoch ?? 1}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {maintenanceQuery.data?.maintenance?.active && (
            <Badge variant="warning">Maintenance Active ({maintenanceQuery.data.maintenance.mode})</Badge>
          )}
          <Button size="sm" variant="outline" onClick={() => void refreshAll()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* 15 Submodule Navigation Pills */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E2E8F0] dark:border-slate-800 pb-3">
        {SUBMODULES.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700 hover:border-[#2563EB]'
              }`}
            >
              {tab.label}
              {tab.key === 'approvals' && pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ''}
            </button>
          );
        })}
      </div>

      {overviewQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          {/* 1. BACKUP OVERVIEW */}
          {activeTab === 'overview' && metrics && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card>
                  <CardContent className="p-4 space-y-1">
                    <div className="text-[11px] text-slate-500">Backup Health</div>
                    <Badge
                      variant={
                        metrics.backupHealth === 'healthy'
                          ? 'success'
                          : metrics.backupHealth === 'degraded'
                            ? 'error'
                            : 'warning'
                      }
                    >
                      {metrics.backupHealth.toUpperCase()}
                    </Badge>
                    <div className="text-[11px] text-slate-400">
                      Verification: {metrics.lastVerificationStatus}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 space-y-1">
                    <div className="text-[11px] text-slate-500">Last Successful Backup</div>
                    <div className="text-sm font-bold">
                      {metrics.lastSuccessfulBackupAt
                        ? new Date(metrics.lastSuccessfulBackupAt).toLocaleString()
                        : 'No snapshots yet'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Next IST: {metrics.nextScheduledBackupIst}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 space-y-1">
                    <div className="text-[11px] text-slate-500">Encrypted Storage Used</div>
                    <div className="text-sm font-bold">
                      {formatBytes(metrics.totalStorageBytes)} / {metrics.storageQuotaMb} MB
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {metrics.totalSnapshots} verified snapshot(s) ({metrics.storageUsagePercent}%)
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 space-y-1">
                    <div className="text-[11px] text-slate-500">DR Targets &amp; POS Terminals</div>
                    <div className="text-sm font-bold">
                      RPO {metrics.rpoTargetHours}h · RTO {metrics.rtoTargetMinutes}m
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Local POS: {metrics.localPosDevicesReporting} reporting ({metrics.stalePosDevicesCount} stale)
                    </div>
                  </CardContent>
                </Card>
              </div>

              {(overview?.notifications ?? []).length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-[#2563EB]" />
                      Recent Backup &amp; Recovery Alerts
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {(overview?.notifications ?? []).slice(0, 6).map((n) => (
                      <div
                        key={n.id}
                        className="flex items-start justify-between gap-3 rounded-md border border-[#E2E8F0] dark:border-slate-800 p-2.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold flex items-center gap-2">
                            <Badge variant={n.severity === 'error' ? 'error' : n.severity === 'warning' ? 'warning' : 'success'}>
                              {n.eventType}
                            </Badge>
                            {n.title}
                          </div>
                          <div className="text-slate-500 mt-0.5">{n.message}</div>
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {new Date(n.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* 2. AUTOMATIC BACKUP */}
          {activeTab === 'automatic' && metrics && overview && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#2563EB]" />
                  Automatic Backup Scheduler (Asia/Kolkata)
                </CardTitle>
                <Button size="sm" disabled={busy} onClick={() => void handleSchedulerTick()}>
                  <Play className="h-3.5 w-3.5" />
                  Run Scheduler Check Now
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="rounded border p-3">
                    <div className="font-semibold">Daily Closing Snapshot</div>
                    <div className="text-slate-500 mt-1">
                      {overview.settings.autoDailyEnabled ? 'Enabled' : 'Disabled'} at{' '}
                      {overview.settings.dailyBackupTimeIst} IST
                    </div>
                  </div>
                  <div className="rounded border p-3">
                    <div className="font-semibold">Weekly Full Archive</div>
                    <div className="text-slate-500 mt-1">
                      {overview.settings.autoWeeklyEnabled ? 'Enabled (Every Sunday)' : 'Disabled'}
                    </div>
                  </div>
                  <div className="rounded border p-3">
                    <div className="font-semibold">Month-End &amp; FY-End</div>
                    <div className="text-slate-500 mt-1">
                      Monthly: {overview.settings.autoMonthlyEnabled ? 'On' : 'Off'} · FY-End:{' '}
                      {overview.settings.autoFyEndEnabled ? 'On' : 'Off'}
                    </div>
                  </div>
                  <div className="rounded border p-3">
                    <div className="font-semibold">Missed Schedule Guard</div>
                    <div className="text-slate-500 mt-1">
                      Due: {metrics.dueSchedulesNow.join(', ') || 'None'} · Missed:{' '}
                      {metrics.missedSchedulesNow.join(', ') || 'None'}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* 3. MANUAL BACKUP */}
          {activeTab === 'manual' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Archive className="h-4 w-4 text-[#2563EB]" />
                  Trigger Verified Encrypted Manual Backup
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleRunManualBackup} className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Select
                    id="manual-backup-type"
                    label="Backup Type"
                    value={manualType}
                    onChange={(e) => setManualType(e.target.value as typeof manualType)}
                  >
                    <option value="manual">Manual Snapshot</option>
                    <option value="pre_migration">Pre-Migration Safety Snapshot (Protected)</option>
                    <option value="fy_end">Financial Year-End Statutory Archive (Legal Hold)</option>
                    <option value="store_closing">Store Closing Snapshot</option>
                  </Select>
                  <Select
                    id="manual-backup-provider"
                    label="Storage Target"
                    value={manualProvider}
                    onChange={(e) => setManualProvider(e.target.value as typeof manualProvider)}
                  >
                    <option value="local_encrypted">Dedicated Encrypted Off-Site Directory</option>
                    <option value="supabase_private">Supabase Private Storage + Local Mirror</option>
                    <option value="s3_compatible">S3-Compatible Object Storage + Local Mirror</option>
                  </Select>
                  <Input
                    id="manual-backup-reason"
                    label="Backup Reason"
                    required
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                  />
                  <div className="md:col-span-3">
                    <Button type="submit" disabled={busy}>
                      <ShieldCheck className="h-4 w-4" />
                      {busy ? 'Creating, Encrypting & Verifying...' : 'Create & Verify Backup Now'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* 4. BACKUP HISTORY */}
          {activeTab === 'history' && (
            <Card>
              <CardHeader>
                <CardTitle>Encrypted Backup Artifacts &amp; Integrity History</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Input
                    aria-label="Filter from date"
                    type="date"
                    value={filterFrom}
                    onChange={(e) => setFilterFrom(e.target.value)}
                    className="h-8 w-36 text-xs"
                  />
                  <Input
                    aria-label="Filter to date"
                    type="date"
                    value={filterTo}
                    onChange={(e) => setFilterTo(e.target.value)}
                    className="h-8 w-36 text-xs"
                  />
                  <Select
                    aria-label="Filter backup type"
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value)}
                    className="h-8 w-36 text-xs"
                  >
                    <option value="">All Types</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="manual">Manual</option>
                    <option value="pre_restore">Pre-Restore</option>
                    <option value="fy_end">FY End</option>
                  </Select>
                  <Select
                    aria-label="Filter job status"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="h-8 w-32 text-xs"
                  >
                    <option value="">All Status</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                  </Select>
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-[#E2E8F0] dark:border-slate-800 text-left text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Created</th>
                      <th className="py-2 pr-3">Type / Provider</th>
                      <th className="py-2 pr-3">Sizes (Raw → Enc)</th>
                      <th className="py-2 pr-3">SHA-256 Checksum</th>
                      <th className="py-2 pr-3">Integrity</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                    {(overview?.artifacts ?? []).map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 pr-3">{new Date(a.createdAt).toLocaleString()}</td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={a.backupType === 'pre_restore' ? 'warning' : 'primary'}>
                            {a.backupType}
                          </Badge>{' '}
                          <span className="text-slate-500">{a.storageProvider}</span>
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {formatBytes(a.rawSizeBytes)} → {formatBytes(a.encryptedSizeBytes)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">
                          {a.ciphertextSha256.slice(0, 16)}...
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={a.verified ? 'success' : 'error'}>
                            {a.verified ? 'Verified' : 'Failed'}
                          </Badge>
                        </td>
                        <td className="py-2.5 flex flex-wrap gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => void handleVerifyBackup(a.id)}>
                            Verify
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => void handleDownloadBackup(a.id)}>
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => void handleDeleteBackup(a.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* 5. RESTORE POINTS */}
          {activeTab === 'restore-points' && restorePointsQuery.data && (
            <Card>
              <CardHeader>
                <CardTitle>Available Recovery Points &amp; Supabase PITR Capability</CardTitle>
                <Badge variant={restorePointsQuery.data.pitrAvailable ? 'success' : 'warning'}>
                  PITR: {restorePointsQuery.data.pitrAvailable ? 'Enabled' : 'Snapshot + Rollback Mode'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-3">
                  <div>{restorePointsQuery.data.pitrStatusNote}</div>
                  <div className="mt-1 text-slate-600 dark:text-slate-300">
                    Earliest: {restorePointsQuery.data.earliestAvailableRecoveryPoint || '—'} · Latest:{' '}
                    {restorePointsQuery.data.latestAvailableRecoveryPoint || '—'} · Est. RTO:{' '}
                    {restorePointsQuery.data.estimatedRecoveryTimeMinutes} min
                  </div>
                </div>
                <div className="space-y-2">
                  {restorePointsQuery.data.snapshots.map((sp) => (
                    <div key={sp.id} className="flex items-center justify-between border rounded p-2.5">
                      <div>
                        <div className="font-semibold">{sp.label}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {sp.ciphertextSha256.slice(0, 20)}... · {formatBytes(sp.encryptedSizeBytes)}
                        </div>
                      </div>
                      <Badge variant={sp.verified ? 'success' : 'warning'}>
                        {sp.verified ? 'Verified' : 'Unverified'}
                      </Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* 6, 7, 8, 9. WIZARD SUBMODULES */}
          {(activeTab === 'date-rollback' ||
            activeTab === 'store-recovery' ||
            activeTab === 'tx-recovery' ||
            activeTab === 'restore-db') && (
            <RecoveryWizard
              key={activeTab}
              initialMethod={
                activeTab === 'store-recovery'
                  ? 'store_wise_recovery'
                  : activeTab === 'tx-recovery'
                    ? 'transaction_reversal'
                    : activeTab === 'restore-db'
                      ? 'full_database_restore'
                      : 'smart_date_rollback'
              }
              initialScopeType={
                activeTab === 'store-recovery'
                  ? 'single_store'
                  : activeTab === 'tx-recovery'
                    ? 'transaction'
                    : activeTab === 'restore-db'
                      ? 'full_database'
                      : 'company_date_range'
              }
              stores={stores}
              restorePoints={restorePointsQuery.data}
              onCompleted={refreshAll}
            />
          )}

          {/* 10. LOCAL POS BACKUPS */}
          {activeTab === 'local-pos' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-[#2563EB]" />
                  Local POS Terminal Backups (SQLite &amp; IndexedDB Telemetry)
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {(overview?.localDevices ?? []).length === 0 ? (
                  <div className="text-xs text-slate-500 py-8 text-center">
                    No POS terminals have reported local SQLite/IndexedDB backups yet.
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="border-b text-left text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Device</th>
                        <th className="py-2 pr-3">Engine</th>
                        <th className="py-2 pr-3">Trigger</th>
                        <th className="py-2 pr-3">Pending Outbox</th>
                        <th className="py-2 pr-3">Size &amp; Epoch</th>
                        <th className="py-2">Verified</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(overview?.localDevices ?? []).map((d) => (
                        <tr key={d.deviceId}>
                          <td className="py-2 pr-3 font-mono">{d.deviceId.slice(0, 8)}</td>
                          <td className="py-2 pr-3 uppercase">{d.storageType}</td>
                          <td className="py-2 pr-3">{d.triggerType}</td>
                          <td className="py-2 pr-3">{d.pendingOutboxCount}</td>
                          <td className="py-2 pr-3">
                            {formatBytes(d.sizeBytes)} · Epoch #{d.recoveryEpoch}
                          </td>
                          <td className="py-2">
                            <Badge variant={d.verified ? 'success' : 'error'}>
                              {d.verified ? 'Verified' : 'Failed'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          )}

          {/* 11. PENDING RECOVERY APPROVALS */}
          {activeTab === 'approvals' && (
            <Card>
              <CardHeader>
                <CardTitle>Pending &amp; Recent Recovery Approval Requests</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(historyQuery.data?.requests ?? []).length === 0 ? (
                  <div className="text-slate-500 py-6 text-center">No recovery requests submitted yet.</div>
                ) : (
                  (historyQuery.data?.requests ?? []).map((r) => (
                    <div key={r.id} className="border rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold flex items-center gap-2">
                          <Badge variant={r.status === 'approved' || r.status === 'completed' ? 'success' : 'warning'}>
                            {r.status}
                          </Badge>
                          {r.method} ({r.scopeType})
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          Reason: {r.reason} · Plan Hash: <span className="font-mono">{r.planHash}</span>
                        </div>
                      </div>
                      {r.status === 'pending_approval' && (
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => void handleApproveOrReject(r.id, 'rejected')}>
                            Reject
                          </Button>
                          <Button size="sm" onClick={() => void handleApproveOrReject(r.id, 'approved')}>
                            Approve
                          </Button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          {/* 12. RECOVERY HISTORY & UNDO */}
          {activeTab === 'recovery-history' && (
            <div className="space-y-4">
              {undoTargetReqId && (
                <Card className="border-amber-300">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <RotateCcw className="h-4 w-4 text-[#F59E0B]" />
                      Undo Executed Recovery (Controlled Reversal)
                    </CardTitle>
                    <Button size="sm" variant="ghost" onClick={() => setUndoTargetReqId(null)}>
                      Close
                    </Button>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleUndoSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <Input
                        id="undo-reason"
                        label="Undo Reason"
                        required
                        value={undoReason}
                        onChange={(e) => setUndoReason(e.target.value)}
                      />
                      <Input
                        id="undo-password"
                        label="Administrator Password"
                        type="password"
                        required
                        value={undoPassword}
                        onChange={(e) => setUndoPassword(e.target.value)}
                      />
                      <Input
                        id="undo-phrase"
                        label='Type "CONFIRM UNDO"'
                        required
                        value={undoPhrase}
                        onChange={(e) => setUndoPhrase(e.target.value)}
                      />
                      <div className="md:col-span-3">
                        <Button type="submit" disabled={busy}>
                          Create Pre-Undo Safety Backup &amp; Undo Recovery
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <History className="h-4 w-4 text-[#2563EB]" />
                    Recovery Execution History &amp; Epoch Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {(historyQuery.data?.jobs ?? []).map((j) => (
                    <div key={j.id} className="border rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-semibold flex items-center gap-2">
                          <Badge variant={j.status === 'completed' ? 'success' : 'warning'}>{j.status}</Badge>
                          {j.method} · Epoch #{j.preEpoch} → #{j.postEpoch}
                        </div>
                        <div className="text-slate-500">
                          Safety Backup: <span className="font-mono">{j.safetyBackupArtifactId}</span> ·{' '}
                          Reversed {j.rollbackTransactions.length} entries · Preserved{' '}
                          {j.validationReport.preservedSubsequentInvoicesCount} subsequent invoices
                        </div>
                      </div>
                      {j.status === 'completed' && (
                        <Button size="sm" variant="outline" onClick={() => setUndoTargetReqId(j.restoreRequestId)}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Undo Recovery
                        </Button>
                      )}
                    </div>
                  ))}
                  {(historyQuery.data?.jobs ?? []).length === 0 && (
                    <div className="text-slate-500 py-6 text-center">No recovery jobs executed yet.</div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* 13. SYNC CONFLICT MANAGEMENT */}
          {activeTab === 'sync-conflicts' && (
            <Card>
              <CardHeader>
                <CardTitle>Recovery-Quarantined Offline Transactions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(syncConflictsQuery.data?.quarantinedEvents ?? []).length === 0 ? (
                  <div className="text-slate-500 py-6 text-center">
                    No stale-epoch quarantined offline transactions.
                  </div>
                ) : (
                  (syncConflictsQuery.data?.quarantinedEvents ?? []).map((q) => (
                    <div key={q.id} className="border rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold flex items-center gap-2">
                          <Badge variant={q.status === 'quarantined' ? 'warning' : 'success'}>{q.status}</Badge>
                          <span className="font-mono">{q.eventKey}</span> (Device Epoch #{q.deviceEpoch} vs Server #{q.serverEpoch})
                        </div>
                        <div className="text-slate-500 mt-0.5">{q.reason}</div>
                      </div>
                      {q.status === 'quarantined' && (
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => void handleResolveQuarantine(q.id, 'reject_preserve_audit')}>
                            Reject (Preserve Audit)
                          </Button>
                          <Button size="sm" onClick={() => void handleResolveQuarantine(q.id, 'reconcile_post')}>
                            Reconcile &amp; Post
                          </Button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          {/* 14. MAINTENANCE MODE */}
          {activeTab === 'maintenance' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-[#F59E0B]" />
                  Centralized Maintenance Mode Controls
                </CardTitle>
                <Badge variant={maintenanceQuery.data?.maintenance?.active ? 'warning' : 'success'}>
                  {maintenanceQuery.data?.maintenance?.active ? 'LOCKED' : 'OPERATIONAL'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Select
                    id="maint-mode"
                    label="Lock Mode"
                    value={maintMode}
                    onChange={(e) => setMaintMode(e.target.value as typeof maintMode)}
                  >
                    <option value="full_system">Full System Maintenance</option>
                    <option value="store_specific">Store-Specific Maintenance</option>
                    <option value="terminal_specific">Terminal-Specific Restriction</option>
                    <option value="read_only">Read-Only Access</option>
                  </Select>
                  {maintMode === 'store_specific' && (
                    <Select
                      id="maint-store"
                      label="Target Store"
                      value={maintLocId}
                      onChange={(e) => setMaintLocId(e.target.value)}
                    >
                      <option value="">Select Store</option>
                      {stores.map((s) => (
                        <option key={s.id} value={s.location_id}>
                          {s.code} · {s.locations?.name}
                        </option>
                      ))}
                    </Select>
                  )}
                  <Input
                    id="maint-reason"
                    label="Maintenance Reason"
                    value={maintReason}
                    onChange={(e) => setMaintReason(e.target.value)}
                  />
                </div>
                <div className="flex gap-2">
                  <Button variant="danger" disabled={busy} onClick={() => void handleToggleMaintenance(true)}>
                    Enable Maintenance Lock
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => void handleToggleMaintenance(false)}>
                    Disable Maintenance Lock
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* 15. BACKUP SETTINGS */}
          {activeTab === 'settings' && settingsForm && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-4 w-4 text-[#2563EB]" />
                  Backup Schedules, Storage &amp; Statutory Retention Policy
                </CardTitle>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleEnforceRetention()}>
                  Enforce Retention Now
                </Button>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <Input
                    id="cfg-tz"
                    label="Scheduler Timezone"
                    value={settingsForm.timezone}
                    onChange={(e) => setSettingsForm({ ...settingsForm, timezone: e.target.value })}
                  />
                  <Input
                    id="cfg-daily-time"
                    label="Daily Backup Time (IST HH:MM)"
                    value={settingsForm.dailyBackupTimeIst}
                    onChange={(e) => setSettingsForm({ ...settingsForm, dailyBackupTimeIst: e.target.value })}
                  />
                  <Select
                    id="cfg-provider"
                    label="Primary Storage Provider"
                    value={settingsForm.storageProvider}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        storageProvider: e.target.value as BackupSettingsDto['storageProvider'],
                      })
                    }
                  >
                    <option value="local_encrypted">Local Encrypted Off-Site Disk</option>
                    <option value="supabase_private">Supabase Private Storage</option>
                    <option value="s3_compatible">AWS S3-Compatible Storage</option>
                  </Select>
                  <Input
                    id="cfg-quota"
                    label="Storage Quota (MB)"
                    type="number"
                    value={String(settingsForm.storageQuotaMb)}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, storageQuotaMb: Number(e.target.value || 51200) })
                    }
                  />
                  <Input
                    id="cfg-ret-daily"
                    label="Daily Retention (Days)"
                    type="number"
                    value={String(settingsForm.retentionDailyDays)}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, retentionDailyDays: Number(e.target.value || 30) })
                    }
                  />
                  <Input
                    id="cfg-ret-weekly"
                    label="Weekly Retention (Weeks)"
                    type="number"
                    value={String(settingsForm.retentionWeeklyWeeks)}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, retentionWeeklyWeeks: Number(e.target.value || 12) })
                    }
                  />
                  <Input
                    id="cfg-ret-monthly"
                    label="Monthly Retention (Months)"
                    type="number"
                    value={String(settingsForm.retentionMonthlyMonths)}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, retentionMonthlyMonths: Number(e.target.value || 12) })
                    }
                  />
                  <Input
                    id="cfg-ret-prerestore"
                    label="Pre-Restore Safety (Min 90 Days)"
                    type="number"
                    min={90}
                    value={String(settingsForm.retentionPreRestoreDays)}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        retentionPreRestoreDays: Math.max(90, Number(e.target.value || 90)),
                      })
                    }
                  />
                  <div className="md:col-span-4 flex flex-wrap gap-4 text-xs pt-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.autoDailyEnabled}
                        onChange={(e) => setSettingsForm({ ...settingsForm, autoDailyEnabled: e.target.checked })}
                      />
                      Auto Daily (00:00 IST)
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.autoWeeklyEnabled}
                        onChange={(e) => setSettingsForm({ ...settingsForm, autoWeeklyEnabled: e.target.checked })}
                      />
                      Auto Weekly (Sunday)
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.offsiteCopyEnabled}
                        onChange={(e) => setSettingsForm({ ...settingsForm, offsiteCopyEnabled: e.target.checked })}
                      />
                      Off-Site Redundant Copy
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.notifyOnFailure}
                        onChange={(e) => setSettingsForm({ ...settingsForm, notifyOnFailure: e.target.checked })}
                      />
                      Notify on Failure / Missed Backup
                    </label>
                  </div>
                  <div className="md:col-span-4 pt-2">
                    <Button type="submit" disabled={busy}>
                      Save Backup &amp; Retention Settings
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {activeTab === 'free-quotas' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-sm">
                  <span>Zero-Subscription Free Quota &amp; Capacity Monitor (₹0/mo Target)</span>
                  <Badge variant="primary">
                    Thresholds: {quotasQuery.data?.thresholds.warningPercent ?? 70}% /{' '}
                    {quotasQuery.data?.thresholds.highPercent ?? 85}% /{' '}
                    {quotasQuery.data?.thresholds.criticalPercent ?? 95}%
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {quotasQuery.data?.warnings && quotasQuery.data.warnings.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                    {quotasQuery.data.warnings.map((w) => (
                      <div key={w}>Warning: {w}</div>
                    ))}
                  </div>
                )}
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {(quotasQuery.data?.metrics ?? []).map((m) => (
                    <div
                      key={m.metricKey}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {m.label}
                        </span>
                        <Badge
                          variant={
                            m.thresholdLevel === 'critical_95'
                              ? 'error'
                              : m.thresholdLevel === 'warning_85' || m.thresholdLevel === 'warning_70'
                                ? 'warning'
                                : m.source === 'measured'
                                  ? 'success'
                                  : 'neutral'
                          }
                        >
                          {m.source === 'measured' ? `${m.usagePercent ?? 0}%` : 'Unmeasured'}
                        </Badge>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        Provider: <strong>{m.provider}</strong>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        Usage:{' '}
                        {m.usedValue === null
                          ? `Unavailable (Limit: ${m.limitValue.toLocaleString()} ${m.unit})`
                          : m.unit === 'bytes'
                            ? `${formatBytes(m.usedValue)} / ${formatBytes(m.limitValue)}`
                            : `${m.usedValue.toLocaleString()} / ${m.limitValue.toLocaleString()} ${m.unit}`}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.notes}</div>
                    </div>
                  ))}
                </div>
                {quotasQuery.data?.topTables && quotasQuery.data.topTables.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-left">
                          <th className="py-2 pr-3">PostgreSQL Table</th>
                          <th className="py-2 pr-3">Estimated Rows</th>
                          <th className="py-2">Total Size</th>
                        </tr>
                      </thead>
                      <tbody>
                        {quotasQuery.data.topTables.map((t) => (
                          <tr
                            key={t.tableName}
                            className="border-b border-slate-100 dark:border-slate-800/60"
                          >
                            <td className="py-1.5 pr-3 font-mono">{t.tableName}</td>
                            <td className="py-1.5 pr-3">{t.estimatedRows.toLocaleString()}</td>
                            <td className="py-1.5">{formatBytes(t.totalBytes)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
