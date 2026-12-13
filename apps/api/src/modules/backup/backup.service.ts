import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  buildNonDbResourceManifest,
  buildS3PresignedGetUrl,
  deleteS3CompatibleObject,
  evaluateDueSchedulesIst,
  evaluateRetentionExpiry,
  getS3CompatibleObject,
  packageEncryptedBackup,
  signBackupDownloadToken,
  uploadS3CompatibleObject,
  verifyAndUnpackEncryptedBackup,
  verifyBackupDownloadToken,
  type BackupScheduleType,
  type BackupStorageProvider,
  type NonDbResourceManifest,
  type S3CompatibleConfig,
} from '@multi-store-retail-erp/backup-engine';
import { isServerlessRuntime } from '@multi-store-retail-erp/config';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { LocalBackupReportSchema, UpdateBackupSettingsSchema } from '@multi-store-retail-erp/validation';
import { AppCacheService } from '../../common/app-cache.service';
import { MaintenanceService } from '../../common/maintenance.service';
import { SingleCompanyService } from '../../common/single-company.service';
import { SupabaseService } from '../../common/supabase.service';

const execFileAsync = promisify(execFile);

export type BackupSettingsRecord = z.infer<typeof UpdateBackupSettingsSchema> & {
  updatedAt: string;
  updatedByEmployeeId: string | null;
};

export interface BackupJobRecord {
  id: string;
  tenantId: string;
  companyId: string;
  locationId: string | null;
  backupType: BackupScheduleType;
  status: 'queued' | 'running' | 'completed' | 'failed';
  storageProvider: BackupStorageProvider;
  idempotencyKey: string;
  triggerReason: string;
  requestedByEmployeeId: string | null;
  attemptCount: number;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  artifactId: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface BackupArtifactRecord {
  id: string;
  backupJobId: string;
  backupType: BackupScheduleType;
  storageProvider: BackupStorageProvider;
  storagePath: string;
  offsiteStoragePath: string | null;
  supabaseStoragePath: string | null;
  s3ObjectKey?: string | null;
  pgDumpIncluded: boolean;
  plaintextSha256: string;
  ciphertextSha256: string;
  rawSizeBytes: number;
  compressedSizeBytes: number;
  encryptedSizeBytes: number;
  schemaVersion: string;
  appVersion: string;
  tableCounts: Record<string, number>;
  nonDbManifest: NonDbResourceManifest;
  verified: boolean;
  lastVerifiedAt: string | null;
  verificationNotes: string | null;
  legalHold: boolean;
  expiresAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface BackupVerificationRecord {
  id: string;
  artifactId: string;
  verifiedByEmployeeId: string | null;
  verified: boolean;
  checksumMatched: boolean;
  decryptionSucceeded: boolean;
  actualCiphertextSha256?: string;
  actualPlaintextSha256?: string;
  notes: string;
  verifiedAt: string;
}

export interface DeviceBackupTelemetryRecord {
  deviceId: string;
  locationId: string;
  lastBackupId: string;
  triggerType: string;
  storageType: 'sqlite' | 'indexeddb';
  checksumSha256: string;
  sizeBytes: number;
  pendingOutboxCount: number;
  verified: boolean;
  encrypted: boolean;
  recoveryEpoch: number;
  reportedAt: string;
}

export interface BackupNotificationRecord {
  id: string;
  severity: 'info' | 'warning' | 'error';
  eventType: string;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  acknowledged: boolean;
  createdAt: string;
}

export interface RecoveryAuditLogRecord {
  id: string;
  employeeId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

const SNAPSHOT_TABLES = [
  'companies',
  'locations',
  'stores',
  'warehouses',
  'registers',
  'employees',
  'roles',
  'permissions',
  'role_permissions',
  'employee_roles',
  'employee_locations',
  'categories',
  'brands',
  'units',
  'tax_rates',
  'products',
  'product_variants',
  'barcodes',
  'suppliers',
  'customers',
  'price_lists',
  'price_list_items',
  'stock_balances',
  'stock_movements',
  'purchase_orders',
  'purchase_orders_items',
  'goods_receipts',
  'goods_receipts_items',
  'purchase_returns',
  'purchase_returns_items',
  'stock_inward',
  'stock_inward_items',
  'stock_outward',
  'stock_outward_items',
  'stock_transfers',
  'stock_transfers_items',
  'transfer_receipts',
  'transfer_receipt_items',
  'stock_adjustments',
  'stock_adjustments_items',
  'stock_reservations',
  'sales_invoices',
  'sales_invoice_items',
  'sales_payments',
  'sales_returns',
  'sales_return_items',
  'exchanges',
  'credit_notes',
  'held_bills',
  'cash_sessions',
  'cash_movements',
  'day_closings',
  'discounts',
  'offers',
  'coupons',
  'coupon_redemptions',
  'loyalty_transactions',
  'store_credit_ledger',
  'gift_vouchers',
  'payment_providers',
  'payment_terminals',
  'payment_orders',
  'payment_transactions',
  'payment_webhooks',
  'payment_refunds',
  'payment_reconciliations',
  'payment_settlements',
  'audit_sessions',
  'audit_counts',
  'audit_assignments',
  'audit_approvals',
  'devices',
  'sync_events',
  'sync_conflicts',
  'sync_checkpoints',
  'document_sequences',
  'settings',
  'activity_logs',
  'employee_logs',
] as const;

const DEFAULT_BACKUP_SETTINGS: BackupSettingsRecord = {
  timezone: 'Asia/Kolkata',
  autoDailyEnabled: true,
  dailyBackupTimeIst: '00:00',
  autoWeeklyEnabled: true,
  weeklyDayOfWeek: 0,
  autoMonthlyEnabled: true,
  autoFyEndEnabled: true,
  localPosHourlyEnabled: true,
  storeClosingBackupEnabled: true,
  storageProvider: (process.env.BACKUP_STORAGE_PROVIDER as BackupStorageProvider) || 'local_encrypted',
  offsiteCopyEnabled: true,
  compressionEnabled: true,
  encryptionRequired: true,
  retentionDailyDays: 30,
  retentionWeeklyWeeks: 12,
  retentionMonthlyMonths: 12,
  retentionLocalPosDays: 7,
  retentionPreRestoreDays: 90,
  retentionFinancialYears: 8,
  storageQuotaMb: 51200,
  rpoTargetHours: 24,
  rtoTargetMinutes: 60,
  notifyOnSuccess: false,
  notifyOnFailure: true,
  notificationEmails: [],
  updatedAt: new Date().toISOString(),
  updatedByEmployeeId: null,
};

@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  private schedulerHandle: NodeJS.Timeout | null = null;
  private schedulerRunning = false;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly singleCompanyService: SingleCompanyService,
    private readonly maintenanceService: MaintenanceService,
    private readonly cache: AppCacheService,
  ) {}

  onModuleInit() {
    if (
      process.env.NODE_ENV === 'test' ||
      !this.supabaseService.isConfigured ||
      isServerlessRuntime() ||
      process.env.DISABLE_IN_PROCESS_SCHEDULER === 'true'
    ) {
      return;
    }
    this.schedulerHandle = setInterval(() => {
      void this.runScheduledTick().catch(() => {});
    }, 60_000);
    this.schedulerHandle.unref?.();
  }

  onModuleDestroy() {
    if (this.schedulerHandle) {
      clearInterval(this.schedulerHandle);
      this.schedulerHandle = null;
    }
  }

  private getS3Config(): S3CompatibleConfig | null {
    const endpoint = process.env.BACKUP_S3_ENDPOINT?.trim();
    const bucket = process.env.BACKUP_S3_BUCKET?.trim();
    const accessKeyId = process.env.BACKUP_S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.BACKUP_S3_SECRET_ACCESS_KEY?.trim();
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
      return null;
    }
    return {
      endpoint,
      bucket,
      region: process.env.BACKUP_S3_REGION?.trim() || 'auto',
      accessKeyId,
      secretAccessKey,
    };
  }

  private getBackupEncryptionKey(): string {
    const explicit = process.env.BACKUP_ENCRYPTION_KEY?.trim();
    if (explicit && explicit.length >= 16) {
      return explicit;
    }
    // Derive runtime-only key from backend secret when dedicated key is omitted in dev; never persisted with artifacts
    const fallback = process.env.SUPABASE_SECRET_KEY?.trim() || 'dev-only-erp-backup-key-material';
    return `derived:${fallback}:backup-master`;
  }

  private resolvePrimaryBackupDir(): string {
    if (isServerlessRuntime()) {
      return resolve(tmpdir(), 'retail-erp-backups');
    }
    const configured = process.env.BACKUP_STORAGE_DIR?.trim() || './data/backups';
    return resolve(process.cwd(), '../../', configured);
  }

  private resolveOffsiteBackupDir(): string {
    if (isServerlessRuntime()) {
      return resolve(tmpdir(), 'retail-erp-backups-offsite');
    }
    return resolve(this.resolvePrimaryBackupDir(), '../backups-offsite');
  }

  async readSettingBucket<T>(tenantId: string, key: string, fallback: T): Promise<T> {
    const { data } = await this.supabaseService.admin
      .from('settings')
      .select('value')
      .eq('tenant_id', tenantId)
      .eq('key', key)
      .maybeSingle();
    if (data?.value === undefined || data?.value === null) {
      return fallback;
    }
    return data.value as T;
  }

  async writeSettingBucket<T>(tenantId: string, key: string, value: T): Promise<void> {
    await this.supabaseService.admin
      .from('settings')
      .upsert({ tenant_id: tenantId, key, value }, { onConflict: 'tenant_id,key' });
    this.cache.invalidate(`dr:bucket:${tenantId}:${key}`);
  }

  async appendRecoveryAuditLog(params: {
    tenantId: string;
    employeeId: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    details?: Record<string, unknown>;
  }): Promise<void> {
    const logs = await this.readSettingBucket<RecoveryAuditLogRecord[]>(
      params.tenantId,
      'dr.audit_logs',
      [],
    );
    const entry: RecoveryAuditLogRecord = {
      id: randomUUID(),
      employeeId: params.employeeId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId ?? null,
      details: params.details ?? {},
      createdAt: new Date().toISOString(),
    };
    await this.writeSettingBucket(params.tenantId, 'dr.audit_logs', [entry, ...logs].slice(0, 500));

    if (params.employeeId) {
      await this.supabaseService.admin.from('activity_logs').insert({
        tenant_id: params.tenantId,
        employee_id: params.employeeId,
        action: params.action,
        details: {
          targetType: params.targetType,
          targetId: params.targetId ?? null,
          ...(params.details ?? {}),
        },
      });
    }
  }

  async pushNotification(params: {
    tenantId: string;
    severity: 'info' | 'warning' | 'error';
    eventType: string;
    title: string;
    message: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const items = await this.readSettingBucket<BackupNotificationRecord[]>(
      params.tenantId,
      'dr.notifications',
      [],
    );
    const entry: BackupNotificationRecord = {
      id: randomUUID(),
      severity: params.severity,
      eventType: params.eventType,
      title: params.title,
      message: params.message,
      metadata: params.metadata ?? {},
      acknowledged: false,
      createdAt: new Date().toISOString(),
    };
    await this.writeSettingBucket(params.tenantId, 'dr.notifications', [entry, ...items].slice(0, 200));
  }

  async getSettings(tenantId: string): Promise<BackupSettingsRecord & { hasDedicatedEncryptionKey: boolean; databaseUrlConfigured: boolean }> {
    const saved = await this.readSettingBucket<Partial<BackupSettingsRecord>>(
      tenantId,
      'dr.settings',
      {},
    );
    return {
      ...DEFAULT_BACKUP_SETTINGS,
      ...saved,
      hasDedicatedEncryptionKey: Boolean(
        process.env.BACKUP_ENCRYPTION_KEY && process.env.BACKUP_ENCRYPTION_KEY.length >= 16,
      ),
      databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
    };
  }

  async updateSettings(
    user: AuthenticatedContext,
    tenantId: string,
    payload: z.infer<typeof UpdateBackupSettingsSchema>,
  ): Promise<BackupSettingsRecord> {
    const next: BackupSettingsRecord = {
      ...payload,
      updatedAt: new Date().toISOString(),
      updatedByEmployeeId: user.employeeId,
    };
    await this.writeSettingBucket(tenantId, 'dr.settings', next);
    await this.appendRecoveryAuditLog({
      tenantId,
      employeeId: user.employeeId,
      action: 'backup:settings:update',
      targetType: 'backup_settings',
      targetId: tenantId,
      details: {
        storageProvider: next.storageProvider,
        dailyBackupTimeIst: next.dailyBackupTimeIst,
        retentionDailyDays: next.retentionDailyDays,
      },
    });
    return next;
  }

  private async tryPgDumpText(): Promise<{ available: boolean; sqlSnippet?: string; note: string }> {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (!dbUrl) {
      return {
        available: false,
        note: 'DATABASE_URL not configured in backend env; executed application-consistent logical Supabase snapshot.',
      };
    }
    try {
      const { stdout } = await execFileAsync('pg_dump', ['--schema=public', '--no-owner', '--no-acl', dbUrl], {
        timeout: 45_000,
        maxBuffer: 25 * 1024 * 1024,
      });
      return { available: true, sqlSnippet: stdout, note: 'pg_dump logical SQL dump included' };
    } catch (err) {
      return {
        available: false,
        note: `pg_dump unavailable (${err instanceof Error ? err.message : 'binary missing'}); using verified Supabase table snapshot.`,
      };
    }
  }

  private async tryUploadToSupabasePrivateBucket(
    objectPath: string,
    content: string,
  ): Promise<{ uploaded: boolean; bucket: string; note?: string }> {
    const bucketName = process.env.BACKUP_SUPABASE_BUCKET?.trim() || 'erp-backups-private';
    const admin = this.supabaseService.admin;
    try {
      const { data: buckets } = await admin.storage.listBuckets();
      if (!buckets?.some((b) => b.name === bucketName)) {
        await admin.storage.createBucket(bucketName, { public: false });
      }
      const { error } = await admin.storage
        .from(bucketName)
        .upload(objectPath, Buffer.from(content, 'utf8'), {
          contentType: 'application/json',
          upsert: false,
        });
      if (error) {
        return { uploaded: false, bucket: bucketName, note: error.message };
      }
      return { uploaded: true, bucket: bucketName };
    } catch (err) {
      return {
        uploaded: false,
        bucket: bucketName,
        note: err instanceof Error ? err.message : 'Storage upload unavailable',
      };
    }
  }

  async executeBackup(params: {
    tenantId: string;
    companyId: string;
    backupType: BackupScheduleType;
    reason: string;
    requestedByEmployeeId: string | null;
    storageProvider?: BackupStorageProvider;
    locationId?: string | null;
    includeNonDbManifest?: boolean;
    idempotencyKey?: string;
  }): Promise<{ job: BackupJobRecord; artifact: BackupArtifactRecord; verification: BackupVerificationRecord }> {
    const startedMs = Date.now();
    const idempotencyKey =
      params.idempotencyKey || `${params.backupType}:${Date.now()}:${randomUUID().slice(0, 6)}`;

    const jobs = await this.readSettingBucket<BackupJobRecord[]>(params.tenantId, 'dr.jobs', []);
    const duplicate = jobs.find((j) => j.idempotencyKey === idempotencyKey);
    if (duplicate && duplicate.status === 'completed' && duplicate.artifactId) {
      const artifacts = await this.readSettingBucket<BackupArtifactRecord[]>(
        params.tenantId,
        'dr.artifacts',
        [],
      );
      const verifications = await this.readSettingBucket<BackupVerificationRecord[]>(
        params.tenantId,
        'dr.verifications',
        [],
      );
      const art = artifacts.find((a) => a.id === duplicate.artifactId);
      const ver = verifications.find((v) => v.artifactId === duplicate.artifactId);
      if (art && ver) {
        return { job: duplicate, artifact: art, verification: ver };
      }
    }

    const settings = await this.getSettings(params.tenantId);
    const provider = params.storageProvider || settings.storageProvider;
    const jobId = randomUUID();
    const job: BackupJobRecord = {
      id: jobId,
      tenantId: params.tenantId,
      companyId: params.companyId,
      locationId: params.locationId ?? null,
      backupType: params.backupType,
      status: 'running',
      storageProvider: provider,
      idempotencyKey,
      triggerReason: params.reason,
      requestedByEmployeeId: params.requestedByEmployeeId,
      attemptCount: 1,
      startedAt: new Date(startedMs).toISOString(),
      completedAt: null,
      durationMs: null,
      artifactId: null,
      errorMessage: null,
      createdAt: new Date(startedMs).toISOString(),
    };

    try {
      const db = this.supabaseService.admin;
      const epochState = await this.maintenanceService.getEpochState(params.tenantId);

      // Export snapshot across all scoped ERP tables cleanly
      const tableData: Record<string, unknown[]> = {};
      const tableCounts: Record<string, number> = {};
      const chunkSize = 15;
      for (let i = 0; i < SNAPSHOT_TABLES.length; i += chunkSize) {
        const batch = SNAPSHOT_TABLES.slice(i, i + chunkSize);
        const results = await Promise.all(
          batch.map(async (table) => {
            const q = db.from(table).select('*').eq('tenant_id', params.tenantId);
            const res = await q;
            return { table, rows: (res.data ?? []) as unknown[], error: res.error };
          }),
        );
        for (const r of results) {
          if (!r.error) {
            tableData[r.table] = r.rows;
            tableCounts[r.table] = r.rows.length;
          }
        }
      }

      const [bucketsRes, pgDump] = await Promise.all([
        db.storage.listBuckets().catch(() => ({ data: [] as Array<{ name: string }> })),
        this.tryPgDumpText(),
      ]);

      const nonDbManifest = buildNonDbResourceManifest({
        storageBucketNames: (bucketsRes.data ?? []).map((b) => b.name),
      });

      const snapshotBundle = {
        formatVersion: '1.0',
        tenantId: params.tenantId,
        companyId: params.companyId,
        backupJobId: jobId,
        backupType: params.backupType,
        createdAt: new Date().toISOString(),
        timezone: settings.timezone,
        schemaVersion: '0014',
        appVersion: process.env.APP_VERSION || '1.0.0',
        recoveryEpoch: epochState.epochNumber,
        syncGeneration: epochState.syncGeneration,
        tableCounts,
        pgDumpIncluded: pgDump.available,
        pgDumpNote: pgDump.note,
        pgDumpSql: pgDump.sqlSnippet ?? null,
        nonDbManifest: params.includeNonDbManifest !== false ? nonDbManifest : undefined,
        tables: tableData,
      };

      const key = this.getBackupEncryptionKey();
      const packaged = packageEncryptedBackup(snapshotBundle, key);

      // Store encrypted artifact in isolated backup storage + offsite copy
      const primaryDir = this.resolvePrimaryBackupDir();
      const offsiteDir = this.resolveOffsiteBackupDir();
      mkdirSync(primaryDir, { recursive: true });
      const fileName = `${params.backupType}-${new Date().toISOString().replace(/[:.]/g, '-')}-${jobId.slice(0, 8)}.erpbak`;
      const primaryPath = resolve(primaryDir, fileName);
      writeFileSync(primaryPath, packaged.envelopeJson, 'utf8');

      let offsitePath: string | null = null;
      if (settings.offsiteCopyEnabled) {
        mkdirSync(offsiteDir, { recursive: true });
        offsitePath = resolve(offsiteDir, fileName);
        writeFileSync(offsitePath, packaged.envelopeJson, 'utf8');
      }

      let supabaseStoragePath: string | null = null;
      let s3ObjectKey: string | null = null;
      if (provider === 'supabase_private') {
        const up = await this.tryUploadToSupabasePrivateBucket(
          `${params.tenantId}/${fileName}`,
          packaged.envelopeJson,
        );
        if (up.uploaded) {
          supabaseStoragePath = `${up.bucket}/${params.tenantId}/${fileName}`;
        }
      } else if (provider === 's3_compatible') {
        const s3Cfg = this.getS3Config();
        if (!s3Cfg) {
          throw new Error(
            'BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID, and BACKUP_S3_SECRET_ACCESS_KEY are required for s3_compatible (R2/S3) storage',
          );
        }
        const keyPath = `${params.tenantId}/${fileName}`;
        const up = await uploadS3CompatibleObject({
          cfg: s3Cfg,
          objectKey: keyPath,
          body: packaged.envelopeJson,
          contentType: 'application/json',
        });
        if (!up.ok) {
          throw new Error(up.error || 'S3/R2 off-site backup upload failed');
        }
        s3ObjectKey = keyPath;
      }

      // Immediately verify checksum + AES-256-GCM decryption + gzip integrity
      let verifyBuf: Buffer | string = readFileSync(primaryPath);
      if (s3ObjectKey) {
        const s3Cfg = this.getS3Config();
        if (s3Cfg) {
          const remoteRead = await getS3CompatibleObject({ cfg: s3Cfg, objectKey: s3ObjectKey });
          if (!remoteRead.ok || !remoteRead.buffer) {
            throw new Error(remoteRead.error || 'S3/R2 post-upload read-back verification failed');
          }
          verifyBuf = remoteRead.buffer;
        }
      }
      const verifyCheck = verifyAndUnpackEncryptedBackup({
        envelopeRaw: verifyBuf,
        masterKeyMaterial: key,
        expectedCiphertextSha256: packaged.ciphertextSha256,
        expectedPlaintextSha256: packaged.plaintextSha256,
      });

      if (!verifyCheck.valid) {
        throw new Error(`Post-backup integrity verification failed: ${verifyCheck.error}`);
      }

      const artifactId = randomUUID();
      const nowIso = new Date().toISOString();
      const retentionDays =
        params.backupType === 'pre_restore'
          ? Math.max(90, settings.retentionPreRestoreDays)
          : params.backupType === 'weekly'
            ? settings.retentionWeeklyWeeks * 7
            : params.backupType === 'monthly'
              ? settings.retentionMonthlyMonths * 31
              : settings.retentionDailyDays;

      const artifact: BackupArtifactRecord = {
        id: artifactId,
        backupJobId: jobId,
        backupType: params.backupType,
        storageProvider: provider,
        storagePath: primaryPath,
        offsiteStoragePath: offsitePath,
        supabaseStoragePath,
        s3ObjectKey,
        pgDumpIncluded: pgDump.available,
        plaintextSha256: packaged.plaintextSha256,
        ciphertextSha256: packaged.ciphertextSha256,
        rawSizeBytes: packaged.rawSizeBytes,
        compressedSizeBytes: packaged.compressedSizeBytes,
        encryptedSizeBytes: packaged.encryptedSizeBytes,
        schemaVersion: '0014',
        appVersion: process.env.APP_VERSION || '1.0.0',
        tableCounts,
        nonDbManifest,
        verified: true,
        lastVerifiedAt: nowIso,
        verificationNotes: pgDump.note,
        legalHold: params.backupType === 'fy_end' || params.backupType === 'pre_migration',
        expiresAt:
          params.backupType === 'fy_end'
            ? null
            : new Date(Date.now() + retentionDays * 24 * 3600_000).toISOString(),
        deletedAt: null,
        createdAt: nowIso,
      };

      const verification: BackupVerificationRecord = {
        id: randomUUID(),
        artifactId,
        verifiedByEmployeeId: params.requestedByEmployeeId,
        verified: true,
        checksumMatched: true,
        decryptionSucceeded: true,
        actualCiphertextSha256: verifyCheck.ciphertextSha256,
        actualPlaintextSha256: verifyCheck.plaintextSha256,
        notes: 'Automatic post-write SHA-256 & AES-256-GCM verification passed',
        verifiedAt: nowIso,
      };

      job.status = 'completed';
      job.completedAt = nowIso;
      job.durationMs = Date.now() - startedMs;
      job.artifactId = artifactId;

      const [artifacts, verifications, restorePoints] = await Promise.all([
        this.readSettingBucket<BackupArtifactRecord[]>(params.tenantId, 'dr.artifacts', []),
        this.readSettingBucket<BackupVerificationRecord[]>(params.tenantId, 'dr.verifications', []),
        this.readSettingBucket<Array<Record<string, unknown>>>(params.tenantId, 'dr.restore_points', []),
      ]);

      const nextRestorePoint = {
        id: randomUUID(),
        artifactId,
        pointType: params.backupType === 'pre_restore' ? 'pre_restore_safety' : 'snapshot',
        businessDateIst: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10),
        pointTimestamp: nowIso,
        pitrSupported: false,
        schemaVersion: '0014',
        appVersion: process.env.APP_VERSION || '1.0.0',
        recoveryEpoch: epochState.epochNumber,
        label: `${params.backupType.toUpperCase()} Snapshot (${nowIso.slice(0, 19)}Z)`,
        createdAt: nowIso,
      };

      await Promise.all([
        this.writeSettingBucket(params.tenantId, 'dr.jobs', [job, ...jobs].slice(0, 250)),
        this.writeSettingBucket(params.tenantId, 'dr.artifacts', [artifact, ...artifacts].slice(0, 250)),
        this.writeSettingBucket(params.tenantId, 'dr.verifications', [verification, ...verifications].slice(0, 300)),
        this.writeSettingBucket(params.tenantId, 'dr.restore_points', [nextRestorePoint, ...restorePoints].slice(0, 250)),
      ]);

      if (settings.notifyOnSuccess || params.backupType === 'pre_restore') {
        await this.pushNotification({
          tenantId: params.tenantId,
          severity: 'info',
          eventType: 'backup.completed',
          title: `${params.backupType} backup verified`,
          message: `Encrypted snapshot ${artifact.id.slice(0, 8)} (${Math.ceil(artifact.encryptedSizeBytes / 1024)} KB) passed SHA-256 & AES-256-GCM verification.`,
          metadata: { artifactId, backupJobId: jobId },
        });
      }

      await this.appendRecoveryAuditLog({
        tenantId: params.tenantId,
        employeeId: params.requestedByEmployeeId,
        action: `backup:create:${params.backupType}`,
        targetType: 'backup_artifact',
        targetId: artifactId,
        details: {
          jobId,
          storageProvider: provider,
          encryptedSizeBytes: artifact.encryptedSizeBytes,
          ciphertextSha256: artifact.ciphertextSha256,
        },
      });

      return { job, artifact, verification };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup execution failed';
      job.status = 'failed';
      job.completedAt = new Date().toISOString();
      job.durationMs = Date.now() - startedMs;
      job.errorMessage = msg;
      await this.writeSettingBucket(params.tenantId, 'dr.jobs', [job, ...jobs].slice(0, 250));
      if (settings.notifyOnFailure) {
        await this.pushNotification({
          tenantId: params.tenantId,
          severity: 'error',
          eventType: 'backup.failed',
          title: `${params.backupType} backup failed`,
          message: msg,
          metadata: { backupJobId: jobId },
        });
      }
      throw err;
    }
  }

  async runScheduledTick(): Promise<{ triggered: BackupScheduleType[]; missed: BackupScheduleType[] }> {
    if (this.schedulerRunning) {
      return { triggered: [], missed: [] };
    }
    this.schedulerRunning = true;
    try {
      const binding = await this.singleCompanyService.getBinding();
      const tid = binding.internalTenantId;
      const settings = await this.getSettings(tid);

      // Distributed lease lock in settings so concurrent workers don't duplicate scheduled jobs
      const nowMs = Date.now();
      const lockOwner = `worker-${process.pid}`;
      const existingLock = await this.readSettingBucket<{ owner?: string; expiresAtMs?: number }>(
        tid,
        'dr.schedule_lock',
        {},
      );
      if (existingLock.expiresAtMs && existingLock.expiresAtMs > nowMs && existingLock.owner !== lockOwner) {
        return { triggered: [], missed: [] };
      }
      await this.writeSettingBucket(tid, 'dr.schedule_lock', {
        owner: lockOwner,
        expiresAtMs: nowMs + 50_000,
      });

      const jobs = await this.readSettingBucket<BackupJobRecord[]>(tid, 'dr.jobs', []);
      const lastCompletedByType: Partial<Record<BackupScheduleType, string>> = {};
      for (const j of jobs) {
        if (j.status === 'completed' && !lastCompletedByType[j.backupType]) {
          lastCompletedByType[j.backupType] = j.completedAt || j.createdAt;
        }
      }

      const evalRes = evaluateDueSchedulesIst({
        dailyTimeIst: settings.dailyBackupTimeIst,
        weeklyDayOfWeek: settings.weeklyDayOfWeek,
        lastCompletedByType,
      });

      for (const missed of evalRes.missedTypes) {
        await this.pushNotification({
          tenantId: tid,
          severity: 'warning',
          eventType: 'backup.missed',
          title: `Missed ${missed} scheduled backup detected`,
          message: `Catch-up ${missed} backup queued at ${evalRes.istNow.dateStr} ${evalRes.istNow.timeStr} IST.`,
        });
      }

      const triggered: BackupScheduleType[] = [];
      for (const dueType of evalRes.dueTypes) {
        const enabled =
          (dueType === 'daily' && settings.autoDailyEnabled) ||
          (dueType === 'weekly' && settings.autoWeeklyEnabled) ||
          (dueType === 'monthly' && settings.autoMonthlyEnabled) ||
          (dueType === 'fy_end' && settings.autoFyEndEnabled);
        if (!enabled) continue;

        const key = `sched:${dueType}:${evalRes.istNow.dateStr}`;
        await this.executeBackup({
          tenantId: tid,
          companyId: binding.companyId,
          backupType: dueType,
          reason: `Scheduled ${dueType} backup (${evalRes.istNow.dateStr} IST)`,
          requestedByEmployeeId: null,
          idempotencyKey: key,
        });
        triggered.push(dueType);
      }

      return { triggered, missed: evalRes.missedTypes };
    } finally {
      this.schedulerRunning = false;
    }
  }

  async verifyArtifact(
    tenantId: string,
    artifactId: string,
    employeeId: string | null,
  ): Promise<BackupVerificationRecord> {
    const [artifacts, verifications] = await Promise.all([
      this.readSettingBucket<BackupArtifactRecord[]>(tenantId, 'dr.artifacts', []),
      this.readSettingBucket<BackupVerificationRecord[]>(tenantId, 'dr.verifications', []),
    ]);

    const idx = artifacts.findIndex((a) => a.id === artifactId && !a.deletedAt);
    if (idx === -1) {
      throw new NotFoundException(`Backup artifact ${artifactId} not found`);
    }
    const artifact = artifacts[idx];
    let envelopeBuffer: Buffer | null = null;
    if (artifact.s3ObjectKey) {
      const s3Cfg = this.getS3Config();
      if (s3Cfg) {
        const remote = await getS3CompatibleObject({ cfg: s3Cfg, objectKey: artifact.s3ObjectKey });
        if (remote.ok && remote.buffer) {
          envelopeBuffer = remote.buffer;
        }
      }
    }
    if (!envelopeBuffer && existsSync(artifact.storagePath)) {
      envelopeBuffer = readFileSync(artifact.storagePath);
    }
    if (!envelopeBuffer) {
      const failRec: BackupVerificationRecord = {
        id: randomUUID(),
        artifactId,
        verifiedByEmployeeId: employeeId,
        verified: false,
        checksumMatched: false,
        decryptionSucceeded: false,
        notes: 'Backup file missing from storage path and remote object storage',
        verifiedAt: new Date().toISOString(),
      };
      artifacts[idx] = { ...artifact, verified: false, verificationNotes: failRec.notes };
      await Promise.all([
        this.writeSettingBucket(tenantId, 'dr.artifacts', artifacts),
        this.writeSettingBucket(tenantId, 'dr.verifications', [failRec, ...verifications].slice(0, 300)),
        this.pushNotification({
          tenantId,
          severity: 'error',
          eventType: 'backup.verification_failed',
          title: 'Backup verification failed: file missing',
          message: `Artifact ${artifactId.slice(0, 8)} is missing from storage.`,
        }),
      ]);
      return failRec;
    }

    const res = verifyAndUnpackEncryptedBackup({
      envelopeRaw: envelopeBuffer,
      masterKeyMaterial: this.getBackupEncryptionKey(),
      expectedCiphertextSha256: artifact.ciphertextSha256,
      expectedPlaintextSha256: artifact.plaintextSha256,
    });

    const nowIso = new Date().toISOString();
    const record: BackupVerificationRecord = {
      id: randomUUID(),
      artifactId,
      verifiedByEmployeeId: employeeId,
      verified: res.valid,
      checksumMatched: res.valid,
      decryptionSucceeded: res.valid,
      actualCiphertextSha256: res.ciphertextSha256,
      actualPlaintextSha256: res.plaintextSha256,
      notes: res.valid
        ? 'SHA-256 checksum & AES-256-GCM authenticated decryption verified'
        : res.error || 'Verification failed',
      verifiedAt: nowIso,
    };

    artifacts[idx] = {
      ...artifact,
      verified: res.valid,
      lastVerifiedAt: nowIso,
      verificationNotes: record.notes,
    };

    await Promise.all([
      this.writeSettingBucket(tenantId, 'dr.artifacts', artifacts),
      this.writeSettingBucket(tenantId, 'dr.verifications', [record, ...verifications].slice(0, 300)),
      this.appendRecoveryAuditLog({
        tenantId,
        employeeId,
        action: res.valid ? 'backup:verify:passed' : 'backup:verify:failed',
        targetType: 'backup_artifact',
        targetId: artifactId,
        details: { notes: record.notes },
      }),
    ]);

    if (!res.valid) {
      await this.pushNotification({
        tenantId,
        severity: 'error',
        eventType: 'backup.verification_failed',
        title: `Backup ${artifactId.slice(0, 8)} verification failed`,
        message: record.notes,
        metadata: { artifactId },
      });
    }

    return record;
  }

  async issueDownloadLink(user: AuthenticatedContext, tenantId: string, artifactId: string) {
    const artifacts = await this.readSettingBucket<BackupArtifactRecord[]>(tenantId, 'dr.artifacts', []);
    const artifact = artifacts.find((a) => a.id === artifactId && !a.deletedAt);
    if (!artifact) {
      throw new NotFoundException(`Backup artifact ${artifactId} not found`);
    }
    const expiresAtMs = Date.now() + 5 * 60_000;
    const token = signBackupDownloadToken({
      backupId: artifactId,
      employeeId: user.employeeId,
      expiresAtMs,
      signingSecret: this.getBackupEncryptionKey(),
    });
    await this.appendRecoveryAuditLog({
      tenantId,
      employeeId: user.employeeId,
      action: 'backup:download:token_issued',
      targetType: 'backup_artifact',
      targetId: artifactId,
      details: { expiresAt: new Date(expiresAtMs).toISOString(), directS3: Boolean(artifact.s3ObjectKey) },
    });

    if (artifact.s3ObjectKey) {
      const s3Cfg = this.getS3Config();
      if (s3Cfg) {
        const directUrl = buildS3PresignedGetUrl({
          cfg: s3Cfg,
          objectKey: artifact.s3ObjectKey,
          expiresInSeconds: 300,
        });
        return {
          artifactId,
          expiresAt: new Date(expiresAtMs).toISOString(),
          token,
          downloadUrl: directUrl,
          directObjectStorage: true,
          warning:
            'Downloaded archive is AES-256-GCM encrypted. Encryption keys are never bundled with backup downloads.',
        };
      }
    }

    return {
      artifactId,
      expiresAt: new Date(expiresAtMs).toISOString(),
      token,
      downloadUrl: `/backups/${artifactId}/file?token=${encodeURIComponent(token)}`,
      directObjectStorage: false,
      warning:
        'Downloaded archive is AES-256-GCM encrypted. Encryption keys are never bundled with backup downloads.',
    };
  }

  async readDownloadEnvelope(
    user: AuthenticatedContext,
    tenantId: string,
    artifactId: string,
    token: string,
  ): Promise<{ filename: string; content: Buffer }> {
    const ok = verifyBackupDownloadToken({
      token,
      backupId: artifactId,
      employeeId: user.employeeId,
      signingSecret: this.getBackupEncryptionKey(),
    });
    if (!ok) {
      throw new ForbiddenException('Invalid or expired signed backup download token');
    }
    const artifacts = await this.readSettingBucket<BackupArtifactRecord[]>(tenantId, 'dr.artifacts', []);
    const artifact = artifacts.find((a) => a.id === artifactId && !a.deletedAt);
    if (!artifact) {
      throw new NotFoundException('Backup artifact unavailable');
    }
    let content: Buffer | null = null;
    if (artifact.s3ObjectKey) {
      const s3Cfg = this.getS3Config();
      if (s3Cfg) {
        const remote = await getS3CompatibleObject({ cfg: s3Cfg, objectKey: artifact.s3ObjectKey });
        if (remote.ok && remote.buffer) content = remote.buffer;
      }
    }
    if (!content && existsSync(artifact.storagePath)) {
      content = readFileSync(artifact.storagePath);
    }
    if (!content) {
      throw new NotFoundException('Backup file unavailable on storage');
    }
    await this.appendRecoveryAuditLog({
      tenantId,
      employeeId: user.employeeId,
      action: 'backup:download:executed',
      targetType: 'backup_artifact',
      targetId: artifactId,
    });
    return {
      filename: `${artifact.backupType}-${artifact.id.slice(0, 8)}.erpbak`,
      content,
    };
  }

  async deleteArtifact(user: AuthenticatedContext, tenantId: string, artifactId: string) {
    const artifacts = await this.readSettingBucket<BackupArtifactRecord[]>(tenantId, 'dr.artifacts', []);
    const idx = artifacts.findIndex((a) => a.id === artifactId && !a.deletedAt);
    if (idx === -1) throw new NotFoundException('Backup artifact not found');
    const target = artifacts[idx];
    if (target.legalHold || target.backupType === 'fy_end' || target.backupType === 'pre_migration') {
      throw new ConflictException(
        'Cannot delete backup under statutory legal hold, FY-end, or pre-migration protection.',
      );
    }
    if (target.backupType === 'pre_restore' && target.expiresAt && new Date(target.expiresAt).getTime() > Date.now()) {
      throw new ConflictException('Pre-restore safety backups are protected for minimum 90 days.');
    }

    if (existsSync(target.storagePath)) rmSync(target.storagePath, { force: true });
    if (target.offsiteStoragePath && existsSync(target.offsiteStoragePath)) {
      rmSync(target.offsiteStoragePath, { force: true });
    }
    if (target.s3ObjectKey) {
      const s3Cfg = this.getS3Config();
      if (s3Cfg) {
        await deleteS3CompatibleObject({ cfg: s3Cfg, objectKey: target.s3ObjectKey }).catch(() => {});
      }
    }
    artifacts[idx] = { ...target, deletedAt: new Date().toISOString() };
    await this.writeSettingBucket(tenantId, 'dr.artifacts', artifacts);
    await this.appendRecoveryAuditLog({
      tenantId,
      employeeId: user.employeeId,
      action: 'backup:delete',
      targetType: 'backup_artifact',
      targetId: artifactId,
    });
    return { deleted: true, artifactId };
  }

  async enforceRetention(user: AuthenticatedContext, tenantId: string) {
    const [settings, artifacts] = await Promise.all([
      this.getSettings(tenantId),
      this.readSettingBucket<BackupArtifactRecord[]>(tenantId, 'dr.artifacts', []),
    ]);
    const active = artifacts.filter((a) => !a.deletedAt);
    const evalRes = evaluateRetentionExpiry(
      active.map((a) => ({
        id: a.id,
        backupType: a.backupType,
        createdAtIso: a.createdAt,
        legalHold: a.legalHold,
        sizeBytes: a.encryptedSizeBytes,
      })),
      settings,
    );

    const expiredSet = new Set(evalRes.expiredIds);
    const nextArtifacts = artifacts.map((a) => {
      if (expiredSet.has(a.id) && !a.deletedAt) {
        if (existsSync(a.storagePath)) rmSync(a.storagePath, { force: true });
        if (a.offsiteStoragePath && existsSync(a.offsiteStoragePath)) {
          rmSync(a.offsiteStoragePath, { force: true });
        }
        return { ...a, deletedAt: new Date().toISOString() };
      }
      return a;
    });

    await this.writeSettingBucket(tenantId, 'dr.artifacts', nextArtifacts);
    await this.appendRecoveryAuditLog({
      tenantId,
      employeeId: user.employeeId,
      action: 'backup:retention:enforced',
      targetType: 'backup_retention',
      details: { expiredCount: evalRes.expiredIds.length, reclaimableBytes: evalRes.reclaimableBytes },
    });
    return evalRes;
  }

  async reportLocalDeviceBackup(
    user: AuthenticatedContext,
    tenantId: string,
    body: z.infer<typeof LocalBackupReportSchema>,
  ) {
    const devicesMap = await this.readSettingBucket<Record<string, DeviceBackupTelemetryRecord>>(
      tenantId,
      'dr.device_backups',
      {},
    );
    const rec: DeviceBackupTelemetryRecord = {
      deviceId: body.deviceId,
      locationId: body.locationId,
      lastBackupId: body.backupId,
      triggerType: body.triggerType,
      storageType: body.storageType,
      checksumSha256: body.checksumSha256,
      sizeBytes: body.sizeBytes,
      pendingOutboxCount: body.pendingOutboxCount,
      verified: body.verified,
      encrypted: body.encrypted,
      recoveryEpoch: body.recoveryEpoch,
      reportedAt: new Date().toISOString(),
    };
    devicesMap[body.deviceId] = rec;
    await this.writeSettingBucket(tenantId, 'dr.device_backups', devicesMap);

    const ageHours = (Date.now() - new Date(body.createdAtIso).getTime()) / 3600_000;
    if (ageHours > 2 || !body.verified) {
      await this.pushNotification({
        tenantId,
        severity: 'warning',
        eventType: 'pos.backup_outdated',
        title: `POS terminal ${body.deviceId.slice(0, 8)} backup warning`,
        message: !body.verified
          ? 'Local POS backup checksum verification failed.'
          : `Local POS backup age (${ageHours.toFixed(1)}h) exceeded 2h window.`,
      });
    }
    return rec;
  }

  async listOverview(
    tenantId: string,
    filters?: {
      fromDate?: string;
      toDate?: string;
      backupType?: string;
      status?: string;
      locationId?: string;
    },
  ) {
    const [settings, jobs, artifacts, verifications, deviceMap, notifications, auditLogs, epoch] =
      await Promise.all([
        this.getSettings(tenantId),
        this.readSettingBucket<BackupJobRecord[]>(tenantId, 'dr.jobs', []),
        this.readSettingBucket<BackupArtifactRecord[]>(tenantId, 'dr.artifacts', []),
        this.readSettingBucket<BackupVerificationRecord[]>(tenantId, 'dr.verifications', []),
        this.readSettingBucket<Record<string, DeviceBackupTelemetryRecord>>(tenantId, 'dr.device_backups', {}),
        this.readSettingBucket<BackupNotificationRecord[]>(tenantId, 'dr.notifications', []),
        this.readSettingBucket<RecoveryAuditLogRecord[]>(tenantId, 'dr.audit_logs', []),
        this.maintenanceService.getEpochState(tenantId),
      ]);

    const activeArtifacts = artifacts.filter((a) => !a.deletedAt);
    const filteredArtifacts = activeArtifacts.filter((a) => {
      if (filters?.backupType && a.backupType !== filters.backupType) return false;
      if (filters?.fromDate && a.createdAt.slice(0, 10) < filters.fromDate) return false;
      if (filters?.toDate && a.createdAt.slice(0, 10) > filters.toDate) return false;
      return true;
    });

    const filteredJobs = jobs.filter((j) => {
      if (filters?.backupType && j.backupType !== filters.backupType) return false;
      if (filters?.status && j.status !== filters.status) return false;
      if (filters?.locationId && j.locationId !== filters.locationId) return false;
      if (filters?.fromDate && j.createdAt.slice(0, 10) < filters.fromDate) return false;
      if (filters?.toDate && j.createdAt.slice(0, 10) > filters.toDate) return false;
      return true;
    });

    const completedJobs = jobs.filter((j) => j.status === 'completed');
    const failedJobs = jobs.filter((j) => j.status === 'failed');
    const lastSuccess = completedJobs[0] ?? null;
    const lastArtifact = activeArtifacts.find((a) => a.id === lastSuccess?.artifactId) ?? activeArtifacts[0] ?? null;
    const totalStorageBytes = activeArtifacts.reduce((s, a) => s + a.encryptedSizeBytes, 0);
    const devices = Object.values(deviceMap);
    const staleDevicesCount = devices.filter(
      (d) => Date.now() - new Date(d.reportedAt).getTime() > 2 * 3600_000,
    ).length;

    const lastCompletedByType: Partial<Record<BackupScheduleType, string>> = {};
    for (const j of completedJobs) {
      if (!lastCompletedByType[j.backupType]) {
        lastCompletedByType[j.backupType] = j.completedAt || j.createdAt;
      }
    }
    const scheduleEval = evaluateDueSchedulesIst({
      dailyTimeIst: settings.dailyBackupTimeIst,
      weeklyDayOfWeek: settings.weeklyDayOfWeek,
      lastCompletedByType,
    });

    const quotaBytes = settings.storageQuotaMb * 1024 * 1024;
    return {
      metrics: {
        backupHealth:
          failedJobs.length > 0 && (!lastSuccess || failedJobs[0].createdAt > lastSuccess.createdAt)
            ? 'degraded'
            : lastArtifact?.verified
              ? 'healthy'
              : activeArtifacts.length === 0
                ? 'not_initialized'
                : 'warning',
        lastSuccessfulBackupAt: lastSuccess?.completedAt ?? null,
        lastBackupDurationMs: lastSuccess?.durationMs ?? null,
        lastBackupSizeBytes: lastArtifact?.encryptedSizeBytes ?? 0,
        lastVerificationStatus: lastArtifact ? (lastArtifact.verified ? 'verified' : 'failed') : 'none',
        nextScheduledBackupIst: scheduleEval.nextDailyRunIst,
        dueSchedulesNow: scheduleEval.dueTypes,
        missedSchedulesNow: scheduleEval.missedTypes,
        totalSnapshots: activeArtifacts.length,
        totalStorageBytes,
        storageQuotaMb: settings.storageQuotaMb,
        storageUsagePercent: quotaBytes > 0 ? Number(((totalStorageBytes / quotaBytes) * 100).toFixed(2)) : 0,
        failedBackupsCount: failedJobs.length,
        localPosDevicesReporting: devices.length,
        stalePosDevicesCount: staleDevicesCount,
        recoveryEpoch: epoch.epochNumber,
        rpoTargetHours: settings.rpoTargetHours,
        rtoTargetMinutes: settings.rtoTargetMinutes,
        actualRpoMeasuredHours: lastSuccess?.completedAt
          ? Number(((Date.now() - new Date(lastSuccess.completedAt).getTime()) / 3600_000).toFixed(2))
          : null,
      },
      settings,
      artifacts: filteredArtifacts,
      jobs: filteredJobs,
      verifications: verifications.slice(0, 50),
      localDevices: devices,
      notifications: notifications.slice(0, 30),
      auditLogs: auditLogs.slice(0, 60),
    };
  }
}
