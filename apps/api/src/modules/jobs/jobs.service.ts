import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  evaluateDueSchedulesIst,
  getIstClockParts,
  type BackupScheduleType,
} from '@multi-store-retail-erp/backup-engine';
import { toCsv, toExcelTsv, buildPrintableReportHtml } from '@multi-store-retail-erp/report-engine';
import { SingleCompanyService } from '../../common/single-company.service';
import { SupabaseService } from '../../common/supabase.service';
import { BackupService } from '../backup/backup.service';

export type DurableJobStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'dead_letter'
  | 'cancelled';

export interface DurableJobRecord {
  id: string;
  tenantId: string;
  jobType: string;
  payload: Record<string, unknown>;
  status: DurableJobStatus;
  priority: number;
  idempotencyKey: string;
  lockedBy: string | null;
  leaseExpiresAt: string | null;
  attemptCount: number;
  maxAttempts: number;
  nextRunAt: string;
  timeoutSeconds: number;
  progressPercent: number;
  checkpoint: Record<string, unknown>;
  result: Record<string, unknown> | null;
  errorMessage: string | null;
  requestedByEmployeeId: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReportJobRecord {
  id: string;
  tenantId: string;
  companyId: string;
  locationId: string | null;
  requestedByEmployeeId: string | null;
  reportType: 'sales' | 'stock' | 'audit' | 'gst' | 'company_all';
  format: 'json' | 'csv' | 'tsv' | 'html_pdf';
  filters: Record<string, unknown>;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'expired';
  rowCount: number;
  sizeBytes: number;
  content?: string;
  durableJobId: string | null;
  errorMessage: string | null;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
}

const JOB_BUCKET_KEY = 'dr.durable_jobs';
const CRON_BUCKET_KEY = 'dr.cron_executions';
const REPORT_BUCKET_KEY = 'dr.report_jobs';

@Injectable()
export class JobsService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly singleCompanyService: SingleCompanyService,
    private readonly backupService: BackupService,
  ) {}

  private async hasDurableJobsTable(): Promise<boolean> {
    if (!this.supabaseService.isConfigured) return false;
    const { error } = await this.supabaseService.admin
      .from('durable_jobs')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    return !error;
  }

  private mapSqlRow(r: Record<string, unknown>): DurableJobRecord {
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      jobType: String(r.job_type),
      payload: (r.payload as Record<string, unknown>) ?? {},
      status: r.status as DurableJobStatus,
      priority: Number(r.priority ?? 100),
      idempotencyKey: String(r.idempotency_key),
      lockedBy: (r.locked_by as string | null) ?? null,
      leaseExpiresAt: (r.lease_expires_at as string | null) ?? null,
      attemptCount: Number(r.attempt_count ?? 0),
      maxAttempts: Number(r.max_attempts ?? 5),
      nextRunAt: String(r.next_run_at),
      timeoutSeconds: Number(r.timeout_seconds ?? 240),
      progressPercent: Number(r.progress_percent ?? 0),
      checkpoint: (r.checkpoint as Record<string, unknown>) ?? {},
      result: (r.result as Record<string, unknown> | null) ?? null,
      errorMessage: (r.error_message as string | null) ?? null,
      requestedByEmployeeId: (r.requested_by_employee_id as string | null) ?? null,
      startedAt: (r.started_at as string | null) ?? null,
      completedAt: (r.completed_at as string | null) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  async enqueueJob(params: {
    tenantId: string;
    jobType: string;
    payload?: Record<string, unknown>;
    idempotencyKey?: string;
    priority?: number;
    maxAttempts?: number;
    timeoutSeconds?: number;
    requestedByEmployeeId?: string | null;
  }): Promise<{ job: DurableJobRecord; duplicate: boolean }> {
    const idempotencyKey =
      params.idempotencyKey?.trim() || `${params.jobType}:${Date.now()}:${randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();

    if (await this.hasDurableJobsTable()) {
      const db = this.supabaseService.admin;
      const { data: existing } = await db
        .from('durable_jobs')
        .select('*')
        .eq('tenant_id', params.tenantId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();

      if (existing) {
        return { job: this.mapSqlRow(existing as Record<string, unknown>), duplicate: true };
      }

      const { data: inserted, error } = await db
        .from('durable_jobs')
        .insert({
          tenant_id: params.tenantId,
          job_type: params.jobType,
          payload: params.payload ?? {},
          status: 'queued',
          priority: params.priority ?? 100,
          idempotency_key: idempotencyKey,
          max_attempts: params.maxAttempts ?? 5,
          timeout_seconds: params.timeoutSeconds ?? 240,
          requested_by_employee_id: params.requestedByEmployeeId ?? null,
          next_run_at: nowIso,
        })
        .select()
        .single();

      if (!error && inserted) {
        return { job: this.mapSqlRow(inserted as Record<string, unknown>), duplicate: false };
      }
    }

    // Fallback durable store in settings table if 0015 migration is not yet applied
    const jobs = await this.backupService.readSettingBucket<DurableJobRecord[]>(
      params.tenantId,
      JOB_BUCKET_KEY,
      [],
    );
    const dup = jobs.find((j) => j.idempotencyKey === idempotencyKey);
    if (dup) {
      return { job: dup, duplicate: true };
    }

    const created: DurableJobRecord = {
      id: randomUUID(),
      tenantId: params.tenantId,
      jobType: params.jobType,
      payload: params.payload ?? {},
      status: 'queued',
      priority: params.priority ?? 100,
      idempotencyKey,
      lockedBy: null,
      leaseExpiresAt: null,
      attemptCount: 0,
      maxAttempts: params.maxAttempts ?? 5,
      nextRunAt: nowIso,
      timeoutSeconds: params.timeoutSeconds ?? 240,
      progressPercent: 0,
      checkpoint: {},
      result: null,
      errorMessage: null,
      requestedByEmployeeId: params.requestedByEmployeeId ?? null,
      startedAt: null,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await this.backupService.writeSettingBucket(
      params.tenantId,
      JOB_BUCKET_KEY,
      [created, ...jobs].slice(0, 300),
    );
    return { job: created, duplicate: false };
  }

  async listJobs(tenantId: string, status?: string): Promise<DurableJobRecord[]> {
    if (await this.hasDurableJobsTable()) {
      let q = this.supabaseService.admin
        .from('durable_jobs')
        .select('*')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (status) q = q.eq('status', status);
      const { data } = await q;
      return (data ?? []).map((r) => this.mapSqlRow(r as Record<string, unknown>));
    }

    const jobs = await this.backupService.readSettingBucket<DurableJobRecord[]>(
      tenantId,
      JOB_BUCKET_KEY,
      [],
    );
    return status ? jobs.filter((j) => j.status === status) : jobs;
  }

  async cancelJob(tenantId: string, jobId: string): Promise<DurableJobRecord> {
    if (await this.hasDurableJobsTable()) {
      const { data } = await this.supabaseService.admin
        .from('durable_jobs')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('tenant_id', tenantId)
        .eq('id', jobId)
        .in('status', ['queued', 'failed'])
        .select()
        .maybeSingle();
      if (!data) throw new NotFoundException('Job not found or already running/completed');
      return this.mapSqlRow(data as Record<string, unknown>);
    }

    const jobs = await this.backupService.readSettingBucket<DurableJobRecord[]>(
      tenantId,
      JOB_BUCKET_KEY,
      [],
    );
    const idx = jobs.findIndex((j) => j.id === jobId);
    if (idx === -1) throw new NotFoundException('Job not found');
    if (jobs[idx].status === 'completed' || jobs[idx].status === 'running') {
      throw new NotFoundException('Cannot cancel running or completed job');
    }
    jobs[idx] = { ...jobs[idx], status: 'cancelled', updatedAt: new Date().toISOString() };
    await this.backupService.writeSettingBucket(tenantId, JOB_BUCKET_KEY, jobs);
    return jobs[idx];
  }

  private async claimJobs(
    tenantId: string,
    workerId: string,
    limit: number,
    leaseSeconds = 120,
  ): Promise<DurableJobRecord[]> {
    if (await this.hasDurableJobsTable()) {
      const { data, error } = await this.supabaseService.admin.rpc('claim_durable_jobs', {
        p_tenant_id: tenantId,
        p_worker_id: workerId,
        p_limit: limit,
        p_lease_seconds: leaseSeconds,
      });
      if (!error && Array.isArray(data)) {
        return data.map((r) => this.mapSqlRow(r as Record<string, unknown>));
      }
    }

    const nowMs = Date.now();
    const jobs = await this.backupService.readSettingBucket<DurableJobRecord[]>(
      tenantId,
      JOB_BUCKET_KEY,
      [],
    );
    const claimed: DurableJobRecord[] = [];
    const nextJobs = jobs.map((j) => {
      if (claimed.length >= limit) return j;
      const due = new Date(j.nextRunAt).getTime() <= nowMs;
      const leaseExpired =
        j.status === 'running' &&
        j.leaseExpiresAt &&
        new Date(j.leaseExpiresAt).getTime() < nowMs &&
        j.attemptCount < j.maxAttempts;
      const claimable =
        (j.status === 'queued' && due) ||
        (j.status === 'failed' && j.attemptCount < j.maxAttempts && due) ||
        leaseExpired;

      if (!claimable) return j;
      const updated: DurableJobRecord = {
        ...j,
        status: 'running',
        lockedBy: workerId,
        leaseExpiresAt: new Date(nowMs + leaseSeconds * 1000).toISOString(),
        attemptCount: j.attemptCount + 1,
        startedAt: j.startedAt ?? new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
      };
      claimed.push(updated);
      return updated;
    });

    if (claimed.length > 0) {
      await this.backupService.writeSettingBucket(tenantId, JOB_BUCKET_KEY, nextJobs);
    }
    return claimed;
  }

  private async updateJobState(
    tenantId: string,
    jobId: string,
    patch: Partial<DurableJobRecord>,
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    if (await this.hasDurableJobsTable()) {
      await this.supabaseService.admin
        .from('durable_jobs')
        .update({
          ...(patch.status ? { status: patch.status } : {}),
          ...(patch.progressPercent !== undefined ? { progress_percent: patch.progressPercent } : {}),
          ...(patch.checkpoint ? { checkpoint: patch.checkpoint } : {}),
          ...(patch.result !== undefined ? { result: patch.result } : {}),
          ...(patch.errorMessage !== undefined ? { error_message: patch.errorMessage } : {}),
          ...(patch.nextRunAt ? { next_run_at: patch.nextRunAt } : {}),
          ...(patch.completedAt !== undefined ? { completed_at: patch.completedAt } : {}),
          ...(patch.lockedBy !== undefined ? { locked_by: patch.lockedBy } : {}),
          ...(patch.leaseExpiresAt !== undefined ? { lease_expires_at: patch.leaseExpiresAt } : {}),
          updated_at: nowIso,
        })
        .eq('tenant_id', tenantId)
        .eq('id', jobId);
      return;
    }

    const jobs = await this.backupService.readSettingBucket<DurableJobRecord[]>(
      tenantId,
      JOB_BUCKET_KEY,
      [],
    );
    const next = jobs.map((j) =>
      j.id === jobId ? { ...j, ...patch, updatedAt: nowIso } : j,
    );
    await this.backupService.writeSettingBucket(tenantId, JOB_BUCKET_KEY, next);
  }

  async processDueJobs(
    tenantId: string,
    workerId = `worker-${process.pid}`,
    limit = 5,
  ): Promise<{ processed: number; completed: number; failed: number; deadLetter: number }> {
    const claimed = await this.claimJobs(tenantId, workerId, limit);
    let completed = 0;
    let failed = 0;
    let deadLetter = 0;

    for (const job of claimed) {
      try {
        const result = await this.executeJob(job);
        await this.updateJobState(tenantId, job.id, {
          status: 'completed',
          progressPercent: 100,
          result,
          errorMessage: null,
          lockedBy: null,
          leaseExpiresAt: null,
          completedAt: new Date().toISOString(),
        });
        completed += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Job execution error';
        const exhausted = job.attemptCount >= job.maxAttempts;
        const backoffSec = Math.min(3600, Math.pow(2, Math.max(1, job.attemptCount)) * 30);
        await this.updateJobState(tenantId, job.id, {
          status: exhausted ? 'dead_letter' : 'failed',
          errorMessage: msg,
          lockedBy: null,
          leaseExpiresAt: null,
          nextRunAt: new Date(Date.now() + backoffSec * 1000).toISOString(),
        });
        if (exhausted) deadLetter += 1;
        else failed += 1;
      }
    }

    return {
      processed: claimed.length,
      completed,
      failed,
      deadLetter,
    };
  }

  private async executeJob(job: DurableJobRecord): Promise<Record<string, unknown>> {
    const binding = await this.singleCompanyService.getBinding();
    const db = this.supabaseService.admin;

    switch (job.jobType) {
      case 'daily_backup':
      case 'weekly_backup':
      case 'monthly_backup':
      case 'fy_end_backup': {
        const mapType: Record<string, BackupScheduleType> = {
          daily_backup: 'daily',
          weekly_backup: 'weekly',
          monthly_backup: 'monthly',
          fy_end_backup: 'fy_end',
        };
        const backupType = mapType[job.jobType] ?? 'daily';
        const res = await this.backupService.executeBackup({
          tenantId: job.tenantId,
          companyId: binding.companyId,
          backupType,
          reason: String(job.payload.reason || `Durable scheduled ${backupType} backup`),
          requestedByEmployeeId: job.requestedByEmployeeId,
          idempotencyKey: `job:${job.idempotencyKey}`,
        });
        return {
          artifactId: res.artifact.id,
          ciphertextSha256: res.artifact.ciphertextSha256,
          verified: res.verification.verified,
        };
      }

      case 'backup_verification': {
        const overview = await this.backupService.listOverview(job.tenantId);
        const latest = overview.artifacts[0];
        if (!latest) return { skipped: true, reason: 'No backup artifacts yet' };
        const ver = await this.backupService.verifyArtifact(
          job.tenantId,
          latest.id,
          job.requestedByEmployeeId,
        );
        return { artifactId: latest.id, verified: ver.verified, notes: ver.notes };
      }

      case 'backup_retention': {
        const retention = await this.backupService.enforceRetention(
          {
            userId: 'system-cron',
            email: 'cron@retailerp.local',
            employeeId: job.requestedByEmployeeId || '00000000-0000-0000-0000-000000000000',
            employeeName: 'System Cron',
            employeeCode: 'CRON',
            companyId: binding.companyId,
            companyName: binding.companyName,
            roles: ['System'],
            permissions: ['backup.retention.manage'],
            locationIds: [],
            storeIds: [],
            warehouseIds: [],
            registerIds: [],
            allowedApps: ['company-admin'],
          },
          job.tenantId,
        );
        return { ...retention };
      }

      case 'stale_device_detection': {
        const { data: devices } = await db
          .from('devices')
          .select('id, device_name, location_id, last_seen_at')
          .eq('tenant_id', job.tenantId);
        const cutoffMs = Date.now() - 24 * 3600_000;
        const stale = (devices ?? []).filter(
          (d) => !d.last_seen_at || new Date(String(d.last_seen_at)).getTime() < cutoffMs,
        );
        if (stale.length > 0) {
          await this.backupService.pushNotification({
            tenantId: job.tenantId,
            severity: 'warning',
            eventType: 'devices.stale_detected',
            title: `${stale.length} stale POS/audit device(s) detected`,
            message: 'One or more registered devices have not synced in over 24 hours.',
            metadata: { deviceIds: stale.map((s) => s.id) },
          });
        }
        return { checked: (devices ?? []).length, staleCount: stale.length };
      }

      case 'payment_reconciliation': {
        const { data: pendingOrders } = await db
          .from('payment_orders')
          .select('id, status, amount_minor, created_at')
          .eq('tenant_id', job.tenantId)
          .in('status', ['pending', 'authorized'])
          .limit(100);
        const staleCutoff = Date.now() - 30 * 60_000;
        const expired = (pendingOrders ?? []).filter(
          (o) => new Date(String(o.created_at)).getTime() < staleCutoff,
        );
        return { checkedPending: (pendingOrders ?? []).length, stalePending: expired.length };
      }

      case 'pending_sync_reconciliation': {
        const { data: openEvents } = await db
          .from('sync_events')
          .select('id, status')
          .eq('tenant_id', job.tenantId)
          .in('status', ['processing', 'conflict'])
          .limit(200);
        return { openSyncEvents: (openEvents ?? []).length };
      }

      case 'payroll_schedule_check': {
        const ist = getIstClockParts();
        return { istDate: ist.dateStr, reminderEvaluated: ist.day >= 28 };
      }

      case 'report_generation': {
        const reportJobId = String(job.payload.reportJobId || '');
        return this.executeReportJob(job.tenantId, reportJobId);
      }

      default:
        return { executed: true, jobType: job.jobType };
    }
  }

  async enqueueReportJob(params: {
    tenantId: string;
    companyId: string;
    locationId?: string | null;
    requestedByEmployeeId: string;
    reportType: ReportJobRecord['reportType'];
    format: ReportJobRecord['format'];
    filters: Record<string, unknown>;
  }): Promise<ReportJobRecord> {
    const id = randomUUID();
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();
    const { job } = await this.enqueueJob({
      tenantId: params.tenantId,
      jobType: 'report_generation',
      payload: { reportJobId: id },
      idempotencyKey: `report:${id}`,
      requestedByEmployeeId: params.requestedByEmployeeId,
    });

    const record: ReportJobRecord = {
      id,
      tenantId: params.tenantId,
      companyId: params.companyId,
      locationId: params.locationId ?? null,
      requestedByEmployeeId: params.requestedByEmployeeId,
      reportType: params.reportType,
      format: params.format,
      filters: params.filters,
      status: 'queued',
      rowCount: 0,
      sizeBytes: 0,
      durableJobId: job.id,
      errorMessage: null,
      expiresAt,
      createdAt: nowIso,
      completedAt: null,
    };

    const existing = await this.backupService.readSettingBucket<ReportJobRecord[]>(
      params.tenantId,
      REPORT_BUCKET_KEY,
      [],
    );
    await this.backupService.writeSettingBucket(
      params.tenantId,
      REPORT_BUCKET_KEY,
      [record, ...existing].slice(0, 60),
    );
    return record;
  }

  async listReportJobs(tenantId: string): Promise<Array<Omit<ReportJobRecord, 'content'>>> {
    const items = await this.backupService.readSettingBucket<ReportJobRecord[]>(
      tenantId,
      REPORT_BUCKET_KEY,
      [],
    );
    return items.map((item) => {
      const meta = { ...item };
      delete meta.content;
      return meta;
    });
  }

  async getReportJob(tenantId: string, id: string): Promise<ReportJobRecord> {
    const items = await this.backupService.readSettingBucket<ReportJobRecord[]>(
      tenantId,
      REPORT_BUCKET_KEY,
      [],
    );
    const found = items.find((r) => r.id === id);
    if (!found) throw new NotFoundException(`Report job ${id} not found`);
    return found;
  }

  private async executeReportJob(
    tenantId: string,
    reportJobId: string,
  ): Promise<Record<string, unknown>> {
    const items = await this.backupService.readSettingBucket<ReportJobRecord[]>(
      tenantId,
      REPORT_BUCKET_KEY,
      [],
    );
    const idx = items.findIndex((r) => r.id === reportJobId);
    if (idx === -1) throw new NotFoundException(`Report job ${reportJobId} not found`);
    const target = items[idx];

    const db = this.supabaseService.admin;
    const tableMap: Record<ReportJobRecord['reportType'], string> = {
      sales: 'report_sales',
      stock: 'report_stock',
      audit: 'report_audit',
      gst: 'sales_invoices',
      company_all: 'sales_invoices',
    };
    const table = tableMap[target.reportType];
    let q = db.from(table).select('*').eq('tenant_id', tenantId).limit(2000);
    if (target.locationId) {
      q = q.eq('location_id', target.locationId);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<Record<string, unknown>>;

    let content = '';
    if (target.format === 'csv') {
      content = toCsv(rows);
    } else if (target.format === 'tsv') {
      content = toExcelTsv(rows);
    } else if (target.format === 'html_pdf') {
      const cols = rows[0] ? Object.keys(rows[0]) : ['status'];
      const matrix = rows.map((r) => cols.map((c) => String(r[c] ?? '')));
      content = buildPrintableReportHtml(`Retail ERP ${target.reportType.toUpperCase()} Report`, cols, matrix);
    } else {
      content = JSON.stringify(rows);
    }

    const sizeBytes = Buffer.byteLength(content, 'utf8');
    const nowIso = new Date().toISOString();
    items[idx] = {
      ...target,
      status: 'completed',
      rowCount: rows.length,
      sizeBytes,
      content,
      completedAt: nowIso,
    };
    await this.backupService.writeSettingBucket(tenantId, REPORT_BUCKET_KEY, items);
    return { reportJobId, rowCount: rows.length, sizeBytes };
  }

  async triggerCronSchedule(params: {
    cronName: string;
    triggeredBy: string;
    processImmediately?: boolean;
  }): Promise<{
    scheduleKey: string;
    deduplicated: boolean;
    enqueuedJobIds: string[];
    processedResult?: unknown;
  }> {
    const binding = await this.singleCompanyService.getBinding();
    const tid = binding.internalTenantId;
    const ist = getIstClockParts();
    const scheduleKey = `${params.cronName}:${ist.dateStr}`;

    const history = await this.backupService.readSettingBucket<
      Array<{ scheduleKey: string; cronName: string; triggeredBy: string; executedAt: string }>
    >(tid, CRON_BUCKET_KEY, []);

    if (history.some((h) => h.scheduleKey === scheduleKey) && params.cronName !== 'reconcile-and-retry') {
      return {
        scheduleKey,
        deduplicated: true,
        enqueuedJobIds: [],
      };
    }

    const enqueuedJobIds: string[] = [];
    if (params.cronName === 'daily-backup') {
      const { job } = await this.enqueueJob({
        tenantId: tid,
        jobType: 'daily_backup',
        idempotencyKey: `cron:daily:${ist.dateStr}`,
        payload: { reason: `Scheduled daily IST backup (${ist.dateStr})`, businessDateIst: ist.dateStr },
      });
      enqueuedJobIds.push(job.id);
    } else if (params.cronName === 'weekly-backup') {
      const { job } = await this.enqueueJob({
        tenantId: tid,
        jobType: 'weekly_backup',
        idempotencyKey: `cron:weekly:${ist.dateStr}`,
        payload: { reason: `Scheduled weekly IST backup (${ist.dateStr})` },
      });
      enqueuedJobIds.push(job.id);
    } else if (params.cronName === 'monthly-backup') {
      const { job } = await this.enqueueJob({
        tenantId: tid,
        jobType: 'monthly_backup',
        idempotencyKey: `cron:monthly:${ist.dateStr}`,
        payload: { reason: `Scheduled monthly IST backup (${ist.dateStr})` },
      });
      enqueuedJobIds.push(job.id);
    } else if (params.cronName === 'reconcile-and-retry') {
      for (const jt of [
        'payment_reconciliation',
        'pending_sync_reconciliation',
        'stale_device_detection',
        'backup_retention',
      ]) {
        const { job } = await this.enqueueJob({
          tenantId: tid,
          jobType: jt,
          idempotencyKey: `cron:${jt}:${ist.dateStr}:${ist.hour}`,
        });
        enqueuedJobIds.push(job.id);
      }
    } else if (params.cronName === 'tick') {
      const overview = await this.backupService.listOverview(tid);
      const lastCompletedByType: Partial<Record<BackupScheduleType, string>> = {};
      for (const j of overview.jobs) {
        if (j.status === 'completed' && !lastCompletedByType[j.backupType]) {
          lastCompletedByType[j.backupType] = j.completedAt || j.createdAt;
        }
      }
      const evalRes = evaluateDueSchedulesIst({
        dailyTimeIst: overview.settings.dailyBackupTimeIst,
        weeklyDayOfWeek: overview.settings.weeklyDayOfWeek,
        lastCompletedByType,
      });
      for (const due of evalRes.dueTypes) {
        const { job } = await this.enqueueJob({
          tenantId: tid,
          jobType: `${due}_backup`,
          idempotencyKey: `cron:${due}:${ist.dateStr}`,
          payload: { reason: `Catch-up / due ${due} backup (${ist.dateStr} IST)` },
        });
        enqueuedJobIds.push(job.id);
      }
    }

    await this.backupService.writeSettingBucket(
      tid,
      CRON_BUCKET_KEY,
      [
        {
          scheduleKey,
          cronName: params.cronName,
          triggeredBy: params.triggeredBy,
          executedAt: new Date().toISOString(),
        },
        ...history,
      ].slice(0, 120),
    );

    const processedResult =
      params.processImmediately !== false ? await this.processDueJobs(tid, `cron-${params.cronName}`, 5) : undefined;

    return {
      scheduleKey,
      deduplicated: false,
      enqueuedJobIds,
      processedResult,
    };
  }
}
