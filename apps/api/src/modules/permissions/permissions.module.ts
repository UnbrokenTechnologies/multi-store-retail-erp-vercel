import { Controller, Get, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ALL_PERMISSION_CODES, DEFAULT_ROLE_PERMISSIONS } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';

@ApiTags('Permissions')
@ApiBearerAuth()
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get('catalog')
  @RequirePermissions('company.roles:view')
  @ApiOperation({ summary: 'Return full RBAC permission catalog and default role presets' })
  catalog() {
    return {
      codes: ALL_PERMISSION_CODES,
      defaultRolePresets: DEFAULT_ROLE_PERMISSIONS,
    };
  }

  @Get()
  @RequirePermissions('company.roles:view')
  @ApiOperation({ summary: 'List registered permissions for active tenant' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('permissions').select('id, code').eq('tenant_id', tid),
      'List permissions',
    );
  }
}

@Module({ controllers: [PermissionsController] })
export class PermissionsModule {}
