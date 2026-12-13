import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const NameDetailsSchema = z.object({
  name: z.string().min(1).max(120),
  details: z.record(z.unknown()).default({}),
});

@ApiTags('Categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('catalog.products:view', 'pos.billing:view')
  @ApiOperation({ summary: 'List product categories' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('categories').select('*').eq('tenant_id', tid),
      'List categories',
    );
  }

  @Post()
  @RequirePermissions('catalog.products:create')
  @ApiOperation({ summary: 'Create product category' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(NameDetailsSchema)) body: z.infer<typeof NameDetailsSchema>,
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('categories')
        .insert({ tenant_id: tid, name: body.name, details: body.details })
        .select()
        .single(),
      'Create category',
    );
  }
}

@Module({ controllers: [CategoriesController] })
export class CategoriesModule {}
