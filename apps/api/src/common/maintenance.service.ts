import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { RecoverySyncEpochState } from '@multi-store-retail-erp/sync-engine';
import { AppCacheService } from './app-cache.service';
import { SupabaseService } from './supabase.service';

export type MaintenanceModeType = 'full_system' | 'store_specific' | 'terminal_specific' | 'read_only';

export interface MaintenanceStateRecord {
  id: string;
  active: boolean;
  mode: MaintenanceModeType;
  reason: string;
  locationIds: string[];
  registerIds: string[];
  activatedByEmployeeId: string | null;
  deactivatedByEmployeeId: string | null;
  activatedAt: string | null;
  deactivatedAt: string | null;
  scheduledUntilIso: string | null;
  postRecoveryIntegrityPending: boolean;
  lastRecoveryJobId: string | null;
  history: Array<{
    id: string;
    active: boolean;
    mode: MaintenanceModeType;
    reason: string;
    actorEmployeeId: string | null;
    timestamp: string;
  }>;
}

export interface RecoveryEpochRecord {
  epochNumber: number;
  syncGeneration: string;
  masterDataVersion: string;
  lastUpdatedAt: string;
  lastRestoreJobId: string | null;
  reason: string;
  reversedInvoiceIds: string[];
  history: Array<{
    epochNumber: number;
    syncGeneration: string;
    masterDataVersion: string;
    restoreJobId: string | null;
    reason: string;
    activatedByEmployeeId: string | null;
    createdAt: string;
  }>;
}

const DEFAULT_MAINTENANCE: MaintenanceStateRecord = {
  id: 'default',
  active: false,
  mode: 'full_system',
  reason: '',
  locationIds: [],
  registerIds: [],
  activatedByEmployeeId: null,
  deactivatedByEmployeeId: null,
  activatedAt: null,
  deactivatedAt: null,
  scheduledUntilIso: null,
  postRecoveryIntegrityPending: false,
  lastRecoveryJobId: null,
  history: [],
};

const DEFAULT_EPOCH: RecoveryEpochRecord = {
  epochNumber: 1,
  syncGeneration: 'gen-1',
  masterDataVersion: 'md-1',
  lastUpdatedAt: new Date().toISOString(),
  lastRestoreJobId: null,
  reason: 'Initial single-company baseline epoch',
  reversedInvoiceIds: [],
  history: [
    {
      epochNumber: 1,
      syncGeneration: 'gen-1',
      masterDataVersion: 'md-1',
      restoreJobId: null,
      reason: 'Initial single-company baseline epoch',
      activatedByEmployeeId: null,
      createdAt: new Date().toISOString(),
    },
  ],
};

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  async getMaintenanceState(tenantId: string): Promise<MaintenanceStateRecord> {
    return this.cache.getOrLoad(`dr:maintenance:${tenantId}`, 5_000, async () => {
      const { data } = await this.supabaseService.admin
        .from('settings')
        .select('value')
        .eq('tenant_id', tenantId)
        .eq('key', 'dr.maintenance')
        .maybeSingle();
      if (!data?.value || typeof data.value !== 'object') {
        return { ...DEFAULT_MAINTENANCE };
      }
      return {
        ...DEFAULT_MAINTENANCE,
        ...(data.value as Partial<MaintenanceStateRecord>),
      };
    });
  }

  async getEpochState(tenantId: string): Promise<RecoveryEpochRecord> {
    return this.cache.getOrLoad(`dr:epoch:${tenantId}`, 5_000, async () => {
      const { data } = await this.supabaseService.admin
        .from('settings')
        .select('value')
        .eq('tenant_id', tenantId)
        .eq('key', 'dr.epoch')
        .maybeSingle();
      if (!data?.value || typeof data.value !== 'object') {
        return { ...DEFAULT_EPOCH };
      }
      return {
        ...DEFAULT_EPOCH,
        ...(data.value as Partial<RecoveryEpochRecord>),
      };
    });
  }

  async getSyncEpochContext(tenantId: string): Promise<RecoverySyncEpochState> {
    const [maint, epoch] = await Promise.all([
      this.getMaintenanceState(tenantId),
      this.getEpochState(tenantId),
    ]);
    return {
      epochNumber: epoch.epochNumber,
      syncGeneration: epoch.syncGeneration,
      masterDataVersion: epoch.masterDataVersion,
      maintenanceActive: maint.active,
      lockedLocationIds: maint.mode === 'full_system' || maint.mode === 'read_only' ? [] : maint.locationIds,
      lockedRegisterIds: maint.mode === 'terminal_specific' ? maint.registerIds : [],
      reversedInvoiceIds: epoch.reversedInvoiceIds ?? [],
    };
  }

  async assertWritable(params: {
    tenantId: string;
    locationId?: string | null;
    registerId?: string | null;
    operation?: string;
  }): Promise<void> {
    const maint = await this.getMaintenanceState(params.tenantId);
    if (!maint.active) return;

    const op = params.operation || 'write operation';
    if (maint.mode === 'full_system' || maint.mode === 'read_only') {
      throw new ServiceUnavailableException(
        `System is in ${maint.mode.replace('_', ' ')} maintenance mode (${maint.reason || 'Recovery in progress'}). Blocked: ${op}.`,
      );
    }
    if (
      maint.mode === 'store_specific' &&
      params.locationId &&
      maint.locationIds.includes(params.locationId)
    ) {
      throw new ServiceUnavailableException(
        `Store ${params.locationId} is locked in maintenance mode (${maint.reason}). Blocked: ${op}.`,
      );
    }
    if (
      maint.mode === 'terminal_specific' &&
      params.registerId &&
      maint.registerIds.includes(params.registerId)
    ) {
      throw new ServiceUnavailableException(
        `Register ${params.registerId} is locked in maintenance mode (${maint.reason}). Blocked: ${op}.`,
      );
    }
  }

  async setMaintenance(params: {
    tenantId: string;
    active: boolean;
    mode: MaintenanceModeType;
    reason: string;
    actorEmployeeId: string | null;
    locationIds?: string[];
    registerIds?: string[];
    scheduledUntilIso?: string | null;
    postRecoveryIntegrityPending?: boolean;
    lastRecoveryJobId?: string | null;
    bypassIntegrityCheck?: boolean;
  }): Promise<MaintenanceStateRecord> {
    const current = await this.getMaintenanceState(params.tenantId);
    if (!params.active && current.postRecoveryIntegrityPending && !params.bypassIntegrityCheck) {
      throw new ConflictException(
        'Cannot exit maintenance mode before post-recovery integrity validation passes (or pass explicit bypass after review).',
      );
    }

    const now = new Date().toISOString();
    const id = params.active ? randomUUID() : current.id;
    const next: MaintenanceStateRecord = {
      ...current,
      id,
      active: params.active,
      mode: params.mode,
      reason: params.reason,
      locationIds: params.locationIds ?? (params.active ? current.locationIds : []),
      registerIds: params.registerIds ?? (params.active ? current.registerIds : []),
      activatedByEmployeeId: params.active ? params.actorEmployeeId : current.activatedByEmployeeId,
      deactivatedByEmployeeId: !params.active ? params.actorEmployeeId : null,
      activatedAt: params.active ? now : current.activatedAt,
      deactivatedAt: !params.active ? now : null,
      scheduledUntilIso: params.scheduledUntilIso ?? null,
      postRecoveryIntegrityPending:
        params.postRecoveryIntegrityPending ?? (params.active ? current.postRecoveryIntegrityPending : false),
      lastRecoveryJobId: params.lastRecoveryJobId ?? current.lastRecoveryJobId,
      history: [
        {
          id,
          active: params.active,
          mode: params.mode,
          reason: params.reason,
          actorEmployeeId: params.actorEmployeeId,
          timestamp: now,
        },
        ...current.history,
      ].slice(0, 50),
    };

    await this.supabaseService.admin
      .from('settings')
      .upsert({ tenant_id: params.tenantId, key: 'dr.maintenance', value: next }, { onConflict: 'tenant_id,key' });
    this.cache.invalidate(`dr:maintenance:${params.tenantId}`);
    return next;
  }

  async markIntegrityResolved(tenantId: string, recoveryJobId: string): Promise<void> {
    const current = await this.getMaintenanceState(tenantId);
    const next: MaintenanceStateRecord = {
      ...current,
      postRecoveryIntegrityPending: false,
      lastRecoveryJobId: recoveryJobId,
    };
    await this.supabaseService.admin
      .from('settings')
      .upsert({ tenant_id: tenantId, key: 'dr.maintenance', value: next }, { onConflict: 'tenant_id,key' });
    this.cache.invalidate(`dr:maintenance:${tenantId}`);
  }

  async bumpRecoveryEpoch(params: {
    tenantId: string;
    reason: string;
    restoreJobId: string | null;
    actorEmployeeId: string | null;
    reversedInvoiceIds?: string[];
  }): Promise<RecoveryEpochRecord> {
    const current = await this.getEpochState(params.tenantId);
    const nextEpochNumber = current.epochNumber + 1;
    const now = new Date().toISOString();
    const syncGeneration = `gen-${nextEpochNumber}-${randomUUID().slice(0, 8)}`;
    const masterDataVersion = `md-${nextEpochNumber}-${Date.now().toString(36)}`;
    const mergedReversed = Array.from(
      new Set([...(current.reversedInvoiceIds ?? []), ...(params.reversedInvoiceIds ?? [])]),
    ).slice(-500);

    const next: RecoveryEpochRecord = {
      epochNumber: nextEpochNumber,
      syncGeneration,
      masterDataVersion,
      lastUpdatedAt: now,
      lastRestoreJobId: params.restoreJobId,
      reason: params.reason,
      reversedInvoiceIds: mergedReversed,
      history: [
        {
          epochNumber: nextEpochNumber,
          syncGeneration,
          masterDataVersion,
          restoreJobId: params.restoreJobId,
          reason: params.reason,
          activatedByEmployeeId: params.actorEmployeeId,
          createdAt: now,
        },
        ...current.history,
      ].slice(0, 50),
    };

    await this.supabaseService.admin
      .from('settings')
      .upsert({ tenant_id: params.tenantId, key: 'dr.epoch', value: next }, { onConflict: 'tenant_id,key' });
    this.cache.invalidate(`dr:epoch:${params.tenantId}`);
    return next;
  }
}
