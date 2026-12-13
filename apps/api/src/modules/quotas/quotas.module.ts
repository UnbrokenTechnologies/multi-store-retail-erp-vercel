import { Controller, Get, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId } from '../../common/tenant-db.helper';
import { BackupModule } from '../backup/backup.module';
import { BackupService } from '../backup/backup.service';

export type QuotaThresholdLevel = 'ok' | 'warning_70' | 'warning_85' | 'critical_95' | 'unmeasured';

export interface QuotaMetricCard {
  provider: string;
  metricKey: string;
  label: string;
  usedValue: number | null;
  limitValue: number;
  unit: string;
  usagePercent: number | null;
  thresholdLevel: QuotaThresholdLevel;
  source: 'measured' | 'unavailable';
  notes: string;
}

function classifyThreshold(pct: number | null): QuotaThresholdLevel {
  if (pct === null || !Number.isFinite(pct)) return 'unmeasured';
  const warn = Number(process.env.QUOTA_WARN_PERCENT || 70);
  const high = Number(process.env.QUOTA_HIGH_PERCENT || 85);
  const crit = Number(process.env.QUOTA_CRITICAL_PERCENT || 95);
  if (pct >= crit) return 'critical_95';
  if (pct >= high) return 'warning_85';
  if (pct >= warn) return 'warning_70';
  return 'ok';
}

@ApiTags('Free Quota & Resource Monitoring')
@ApiBearerAuth()
@Controller('quotas')
export class QuotasController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly backupService: BackupService,
  ) {}

  @Get('summary')
  @RequirePermissions('quotas.view', 'backup.view', 'company.profile:view')
  @ApiOperation({
    summary:
      'Get real free-tier resource usage metrics and 70/85/95% threshold alerts without fabricated statistics',
  })
  async summary(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;

    // 1. Measure PostgreSQL DB size via RPC if migration 0015 is applied
    let dbBytes: number | null = null;
    let dbSource: 'measured' | 'unavailable' = 'unavailable';
    let dbNotes = 'Apply 0015_serverless_durable_jobs_and_quotas.sql to measure exact pg_database_size.';
    let topTables: Array<{ tableName: string; estimatedRows: number; totalBytes: number }> = [];

    if (this.supabaseService.isConfigured) {
      const { data: rpcStats, error: rpcErr } = await db.rpc('get_database_usage_stats');
      if (!rpcErr && rpcStats && typeof rpcStats === 'object') {
        const statsObj = rpcStats as {
          databaseBytes?: number;
          topTables?: Array<{ tableName: string; estimatedRows: number; totalBytes: number }>;
        };
        if (typeof statsObj.databaseBytes === 'number') {
          dbBytes = statsObj.databaseBytes;
          dbSource = 'measured';
          topTables = statsObj.topTables ?? [];
          dbNotes = 'Measured directly from PostgreSQL pg_database_size(current_database()).';
        }
      }
    }

    const dbLimitBytes = 500 * 1024 * 1024; // Supabase Free 500 MB
    const dbPct = dbBytes !== null ? Number(((dbBytes / dbLimitBytes) * 100).toFixed(2)) : null;

    // 2. Measure backup artifact storage bytes
    const overview = await this.backupService.listOverview(tid);
    const r2OrBucketUsedBytes = overview.metrics.totalStorageBytes;
    const supabaseStorageLimitBytes = 1024 * 1024 * 1024; // Supabase Free 1 GB
    const r2LimitBytes = 10 * 1024 * 1024 * 1024; // Cloudflare R2 Free 10 GB
    const usesR2 = overview.settings.storageProvider === 's3_compatible';
    const usesSupabaseStorage = overview.settings.storageProvider === 'supabase_private';

    const storageLimit = usesR2 ? r2LimitBytes : supabaseStorageLimitBytes;
    const storagePct = Number(((r2OrBucketUsedBytes / storageLimit) * 100).toFixed(2));

    // 3. Real local/queued job metrics
    const metrics: QuotaMetricCard[] = [
      {
        provider: 'Supabase Free',
        metricKey: 'postgres_storage',
        label: 'PostgreSQL Database Storage',
        usedValue: dbBytes,
        limitValue: dbLimitBytes,
        unit: 'bytes',
        usagePercent: dbPct,
        thresholdLevel: classifyThreshold(dbPct),
        source: dbSource,
        notes: dbNotes,
      },
      {
        provider: usesR2 ? 'Cloudflare R2 Free' : usesSupabaseStorage ? 'Supabase Storage Free' : 'Local Disk / POS',
        metricKey: 'backup_storage',
        label: 'Backup Artifact Storage',
        usedValue: r2OrBucketUsedBytes,
        limitValue: storageLimit,
        unit: 'bytes',
        usagePercent: storagePct,
        thresholdLevel: classifyThreshold(storagePct),
        source: 'measured',
        notes: `Measured across ${overview.metrics.totalSnapshots} verified snapshot(s).`,
      },
      {
        provider: 'Supabase Edge Functions',
        metricKey: 'edge_invocations_monthly',
        label: 'Edge Function Invocations (Monthly)',
        usedValue: null,
        limitValue: 500_000,
        unit: 'invocations',
        usagePercent: null,
        thresholdLevel: 'unmeasured',
        source: 'unavailable',
        notes:
          'Connect SUPABASE_ACCESS_TOKEN management telemetry or inspect Supabase Dashboard -> Usage (500k/mo free).',
      },
      {
        provider: 'Cloudflare Workers Free',
        metricKey: 'cf_worker_requests_daily',
        label: 'Cloudflare Worker Requests (Daily)',
        usedValue: null,
        limitValue: 100_000,
        unit: 'requests',
        usagePercent: null,
        thresholdLevel: 'unmeasured',
        source: 'unavailable',
        notes:
          'Connect CLOUDFLARE_API_TOKEN & CLOUDFLARE_ACCOUNT_ID or inspect Cloudflare Dashboard (100k/day free; static Pages has unlimited requests).',
      },
      {
        provider: 'GitHub Actions Free',
        metricKey: 'gh_actions_minutes',
        label: 'GitHub Actions Private Repo Allowance',
        usedValue: null,
        limitValue: 2000,
        unit: 'linux_minutes_equiv',
        usagePercent: null,
        thresholdLevel: 'unmeasured',
        source: 'unavailable',
        notes:
          'Public repos have unlimited free minutes; private repos receive 2,000 Linux-equivalent minutes/month (Windows runners consume 1.67x-2x credit ratio).',
      },
    ];

    return {
      zeroMandatorySubscriptionTargetInr: 0,
      thresholds: {
        warningPercent: Number(process.env.QUOTA_WARN_PERCENT || 70),
        highPercent: Number(process.env.QUOTA_HIGH_PERCENT || 85),
        criticalPercent: Number(process.env.QUOTA_CRITICAL_PERCENT || 95),
      },
      metrics,
      topTables,
      warnings: metrics
        .filter((m) => ['warning_70', 'warning_85', 'critical_95'].includes(m.thresholdLevel))
        .map((m) => `${m.label} reached ${m.usagePercent}% (${m.thresholdLevel})`),
      measuredAt: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [BackupModule],
  controllers: [QuotasController],
})
export class QuotasModule {}
