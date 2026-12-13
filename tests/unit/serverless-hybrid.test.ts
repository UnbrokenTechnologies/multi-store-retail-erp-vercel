import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildS3PresignedGetUrl,
  buildS3SignedHeaders,
  computeSha256Hex,
} from '../../packages/backup-engine/src/index';
import { isServerlessRuntime, loadServerEnv } from '../../packages/config/src/index';
import { createDrizzlePgPool } from '../../packages/database/src/clients';
import { InternalCronController } from '../../apps/api/src/modules/jobs/jobs.controller';
import { JobsService } from '../../apps/api/src/modules/jobs/jobs.service';
import { QuotasController } from '../../apps/api/src/modules/quotas/quotas.module';
import { bindInternalTenant } from '../../apps/api/src/common/tenant-db.helper';

const ROOT = resolve(__dirname, '../..');

describe('Serverless, Zero-Subscription Hybrid & Isolation Readiness', () => {
  it('detects serverless runtime flags and validates new hybrid env schema fields', () => {
    expect(isServerlessRuntime({ VERCEL: '1' })).toBe(true);
    expect(isServerlessRuntime({ SERVERLESS_MODE: 'true' })).toBe(true);
    expect(isServerlessRuntime({ NODE_ENV: 'development' })).toBe(false);

    const parsed = loadServerEnv({
      NODE_ENV: 'production',
      SERVERLESS_MODE: 'true',
      DISABLE_IN_PROCESS_SCHEDULER: 'true',
      PG_POOL_MAX: '3',
      CRON_SECRET: 'super-secret-cron-token-2026',
      QUOTA_WARN_PERCENT: '70',
      QUOTA_HIGH_PERCENT: '85',
      QUOTA_CRITICAL_PERCENT: '95',
    });
    expect(parsed.PG_POOL_MAX).toBe(3);
    expect(parsed.QUOTA_WARN_PERCENT).toBe(70);
    expect(parsed.POS_USERDATA_FOLDER).toBe('Retail ERP POS Test');
  });

  it('bounds PostgreSQL connection pool size in serverless mode', async () => {
    const prevVercel = process.env.VERCEL;
    const prevMax = process.env.PG_POOL_MAX;
    try {
      process.env.VERCEL = '1';
      delete process.env.PG_POOL_MAX;
      const res = createDrizzlePgPool('postgresql://user:pass@localhost:5432/postgres');
      expect(res).not.toBeNull();
      expect((res!.pool as unknown as { options: { max: number } }).options.max).toBe(3);
      await res!.pool.end();
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevMax === undefined) delete process.env.PG_POOL_MAX;
      else process.env.PG_POOL_MAX = prevMax;
    }
  });

  it('generates deterministic AWS SigV4 headers and presigned URLs for Cloudflare R2 / S3 backups', () => {
    const cfg = {
      endpoint: 'https://acct123.r2.cloudflarestorage.com',
      bucket: 'retail-erp-backups',
      region: 'auto',
      accessKeyId: 'R2ACCESSKEY123',
      secretAccessKey: 'R2SecretKeySuperSafe123456',
    };
    const fixedNow = new Date('2026-12-12T18:30:00.000Z');
    const url = new URL(`${cfg.endpoint}/${cfg.bucket}/tenant-1/daily.erpbak`);
    const headers = buildS3SignedHeaders({
      method: 'PUT',
      url,
      cfg,
      payloadHashHex: computeSha256Hex('encrypted-envelope'),
      contentType: 'application/json',
      now: fixedNow,
    });
    expect(headers['x-amz-date']).toBe('20261212T183000Z');
    expect(headers.Authorization).toContain('AWS4-HMAC-SHA256 Credential=R2ACCESSKEY123/20261212/auto/s3/aws4_request');

    const presigned = buildS3PresignedGetUrl({
      cfg,
      objectKey: 'tenant-1/daily.erpbak',
      expiresInSeconds: 300,
      now: fixedNow,
    });
    expect(presigned).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
    expect(presigned).toContain('X-Amz-Expires=300');
    expect(presigned).toContain('X-Amz-Signature=');
  });

  it('enforces CRON_SECRET and rejects preview deployments on internal cron endpoints', async () => {
    const prevSecret = process.env.CRON_SECRET;
    const prevEnv = process.env.VERCEL_ENV;
    const calls: string[] = [];
    const fakeJobs = {
      triggerCronSchedule: async (arg: { cronName: string }) => {
        calls.push(arg.cronName);
        return { scheduleKey: `${arg.cronName}:2026-12-13`, deduplicated: false, enqueuedJobIds: ['j1'] };
      },
    } as unknown as JobsService;
    const ctrl = new InternalCronController(fakeJobs);

    try {
      process.env.CRON_SECRET = 'cron-secret-value-123456';
      delete process.env.VERCEL_ENV;

      await expect(ctrl.handleGet('daily-backup', 'Bearer wrong-secret')).rejects.toThrow('Invalid cron secret');

      process.env.VERCEL_ENV = 'preview';
      await expect(ctrl.handleGet('daily-backup', 'Bearer cron-secret-value-123456')).rejects.toThrow(
        'preview deployments',
      );

      process.env.VERCEL_ENV = 'production';
      const ok = await ctrl.handleGet('daily-backup', 'Bearer cron-secret-value-123456');
      expect(ok.deduplicated).toBe(false);
      expect(calls).toEqual(['daily-backup']);
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
      if (prevEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevEnv;
    }
  });

  it('enqueues, deduplicates, claims, and dead-letters failed durable jobs with exponential backoff', async () => {
    const bucket = new Map<string, unknown>();
    const fakeSupabase = {
      isConfigured: false,
      admin: {},
    };
    const fakeBinding = {
      getBinding: async () => ({
        companyId: '0aaae443-d9a8-4fe2-8887-96b88e633790',
        companyName: 'UBT',
        internalTenantId: 'c20a2dd7-8369-47fa-be60-34f44a76a9df',
      }),
    };
    const fakeBackup = {
      readSettingBucket: async (_tid: string, key: string, fallback: unknown) =>
        bucket.has(key) ? bucket.get(key) : fallback,
      writeSettingBucket: async (_tid: string, key: string, value: unknown) => {
        bucket.set(key, value);
      },
      executeBackup: async () => {
        throw new Error('Simulated transient storage failure');
      },
    };

    const jobsSvc = new JobsService(
      fakeSupabase as never,
      fakeBinding as never,
      fakeBackup as never,
    );
    const tid = 'c20a2dd7-8369-47fa-be60-34f44a76a9df';

    const first = await jobsSvc.enqueueJob({
      tenantId: tid,
      jobType: 'daily_backup',
      idempotencyKey: 'daily:2026-12-12',
      maxAttempts: 1,
    });
    expect(first.duplicate).toBe(false);

    const dup = await jobsSvc.enqueueJob({
      tenantId: tid,
      jobType: 'daily_backup',
      idempotencyKey: 'daily:2026-12-12',
      maxAttempts: 1,
    });
    expect(dup.duplicate).toBe(true);
    expect(dup.job.id).toBe(first.job.id);

    const runRes = await jobsSvc.processDueJobs(tid, 'test-worker', 5);
    expect(runRes.processed).toBe(1);
    expect(runRes.deadLetter).toBe(1);

    const listed = await jobsSvc.listJobs(tid, 'dead_letter');
    expect(listed).toHaveLength(1);
    expect(listed[0].errorMessage).toContain('Simulated transient storage failure');
  });

  it('reports real quota metrics with 70/85/95% thresholds and never fabricates unmeasured external counts', async () => {
    const fakeSupabase = {
      isConfigured: true,
      admin: {
        rpc: async () => ({
          data: {
            databaseBytes: 450 * 1024 * 1024, // 90% of 500 MB
            topTables: [{ tableName: 'sales_invoices', estimatedRows: 1200, totalBytes: 1024000 }],
          },
          error: null,
        }),
      },
    };
    const fakeBackup = {
      listOverview: async () => ({
        metrics: { totalStorageBytes: 5 * 1024 * 1024, totalSnapshots: 3 },
        settings: { storageProvider: 's3_compatible' },
      }),
    };
    const ctrl = new QuotasController(fakeSupabase as never, fakeBackup as never);
    const fakeUser = { employeeId: 'emp-1' } as never;
    bindInternalTenant(fakeUser, 'c20a2dd7-8369-47fa-be60-34f44a76a9df');
    const summary = await ctrl.summary(fakeUser);
    const pgMetric = summary.metrics.find((m) => m.metricKey === 'postgres_storage');
    const cfMetric = summary.metrics.find((m) => m.metricKey === 'cf_worker_requests_daily');

    expect(pgMetric?.source).toBe('measured');
    expect(pgMetric?.thresholdLevel).toBe('warning_85');
    expect(cfMetric?.source).toBe('unavailable');
    expect(cfMetric?.usedValue).toBeNull();
    expect(summary.warnings.length).toBeGreaterThanOrEqual(1);
  });

  it('enforces desktop POS isolation and Cloudflare/Vercel deployment readiness artifacts', () => {
    const desktopPkg = JSON.parse(readFileSync(resolve(ROOT, 'apps/pos-desktop/package.json'), 'utf8'));
    expect(desktopPkg.build.appId).toBe('com.retailerp.posdesktop.verceltest');
    expect(desktopPkg.build.productName).toBe('Retail ERP POS Test');

    const backupMgr = readFileSync(resolve(ROOT, 'apps/pos-desktop/backup-manager.cjs'), 'utf8');
    expect(backupMgr).toContain('Retail ERP POS Test');

    expect(existsSync(resolve(ROOT, 'apps/api/vercel.json'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'apps/retail-pos/public/sw.js'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'workers/erp-edge-gateway/wrangler.toml'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'supabase/migrations/0015_serverless_durable_jobs_and_quotas.sql'))).toBe(true);
  });
});
