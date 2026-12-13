import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { isServerlessRuntime } from '@multi-store-retail-erp/config';
import { AppCacheService } from '../../common/app-cache.service';
import { Public } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Service and Supabase health probe' })
  async check(@Query('fresh') fresh?: string) {
    let supabaseStatus: 'connected' | 'not_configured' | 'error' = 'not_configured';
    if (this.supabaseService.isConfigured) {
      const probe = async (): Promise<'connected' | 'error'> => {
        try {
          const { error } = await this.supabaseService.admin
            .from('tenants')
            .select('id', { count: 'exact', head: true });
          return error ? 'error' : 'connected';
        } catch {
          return 'error';
        }
      };

      if (fresh === '1' || fresh === 'true') {
        this.cache.invalidate('health:supabase');
      }
      supabaseStatus = await this.cache.getOrLoad('health:supabase', 10_000, probe);
    }
    const serverless = isServerlessRuntime();
    return {
      status: 'ok',
      service: 'retail-erp-api',
      timestamp: new Date().toISOString(),
      supabase: supabaseStatus,
      paymentMode: process.env.PAYMENT_MODE || 'MOCK',
      runtimeMode: serverless ? 'serverless' : 'local_server',
      schedulerMode:
        serverless || process.env.DISABLE_IN_PROCESS_SCHEDULER === 'true'
          ? 'external_cron'
          : 'in_process',
    };
  }
}
