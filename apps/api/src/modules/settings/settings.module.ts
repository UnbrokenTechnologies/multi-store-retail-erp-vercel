import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const SettingUpsertSchema = z.object({
  key: z.string().min(2).max(100),
  value: z.record(z.unknown()),
});

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('company.profile:view')
  @ApiOperation({ summary: 'List company business settings' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('settings').select('*').eq('tenant_id', tid),
      'List settings',
    );
  }

  @Post()
  @RequirePermissions('company.profile:manage_settings')
  @ApiOperation({ summary: 'Upsert company setting' })
  async upsert(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(SettingUpsertSchema)) body: z.infer<typeof SettingUpsertSchema>,
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('settings')
        .upsert({ tenant_id: tid, key: body.key, value: body.value }, { onConflict: 'tenant_id,key' })
        .select()
        .single(),
      'Upsert setting',
    );
  }
}

@Module({ controllers: [SettingsController] })
export class SettingsModule {}
