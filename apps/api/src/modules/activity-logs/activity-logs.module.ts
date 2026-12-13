import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';

@ApiTags('Activity Logs')
@ApiBearerAuth()
@Controller('activity-logs')
export class ActivityLogsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('reports.company:view', 'company.employees:view')
  @ApiOperation({ summary: 'List employee and business activity logs for active tenant' })
  async list(@CurrentUser() user: AuthenticatedContext, @Query('limit') limit = '50') {
    const tid = resolveTenantId(user);
    const max = Math.min(200, Math.max(1, Number(limit) || 50));
    const [activity, empLogs] = await Promise.all([
      this.supabaseService.admin
        .from('activity_logs')
        .select('*')
        .eq('tenant_id', tid)
        .order('created_at', { ascending: false })
        .limit(max),
      this.supabaseService.admin
        .from('employee_logs')
        .select('*')
        .eq('tenant_id', tid)
        .order('created_at', { ascending: false })
        .limit(max),
    ]);
    return {
      activityLogs: unwrapSupabase(activity, 'List activity logs'),
      employeeLogs: unwrapSupabase(empLogs, 'List employee logs'),
    };
  }
}

@Module({ controllers: [ActivityLogsController] })
export class ActivityLogsModule {}
